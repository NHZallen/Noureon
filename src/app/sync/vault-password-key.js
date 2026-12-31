// The key that the sync password gives (it only wraps the data key of the vault, sync-vault.js). It is made slow on purpose: whoever takes a copy of the record has to pay that price for every guess. Since
// NOU-285 (third part) it is Argon2id, which needs memory as well as time, so a rack of graphics cards does not try thousands at once; records from before (PBKDF2) are still read, and are made again
// with Argon2id when the person types the password the next time. It runs in a worker, so the page goes on meanwhile, and the library is only loaded when a password is typed.

export const KDF_PBKDF2 = 'PBKDF2-SHA-256';
export const KDF_ARGON2ID = 'ARGON2ID';

// What a new record costs: 32 MiB, three passes (above OWASP's 19 MiB and two). A phone has to be able to do it, so it is not more. (An object that can be changed: the tests make it cheap.)
export const passwordCost = { memory: 32 * 1024, passes: 3 };
// What a record may ask for. It comes from the cloud: one that was tampered with must not stop the page or use up the memory of a phone.
const MOST = { memory: 256 * 1024, passes: 10, iterations: 5_000_000 };

const encoder = new TextEncoder();
const whole = (value, least, most) => Number.isInteger(value) && value >= least && value <= most;
const unsupported = () => new TypeError('Unsupported sync vault record.');

/** What a new record says about its password key. */
export const newPasswordKdf = () => ({ kdf: KDF_ARGON2ID, memory: passwordCost.memory, passes: passwordCost.passes });

/** Whether the password of this record is worth less to guess than a new one would be: it is made again when the password is typed. */
export const hasOldPasswordKdf = (record) => Boolean(record) && (record.kdf !== KDF_ARGON2ID || !(record.memory >= passwordCost.memory && record.passes >= passwordCost.passes));

let makeWorker = () => (typeof Worker === 'function' ? new Worker(new URL('./vault-password-worker.js', import.meta.url), { type: 'module', name: 'vault-password' }) : null);
/** For tests: the maker of the worker. */
export const setPasswordWorkerMaker = (maker) => { makeWorker = maker; };

// One worker for one key: it ends with its answer, and the memory it used goes with it. Null when there is no worker, or it could not do it.
const inWorker = (request) => new Promise((resolve) => {
  let worker = null;
  const done = (value) => {
    worker?.terminate();
    resolve(value);
  };
  try {
    worker = makeWorker();
    if (!worker) {
      resolve(null);
      return;
    }
    worker.onmessage = ({ data }) => done(data?.key instanceof Uint8Array ? data.key : null);
    worker.onerror = () => done(null);
    worker.postMessage(request);
  } catch {
    done(null);
  }
});

async function argon2Bytes(password, salt, { memory, passes }) {
  if (!whole(memory, 8, MOST.memory) || !whole(passes, 1, MOST.passes)) throw unsupported();
  // (The same letters may come as other bytes from another keyboard: é as one sign or as two.)
  const request = { password: encoder.encode(password.normalize('NFC')), salt, memory, passes };
  const key = await inWorker(request);
  if (key) return key;
  let run;
  try {
    ({ argon2Key: run } = await import('./argon2-key.js'));
  } catch (error) {
    // The part was never loaded on this device, and there is no connection to get it.
    throw Object.assign(new Error('The part that opens the sync password could not be loaded.', { cause: error }), { code: 'vault-needs-connection' });
  }
  return run(request);
}

/** The key of this password for a record (its `kdf`, its cost and its `salt`, as bytes), to wrap and unwrap the data key. */
export async function deriveVaultKey(password, salt, record, cryptoProvider = globalThis.crypto) {
  if (record.kdf === KDF_ARGON2ID) return cryptoProvider.subtle.importKey('raw', await argon2Bytes(password, salt, record), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return cryptoProvider.subtle.deriveKey(pbkdf2(salt, record), await passwordMaterial(password, 'deriveKey', cryptoProvider), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** The same as bytes, for a record of version 1, whose data key it was. */
export async function deriveLegacyKeyBytes(password, salt, record, cryptoProvider = globalThis.crypto) {
  return new Uint8Array(await cryptoProvider.subtle.deriveBits(pbkdf2(salt, record), await passwordMaterial(password, 'deriveBits', cryptoProvider), 256));
}

const passwordMaterial = (password, use, cryptoProvider) => cryptoProvider.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [use]);

function pbkdf2(salt, { iterations }) {
  if (!whole(iterations, 1, MOST.iterations)) throw unsupported();
  return { name: 'PBKDF2', hash: 'SHA-256', salt, iterations };
}
