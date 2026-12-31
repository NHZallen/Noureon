import assert from 'node:assert/strict';
import { createCipheriv, randomBytes, randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { createBrowserLogins } from '../../server/browser-logins.js';
import { createBrowserProfileStore } from '../../server/browser-profile-store.js';
import { createCredentialStore } from '../../server/cli-credentials.js';
import { SEALED, createKeyReseal } from '../../server/key-reseal.js';
import { createKeyVault } from '../../server/key-vault.js';
import { createDbClientStore } from '../../server/mcp/connections.js';
import { createPictureLinkKeys } from '../../server/picture-link-keys.js';
import { createScheduleStore } from '../../server/schedules/store.js';
import { createSpaceStore } from '../../server/spaces/store.js';
import { createServiceClient } from '../../server/supabase-rest.js';
import { startFullStack } from '../helpers/full-stack.js';

// The master key of the server replaced twice, on the real server in a process of its own and the real SQL (NOU-285): everything that is kept sealed opens with the newest key alone afterwards, so the earlier
// ones can be taken out. And what must never happen: something that no key opens is written over, or a row that somebody wrote meanwhile.

const newKey = () => randomBytes(32).toString('base64');
const serviceKey = `x.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.x`;
const DAY = 24 * 60 * 60 * 1000;
let stack;
let db;
let ada;
before(async () => {
  stack = await startFullStack({ appUrl: 'https://noureon.test' });
  db = createServiceClient({ url: stack.supabaseUrl, serviceKey });
  ada = (await stack.addPerson({ fullName: 'Ada' })).id;
}, { timeout: 120_000 });
after(() => stack?.close());

const oldestForm = (secrets, { userId, messageId }, key) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'base64'), iv);
  cipher.setAAD(Buffer.from(`${userId}:${messageId}`, 'utf8'));
  const sealed = Buffer.concat([cipher.update(JSON.stringify(secrets), 'utf8'), cipher.final()]);
  return ['nk1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), sealed.toString('base64')].join('.');
};
const vaultOf = (...keys) => createKeyVault(keys.map((key, age) => ({ version: keys.length - age, key })));
const profilesWith = (vault, now) => createBrowserProfileStore({ db, vault, url: stack.supabaseUrl, serviceKey, ...(now && { now }) });
const PROFILE = randomBytes(5000);
const rowsOf = async (table) => (await stack.database.db.query(`select * from public.${table}`)).rows;

/** One of everything, as the server keeps it, sealed with this key; what is in each as `expected`. */
async function fill(key) {
  const vault = vaultOf(key);
  await createCredentialStore({ db, vault }).set(ada, 'TWITTER_AUTH_TOKEN', 'the credential');
  await createDbClientStore(db, vault).set('service|https://back', { clientId: 'c1', clientSecret: 'the client secret' });
  await createBrowserLogins({ db, vault }).add(ada, { name: 'Shop', origins: ['https://shop.test'], username: 'ada', password: 'the password' });
  const tokens = { userId: ada, messageId: 'mcp:notion' };
  await db.insert('user_mcp_connections', { user_id: ada, connector_id: 'notion', status: 'connected', envelope: oldestForm({ accessToken: 'the token' }, tokens, key), key_version: 1, pending_envelope: vault.seal({ verifier: 'begun' }, tokens).envelope, pending_key_version: 1 }, { returning: 'user_id' });
  const task = randomUUID();
  await db.insert('scheduled_tasks', { id: task, user_id: ada, title: 'T', prompt: 'P', schedule: {}, time_zone: 'UTC', template: {}, status: 'paused', ...createScheduleStore({ db, vault }).seal(ada, task, { key: 'of the task' }) }, { returning: 'id' });
  const space = randomUUID();
  await db.insert('spaces', { id: space, user_id: ada, name: 'S', source: '<p>', ...createSpaceStore({ db, vault }).seal(ada, space, { key: 'of the space' }) }, { returning: 'id' });
  await db.insert('spaces', { id: randomUUID(), user_id: ada, name: 'Without keys', source: '<p>' }, { returning: 'id' });
  await profilesWith(vault, () => Date.now() - 3 * DAY).save(ada, PROFILE);
}

/** Everything that is kept, opened with these keys alone: { kind: [values] }; throws when one does not open. */
async function openAll(vault) {
  const found = {};
  for (const target of SEALED) {
    for (const row of await rowsOf(target.table)) {
      if (!row[target.column]) continue;
      const { value, current } = vault.inspect(row[target.column], row[target.version], target.of(row));
      assert.ok(current, `${target.kind} is in the form of today`);
      (found[target.kind] ||= []).push(value);
    }
  }
  return found;
}
const healthy = async (keys) => {
  for (let tries = 0; tries < 60; tries += 1) {
    const health = await (await fetch(`${stack.apiUrl}/healthz`)).json();
    if (JSON.stringify(health.keys) === JSON.stringify(keys)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.fail(`healthz: ${JSON.stringify((await (await fetch(`${stack.apiUrl}/healthz`)).json()).keys)}, wanted ${JSON.stringify(keys)}\n${stack.lines.slice(-8).join('\n')}`);
};

test('the master key is replaced twice and the earlier ones are taken out: everything opens with the newest alone, with nothing else of the rows changed, and the links to pictures in old chats stay good', { timeout: 120_000 }, async () => {
  const [first, second, third] = [stack.encryptionKey, newKey(), newKey()];
  await fill(first);
  const linkOf = (links) => { const address = 'https://pictures.test/a.jpg'; return import('node:crypto').then(({ createHmac }) => `/v1/pictures/${createHmac('sha256', links.keys()[0]).update(address).digest().subarray(0, 20).toString('base64url')}/${Buffer.from(address).toString('base64url')}`); };
  const oldLink = await linkOf(createPictureLinkKeys({ secrets: [first] }));
  const wrongLink = await linkOf(createPictureLinkKeys({ secrets: [newKey()] }));
  const answers = async (link) => (await (await fetch(`${stack.apiUrl}${link}`)).text());
  const refused = await answers(wrongLink);
  assert.notEqual(await answers(oldLink), refused, 'a link of ours is known from one that is not');
  const stamps = async () => (await rowsOf('user_credentials')).concat(await rowsOf('scheduled_tasks'), await rowsOf('spaces'), await rowsOf('user_mcp_connections')).map((row) => String(row.updated_at));
  const before = await stamps();
  const envelopes = async () => JSON.stringify(await Promise.all(SEALED.map((target) => rowsOf(target.table))));
  const sealedFirst = await envelopes();

  // The same key, the server started again: only the oldest form is to be made anew.
  await stack.restartServer({ KEY_RESEAL_AFTER_MS: '60000' });
  await healthy({ old: 1, unreadable: 0 });
  // The key is replaced. The first look only counts: nothing is written until the process before it is gone.
  await stack.restartServer({ KEY_ENCRYPTION_KEY: second, KEY_ENCRYPTION_KEY_PREVIOUS: first });
  await healthy({ old: 9, unreadable: 0 });
  assert.equal((await envelopes()).replace(/"server_sealed.*/, '').includes(JSON.parse(sealedFirst)[0][0].envelope), true, 'the credential is as it was');
  await stack.restartServer({ KEY_RESEAL_AFTER_MS: '200' });
  await healthy({ old: 0, unreadable: 0 });
  assert.equal((await openAll(vaultOf(second, first))).credentials[0].value, 'the credential');

  // A second time, and then the earlier keys are taken out.
  await stack.restartServer({ KEY_ENCRYPTION_KEY: third, KEY_ENCRYPTION_KEY_PREVIOUS: `${second},${first}` });
  await healthy({ old: 0, unreadable: 0 });
  await stack.restartServer({ KEY_ENCRYPTION_KEY_PREVIOUS: '' });
  await healthy({ old: 0, unreadable: 0 });

  const alone = vaultOf(third);
  const found = await openAll(alone);
  assert.deepEqual({ ...found, secrets: found.secrets.length }, {
    credentials: [{ value: 'the credential' }], connectors: [{ accessToken: 'the token' }], connector_logins_begun: [{ verifier: 'begun' }], connector_clients: [{ clientSecret: 'the client secret', auth: '' }],
    browser_logins: [{ username: 'ada', password: 'the password' }], schedules: [{ key: 'of the task' }], spaces: [{ key: 'of the space' }], secrets: 3
  });
  const [profile] = await rowsOf('browser_profiles');
  assert.deepEqual(alone.openBlob(stack.files.get(`browser-profiles/${ada}/profile.bin`).bytes, profile.key_version, { userId: ada, purpose: 'browser-profile', objectId: 'profile' }), PROFILE);
  assert.deepEqual(await stamps(), before, 'the times the rows were changed are as they were');
  assert.notEqual(await answers(oldLink), refused, 'a link signed under the first key, which is gone, is still ours');
  assert.equal(await answers(wrongLink), refused);
  assert.doesNotMatch(stack.lines.join('\n'), new RegExp([first, second, third, 'the credential', 'the password', ada].map((text) => text.replace(/[+/=]/g, '\\$&')).join('|')), 'no key, secret or person in the log');
  assert.deepEqual(stack.problems, []);
});

test('what no key opens is told of and left exactly as it is; it opens again when its key is put back', async () => {
  const [lost, present] = [newKey(), newKey()];
  await stack.database.db.query('delete from public.user_credentials; ').catch(() => {});
  await createCredentialStore({ db, vault: vaultOf(lost) }).set(ada, 'LOST_ONE', 'of a key that is gone');
  const [row] = await rowsOf('user_credentials');
  const lines = [];
  const job = createKeyReseal({ db, vault: vaultOf(present), log: (event, fields) => lines.push({ event, ...fields }) });
  const { kinds } = await job.resealOnce();
  assert.equal(kinds.credentials_unreadable, 1);
  assert.equal(job.state().unreadable >= 1, true);
  assert.equal(lines.at(-1).event, 'sealed_unreadable');
  assert.deepEqual(await rowsOf('user_credentials'), [row]);
  const again = createKeyReseal({ db, vault: vaultOf(present, lost) });
  assert.equal((await again.resealOnce()).kinds.credentials_moved, 1);
  assert.deepEqual(await createCredentialStore({ db, vault: vaultOf(present) }).values(ada, ['LOST_ONE']), { LOST_ONE: 'of a key that is gone' });
});

test('a row that somebody writes between the reading and the writing keeps what they wrote', async () => {
  const [earlier, present] = [newKey(), newKey()];
  await stack.database.db.query('delete from public.user_credentials');
  await createCredentialStore({ db, vault: vaultOf(earlier) }).set(ada, 'BUSY', 'from before');
  const store = createCredentialStore({ db, vault: vaultOf(present, earlier) });
  const slow = { ...db, rpc: async (...args) => { if (args[1].p_table === 'user_credentials') await store.set(ada, 'BUSY', 'written just now'); return db.rpc(...args); } };
  await createKeyReseal({ db: slow, vault: vaultOf(present, earlier) }).resealOnce();
  assert.deepEqual(await store.values(ada, ['BUSY']), { BUSY: 'written just now' });
});

test('the login state of a browser that was used within the last day is not touched, and is counted as still to do', async () => {
  const [earlier, present] = [newKey(), newKey()];
  await profilesWith(vaultOf(earlier)).save(ada, PROFILE);
  const path = `browser-profiles/${ada}/profile.bin`;
  const kept = stack.files.get(path).bytes;
  const busy = createKeyReseal({ db, vault: vaultOf(present, earlier), profiles: profilesWith(vaultOf(present, earlier)) });
  assert.equal((await busy.resealOnce()).kinds.browser_profiles_old, 1);
  assert.deepEqual(stack.files.get(path).bytes, kept);
  const later = createKeyReseal({ db, vault: vaultOf(present, earlier), profiles: profilesWith(vaultOf(present, earlier), () => Date.now() + 2 * DAY) });
  assert.equal((await later.resealOnce()).kinds.browser_profiles_moved, 1);
  assert.deepEqual((await profilesWith(vaultOf(present)).load(ada)).archive, PROFILE);
});

test('only the server may seal again, only in the columns that are sealed; and its own secrets are for nobody else', async () => {
  const { database } = stack;
  const call = "select public.server_reseal('spaces', 'key_envelope', 'a', 'b', 1)";
  for (const who of [database.anon, database.asUser(ada)]) {
    assert.match((await who.error(call))?.message || 'it worked', /permission denied/);
    assert.match((await who.error('select * from public.server_sealed_secrets'))?.message || 'it worked', /permission denied/);
  }
  assert.equal((await database.service.query(`${call} as done`))[0].done, false, 'no such envelope');
  for (const [table, column] of [['spaces', 'source'], ['user_workspaces', 'config'], ['scheduled_tasks', 'prompt']]) {
    assert.match((await database.service.error('select public.server_reseal($1, $2, $3, $4, 1)', [table, column, 'a', 'b']))?.message || 'it worked', /invalid_reseal/);
  }
});
