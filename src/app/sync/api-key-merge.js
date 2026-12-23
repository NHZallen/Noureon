// The API keys of two devices put together, provider by provider (docs/superpowers/specs/2026-12-23-bug-fix-and-relay-plan.md, item 8). They used to travel as one piece: a key added on the phone and another
// one added on the computer at about the same time, and one of them was gone. Every change of a key (a new one, another one, its deletion) has the moment it was made (`keyStamps`), kept with the keys inside
// the encrypted part: the later change wins. Keys saved before this have no moment: a key wins over none, and of two different ones the side the caller prefers.
// Shared text in, shared text out: no window, no storage.

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const stampOf = (stamps, provider) => {
  const value = Number(stamps?.[provider]);
  return Number.isFinite(value) && value > 0 ? value : 0;
};

/** { apiKeys, keyStamps } of what was saved: with the keys in `apiKeys`, or (very old) the keys themselves. */
export function readKeyConfig(value) {
  const source = isObject(value) ? value : {};
  const apiKeys = isObject(source.apiKeys) ? source.apiKeys : 'apiKeys' in source || 'keyStamps' in source ? {} : source;
  return { apiKeys: Object.fromEntries(Object.entries(apiKeys).map(([provider, key]) => [provider, typeof key === 'string' ? key : ''])), keyStamps: isObject(source.keyStamps) ? source.keyStamps : {} };
}
/** Whether there is anything to send: a key, or the moment one was deleted. */
export const holdsKeys = (value) => {
  const { apiKeys, keyStamps } = readKeyConfig(value);
  return Object.values(apiKeys).some(Boolean) || Object.keys(keyStamps).some((provider) => stampOf(keyStamps, provider));
};

/** The person deleted the keys on this device: none is left, and it is known when they went. (A device that never had any says nothing about the ones in the cloud.) */
export const keysWereCleared = (value) => holdsKeys(value) && !Object.values(readKeyConfig(value).apiKeys).some(Boolean);

/**
 * `prefer`: whose key is taken when neither has a moment ('local' or 'remote'). Gives { value: { apiKeys, keyStamps }, changesLocal, changesRemote }: whether this device, or the cloud, does not have that yet.
 */
export function mergeKeyConfigs(localValue, remoteValue, { prefer = 'remote' } = {}) {
  const local = readKeyConfig(localValue);
  const remote = readKeyConfig(remoteValue);
  const apiKeys = {};
  const keyStamps = {};
  let changesLocal = false;
  let changesRemote = false;
  for (const provider of new Set([local, remote].flatMap((side) => [...Object.keys(side.apiKeys), ...Object.keys(side.keyStamps)]))) {
    const [mine, theirs] = [local.apiKeys[provider] || '', remote.apiKeys[provider] || ''];
    const [mineAt, theirsAt] = [stampOf(local.keyStamps, provider), stampOf(remote.keyStamps, provider)];
    const takeMine = mineAt !== theirsAt ? mineAt > theirsAt : Boolean(mine) !== Boolean(theirs) && !mineAt ? Boolean(mine) : prefer === 'local';
    const key = takeMine ? mine : theirs;
    const at = Math.max(mineAt, theirsAt);
    apiKeys[provider] = key;
    if (at) keyStamps[provider] = at;
    if (key !== mine || at !== mineAt) changesLocal = true;
    if (key !== theirs || at !== theirsAt) changesRemote = true;
  }
  return { value: { apiKeys, keyStamps }, changesLocal, changesRemote };
}
