// The worker of the sync password (vault-password-key.js): one message in, one key out.
import { argon2Key } from './argon2-key.js';

globalThis.onmessage = async ({ data }) => {
  try {
    globalThis.postMessage({ key: await argon2Key(data) });
  } catch (error) {
    globalThis.postMessage({ error: String(error?.message || error) });
  }
};
