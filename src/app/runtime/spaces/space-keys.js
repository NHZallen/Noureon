// The keys of the background programs of the spaces (docs/superpowers/specs/2026-12-27-spaces-design.md, §4): a program that asks a model, searches or reads what is left of a credit runs on the server with a key
// that was given to it. When the person changes their keys, the programs get the new ones; one that was taken away here is let go of there too. Nothing waits for any of it.

import { USAGE_PROVIDERS } from '../../../shared/spaces/usage-keys.js';

const OWNERS = [...Object.values(USAGE_PROVIDERS), 'tavily', 'tinyfish'];
const USES = ['model', 'search', 'usage'];

/** deps: client, getKey(provider), userId(), isLocked(), storage, crypto. Returns { check() }. */
export function createSpaceKeys({ client, getKey, userId, isLocked = () => false, storage = null, crypto = globalThis.crypto }) {
  const seen = new Set();
  const signKey = () => `noureon-space-keys:${userId()}`;
  const concerned = () => (client.known || []).filter((space) => space.job && space.uses?.some((name) => USES.includes(name)));
  return {
    /** Looks at the keys of now and tells the server when they are other than the last time. Resolves how many spaces were told. */
    async check() {
      // (Locked keys look like none; what the server has stays as it is.)
      if (!userId() || isLocked() || !crypto?.subtle) return 0;
      const spaces = concerned();
      const owners = [...new Set([...OWNERS, ...spaces.map((space) => space.provider).filter(Boolean)])].sort();
      const has = owners.filter((owner) => getKey(owner));
      const gone = [...seen].filter((owner) => !has.includes(owner));
      for (const owner of has) seen.add(owner);
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${userId()}\n${owners.map((owner) => `${owner}:${getKey(owner) || ''}`).join('\n')}`));
      const sign = [...new Uint8Array(hash)].slice(0, 6).map((byte) => byte.toString(16).padStart(2, '0')).join('');
      let before = '';
      try { before = storage?.getItem(signKey()) || ''; } catch { /* told once more */ }
      const wanted = before === sign ? spaces.filter((space) => space.needs?.length) : spaces;
      let told = 0;
      let all = true;
      for (const space of wanted) {
        const result = await client.giveKeys(space, { only: gone.length > 0 });
        if (result.ok) told += 1; else if (result.reason !== 'noKey' && result.reason !== 'gone') all = false;
      }
      if (all) { for (const owner of gone) seen.delete(owner); try { storage?.setItem(signKey(), sign); } catch { /* told once more the next time */ } }
      return told;
    }
  };
}
