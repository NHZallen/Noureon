import { SERVICES, getService } from '../runtime/services.js';
import { readProtection, writeProtection } from '../runtime/security/local-key-rules.js';
import { KDF_PBKDF2, deriveLegacyKeyBytes, deriveVaultKey, hasOldPasswordKdf, newPasswordKdf } from './vault-password-key.js';
const VAULT_VERSION = 1; // the version of the encrypted API keys (the payload), which did not change
const LEGACY_RECORD_VERSION = 1;
const RECORD_VERSION = 2;
// Version 3 adds what a renewed data key needs (NOU-285): `id` (of this record), `keyId` (of its data key) and `previous` (the data keys before this one, sealed with it). Pages from before it do not open it.
const RENEWABLE_RECORD_VERSION = 3;
const RECORD_VERSIONS = [LEGACY_RECORD_VERSION, RECORD_VERSION, RENEWABLE_RECORD_VERSION];
// How many earlier data keys go along: a device that was closed for that many changes of the password still reads what it sealed for itself.
const PREVIOUS_KEYS_KEPT = 20;
const VAULT_ITERATIONS = 310000; // of the records from before Argon2id (vault-password-key.js)
const VAULT_MIN_PASSWORD_LENGTH = 10;
const VAULT_CHECK_TEXT = 'ASTRACHAT_SYNC_VAULT_V1';
// username -> { key, keyId, previous: [{ keyId, key }] } of the vault that is open.
const unlockedVaults = new Map();

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function markVaultCloudSyncPending() {
  try {
    return await getService(SERVICES.workspaceSync)?.queueLocalChange?.('vault');
  } catch {
    return false;
  }
}

function bytesToBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

// The pages show these errors in the person's language by their `code`; the English message is for logs and tests.
const withCode = (error, code) => Object.assign(error, { code });

function requireVaultPassword(password) {
  if (typeof password !== 'string' || password.length < VAULT_MIN_PASSWORD_LENGTH) {
    throw withCode(new TypeError(`Sync vault password must contain at least ${VAULT_MIN_PASSWORD_LENGTH} characters.`), 'vault-password-too-short');
  }
}

// Remembering the unlock on this device. After the sync password (or a passkey) has opened the vault, the data key is kept on this device so that a reload or a
// new visit does not ask again, until the person locks the vault, signs out or removes the vault. It is kept sealed by the storage (security/local-key-seal.js:
// the key of the device, which no script can read): where the browser cannot seal, nothing is kept and the person unlocks as before. The protection with a passkey
// switches this off (setSyncVaultRememberPolicy): then the unlock is asked again after the days the person chose.
export const getRememberedSyncVaultStorageKey = (username) => (username ? `chatSyncVaultRemembered_v1_${username}` : null);
// By default the person's choice of the protection with a passkey decides (kept on this device, security/local-key-rules.js): none: until lock or sign-out; with it:
// the days chosen, or never (0).
const protectionPolicy = (username) => {
  const protection = readProtection(username);
  return !protection ? true : protection.days > 0 ? { days: protection.days } : false;
};
let rememberPolicy = protectionPolicy;
/**
 * `policy(username)`: whether an unlock of this person may be remembered: true (until lock or sign-out), false (never: the unlock is asked at every visit), or
 * { days } (for that many days). It is `true` unless the person has chosen the protection with a passkey.
 */
export function setSyncVaultRememberPolicy(policy) {
  rememberPolicy = typeof policy === 'function' ? policy : protectionPolicy;
}

// What is kept: the data key and, with a number of days, when it stops being used.
const expiryOf = (policy, now = Date.now()) => (policy && typeof policy === 'object' && policy.days > 0 ? now + policy.days * 24 * 60 * 60 * 1000 : null);

async function rememberUnlock(storage, username, keyBytes) {
  const storageKey = getRememberedSyncVaultStorageKey(username);
  if (!storageKey || !keyBytes || !storage?.setItem) return;
  try {
    const policy = await rememberPolicy(username);
    if (!policy) {
      await forgetRememberedSyncVault({ storage, username });
      return;
    }
    await storage.setItem(storageKey, JSON.stringify({ k: bytesToBase64(keyBytes), exp: expiryOf(policy) }));
  } catch {
    // The browser cannot seal it (a private window): the person unlocks as before.
  }
}

function parseRemembered(text) {
  try {
    const parsed = JSON.parse(text || 'null');
    return parsed && typeof parsed.k === 'string' ? { k: parsed.k, exp: Number(parsed.exp) || null } : null;
  } catch {
    return null;
  }
}

/** When the unlock kept on this device ends (a time), or null when it is kept until lock or sign-out, or when none is kept. */
export async function rememberedSyncVaultExpiry({ storage, username } = {}) {
  const saved = parseRemembered(await storage?.getItem?.(getRememberedSyncVaultStorageKey(username)));
  return saved?.exp || null;
}

/** The protection was turned on or off, or the days changed: what is kept gets the new end (or is forgotten when the unlock is not to be kept). */
export async function applyRememberPolicyToKeptUnlock({ storage, username } = {}) {
  const storageKey = getRememberedSyncVaultStorageKey(username);
  if (!storageKey) return;
  const saved = parseRemembered(await storage.getItem(storageKey));
  if (!saved) return;
  const policy = await rememberPolicy(username);
  if (!policy) await forgetRememberedSyncVault({ storage, username });
  else await storage.setItem(storageKey, JSON.stringify({ k: saved.k, exp: expiryOf(policy) }));
}

/** Forgets the unlock kept on this device (locking, signing out, removing the vault). */
export async function forgetRememberedSyncVault({ storage, username } = {}) {
  const storageKey = getRememberedSyncVaultStorageKey(username);
  if (!storageKey || !storage?.removeItem) return;
  try {
    await storage.removeItem(storageKey);
  } catch {
    // Nothing more can be done here.
  }
}

/** Opens the vault again from the unlock kept on this device. True when it is open now. A key that is not the key of the record kept here is dropped. */
export async function restoreRememberedSyncVault({ storage, username, cryptoProvider = globalThis.crypto } = {}) {
  if (unlockedVaults.has(username)) return true;
  const storageKey = getRememberedSyncVaultStorageKey(username);
  if (!storageKey || !storage?.getItem) return false;
  try {
    const saved = parseRemembered(await storage.getItem(storageKey));
    if (!saved || !await rememberPolicy(username)) return false;
    if (saved.exp && Date.now() > saved.exp) {
      // The days the person chose are over: the unlock is asked for again.
      await forgetRememberedSyncVault({ storage, username });
      return false;
    }
    const record = await readSyncVaultRecord(storage, username);
    const keyBytes = base64ToBytes(saved.k);
    if (!record || !await verifySyncVaultKeyBytes(record, keyBytes, { cryptoProvider })) {
      await forgetRememberedSyncVault({ storage, username });
      return false;
    }
    await holdOpen(username, record, keyBytes, cryptoProvider);
    return true;
  } catch {
    return false;
  }
}

export function getSyncVaultStorageKey(username) {
  return username ? `chatSyncVault_v1_${username}` : null;
}

export function getSyncVaultRotationStorageKey(username) {
  return username ? `chatSyncVaultRotationPending_v1_${username}` : null;
}

// The record of version 1 kept here when it is turned into version 2 (docs/superpowers/specs/2026-11-12-vault-recovery-design.md, §16.3).
const getSyncVaultBackupStorageKey = (username) => (username ? `chatSyncVaultV1Backup_v1_${username}` : null);

// ----- The key of the vault (docs/superpowers/specs/2026-11-12-vault-recovery-design.md, §16.2)
// There is one random data key. It encrypts the API keys; the sync password only wraps it (and so does each passkey). A changed password, and a passkey that is taken away, make a new data key and encrypt
// the API keys again (vault-renewal.js), so whoever had the old one can open nothing that comes after. Version 1 used the key made from the password as the data key: that key is taken as the data key of
// version 2 when a record of version 1 is opened, so what was encrypted before stays readable.

const importDataKey = (keyBytes, cryptoProvider) => cryptoProvider.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);

const checkIvOf = (record) => (record.version === LEGACY_RECORD_VERSION ? record.iv : record.checkIv);

/** Whether these key bytes are the data key of this record (its check text opens with them). */
export async function verifySyncVaultKeyBytes(record, keyBytes, { cryptoProvider = globalThis.crypto } = {}) {
  try {
    return await opensRecord(record, await importDataKey(keyBytes, cryptoProvider), cryptoProvider);
  } catch {
    return false;
  }
}

async function opensRecord(record, key, cryptoProvider) {
  try {
    const plaintext = await cryptoProvider.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(checkIvOf(record)) }, key, base64ToBytes(record.check));
    return decoder.decode(plaintext) === VAULT_CHECK_TEXT;
  } catch {
    return false;
  }
}

const newId = (cryptoProvider) => bytesToBase64(cryptoProvider.getRandomValues(new Uint8Array(12))).replace(/\+/g, '-').replace(/\//g, '_');

// `iterations`: a record of PBKDF2, as they were made before Argon2id (version 1 turned into 2, and the tests). `keyId`: the name of the data key, when it has one already.
async function buildRecord(password, keyBytes, { cryptoProvider, iterations = 0, renewable = false, keyId = '' }) {
  requireVaultPassword(password);
  const kdf = iterations ? { kdf: KDF_PBKDF2, iterations } : newPasswordKdf();
  const salt = cryptoProvider.getRandomValues(new Uint8Array(16));
  const iv = cryptoProvider.getRandomValues(new Uint8Array(12));
  const checkIv = cryptoProvider.getRandomValues(new Uint8Array(12));
  const wrappingKey = await deriveVaultKey(password, salt, kdf, cryptoProvider);
  const key = await importDataKey(keyBytes, cryptoProvider);
  const wrapped = await cryptoProvider.subtle.encrypt({ name: 'AES-GCM', iv }, wrappingKey, keyBytes);
  const check = await cryptoProvider.subtle.encrypt({ name: 'AES-GCM', iv: checkIv }, key, encoder.encode(VAULT_CHECK_TEXT));
  return {
    record: {
      version: renewable ? RENEWABLE_RECORD_VERSION : RECORD_VERSION,
      ...(renewable && { id: newId(cryptoProvider), keyId: keyId || newId(cryptoProvider) }),
      algorithm: 'AES-GCM',
      ...kdf,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      wrappedKey: bytesToBase64(new Uint8Array(wrapped)),
      checkIv: bytesToBase64(checkIv),
      check: bytesToBase64(new Uint8Array(check)),
      createdAt: new Date().toISOString()
    },
    key,
    keyBytes
  };
}

/** A new record with a new random data key: { record, key, keyBytes }. */
export async function createSyncVaultRecord(password, { cryptoProvider = globalThis.crypto, iterations } = {}) {
  return buildRecord(password, cryptoProvider.getRandomValues(new Uint8Array(32)), { cryptoProvider, iterations, renewable: true });
}

/** The record that takes the place of `record` (open with `keyBytes`): a new data key under `password`, and the earlier ones sealed with it. { record, key, keyBytes }. */
export async function createRenewedVaultRecord({ record, keyBytes, password, cryptoProvider = globalThis.crypto, iterations }) {
  const made = await createSyncVaultRecord(password, { cryptoProvider, iterations });
  const earlier = [{ keyId: record.keyId || '', keyBytes }, ...await openPreviousKeys(record, await importDataKey(keyBytes, cryptoProvider), cryptoProvider)].slice(0, PREVIOUS_KEYS_KEPT);
  const previous = [];
  for (const { keyId, keyBytes: bytes } of earlier) {
    const iv = cryptoProvider.getRandomValues(new Uint8Array(12));
    previous.push({ keyId, iv: bytesToBase64(iv), key: bytesToBase64(new Uint8Array(await cryptoProvider.subtle.encrypt({ name: 'AES-GCM', iv }, made.key, bytes))) });
  }
  return { ...made, record: { ...made.record, previous } };
}

/** The record that takes the place of `record` with the same data key and the same password: only the way the password locks the key is a new one. { record, key, keyBytes }. */
export async function createStrongerVaultRecord({ record, keyBytes, password, cryptoProvider = globalThis.crypto }) {
  const made = await buildRecord(password, keyBytes, { cryptoProvider, renewable: true, keyId: record.keyId });
  return { ...made, record: { ...made.record, previous: Array.isArray(record.previous) ? record.previous : [] } };
}

/** Whether the record kept on this device should be made again (createStrongerVaultRecord) now that the person has typed the password. */
export const needsStrongerVaultRecord = hasOldPasswordKdf;

// The data keys before this one: [{ keyId, keyBytes }], the latest first. One that does not open is left out.
async function openPreviousKeys(record, key, cryptoProvider) {
  const found = [];
  for (const entry of Array.isArray(record?.previous) ? record.previous : []) {
    try {
      found.push({ keyId: String(entry.keyId || ''), keyBytes: new Uint8Array(await cryptoProvider.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(entry.iv) }, key, base64ToBytes(entry.key))) });
    } catch {
      // Not sealed with this key: of no use.
    }
  }
  return found;
}

// The vault is open from now on, with this data key of this record.
async function holdOpen(username, record, keyBytes, cryptoProvider) {
  const key = await importDataKey(keyBytes, cryptoProvider);
  await holdOpenWith(username, record, key, cryptoProvider);
  return key;
}

async function holdOpenWith(username, record, key, cryptoProvider) {
  const previous = [];
  for (const entry of await openPreviousKeys(record, key, cryptoProvider)) previous.push({ keyId: entry.keyId, key: await importDataKey(entry.keyBytes, cryptoProvider) });
  unlockedVaults.set(username, { key, keyId: record.keyId || '', previous });
}

/** A record of version 1 (what the app made before 2026-11-12), kept for tests of the move to version 2. */
export async function createLegacySyncVaultRecord(password, { cryptoProvider = globalThis.crypto, iterations = VAULT_ITERATIONS } = {}) {
  requireVaultPassword(password);
  const salt = cryptoProvider.getRandomValues(new Uint8Array(16));
  const iv = cryptoProvider.getRandomValues(new Uint8Array(12));
  const key = await deriveVaultKey(password, salt, { iterations }, cryptoProvider);
  const check = await cryptoProvider.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(VAULT_CHECK_TEXT));
  return {
    record: {
      version: LEGACY_RECORD_VERSION,
      algorithm: 'AES-GCM',
      kdf: 'PBKDF2-SHA-256',
      iterations,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      check: bytesToBase64(new Uint8Array(check)),
      createdAt: new Date().toISOString()
    },
    key
  };
}

/** The bytes of the data key of a record, opened with the sync password (a record of any version). A wrong password throws `vault-password-incorrect`. */
export async function openSyncVaultRecordKeyBytes(password, record, { cryptoProvider = globalThis.crypto } = {}) {
  requireVaultPassword(password);
  if (!record || record.algorithm !== 'AES-GCM' || !RECORD_VERSIONS.includes(record.version)) {
    throw new TypeError('Unsupported sync vault record.');
  }
  const salt = base64ToBytes(record.salt);
  const incorrect = () => withCode(new Error('Incorrect sync vault password.'), 'vault-password-incorrect');
  if (record.version === LEGACY_RECORD_VERSION) {
    const keyBytes = await deriveLegacyKeyBytes(password, salt, record, cryptoProvider);
    if (!await verifySyncVaultKeyBytes(record, keyBytes, { cryptoProvider })) throw incorrect();
    return keyBytes;
  }
  const wrappingKey = await deriveVaultKey(password, salt, record, cryptoProvider);
  try {
    return new Uint8Array(await cryptoProvider.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(record.iv) }, wrappingKey, base64ToBytes(record.wrappedKey)));
  } catch {
    throw incorrect();
  }
}

/** The data key of a record as a key to use (the API keys are encrypted with it). */
export async function unlockSyncVaultRecord(password, record, { cryptoProvider = globalThis.crypto } = {}) {
  return importDataKey(await openSyncVaultRecordKeyBytes(password, record, { cryptoProvider }), cryptoProvider);
}

export async function readSyncVaultRecord(storage, username) {
  const storageKey = getSyncVaultStorageKey(username);
  if (!storageKey) return null;
  const saved = await storage.getItem(storageKey);
  if (!saved) return null;
  return JSON.parse(saved);
}

async function writeRecord(storage, username, record) {
  await markVaultCloudSyncPending();
  await storage.setItem(getSyncVaultStorageKey(username), JSON.stringify(record));
  await markVaultCloudSyncPending();
}

export async function createAndUnlockSyncVault({ storage, username, password, cryptoProvider } = {}) {
  if (!getSyncVaultStorageKey(username)) throw new TypeError('A user is required to create a sync vault.');
  const { record, keyBytes } = await createSyncVaultRecord(password, { cryptoProvider });
  await writeRecord(storage, username, record);
  await holdOpen(username, record, keyBytes, cryptoProvider || globalThis.crypto);
  await rememberUnlock(storage, username, keyBytes);
  return record;
}

// Opens the record kept here with the password and gives its data key; a record of version 1 is turned into version 2 on the way (the password is known
// now): a new salt, the same key wrapped again, and the record of version 1 kept beside it.
async function openAndUpgrade({ storage, username, password, cryptoProvider }) {
  const record = await readSyncVaultRecord(storage, username);
  if (!record) throw withCode(new Error('No sync vault password has been configured.'), 'vault-not-configured');
  const keyBytes = await openSyncVaultRecordKeyBytes(password, record, { cryptoProvider });
  if (record.version !== LEGACY_RECORD_VERSION) return keyBytes;
  const upgraded = await buildRecord(password, keyBytes, { cryptoProvider, iterations: VAULT_ITERATIONS });
  // (Kept until the cloud has the new form: tidySyncVaultLeftovers.)
  await storage.setItem(getSyncVaultBackupStorageKey(username), JSON.stringify(record));
  await writeRecord(storage, username, upgraded.record);
  return keyBytes;
}

/** Opens the vault with the sync password. */
export async function unlockSyncVault({ storage, username, password, cryptoProvider = globalThis.crypto } = {}) {
  const keyBytes = await openAndUpgrade({ storage, username, password, cryptoProvider });
  const key = await holdOpen(username, await readSyncVaultRecord(storage, username), keyBytes, cryptoProvider);
  await rememberUnlock(storage, username, keyBytes);
  return key;
}

/** Opens the vault with the data key itself (from a passkey): it has to be the key of the record kept here. */
export async function unlockSyncVaultWithKeyBytes({ storage, username, keyBytes, cryptoProvider = globalThis.crypto } = {}) {
  const record = await readSyncVaultRecord(storage, username);
  if (!record) throw withCode(new Error('No sync vault password has been configured.'), 'vault-not-configured');
  if (!await verifySyncVaultKeyBytes(record, keyBytes, { cryptoProvider })) throw withCode(new Error('This key does not open this vault.'), 'vault-key-mismatch');
  const key = await holdOpen(username, record, keyBytes, cryptoProvider);
  await rememberUnlock(storage, username, keyBytes);
  return key;
}

/** The record that took the place of the one kept here (it is in the cloud already): opened with its data key. Called before it is written, so what is sealed with the data key is sealed with the new one. */
export const openRenewedSyncVault = ({ username, record, keyBytes, cryptoProvider = globalThis.crypto }) => holdOpen(username, record, keyBytes, cryptoProvider);

/** Keeps the unlock of a renewed vault on this device, as any unlock. */
export const rememberRenewedSyncVault = ({ storage, username, keyBytes }) => rememberUnlock(storage, username, keyBytes);

/**
 * The record kept here may have been replaced since the vault was opened (another tab, another device). A data key that is not the record's is let go of; the unlock kept on this device opens it again when it
 * can. A record with the same data key (only the way the password locks it is a new one) leaves the vault open. True when the vault is open with the key of its record.
 */
export async function followSyncVaultRecord({ storage, username, cryptoProvider = globalThis.crypto } = {}) {
  const open = unlockedVaults.get(username);
  if (!open) return false;
  const record = await readSyncVaultRecord(storage, username);
  if (record && await opensRecord(record, open.key, cryptoProvider)) {
    if ((record.keyId || '') !== open.keyId) await holdOpenWith(username, record, open.key, cryptoProvider);
    return true;
  }
  unlockedVaults.delete(username);
  return Boolean(record) && restoreRememberedSyncVault({ storage, username, cryptoProvider });
}

/** The cloud has the record in its present form: the one of version 1 that was kept beside it, and what an earlier way of changing the password left, are not needed. */
export async function tidySyncVaultLeftovers({ storage, username } = {}) {
  for (const name of [getSyncVaultBackupStorageKey(username), getSyncVaultRotationStorageKey(username)]) {
    if (name && await storage.getItem(name) != null) await storage.removeItem(name);
  }
}

export async function removeSyncVault({ storage, username } = {}) {
  const storageKey = getSyncVaultStorageKey(username);
  if (!storageKey) return;
  await markVaultCloudSyncPending();
  await storage.removeItem(storageKey);
  await storage.removeItem(getSyncVaultRotationStorageKey(username));
  await storage.removeItem(getSyncVaultBackupStorageKey(username));
  await forgetRememberedSyncVault({ storage, username });
  try { writeProtection(username, null); } catch { /* no localStorage */ }
  await markVaultCloudSyncPending();
  unlockedVaults.delete(username);
}

export async function migrateSyncVaultRecord({ storage, fromUsername, toUsername } = {}) {
  if (!fromUsername || !toUsername || fromUsername === toUsername) return false;
  const sourceKey = getSyncVaultStorageKey(fromUsername);
  const targetKey = getSyncVaultStorageKey(toUsername);
  const saved = await storage.getItem(sourceKey);
  if (!saved) return false;
  await storage.setItem(targetKey, saved);
  const open = unlockedVaults.get(fromUsername);
  if (open) {
    unlockedVaults.set(toUsername, open);
    unlockedVaults.delete(fromUsername);
  }
  return true;
}

export function getUnlockedSyncVaultKey(username) {
  return unlockedVaults.get(username)?.key || null;
}

/** The name of the data key that is open ('' for one that has none: a record from before version 3). */
export const getUnlockedSyncVaultKeyId = (username) => unlockedVaults.get(username)?.keyId || '';

/** The data keys before the one that is open, the latest first: what was sealed with one of them (a backup, the keys of a device that was closed when the password changed) still opens. */
export const getPreviousSyncVaultKeys = (username) => (unlockedVaults.get(username)?.previous || []).map((entry) => entry.key);

/** `keyId`: the name of the data key, kept beside what is sealed, so that a copy sealed with an older key is told apart from the one that belongs to the record. */
export async function encryptSyncVaultPayload(payload, key, {
  cryptoProvider = globalThis.crypto,
  keyId = ''
} = {}) {
  if (!key) throw new TypeError('An unlocked sync vault key is required.');
  const iv = cryptoProvider.getRandomValues(new Uint8Array(12));
  const plaintext = encoder.encode(JSON.stringify(payload));
  const ciphertext = await cryptoProvider.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    version: VAULT_VERSION,
    algorithm: 'AES-GCM',
    ...(keyId && { vault: keyId }),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertext))
  };
}

export async function decryptSyncVaultPayload(encryptedPayload, key, {
  cryptoProvider = globalThis.crypto
} = {}) {
  if (!key) throw new TypeError('An unlocked sync vault key is required.');
  if (!encryptedPayload || encryptedPayload.version !== VAULT_VERSION || encryptedPayload.algorithm !== 'AES-GCM') {
    throw new TypeError('Unsupported encrypted sync payload.');
  }
  const plaintext = await cryptoProvider.subtle.decrypt(
    { name: 'AES-GCM', iv: base64ToBytes(encryptedPayload.iv) },
    key,
    base64ToBytes(encryptedPayload.ciphertext)
  );
  return JSON.parse(decoder.decode(plaintext));
}

export function isSyncVaultUnlocked(username) {
  return unlockedVaults.has(username);
}

/** Locks the vault. With `storage`, the unlock kept on this device is forgotten too (the person pressed lock, or signed out). */
export function lockSyncVault(username, { storage } = {}) {
  unlockedVaults.delete(username);
  if (storage) void forgetRememberedSyncVault({ storage, username });
}

export const syncVaultPolicy = Object.freeze({
  version: VAULT_VERSION,
  minimumPasswordLength: VAULT_MIN_PASSWORD_LENGTH
});
