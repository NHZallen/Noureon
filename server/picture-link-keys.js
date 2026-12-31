// The keys the links to pictures of the web are signed with (pictures.js). They are made from the master key, and a chat keeps such links for as long as it is there: when a master key is taken out of the
// environment, the key of the links made under it has to stay. So each one is kept in the table server_sealed_secrets, sealed like everything else and sealed again when the master key changes (key-reseal.js).

import { createHash } from 'node:crypto';

import { pictureLinkKey } from './pictures.js';

const TABLE = 'server_sealed_secrets';
const PREFIX = 'picture-link:';
export const secretAad = (name) => ({ userId: 'server', messageId: `secret:${name}` });

/** `secrets`: the master keys, the present one first. `keys()`: the keys of the links, the one that signs first. */
export function createPictureLinkKeys({ secrets = [], db = null, vault = null } = {}) {
  let keys = secrets.filter(Boolean).map(pictureLinkKey);
  const nameOf = (key) => `${PREFIX}${createHash('sha256').update(key).digest('hex').slice(0, 16)}`;
  let done = !db || !vault;
  return {
    keys: () => keys,
    /** Takes in the ones that are kept and keeps those that are not yet. Asked at the start, and again until it has worked. */
    async load() {
      if (done) return;
      const rows = await db.select(TABLE, { filters: { name: `like.${PREFIX}*` }, select: 'name,envelope,key_version', order: 'created_at.desc', limit: 200 });
      const kept = new Map();
      for (const row of Array.isArray(rows) ? rows : []) {
        try {
          kept.set(row.name, Buffer.from(vault.open(row.envelope, row.key_version, secretAad(row.name)).key, 'base64'));
        } catch {
          // Its master key is gone: the links of that time are lost (the job that seals again tells of it).
        }
      }
      for (const key of keys) {
        const name = nameOf(key);
        if (kept.has(name)) continue;
        const { envelope, keyVersion } = vault.seal({ key: key.toString('base64') }, secretAad(name));
        await db.upsert(TABLE, { name, envelope, key_version: keyVersion }, { onConflict: 'name' });
      }
      const own = new Set(keys.map(nameOf));
      keys = [...keys, ...[...kept].filter(([name]) => !own.has(name)).map(([, key]) => key)];
      done = true;
    }
  };
}
