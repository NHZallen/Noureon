import assert from 'node:assert/strict';
import test, { after, before, beforeEach } from 'node:test';

import { createDatabase } from '../helpers/database/supabase-database.js';

// supabase/migrations/20261231200000_sync_vault_replaced_whole.sql and 20261231400000_vault_record_made_again.sql with the real SQL: the record of the sync password, the encrypted keys and the passkeys' slots change together or not at all, and a device
// that is behind cannot put an older record back.

let database;
let ada;
let bob;
let A1;
let A2;
let B1;

before(async () => {
  database = await createDatabase();
  ada = await database.createUser('ada@example.test');
  bob = await database.createUser('bob@example.test');
  A1 = database.asUser(ada, { aal: 'aal1' });
  A2 = database.asUser(ada, { aal: 'aal2' });
  B1 = database.asUser(bob, { aal: 'aal1' });
}, { timeout: 120_000 });
after(() => database?.close());

const json = (value) => (value == null ? null : JSON.stringify(value));
const record = (id, keyId = `k-${id}`, more = {}) => ({ version: 3, id, keyId, wrappedKey: `w-${id}`, ...more });
const sealed = (keyId, text = 'x') => ({ version: 1, ciphertext: text, ...(keyId && { vault: keyId }) });
const slot = (id, text = '', keyId = '') => ({ ...(keyId && { vault: keyId }), version: 2, type: 'passkey', id, credentialId: `c-${id}`, prfSalt: 's', iv: 'i', ciphertext: text });
const OLD = { version: 2, wrappedKey: 'old form' };

const upsert = (client, userId, column, value) => client.query(`insert into public.user_workspaces (user_id, ${column}) values ($1, $2::jsonb) on conflict (user_id) do update set ${column} = excluded.${column} returning *`, [userId, json(value)]);
const upsertError = (client, userId, column, value) => client.error(`insert into public.user_workspaces (user_id, ${column}) values ($1, $2::jsonb) on conflict (user_id) do update set ${column} = excluded.${column}`, [userId, json(value)]);
const CALL = 'select public.replace_sync_vault($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb) as done';
const args = ({ from, to }) => [from.vault, from.keys, from.slots ?? [], to.vault, to.keys, to.slots ?? []].map(json);
const kept = async (userId) => ({
  ...(await database.service.query('select vault_record as vault, sensitive_config as keys from public.user_workspaces where user_id = $1', [userId]))[0],
  slots: (await database.service.query('select slots from public.user_vault_recovery where user_id = $1', [userId]))[0]?.slots
});
const start = async ({ vault = OLD, keys = sealed('', 'old'), slots } = {}) => {
  await upsert(A1, ada, 'vault_record', vault);
  await upsert(A1, ada, 'sensitive_config', keys);
  if (slots) await database.service.query('insert into public.user_vault_recovery (user_id, slots) values ($1, $2::jsonb)', [ada, json(slots)]);
};
beforeEach(async () => {
  await database.db.query('delete from auth.mfa_factors');
  await database.db.query('delete from public.user_workspaces');
  await database.db.query('delete from public.user_vault_recovery');
});

test('the record, the keys and the slots are replaced together, and the times of the two columns are given back', async () => {
  await start({ slots: [slot('a', 'old')] });
  const to = { vault: record('r1'), keys: sealed('k-r1', 'new'), slots: [slot('a', 'new', 'k-r1')] };
  const [{ done }] = await A1.query(CALL, args({ from: { vault: OLD, keys: sealed('', 'old'), slots: [slot('a', 'old')] }, to }));
  assert.ok(done.vault_record_updated_at && done.sensitive_config_updated_at && done.updated_at);
  assert.deepEqual(await kept(ada), to);
});

test('when any of the three is not what the caller saw, nothing at all is written', async () => {
  const seen = { vault: OLD, keys: sealed('', 'old'), slots: [slot('a', 'old')] };
  const to = { vault: record('r1'), keys: sealed('k-r1', 'new'), slots: [slot('a', 'new', 'k-r1')] };
  await start({ slots: seen.slots });
  for (const other of [{ vault: { version: 2, wrappedKey: 'another' } }, { keys: sealed('', 'another') }, { keys: null }, { slots: [] }, { slots: [slot('a', 'old'), slot('b')] }]) {
    assert.match((await A1.error(CALL, args({ from: { ...seen, ...other }, to })))?.message || 'it worked', /sync_vault_changed/);
    assert.deepEqual(await kept(ada), seen);
  }
});

test('with an authenticator app the slots ask for its code: without it neither the slots nor the record changes', async () => {
  const seen = { vault: OLD, keys: sealed('', 'old'), slots: [slot('a', 'old')] };
  const to = { vault: record('r1'), keys: sealed('k-r1', 'new'), slots: [slot('a', 'new', 'k-r1')] };
  await start({ slots: seen.slots });
  await database.db.query("insert into auth.mfa_factors (user_id, factor_type, status) values ($1, 'totp', 'verified')", [ada]);
  assert.match((await A1.error(CALL, args({ from: seen, to })))?.message || 'it worked', /recovery_not_saved/);
  assert.deepEqual(await kept(ada), seen);
  await A2.query(CALL, args({ from: seen, to }));
  assert.deepEqual(await kept(ada), to);
});

test('only the person: nobody without a session, and one person never reaches another\'s', async () => {
  await start();
  const call = args({ from: { vault: OLD, keys: sealed('', 'old') }, to: { vault: record('r1'), keys: sealed('k-r1') } });
  assert.match((await database.anon.error(CALL, call))?.message || 'it worked', /permission denied/);
  assert.match((await B1.error(CALL, call))?.message || 'it worked', /sync_vault_changed/, 'Bob has no such record');
  assert.deepEqual((await kept(ada)).vault, OLD);
});

test('a record or slots of the wrong shape are refused', async () => {
  await start();
  const from = { vault: OLD, keys: sealed('', 'old') };
  for (const to of [{ vault: OLD, keys: null }, { vault: { ...record('r1'), keyId: '' }, keys: null }, { vault: record('r1'), keys: null, slots: { a: 1 } }]) {
    assert.match((await A1.error(CALL, args({ from, to })))?.message || 'it worked', /invalid_sync_vault/);
  }
  assert.match((await A1.error(CALL, args({ from, to: { vault: record('r1'), keys: sealed('another key') } })))?.message || 'it worked', /sync_vault_changed/, 'keys sealed for another record');
  assert.deepEqual((await kept(ada)).vault, OLD);
});

test('a device that is behind cannot put an older record back, nor keys sealed for it; one that knows the record it replaces can, and taking it away can', async () => {
  await start();
  const first = record('r1');
  await A1.query(CALL, args({ from: { vault: OLD, keys: sealed('', 'old') }, to: { vault: first, keys: sealed('k-r1') } }));

  for (const stale of [OLD, record('r0'), record('r2', 'k-r2', { after: 'r0' }), { ...first, wrappedKey: 'something else' }]) {
    assert.match((await upsertError(A1, ada, 'vault_record', stale))?.message || 'it worked', /sync_vault_changed/);
  }
  for (const stale of [sealed(''), sealed('k-r0')]) {
    assert.match((await upsertError(A1, ada, 'sensitive_config', stale))?.message || 'it worked', /sync_vault_changed/);
  }
  assert.deepEqual((await kept(ada)).vault, first);

  await upsert(A1, ada, 'vault_record', first);
  await upsert(A1, ada, 'sensitive_config', sealed('k-r1', 'one more key'));
  await upsert(A1, ada, 'config', { theme: 'dark' });
  const next = record('r2', 'k-r2', { after: 'r1' });
  await upsert(A1, ada, 'vault_record', next);
  assert.deepEqual((await kept(ada)).vault, next);
  await upsert(A1, ada, 'sensitive_config', null);
  await upsert(A1, ada, 'vault_record', null);
  assert.equal((await kept(ada)).vault, null);
  await upsert(A1, ada, 'vault_record', record('r3'));
});

test('records made before this have no id and are replaced as before', async () => {
  await start();
  await upsert(A1, ada, 'vault_record', { version: 2, wrappedKey: 'another' });
  await upsert(A1, ada, 'sensitive_config', sealed('', 'another'));
  await upsert(A1, ada, 'vault_record', record('r1'));
  assert.equal((await kept(ada)).vault.id, 'r1');
});

test('a list of passkeys from before the password was changed cannot be put back; one of the present record can be changed', async () => {
  await start({ slots: [slot('a', 'old')] });
  await A1.query(CALL, args({ from: { vault: OLD, keys: sealed('', 'old'), slots: [slot('a', 'old')] }, to: { vault: record('r1'), keys: sealed('k-r1'), slots: [slot('a', 'new', 'k-r1')] } }));
  const save = 'insert into public.user_vault_recovery (user_id, slots) values ($1, $2::jsonb) on conflict (user_id) do update set slots = excluded.slots';
  for (const stale of [[slot('a', 'old')], [slot('a', 'new', 'k-r1'), slot('b', 'x', 'k-r0')]]) assert.match((await A1.error(save, [ada, json(stale)]))?.message || 'it worked', /sync_vault_changed/);
  await A1.query(save, [ada, json([slot('a', 'new', 'k-r1'), slot('b', 'x', 'k-r1')])]);
  await A1.query('delete from public.user_vault_recovery');
  assert.match((await A1.error(save, [ada, json([slot('a', 'old')])]))?.message || 'it worked', /sync_vault_changed/, 'a new row is looked at too');
  await A1.query(save, [ada, '[]']);
});

test('a record that is made again with the same data key leaves the passkeys as they are: one without the name of its key may stay, but not be changed or come new', async () => {
  const slots = [slot('a', 'old'), slot('b', 'old')];
  await start({ slots });
  await A1.query(CALL, args({ from: { vault: OLD, keys: sealed('', 'old'), slots }, to: { vault: record('r1'), keys: sealed('k-r1'), slots } }));
  assert.deepEqual((await kept(ada)).slots, slots);
  const save = 'insert into public.user_vault_recovery (user_id, slots) values ($1, $2::jsonb) on conflict (user_id) do update set slots = excluded.slots';
  for (const refused of [[slot('a', 'changed'), slots[1]], [...slots, slot('c', 'x')], [...slots, slot('c', 'x', 'k-r0')]]) assert.match((await A1.error(save, [ada, json(refused)]))?.message || 'it worked', /sync_vault_changed/);
  for (const taken of [[slot('a', 'renamed', 'k-r1'), slots[1]], [slots[1], slot('c', 'x', 'k-r1')], [slots[1]]]) {
    await A1.query(save, [ada, json(taken)]);
    assert.deepEqual((await kept(ada)).slots, taken);
  }
  assert.match((await A1.error(save, [ada, json([slots[0], slots[1]])]))?.message || 'it worked', /sync_vault_changed/, 'one that was taken away does not come back');
});
