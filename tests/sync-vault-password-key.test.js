import assert from 'node:assert/strict';
import test from 'node:test';

import { argon2Key } from '../src/app/sync/argon2-key.js';
import { deriveVaultKey, passwordCost, setPasswordWorkerMaker } from '../src/app/sync/vault-password-key.js';
import {
  createLegacySyncVaultRecord, createRenewedVaultRecord, createSyncVaultRecord, decryptSyncVaultPayload, encryptSyncVaultPayload, followSyncVaultRecord, getPreviousSyncVaultKeys,
  getSyncVaultStorageKey, getUnlockedSyncVaultKey, getUnlockedSyncVaultKeyId, isSyncVaultUnlocked, lockSyncVault, needsStrongerVaultRecord, openSyncVaultRecordKeyBytes, unlockSyncVault
} from '../src/app/sync/sync-vault.js';
import { renewSyncVault } from '../src/app/sync/vault-renewal.js';
import { strengthenVault } from '../src/app/runtime/settings/settings-vault-renewal.js';

// The key that the sync password gives: Argon2id for what is made now, the forms from before still read, and made again when the password is typed.

const bytes = (text) => new TextEncoder().encode(text);
const hex = (value) => Buffer.from(value).toString('hex');
const PASSWORD = 'four grey pianos';
const username = 'supabase:user-1';

test('it is Argon2id as everybody else computes it', async () => {
  // (From the tests of the reference implementation, version 19.)
  assert.equal(hex(await argon2Key({ password: bytes('password'), salt: bytes('somesalt'), memory: 65536, passes: 2 })), '09316115d5cf24ed5a15a31a3ba326e5cf32edc24702987c02b6566f61913cf7');
});

test('the same letters from another keyboard give the same key', async () => {
  const { record } = await createSyncVaultRecord('café noir le matin'.normalize('NFC'));
  assert.ok(await openSyncVaultRecordKeyBytes('café noir le matin'.normalize('NFD'), record));
});

test('a record that asks for more than a phone can give, or for nonsense, is refused before anything is computed', async () => {
  const { record } = await createSyncVaultRecord(PASSWORD);
  for (const change of [{ memory: 4 * 1024 * 1024 }, { passes: 1000 }, { memory: 0 }, { passes: '3' }, { memory: undefined }]) {
    await assert.rejects(openSyncVaultRecordKeyBytes(PASSWORD, { ...record, ...change }), /Unsupported sync vault record/);
  }
  const { record: before } = await createSyncVaultRecord(PASSWORD, { iterations: 1000 });
  for (const iterations of [0, 1e9, null]) await assert.rejects(openSyncVaultRecordKeyBytes(PASSWORD, { ...before, iterations }), /Unsupported sync vault record/);
});

test('the worker is asked, ends with its answer, and the page does it itself when the worker cannot', async () => {
  const salt = new Uint8Array(16).fill(7);
  const cost = { kdf: 'ARGON2ID', memory: 64, passes: 1 };
  const seen = [];
  const worker = (answer) => () => {
    const made = { postMessage: (data) => { seen.push(data); setTimeout(() => answer(made, data)); }, terminate: () => seen.push('ended') };
    return made;
  };
  const check = async (key) => {
    const iv = new Uint8Array(12);
    const own = await crypto.subtle.importKey('raw', await argon2Key({ password: bytes(PASSWORD), salt, ...cost }), 'AES-GCM', false, ['encrypt']);
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, own, bytes('x')));
  };
  try {
    setPasswordWorkerMaker(worker(async (made, data) => made.onmessage({ data: { key: await argon2Key(data) } })));
    await check(await deriveVaultKey(PASSWORD, salt, cost));
    assert.equal(seen.length, 2);
    assert.equal(seen[1], 'ended');
    for (const broken of [worker((made) => made.onerror({})), worker((made) => made.onmessage({ data: { error: 'no memory' } })), () => { throw new Error('no worker here'); }]) {
      setPasswordWorkerMaker(broken);
      await check(await deriveVaultKey(PASSWORD, salt, cost));
    }
  } finally {
    setPasswordWorkerMaker(() => null);
  }
});

// One device and the cloud's row, for the record that is made again.
const createSetting = async (form) => {
  const values = new Map();
  const storage = {
    getItem: async (key) => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value); }, removeItem: async (key) => { values.delete(key); },
    setItemsAtomic: async (items) => { for (const { key, value } of items) values.set(key, value); }
  };
  const keys = { vault: getSyncVaultStorageKey(username), sensitive: `chatSensitiveConfig_v1_${username}` };
  let record;
  if (form === 'oldest') ({ record } = await createLegacySyncVaultRecord(PASSWORD));
  else if (form === 'before') {
    ({ record } = await createSyncVaultRecord(PASSWORD, { iterations: 1000 }));
    record.version = 2;
    delete record.id;
    delete record.keyId;
  } else {
    const first = await createSyncVaultRecord('an earlier password', { iterations: 1000 });
    ({ record } = await createRenewedVaultRecord({ record: first.record, keyBytes: first.keyBytes, password: PASSWORD, ...(form === 'yesterday' && { iterations: 1000 }) }));
  }
  values.set(keys.vault, JSON.stringify(record));
  await unlockSyncVault({ storage, username, password: PASSWORD });
  const apiKeys = { apiKeys: { gemini: 'k-1' }, keyStamps: { gemini: 5 } };
  values.set(keys.sensitive, JSON.stringify(apiKeys));
  const row = { vault_record: JSON.parse(values.get(keys.vault)), sensitive_config: await encryptSyncVaultPayload(apiKeys, getUnlockedSyncVaultKey(username), { keyId: record.keyId }) };
  const calls = [];
  const cloud = {
    storage, username, keys, metaKey: 'meta', readStoredMeta: async () => JSON.parse(values.get('meta') || '{}'), exclusive: (work) => work(), fetchRemote: async () => structuredClone(row),
    supabase: { rpc: async (_name, args) => { calls.push(args); row.vault_record = args.p_vault; row.sensitive_config = args.p_sensitive; return { data: { updated_at: 'now', vault_record_updated_at: 'now', sensitive_config_updated_at: 'now' }, error: null }; } }
  };
  const strengthen = (password = PASSWORD) => renewSyncVault(cloud, { password, fromSlots: [{ id: 'a passkey' }], sameKey: true });
  return { values, storage, keys, row, calls, cloud, strengthen, apiKeys };
};

for (const form of ['oldest', 'before', 'yesterday']) {
  test(`a record of ${form} is made again with the same data key, and another device stays open`, async () => {
    const { values, storage, keys, row, calls, strengthen, apiKeys } = await createSetting(form);
    const old = structuredClone(row.vault_record);
    const keyBytes = await openSyncVaultRecordKeyBytes(PASSWORD, old);
    const previous = getPreviousSyncVaultKeys(username).length;
    assert.ok(await strengthen());
    assert.equal(row.vault_record.kdf, 'ARGON2ID');
    assert.equal(needsStrongerVaultRecord(row.vault_record), false);
    assert.notEqual(row.vault_record.id, old.id);
    if (old.id) assert.deepEqual([row.vault_record.after, row.vault_record.keyId, row.vault_record.previous], [old.id, old.keyId, old.previous]);
    assert.deepEqual(await openSyncVaultRecordKeyBytes(PASSWORD, row.vault_record), keyBytes);
    assert.deepEqual(calls[0].p_slots, calls[0].p_from_slots);
    assert.equal(row.sensitive_config.vault, row.vault_record.keyId);
    assert.deepEqual(JSON.parse(values.get(keys.sensitive)), apiKeys);

    // Another device: it is open with the old record, and the new one comes in.
    lockSyncVault(username);
    values.set(keys.vault, JSON.stringify(old));
    await unlockSyncVault({ storage, username, password: PASSWORD });
    values.set(keys.vault, JSON.stringify(row.vault_record));
    assert.equal(await followSyncVaultRecord({ storage, username }), true);
    assert.ok(isSyncVaultUnlocked(username));
    assert.equal(getUnlockedSyncVaultKeyId(username), row.vault_record.keyId);
    assert.equal(getPreviousSyncVaultKeys(username).length, previous);
    assert.deepEqual(await decryptSyncVaultPayload(row.sensitive_config, getUnlockedSyncVaultKey(username)), apiKeys);
    lockSyncVault(username);
  });
}

test('a record of today is left alone', async () => {
  const { calls, strengthen } = await createSetting('today');
  assert.equal(await strengthen(), null);
  assert.equal(calls.length, 0);
});

test('the password from before, typed on a device that is behind, does not come back that way', async () => {
  const { row, calls, strengthen } = await createSetting('before');
  // A page from before this work changed the password: another password around the same data key.
  const other = await createSyncVaultRecord('a newer password', { iterations: 1000 });
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrapping = await deriveVaultKey('a newer password', new Uint8Array(Buffer.from(other.record.salt, 'base64')), other.record);
  const wrapped = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrapping, await openSyncVaultRecordKeyBytes(PASSWORD, row.vault_record));
  row.vault_record = { ...row.vault_record, salt: other.record.salt, iterations: 1000, iv: Buffer.from(iv).toString('base64'), wrappedKey: Buffer.from(wrapped).toString('base64') };
  await assert.rejects(strengthen(), { code: 'vault-changed-elsewhere' });
  assert.equal(calls.length, 0);
  assert.ok(await openSyncVaultRecordKeyBytes('a newer password', row.vault_record));
});

test('behind an unlock it asks the sync once, with the list of passkeys as it is, and says nothing when it does not work', async () => {
  const asked = [];
  const getSync = () => ({ renewVault: async (request) => { asked.push(request); throw new Error('offline'); } });
  const { warn } = console;
  console.warn = () => {};
  try {
    const { record: old } = await createSyncVaultRecord(PASSWORD, { iterations: 1000 });
    await strengthenVault({ password: PASSWORD, record: old, loadSlots: async () => ({ raw: ['as it is'] }), getSync });
    assert.deepEqual(asked, [{ password: PASSWORD, fromSlots: ['as it is'], sameKey: true }]);
    const { record: today } = await createSyncVaultRecord(PASSWORD);
    await strengthenVault({ password: PASSWORD, record: today, loadSlots: async () => assert.fail('nothing to do'), getSync });
    assert.equal(asked.length, 1);
  } finally {
    console.warn = warn;
  }
});

test('a dearer cost later makes the records of today be made again', async () => {
  const { record } = await createSyncVaultRecord(PASSWORD);
  passwordCost.passes += 1;
  assert.equal(needsStrongerVaultRecord(record), true);
  passwordCost.passes -= 1;
  assert.equal(needsStrongerVaultRecord(record), false);
});
