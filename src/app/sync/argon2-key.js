// 32 bytes of Argon2id (RFC 9106) for the sync password (vault-password-key.js). In the worker, or in the page where there is none.
import { argon2id } from 'hash-wasm';

/** `password` and `salt`: bytes; `memory` in KiB. */
export const argon2Key = ({ password, salt, memory, passes }) => argon2id({ password, salt, memorySize: memory, iterations: passes, parallelism: 1, hashLength: 32, outputType: 'binary' });
