import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import test from 'node:test';
import { SERVICES, getService, provideService, withdrawService } from '../src/app/runtime/services.js';

import {
  createAndUnlockSyncVault,
  createLegacySyncVaultRecord,
  createRenewedVaultRecord,
  createSyncVaultRecord,
  decryptSyncVaultPayload,
  encryptSyncVaultPayload,
  getSyncVaultStorageKey,
  getPreviousSyncVaultKeys,
  getUnlockedSyncVaultKeyId,
  getUnlockedSyncVaultKey,
  isSyncVaultUnlocked,
  lockSyncVault,
  migrateSyncVaultRecord,
  readSyncVaultRecord,
  forgetRememberedSyncVault,
  getRememberedSyncVaultStorageKey,
  removeSyncVault,
  restoreRememberedSyncVault,
  setSyncVaultRememberPolicy,
  syncVaultPolicy,
  followSyncVaultRecord,
  openRenewedSyncVault,
  tidySyncVaultLeftovers,
  openSyncVaultRecordKeyBytes,
  unlockSyncVault,
  unlockSyncVaultRecord,
  unlockSyncVaultWithKeyBytes,
  verifySyncVaultKeyBytes
} from '../src/app/sync/sync-vault.js';

// The password changed the way the settings do it (vault-renewal.js, without the cloud): a new record with a new data key takes the place of this one.
const changePassword = async ({ storage, username, currentPassword, nextPassword }) => {
  const record = await readSyncVaultRecord(storage, username);
  const made = await createRenewedVaultRecord({ record, keyBytes: await openSyncVaultRecordKeyBytes(currentPassword, record), password: nextPassword });
  await openRenewedSyncVault({ username, record: made.record, keyBytes: made.keyBytes });
  await storage.setItem(getSyncVaultStorageKey(username), JSON.stringify(made.record));
  return made.record;
};

function createStorage() {
  const values = new Map();
  return {
    values,
    getItem: async key => values.get(key) || null,
    setItem: async (key, value) => values.set(key, value),
    removeItem: async key => values.delete(key)
  };
}

test('sync vault stores only a salted encrypted verifier and rejects a wrong password', async () => {
  const password = 'correct horse battery staple';
  const { record } = await createSyncVaultRecord(password, { cryptoProvider: webcrypto });

  assert.equal(record.version, 3);
  assert.ok(record.id && record.keyId);
  assert.equal(record.algorithm, 'AES-GCM');
  assert.ok(record.wrappedKey, 'the data key is kept wrapped by the password, never in the clear');
  assert.equal(record.kdf, 'PBKDF2-SHA-256');
  assert.equal(record.iterations, syncVaultPolicy.iterations);
  assert.equal('password' in record, false);
  assert.equal(JSON.stringify(record).includes(password), false);
  assert.ok(await unlockSyncVaultRecord(password, record, { cryptoProvider: webcrypto }));
  await assert.rejects(
    () => unlockSyncVaultRecord('wrong password value', record, { cryptoProvider: webcrypto }),
    /Incorrect sync vault password/
  );
});

test('sync vault supports create lock unlock change migration and removal for every username type', async () => {
  const storage = createStorage();
  const localUsername = 'local-user';
  const cloudUsername = 'supabase:user-123';
  const firstPassword = 'first vault password';
  const nextPassword = 'second vault password';

  await createAndUnlockSyncVault({
    storage,
    username: localUsername,
    password: firstPassword,
    cryptoProvider: webcrypto
  });
  assert.equal(isSyncVaultUnlocked(localUsername), true);
  assert.ok(await readSyncVaultRecord(storage, localUsername));

  lockSyncVault(localUsername);
  assert.equal(isSyncVaultUnlocked(localUsername), false);
  await unlockSyncVault({ storage, username: localUsername, password: firstPassword, cryptoProvider: webcrypto });
  assert.equal(isSyncVaultUnlocked(localUsername), true);

  await changePassword({ storage, username: localUsername, currentPassword: firstPassword, nextPassword });
  lockSyncVault(localUsername);
  await assert.rejects(
    () => unlockSyncVault({ storage, username: localUsername, password: firstPassword, cryptoProvider: webcrypto }),
    /Incorrect sync vault password/
  );
  await unlockSyncVault({ storage, username: localUsername, password: nextPassword, cryptoProvider: webcrypto });

  assert.equal(await migrateSyncVaultRecord({ storage, fromUsername: localUsername, toUsername: cloudUsername }), true);
  assert.ok(storage.values.has(getSyncVaultStorageKey(cloudUsername)));
  assert.equal(isSyncVaultUnlocked(cloudUsername), true);

  await removeSyncVault({ storage, username: cloudUsername });
  assert.equal(await readSyncVaultRecord(storage, cloudUsername), null);
  assert.equal(isSyncVaultUnlocked(cloudUsername), false);
});

test('sync vault enforces a meaningful minimum password length', async () => {
  await assert.rejects(
    () => createSyncVaultRecord('short', { cryptoProvider: webcrypto }),
    new RegExp(`at least ${syncVaultPolicy.minimumPasswordLength}`)
  );
});

test('sync vault encrypts and decrypts private cloud payloads without exposing plaintext', async () => {
  const { key } = await createSyncVaultRecord('payload encryption password', { cryptoProvider: webcrypto });
  const payload = { apiKeys: { gemini: 'secret-api-key' } };
  const encrypted = await encryptSyncVaultPayload(payload, key, { cryptoProvider: webcrypto });

  assert.equal(encrypted.algorithm, 'AES-GCM');
  assert.equal(JSON.stringify(encrypted).includes('secret-api-key'), false);
  assert.deepEqual(
    await decryptSyncVaultPayload(encrypted, key, { cryptoProvider: webcrypto }),
    payload
  );
});

test('a renewed vault has another data key: the old password with the old record opens nothing that is sealed after it, and what was sealed before still opens for who has the new one', async () => {
  const storage = createStorage();
  const username = 'supabase:renewed-user';
  const old = await createAndUnlockSyncVault({ storage, username, password: 'old encryption password', cryptoProvider: webcrypto });
  const before = await encryptSyncVaultPayload({ apiKeys: { tavily: 'from-before' } }, getUnlockedSyncVaultKey(username));
  const record = await changePassword({ storage, username, currentPassword: 'old encryption password', nextPassword: 'new encryption password' });
  assert.notEqual(record.id, old.id);
  assert.notEqual(record.keyId, old.keyId);
  assert.equal(getUnlockedSyncVaultKeyId(username), record.keyId);
  const after = await encryptSyncVaultPayload({ apiKeys: { tavily: 'from-after' } }, getUnlockedSyncVaultKey(username), { keyId: record.keyId });
  assert.equal(after.vault, record.keyId);

  await assert.rejects(decryptSyncVaultPayload(after, await unlockSyncVaultRecord('old encryption password', old)), 'the old password and the old record');
  await assert.rejects(unlockSyncVaultRecord('old encryption password', record), /Incorrect sync vault password/);
  assert.deepEqual(await decryptSyncVaultPayload(after, await unlockSyncVaultRecord('new encryption password', record)), { apiKeys: { tavily: 'from-after' } });
  assert.equal(getPreviousSyncVaultKeys(username).length, 1);
  assert.deepEqual(await decryptSyncVaultPayload(before, getPreviousSyncVaultKeys(username)[0]), { apiKeys: { tavily: 'from-before' } });
});

test('the earlier data keys go along, the latest first and no more than twenty', async () => {
  let keyBytes = webcrypto.getRandomValues(new Uint8Array(32));
  let record = { version: 2 };
  const all = [];
  for (let index = 0; index < 23; index += 1) {
    all.unshift(keyBytes);
    const made = await createRenewedVaultRecord({ record, keyBytes, password: 'a changing password', iterations: 1 });
    ({ record, keyBytes } = made);
  }
  assert.equal(record.previous.length, 20);
  const username = 'supabase:many-changes';
  await openRenewedSyncVault({ username, record, keyBytes });
  const keys = getPreviousSyncVaultKeys(username);
  for (let index = 0; index < 20; index += 1) {
    const sealed = await encryptSyncVaultPayload({ index }, await webcrypto.subtle.importKey('raw', all[index], 'AES-GCM', false, ['encrypt']));
    assert.deepEqual(await decryptSyncVaultPayload(sealed, keys[index]), { index });
  }
  lockSyncVault(username);
});

test('a device whose record was replaced lets go of the key it held, and of the unlock it remembered', async () => {
  const phone = createStorage();
  const username = 'supabase:left-behind';
  const old = await createAndUnlockSyncVault({ storage: phone, username, password: 'old encryption password' });
  assert.equal(await followSyncVaultRecord({ storage: phone, username }), true, 'the record is the same: it stays open');
  const made = await createRenewedVaultRecord({ record: old, keyBytes: await openSyncVaultRecordKeyBytes('old encryption password', old), password: 'new encryption password' });
  phone.values.set(getSyncVaultStorageKey(username), JSON.stringify(made.record)); // it came from the cloud
  assert.equal(await followSyncVaultRecord({ storage: phone, username }), false);
  assert.equal(isSyncVaultUnlocked(username), false);
  assert.equal(phone.values.has(getRememberedSyncVaultStorageKey(username)), false);
  assert.equal(await restoreRememberedSyncVault({ storage: phone, username }), false);
  await unlockSyncVault({ storage: phone, username, password: 'new encryption password' });
  assert.equal(getUnlockedSyncVaultKeyId(username), made.record.keyId);
  lockSyncVault(username);
});

test('a vault of version 1 is turned into version 2 when it is opened with its password: the same data key, the old record kept, what was encrypted before still opens', async () => {
  const storage = createStorage();
  const username = 'supabase:legacy-user';
  const password = 'legacy vault password';
  const { record: legacy, key: legacyKey } = await createLegacySyncVaultRecord(password, { cryptoProvider: webcrypto });
  const encrypted = await encryptSyncVaultPayload({ apiKeys: { gemini: 'from-the-old-days' } }, legacyKey, { cryptoProvider: webcrypto });
  await storage.setItem(getSyncVaultStorageKey(username), JSON.stringify(legacy));

  await assert.rejects(() => unlockSyncVault({ storage, username, password: 'not the password', cryptoProvider: webcrypto }), /Incorrect sync vault password/);
  assert.equal((await readSyncVaultRecord(storage, username)).version, 1, 'a wrong password changes nothing');

  await unlockSyncVault({ storage, username, password, cryptoProvider: webcrypto });
  const upgraded = await readSyncVaultRecord(storage, username);
  assert.equal(upgraded.version, 2);
  assert.notEqual(upgraded.salt, legacy.salt);
  assert.deepEqual(JSON.parse(storage.values.get(`chatSyncVaultV1Backup_v1_${username}`)), legacy);
  assert.deepEqual(await decryptSyncVaultPayload(encrypted, getUnlockedSyncVaultKey(username), { cryptoProvider: webcrypto }), { apiKeys: { gemini: 'from-the-old-days' } });

  // The same password opens either record, and a backup file made with the old record still opens with the key of the new one.
  assert.deepEqual(await decryptSyncVaultPayload(encrypted, await unlockSyncVaultRecord(password, upgraded, { cryptoProvider: webcrypto }), { cryptoProvider: webcrypto }), { apiKeys: { gemini: 'from-the-old-days' } });
  assert.deepEqual(await decryptSyncVaultPayload(encrypted, await unlockSyncVaultRecord(password, legacy, { cryptoProvider: webcrypto }), { cryptoProvider: webcrypto }), { apiKeys: { gemini: 'from-the-old-days' } });
  await removeSyncVault({ storage, username });
  assert.equal(storage.values.has(`chatSyncVaultV1Backup_v1_${username}`), false, 'clearing the vault clears the kept record too');
});

test('the record of version 1 kept beside the present one, and what an earlier way of changing the password left, go once the cloud has the present form', async () => {
  const storage = createStorage();
  const username = 'supabase:tidy';
  storage.values.set(`chatSyncVaultV1Backup_v1_${username}`, '{}');
  storage.values.set(`chatSyncVaultRotationPending_v1_${username}`, '{}');
  storage.values.set(getSyncVaultStorageKey(username), '{}');
  await tidySyncVaultLeftovers({ storage, username });
  assert.deepEqual([...storage.values.keys()], [getSyncVaultStorageKey(username)]);
});

test('the data key itself (what a passkey keeps) opens the vault only when it is the key of the record', async () => {
  const storage = createStorage();
  const username = 'supabase:key-user';
  await createAndUnlockSyncVault({ storage, username, password: 'the first password', cryptoProvider: webcrypto });
  const record = await readSyncVaultRecord(storage, username);
  const encrypted = await encryptSyncVaultPayload({ apiKeys: { b: 'secret' } }, getUnlockedSyncVaultKey(username), { cryptoProvider: webcrypto });
  const keyBytes = await openSyncVaultRecordKeyBytes('the first password', record, { cryptoProvider: webcrypto });
  assert.equal(keyBytes.length, 32);
  assert.equal(await verifySyncVaultKeyBytes(record, keyBytes, { cryptoProvider: webcrypto }), true);
  assert.equal(await verifySyncVaultKeyBytes(record, new Uint8Array(32), { cryptoProvider: webcrypto }), false);

  lockSyncVault(username);
  await assert.rejects(() => unlockSyncVaultWithKeyBytes({ storage, username, keyBytes: new Uint8Array(32), cryptoProvider: webcrypto }), { code: 'vault-key-mismatch' });
  assert.equal(isSyncVaultUnlocked(username), false);
  await unlockSyncVaultWithKeyBytes({ storage, username, keyBytes, cryptoProvider: webcrypto });
  assert.deepEqual(await decryptSyncVaultPayload(encrypted, getUnlockedSyncVaultKey(username), { cryptoProvider: webcrypto }), { apiKeys: { b: 'secret' } });
  lockSyncVault(username);
});

test('sync vault creation and removal mark cloud sync before and after storage mutation', async () => {
  const previousSync = getService(SERVICES.workspaceSync);
  const order = [];
  const storage = {
    getItem: async () => null,
    setItem: async () => {
      order.push('write');
    },
    removeItem: async () => {
      order.push('remove');
    }
  };
  const sync = provideService(SERVICES.workspaceSync, {
    queueLocalChange: async kind => {
      order.push(`mark:${kind}`);
    }
  });

  try {
    await createAndUnlockSyncVault({
      storage,
      username: 'supabase:ordered-vault',
      password: 'ordered vault password',
      cryptoProvider: webcrypto
    });
    assert.deepEqual(order, ['mark:vault', 'write', 'mark:vault', 'write'], 'the last write is the unlock this device remembers');

    order.length = 0;
    await removeSyncVault({ storage, username: 'supabase:ordered-vault' });
    assert.deepEqual(order, ['mark:vault', 'remove', 'remove', 'remove', 'remove', 'mark:vault'], 'the record, the rotation, the backup and the remembered unlock');
  } finally {
    if (previousSync) provideService(SERVICES.workspaceSync, previousSync);
    else withdrawService(SERVICES.workspaceSync, sync);
  }
});

// The unlock this device remembers (until lock, sign-out or removal), so a new visit does not ask for the sync password again.
const REMEMBER_USER = 'supabase:remembered';
test('an unlock is remembered on this device and opens the vault again in a new visit, until it is locked', async () => {
  const storage = createStorage();
  await createAndUnlockSyncVault({ storage, username: REMEMBER_USER, password: 'a remembered password', cryptoProvider: webcrypto });
  assert.ok(storage.values.get(getRememberedSyncVaultStorageKey(REMEMBER_USER)), 'the data key is kept (the storage seals it)');

  lockSyncVault(REMEMBER_USER); // a reload: the memory is gone, what the device keeps is not
  assert.equal(isSyncVaultUnlocked(REMEMBER_USER), false);
  assert.equal(await restoreRememberedSyncVault({ storage, username: REMEMBER_USER, cryptoProvider: webcrypto }), true);
  assert.equal(isSyncVaultUnlocked(REMEMBER_USER), true);
  const payload = await encryptSyncVaultPayload({ apiKeys: { gemini: 'k' } }, getUnlockedSyncVaultKey(REMEMBER_USER));
  assert.deepEqual(await decryptSyncVaultPayload(payload, getUnlockedSyncVaultKey(REMEMBER_USER)), { apiKeys: { gemini: 'k' } });

  lockSyncVault(REMEMBER_USER, { storage });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(storage.values.has(getRememberedSyncVaultStorageKey(REMEMBER_USER)), false, 'locking forgets it');
  assert.equal(await restoreRememberedSyncVault({ storage, username: REMEMBER_USER, cryptoProvider: webcrypto }), false);
  await removeSyncVault({ storage, username: REMEMBER_USER });
});

test('every way of opening the vault remembers the unlock: the password, the data key of a passkey', async () => {
  const storage = createStorage();
  const keyOf = () => storage.values.get(getRememberedSyncVaultStorageKey(REMEMBER_USER));
  await createAndUnlockSyncVault({ storage, username: REMEMBER_USER, password: 'first password 123', cryptoProvider: webcrypto });
  const first = keyOf();
  await forgetRememberedSyncVault({ storage, username: REMEMBER_USER });
  lockSyncVault(REMEMBER_USER);

  await unlockSyncVault({ storage, username: REMEMBER_USER, password: 'first password 123', cryptoProvider: webcrypto });
  assert.equal(keyOf(), first, 'the same data key');
  await forgetRememberedSyncVault({ storage, username: REMEMBER_USER });
  await unlockSyncVaultWithKeyBytes({ storage, username: REMEMBER_USER, keyBytes: await openSyncVaultRecordKeyBytes('first password 123', await readSyncVaultRecord(storage, REMEMBER_USER)), cryptoProvider: webcrypto });
  assert.equal(keyOf(), first);
  await removeSyncVault({ storage, username: REMEMBER_USER });
  assert.equal(keyOf(), undefined, 'removing the vault forgets it');
});

test('a remembered key that is not the key of the vault kept here is dropped and opens nothing', async () => {
  const storage = createStorage();
  await createAndUnlockSyncVault({ storage, username: REMEMBER_USER, password: 'a remembered password', cryptoProvider: webcrypto });
  lockSyncVault(REMEMBER_USER);
  storage.values.set(getRememberedSyncVaultStorageKey(REMEMBER_USER), JSON.stringify({ k: Buffer.from(webcrypto.getRandomValues(new Uint8Array(32))).toString('base64'), exp: null }));
  assert.equal(await restoreRememberedSyncVault({ storage, username: REMEMBER_USER, cryptoProvider: webcrypto }), false);
  assert.equal(isSyncVaultUnlocked(REMEMBER_USER), false);
  assert.equal(storage.values.has(getRememberedSyncVaultStorageKey(REMEMBER_USER)), false, 'dropped');
  await removeSyncVault({ storage, username: REMEMBER_USER });
});

test('nothing is remembered where the storage cannot seal it, or where the protection with a passkey says no', async () => {
  const unsealable = { ...createStorage(), setItem: async (key) => { if (key.startsWith('chatSyncVaultRemembered_')) throw new Error('This browser cannot keep a key of its own.'); } };
  await createAndUnlockSyncVault({ storage: unsealable, username: REMEMBER_USER, password: 'a remembered password', cryptoProvider: webcrypto });
  assert.equal(isSyncVaultUnlocked(REMEMBER_USER), true, 'the vault is open for this visit all the same');
  lockSyncVault(REMEMBER_USER);

  const storage = createStorage();
  setSyncVaultRememberPolicy(() => false);
  try {
    await createAndUnlockSyncVault({ storage, username: REMEMBER_USER, password: 'a remembered password', cryptoProvider: webcrypto });
    assert.equal(storage.values.has(getRememberedSyncVaultStorageKey(REMEMBER_USER)), false);
    lockSyncVault(REMEMBER_USER);
    assert.equal(await restoreRememberedSyncVault({ storage, username: REMEMBER_USER, cryptoProvider: webcrypto }), false);
  } finally {
    setSyncVaultRememberPolicy(null);
    lockSyncVault(REMEMBER_USER);
  }
});
