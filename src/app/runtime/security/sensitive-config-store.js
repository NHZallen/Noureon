import { normalizeApiKeyValue as defaultNormalizeApiKeyValue } from '../kernel/config-normalization.js';
import { SENSITIVE_API_KEY_FIELDS, registerApiKeySource } from './sensitive-config-redaction.js';
import { withWorkspaceStorageExclusive } from '../../sync/workspace-storage-coordinator.js';

const PROVIDER_KEY_ALIASES = Object.freeze({
  gemini: 'gemini',
  openrouter: 'openrouter',
  nvidia: 'nvidia',
  'opencode-go': 'opencode-go',
  tavily: 'tavily',
  tinyfish: 'tinyfish'
});

// Providers that were taken out: a key saved for one of them is dropped when the keys are read (OpenAI's own API, 2026-11-23).
const RETIRED_PROVIDERS = new Set(['openai']);

export function normalizeProviderKey(provider) {
  return PROVIDER_KEY_ALIASES[provider] || provider;
}

function createEmptyApiKeys() {
  return Object.fromEntries(SENSITIVE_API_KEY_FIELDS.map((field) => [field, '']));
}

function normalizeApiKeys(apiKeys = {}, normalizeApiKeyValue = defaultNormalizeApiKeyValue) {
  const normalized = createEmptyApiKeys();
  if (!apiKeys || typeof apiKeys !== 'object') return normalized;

  for (const [provider, value] of Object.entries(apiKeys)) {
    if (RETIRED_PROVIDERS.has(provider)) continue;
    const normalizedProvider = normalizeProviderKey(provider);
    normalized[normalizedProvider] = normalizeApiKeyValue(value);
  }

  return normalized;
}

function normalizeApiKeyUpdates(apiKeys = {}, normalizeApiKeyValue = defaultNormalizeApiKeyValue) {
  if (!apiKeys || typeof apiKeys !== 'object') return {};
  return Object.fromEntries(
    Object.entries(apiKeys).filter(([provider]) => !RETIRED_PROVIDERS.has(provider)).map(([provider, value]) => [
      normalizeProviderKey(provider),
      normalizeApiKeyValue(value)
    ])
  );
}

export function createSensitiveConfigStore({
  initialApiKeys = {},
  normalizeApiKeyValue = defaultNormalizeApiKeyValue,
  now = Date.now
} = {}) {
  let apiKeys = normalizeApiKeys(initialApiKeys, normalizeApiKeyValue);
  // When each key was last changed on some device (sync/api-key-merge.js): a deletion has its moment too.
  let keyStamps = {};
  const stamp = (next) => {
    for (const provider of Object.keys(next)) {
      if ((next[provider] || '') !== (apiKeys[provider] || '')) keyStamps = { ...keyStamps, [provider]: Math.max(now(), (Number(keyStamps[provider]) || 0) + 1) };
    }
    apiKeys = next;
  };
  // What the provider's errors may repeat is taken out of the text before it is shown or saved (scrubApiKeys).
  registerApiKeySource(() => apiKeys);

  function getApiKeys() {
    return { ...apiKeys };
  }

  function getApiKey(provider) {
    return apiKeys[normalizeProviderKey(provider)] || '';
  }

  function setApiKey(provider, value) {
    const normalizedProvider = normalizeProviderKey(provider);
    stamp({ ...apiKeys, [normalizedProvider]: normalizeApiKeyValue(value) });
    return getApiKeys();
  }

  function mergeApiKeys(nextApiKeys = {}) {
    stamp({ ...apiKeys, ...normalizeApiKeyUpdates(nextApiKeys, normalizeApiKeyValue) });
    return getApiKeys();
  }

  /** The keys as they were saved, with the moments they were changed: nothing here is a change made now. */
  function replaceApiKeys(nextApiKeys = {}, nextStamps = {}) {
    apiKeys = normalizeApiKeys(nextApiKeys, normalizeApiKeyValue);
    keyStamps = { ...(nextStamps || {}) };
    return getApiKeys();
  }

  /** The keys the cloud gave ({ apiKeys, keyStamps }): put over the ones here, with their own moments. One that was changed here since then stays. */
  function adoptApiKeys(detail) {
    if (!detail || typeof detail !== 'object') return getApiKeys();
    const given = detail.keyStamps || {};
    const notOlder = (entries) => Object.fromEntries(Object.entries(entries).filter(([provider]) => !(Number(keyStamps[provider]) > (Number(given[provider]) || 0))));
    apiKeys = { ...apiKeys, ...notOlder(normalizeApiKeyUpdates(detail.apiKeys || (detail.keyStamps ? {} : detail), normalizeApiKeyValue)) };
    keyStamps = { ...keyStamps, ...notOlder(given) };
    return getApiKeys();
  }

  function clearApiKeys() {
    stamp({ ...Object.fromEntries(Object.keys(apiKeys).map((provider) => [provider, ''])), ...createEmptyApiKeys() });
    return getApiKeys();
  }

  return {
    getApiKeys,
    getApiKey,
    setApiKey,
    mergeApiKeys,
    replaceApiKeys,
    adoptApiKeys,
    getKeyStamps: () => ({ ...keyStamps }),
    clearApiKeys
  };
}

const isLockedError = (error) => error?.code === 'local-keys-locked';

export function createSensitiveConfigPersistence({
  getCurrentUser,
  getItem,
  setItem,
  removeItem,
  getApiKeys,
  getKeyStamps = () => ({}),
  replaceApiKeys,
  onSaved = () => {},
  eventTarget = globalThis.window,
  // The sync reads the keys, puts those of the cloud with them and writes them back; a key saved here in the middle of that would be written over.
  exclusive = withWorkspaceStorageExclusive
} = {}) {
  async function markCloudSyncPending() {
    try {
      return await onSaved();
    } catch {
      return false;
    }
  }

  function getSensitiveConfigKey(user = getCurrentUser?.()) {
    return user?.username ? `chatSensitiveConfig_v1_${user.username}` : null;
  }

  // Whether the keys were locked since they were last read: the keys typed meanwhile are put with the ones that are read after the unlock.
  let wasLocked = false;

  async function loadSensitiveConfig() {
    const key = getSensitiveConfigKey();
    if (!key) return null;
    let saved;
    try {
      saved = await getItem(key);
    } catch (error) {
      // The keys of this device are locked (the protection with a passkey, and the sync vault is not unlocked): there are none to show yet, and nothing is
      // written over what is kept. They are read again when the vault is unlocked.
      if (isLockedError(error)) {
        wasLocked = true;
        replaceApiKeys({});
        return null;
      }
      throw error;
    }
    if (!saved) return null;

    const parsed = JSON.parse(saved);
    const nextApiKeys = parsed?.apiKeys && typeof parsed.apiKeys === 'object'
      ? parsed.apiKeys
      : parsed;
    replaceApiKeys(nextApiKeys || {}, parsed?.keyStamps || {});
    return getApiKeys();
  }

  async function saveSensitiveConfig() {
    const key = getSensitiveConfigKey();
    if (!key) return;
    const serializedConfig = JSON.stringify({ apiKeys: getApiKeys(), keyStamps: getKeyStamps() });
    await markCloudSyncPending();
    try {
      await exclusive(() => setItem(key, serializedConfig));
    } catch (error) {
      // Locked: what is kept stays as it is (the page holds no keys now, and must not replace them with nothing). What the person typed stays in memory and is saved
      // after the unlock, which is asked for now.
      if (isLockedError(error)) {
        wasLocked = true;
        eventTarget?.dispatchEvent?.(new eventTarget.CustomEvent('noureon:local-keys-needed'));
        return;
      }
      throw error;
    }
    await markCloudSyncPending();
  }

  async function clearSensitiveConfig() {
    const key = getSensitiveConfigKey();
    if (!key) return;
    await markCloudSyncPending();
    await exclusive(() => removeItem(key));
    replaceApiKeys({});
    await markCloudSyncPending();
  }

  // The protection with a passkey (security/local-key-protection.js): locking takes the keys out of the page's memory; unlocking the sync vault reads them again.
  const isMine = (username) => Boolean(username) && getCurrentUser?.()?.username === username;
  eventTarget?.addEventListener?.('noureon:local-keys-locked', (event) => {
    if (!isMine(event?.detail?.username)) return;
    wasLocked = true;
    replaceApiKeys({});
  });
  eventTarget?.addEventListener?.('astra:sync-vault-unlocked', async (event) => {
    if (!isMine(event?.detail?.username)) return;
    try {
      const typedWhileLocked = wasLocked ? Object.fromEntries(Object.entries(getApiKeys()).filter(([, value]) => value)) : {};
      const typedStamps = getKeyStamps();
      let loaded = await loadSensitiveConfig();
      wasLocked = false;
      if (Object.keys(typedWhileLocked).length) {
        replaceApiKeys({ ...(loaded || {}), ...typedWhileLocked }, { ...getKeyStamps(), ...Object.fromEntries(Object.keys(typedWhileLocked).filter((provider) => typedStamps[provider]).map((provider) => [provider, typedStamps[provider]])) });
        loaded = getApiKeys();
        await saveSensitiveConfig();
      }
      // The rest of the page (the usage rings, the models that need a key) follows the keys it is given.
      if (loaded) eventTarget.dispatchEvent(new eventTarget.CustomEvent('astra:cloud-sensitive-config', { detail: { apiKeys: loaded, keyStamps: getKeyStamps() } }));
    } catch (error) {
      globalThis.console?.warn?.('The API keys could not be read after the unlock.', error);
    }
  });

  return {
    getSensitiveConfigKey,
    loadSensitiveConfig,
    saveSensitiveConfig,
    clearSensitiveConfig
  };
}
