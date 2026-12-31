// The recovery slots of the sync vault (docs/superpowers/specs/2026-11-12-vault-recovery-design.md, §4 and §16). A slot holds the data key of the vault
// (the one the API keys are encrypted with; the sync password only wraps it), sealed with a key that only the person's own passkey can give (the secret
// the passkey computes with the WebAuthn PRF extension, see passkey-prf.js). The slot is sealed and opened here, in the browser: what is stored in the
// cloud is the sealed text alone, so no database (the service included) can open it. Pure functions, no browser objects but `crypto` (given or global),
// so tests and the server may use them.
//
// The `box` of a slot (NOU-285) lets a new data key be put into it without asking for the passkey, which may be on another device: a pair of keys whose
// private half is sealed with the passkey's secret, and whose public half anybody can seal for. `proof` is made with the data key over the public half:
// only who could open the vault can have put it there, so a public half that was swapped in the database is found out before a new data key is sealed for
// it. A slot from before has no box: it gets one the next time its passkey opens it. `vault` names the data key that is in the slot (the `keyId` of the record): the cloud refuses a list with a slot of another
// one, so a page that had read the list before the password was changed cannot put it back.

const SLOT_VERSION = 2;
const INFO = 'noureon-vault-recovery-slot-v1';
const BOX_INFO = 'noureon-vault-slot-box-v1';
const BOX_KEY_INFO = 'noureon-vault-slot-box-key-v1';
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const SECRET_BYTES = 32;
export const MAX_RECOVERY_SLOTS = 8;
export const SLOT_TYPE_PASSKEY = 'passkey';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const withCode = (error, code) => Object.assign(error, { code });

export const bytesToBase64 = (bytes) => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};
export const base64ToBytes = (value) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
export const bytesToBase64Url = (bytes) => bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const base64UrlToBytes = (value) => base64ToBytes(String(value).replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(String(value).length / 4) * 4, '='));

const toBytes = (value) => (value instanceof Uint8Array ? value : new Uint8Array(value));

async function deriveSlotKey(secret, salt, cryptoProvider, info = INFO) {
  const bytes = toBytes(secret);
  if (bytes.length !== SECRET_BYTES) throw withCode(new TypeError('The passkey secret must be 32 bytes.'), 'recovery-secret-invalid');
  const material = await cryptoProvider.subtle.importKey('raw', bytes, 'HKDF', false, ['deriveKey']);
  return cryptoProvider.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: encoder.encode(info) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

// ----- the box
const sealBytes = async (key, bytes, cryptoProvider, aad = '') => {
  const iv = cryptoProvider.getRandomValues(new Uint8Array(12));
  const sealed = await cryptoProvider.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(aad) }, key, bytes);
  return { iv: bytesToBase64(iv), text: bytesToBase64(new Uint8Array(sealed)) };
};
const openBytes = async (key, sealed, cryptoProvider, aad = '') => new Uint8Array(await cryptoProvider.subtle.decrypt(
  { name: 'AES-GCM', iv: base64ToBytes(sealed.iv), additionalData: encoder.encode(aad) }, key, base64ToBytes(sealed.text)
));
const importData = (keyBytes, cryptoProvider) => cryptoProvider.subtle.importKey('raw', toBytes(keyBytes), 'AES-GCM', false, ['encrypt', 'decrypt']);
const proofText = (slot, pub) => `noureon-vault-slot-proof-v1|${slot.id}|${slot.credentialId}|${pub}`;

// The key between one private and one public half; the public halves go into it, so it is of this box and this sealing alone.
async function sharedKey(privateKey, publicKey, names, cryptoProvider) {
  const bits = await cryptoProvider.subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const material = await cryptoProvider.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return cryptoProvider.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: encoder.encode(`${BOX_KEY_INFO}|${names}`) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function fillBox(slot, box, keyBytes, cryptoProvider) {
  const once = await cryptoProvider.subtle.generateKey(CURVE, false, ['deriveBits']);
  const from = bytesToBase64(new Uint8Array(await cryptoProvider.subtle.exportKey('raw', once.publicKey)));
  const to = await cryptoProvider.subtle.importKey('raw', base64ToBytes(box.pub), CURVE, false, []);
  const shared = await sharedKey(once.privateKey, to, `${from}|${box.pub}`, cryptoProvider);
  return {
    pub: box.pub,
    priv: box.priv,
    key: { from, ...await sealBytes(shared, toBytes(keyBytes), cryptoProvider) },
    proof: await sealBytes(await importData(keyBytes, cryptoProvider), new Uint8Array(0), cryptoProvider, proofText(slot, box.pub))
  };
}

async function openBox(slot, secret, cryptoProvider) {
  const own = await deriveSlotKey(secret, base64ToBytes(slot.prfSalt), cryptoProvider, BOX_INFO);
  const priv = await cryptoProvider.subtle.importKey('pkcs8', await openBytes(own, slot.box.priv, cryptoProvider, slot.box.pub), CURVE, false, ['deriveBits']);
  const from = await cryptoProvider.subtle.importKey('raw', base64ToBytes(slot.box.key.from), CURVE, false, []);
  return openBytes(await sharedKey(priv, from, `${slot.box.key.from}|${slot.box.pub}`, cryptoProvider), slot.box.key, cryptoProvider);
}

/** The slot with a box of its own (the passkey's secret is there now): from then on a new data key can be put into it without the passkey. */
export async function addSlotBox(slot, { secret, keyBytes, cryptoProvider = globalThis.crypto }) {
  const pair = await cryptoProvider.subtle.generateKey(CURVE, true, ['deriveBits']);
  const pub = bytesToBase64(new Uint8Array(await cryptoProvider.subtle.exportKey('raw', pair.publicKey)));
  const own = await deriveSlotKey(secret, base64ToBytes(slot.prfSalt), cryptoProvider, BOX_INFO);
  const priv = await sealBytes(own, new Uint8Array(await cryptoProvider.subtle.exportKey('pkcs8', pair.privateKey)), cryptoProvider, pub);
  return { ...slot, box: await fillBox(slot, { pub, priv }, keyBytes, cryptoProvider) };
}

/** Whether a new data key can be put into this slot: it has a box, and whoever put it there could open the vault (`keyBytes`: its present data key). */
export async function canRenewSlot(slot, keyBytes, { cryptoProvider = globalThis.crypto } = {}) {
  if (!slot?.box?.pub || !slot.box.priv || !slot.box.proof) return false;
  try {
    await openBytes(await importData(keyBytes, cryptoProvider), slot.box.proof, cryptoProvider, proofText(slot, slot.box.pub));
    return true;
  } catch {
    return false;
  }
}

/** The slot with the new data key in it, and nothing left of the old one. The box is looked at first: one that was not made by who could open the vault is refused. */
export async function renewSlot(slot, { fromKeyBytes, keyBytes, keyId, cryptoProvider = globalThis.crypto }) {
  if (!await canRenewSlot(slot, fromKeyBytes, { cryptoProvider })) throw withCode(new Error('This slot cannot take a new key.'), 'recovery-slot-unreadable');
  // (`iv` and `ciphertext` hold the data key the way it was before there were boxes; a page from before needs them to be texts.)
  return { ...slot, vault: keyId, iv: '', ciphertext: '', box: await fillBox(slot, slot.box, keyBytes, cryptoProvider), updatedAt: new Date().toISOString() };
}

async function seal({ secret, prfSalt, keyBytes, cryptoProvider }) {
  const key = await deriveSlotKey(secret, base64ToBytes(prfSalt), cryptoProvider);
  const iv = cryptoProvider.getRandomValues(new Uint8Array(12));
  const sealed = await cryptoProvider.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify({ key: bytesToBase64(toBytes(keyBytes)) })));
  return { iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(sealed)) };
}

/**
 * A new slot for a passkey. `secret`: the 32 bytes the passkey computed for `prfSalt` (base64 of 32 random bytes, kept in the slot: it is not secret);
 * `credentialId`: the passkey's id (base64url); `keyBytes`: the 32 bytes of the data key of the vault.
 */
export async function createPasskeySlot({ secret, credentialId, prfSalt, keyBytes, keyId = '', label = '', cryptoProvider = globalThis.crypto } = {}) {
  if (!credentialId || !prfSalt) throw withCode(new TypeError('A passkey slot needs the passkey id and its salt.'), 'recovery-slot-invalid');
  if (toBytes(keyBytes || []).length !== SECRET_BYTES) throw withCode(new TypeError('A slot needs the 32 bytes of the data key.'), 'recovery-slot-invalid');
  const now = new Date().toISOString();
  const slot = {
    version: SLOT_VERSION,
    type: SLOT_TYPE_PASSKEY,
    id: bytesToBase64Url(cryptoProvider.getRandomValues(new Uint8Array(12))),
    credentialId: String(credentialId),
    prfSalt: String(prfSalt),
    label: String(label || '').slice(0, 60),
    ...(keyId && { vault: keyId }),
    createdAt: now,
    updatedAt: now,
    ...await seal({ secret, prfSalt, keyBytes, cryptoProvider })
  };
  return addSlotBox(slot, { secret, keyBytes, cryptoProvider });
}

/** Opens a slot with the secret of its passkey: { keyBytes } (the data key of the vault). A wrong secret or a changed slot gives the code `recovery-slot-unreadable`. */
export async function openRecoverySlot(slot, secret, { cryptoProvider = globalThis.crypto } = {}) {
  if (!isRecoverySlot(slot)) throw withCode(new TypeError('Unsupported recovery slot.'), 'recovery-slot-invalid');
  try {
    if (slot.box) {
      const boxed = await openBox(slot, secret, cryptoProvider);
      if (boxed.length !== SECRET_BYTES) throw new Error('Incomplete slot.');
      return { keyBytes: boxed };
    }
    const key = await deriveSlotKey(secret, base64ToBytes(slot.prfSalt), cryptoProvider);
    const plain = await cryptoProvider.subtle.decrypt({ name: 'AES-GCM', iv: base64ToBytes(slot.iv) }, key, base64ToBytes(slot.ciphertext));
    const opened = JSON.parse(decoder.decode(plain));
    const keyBytes = base64ToBytes(String(opened?.key || ''));
    if (keyBytes.length !== SECRET_BYTES) throw new Error('Incomplete slot.');
    return { keyBytes };
  } catch (error) {
    if (error?.code === 'recovery-secret-invalid') throw error;
    throw withCode(new Error('The recovery slot cannot be opened with this passkey.'), 'recovery-slot-unreadable');
  }
}

export function isRecoverySlot(slot) {
  return Boolean(slot && typeof slot === 'object'
    && slot.version === SLOT_VERSION && slot.type === SLOT_TYPE_PASSKEY
    && typeof slot.id === 'string' && slot.id
    && typeof slot.credentialId === 'string' && slot.credentialId
    && typeof slot.prfSalt === 'string' && slot.prfSalt
    && typeof slot.iv === 'string' && typeof slot.ciphertext === 'string');
}

/** What the cloud gave, as a list of slots: anything that is not a slot is left out, and no more than the limit is kept. */
export function normalizeRecoverySlots(value) {
  const list = Array.isArray(value) ? value : [];
  const seen = new Set();
  const slots = [];
  for (const slot of list) {
    if (!isRecoverySlot(slot) || seen.has(slot.id)) continue;
    seen.add(slot.id);
    slots.push(slot);
    if (slots.length >= MAX_RECOVERY_SLOTS) break;
  }
  return slots;
}

/** The list with this slot in it (one with the same id is replaced); refuses a new one over the limit. */
export function addRecoverySlot(slots, slot) {
  const list = normalizeRecoverySlots(slots);
  const index = list.findIndex((entry) => entry.id === slot.id);
  if (index >= 0) return list.map((entry, at) => (at === index ? slot : entry));
  if (list.length >= MAX_RECOVERY_SLOTS) throw withCode(new Error('There are as many recovery passkeys as are allowed.'), 'recovery-slots-full');
  return [...list, slot];
}

export const removeRecoverySlot = (slots, id) => normalizeRecoverySlots(slots).filter((slot) => slot.id !== id);
export const findRecoverySlotByCredential = (slots, credentialId) => normalizeRecoverySlots(slots).find((slot) => slot.credentialId === credentialId) || null;
