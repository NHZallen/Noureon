import { getSupabaseClient } from '../auth/supabase-client.js';
import { holdsKeys, keysWereCleared, mergeKeyConfigs } from './api-key-merge.js';
import { createRuntimeStorageAdapter } from '../runtime/kernel/storage-adapter.js';
import {
  clearPreviousSyncVaultKeys,
  decryptSyncVaultPayload,
  encryptSyncVaultPayload,
  getPreviousSyncVaultKeys,
  getSyncVaultRotationStorageKey,
  getSyncVaultStorageKey,
  getUnlockedSyncVaultKey,
  lockSyncVault,
  restoreRememberedSyncVault
} from './sync-vault.js';
import { createCloudAssetTransport } from './cloud-assets.js';
import { repairCloudWorkspaceGeneratedImageKeys } from './cloud-workspace-image-repair.js';
import { ensureWorkspaceRecoveryBackup } from './workspace-recovery-backup.js';
import { initializeConversationShadowSync } from './cloud-sync-v2.js';
import { getActiveWorkspaceStore } from '../runtime/kernel/workspace-store-registry.js';
import { getCloudSyncBootstrapPendingKey } from './cloud-sync-bootstrap-queue.js';
import { createConversationRealtimeRefreshScheduler } from './cloud-sync-realtime-refresh.js';
import { withWorkspaceStorageExclusive } from './workspace-storage-coordinator.js';
import { CLI_MERGED_FIELDS, changedCliFields, mergeCliSettings } from '../../data/cli-settings-merge.js';
import { SKILL_MERGED_FIELDS, changedSkillFields, mergeSkillSettings } from '../../data/skill-settings-merge.js';
import { digestSettings, mergeSettings, settingsMergeChanged, stampChangedSettings, SETTINGS_STAMPS_FIELD } from '../../data/settings-merge.js';
import {
  canCommitHydratedRemote,
  enqueueRecoveringTask,
  settleCloudUpload,
  shouldApplyCloudRemote
} from './cloud-sync-versioning.js';
import { SERVICES, getService, provideService, withdrawService } from '../runtime/services.js';

const TABLE = 'user_workspaces';
const SYNC_DEBOUNCE_MS = 750;
const RETRY_MAX_MS = 60_000;
const SYNC_META_VERSION = 6;

export const CLOUD_SYNC_KINDS = Object.freeze({
  config: { column: 'config', timestamp: 'config_updated_at' },
  sensitive: { column: 'sensitive_config', timestamp: 'sensitive_config_updated_at' },
  vault: { column: 'vault_record', timestamp: 'vault_record_updated_at' }
});

const REMOTE_SYNC_COLUMNS = [
  'user_id',
  'config',
  'sensitive_config',
  'vault_record',
  'config_updated_at',
  'sensitive_config_updated_at',
  'vault_record_updated_at',
  'created_at',
  'updated_at'
].join(',');

function installConversationShadowStatus(window, status) {
  if (getService(SERVICES.cloudSync)) return;
  const frozenStatus = Object.freeze({
    state: 'disabled',
    enabled: false,
    pending: false,
    ...status
  });
  const api = Object.freeze({
    captureWorkspace: () => false,
    flush: async () => frozenStatus,
    stop: () => {},
    getStatus: () => frozenStatus,
    diagnose: async () => ({
      status: frozenStatus,
      online: globalThis.navigator?.onLine !== false
    })
  });
  provideService(SERVICES.cloudSync, api);
}

function parseJson(value) {
  if (!value) return null;
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
}

// `deps` replaces what the sync builds for itself (the cloud client, the device storage, the two syncs of records) with stand-ins, for tests.
export async function initializeCloudWorkspaceSync({ window, session, bootstrapQueue, deps = {} } = {}) {
  const supabase = deps.supabase !== undefined ? deps.supabase : getSupabaseClient();
  const user = session?.user;
  if (!supabase) {
    installConversationShadowStatus(window, { reason: 'supabase-not-configured' });
    return { enabled: false };
  }
  if (!user) {
    installConversationShadowStatus(window, { reason: 'no-session' });
    return { enabled: false };
  }

  const storage = deps.storage || createRuntimeStorageAdapter();
  const username = `supabase:${user.id}`;
  const lastUsername = await storage.getItem('chat_lastUser');
  if (lastUsername !== username) {
    installConversationShadowStatus(window, {
      reason: 'cloud-user-not-active',
      expectedUser: username,
      activeUser: lastUsername || null
    });
    return { enabled: false };
  }

  const keys = {
    appData: `chatAppData_v8.6_${username}`,
    config: `chatConfig_v_v8.6_${username}`,
    sensitive: `chatSensitiveConfig_v1_${username}`,
    vault: getSyncVaultStorageKey(username)
  };
  const rotationKey = getSyncVaultRotationStorageKey(username);
  const metaKey = `chatCloudSyncMeta_v1_${username}`;
  const assets = createCloudAssetTransport({ supabase, storage, userId: user.id });
  const cloudAssetRuntime = Object.freeze({
    hydrateConversation: conversation => assets.hydrateConversation(conversation),
    // Keeps a value's files in the cloud storage (what is already there is not sent again) and gives their markers in place of the bytes.
    externalize: value => assets.externalize(value)
  });
  provideService(SERVICES.cloudAssets, cloudAssetRuntime);
  let meta = parseJson(await storage.getItem(metaKey)) || {};
  const upgradingMeta = meta.version !== SYNC_META_VERSION;
  let remote = null;
  let remoteWriteEpoch = 0;
  let timer = null;
  let syncing = false;
  // What the settings page tells the person (getStatus): when everything was last known to be sent and received, what is
  // waiting (an upload that cannot go yet: the vault is locked), and what failed.
  let lastSyncedAt = null;
  const waiting = new Set();
  const kindErrors = new Map();
  let realtimeWork = Promise.resolve();
  let realtimeDeferred = false;
  let remoteRefreshTimer = null;
  const pending = new Set();
  const activeUploads = new Map();
  const reportRealtimeError = error => console.warn('Noureon realtime queue recovered after an error:', error);
  const queueRealtimeWork = task => {
    realtimeWork = enqueueRecoveringTask(realtimeWork, task, reportRealtimeError);
  };

  await ensureWorkspaceRecoveryBackup({
    storage,
    username,
    appDataKey: keys.appData
  });

  // The split workspace store of this tab (set when the workspace was loaded), or null for a workspace still in the old single item.
  const getWorkspaceStore = () => getActiveWorkspaceStore(username);

  await repairCloudWorkspaceGeneratedImageKeys({
    storage,
    username,
    appDataKey: keys.appData,
    workspaceStore: getWorkspaceStore()
  });

  const readStoredMeta = async () => parseJson(await storage.getItem(metaKey)) || {};
  const refreshMeta = () => withWorkspaceStorageExclusive(async () => {
    meta = await readStoredMeta();
    return meta;
  });
  const mutateMeta = mutator => withWorkspaceStorageExclusive(async () => {
    const latest = await readStoredMeta();
    const next = mutator(latest) || latest;
    meta = next;
    await storage.setItem(metaKey, JSON.stringify(next));
    return next;
  });
  const setMeta = async (kind, values) => {
    const next = await mutateMeta(latest => ({
      ...latest,
      [kind]: { ...(latest[kind] || {}), ...values }
    }));
    return next[kind];
  };

  async function fetchRemote() {
    const requestEpoch = ++remoteWriteEpoch;
    const { data, error } = await supabase.from(TABLE).select(REMOTE_SYNC_COLUMNS).eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    if (requestEpoch === remoteWriteEpoch) remote = data;
    return remote;
  }

  async function readLocal(kind) {
    return parseJson(await storage.getItem(keys[kind]));
  }

  // The settings are merged with the cloud's before they go up, so a device that had not heard of a change made on another device (a tool added, the
  // network mode set) does not wipe it out by saving anything: the lists of the CLI tools item by item (data/cli-settings-merge.js), the other
  // settings key by key (data/settings-merge.js). What the cloud had that this device did not is given to this device too.
  async function mergeConfigWithCloud(value) {
    if (!value || typeof value !== 'object') return value;
    // What changed on this device since the settings were last sent gets a stamp now (the digests of that time are in the meta).
    const baseline = (await readStoredMeta()).settingsDigests;
    const ownStamps = stampChangedSettings(baseline, value);
    const stamped = JSON.stringify(ownStamps) === JSON.stringify(value[SETTINGS_STAMPS_FIELD] || {}) ? value : { ...value, [SETTINGS_STAMPS_FIELD]: ownStamps };
    const keepOnThisDevice = (fields) => withWorkspaceStorageExclusive(async () => {
      const stored = parseJson(await storage.getItem(keys.config));
      if (stored && typeof stored === 'object') await storage.setItem(keys.config, JSON.stringify({ ...stored, ...fields }));
    });
    const rememberSent = (config) => mutateMeta(latest => ({ ...latest, settingsDigests: digestSettings(config) }));
    const finish = async (result, fields) => {
      if (fields && Object.keys(fields).length) await keepOnThisDevice(fields);
      await rememberSent(result);
      // The page holds the settings too, and the next save it makes must not lose the stamps: it is told of them.
      if (JSON.stringify(result[SETTINGS_STAMPS_FIELD] || {}) !== JSON.stringify(value[SETTINGS_STAMPS_FIELD] || {})) {
        window.dispatchEvent(new window.CustomEvent('astra:cloud-cli-merge', { detail: { [SETTINGS_STAMPS_FIELD]: result[SETTINGS_STAMPS_FIELD] || {} } }));
      }
      return result;
    };
    try {
      await fetchRemote();
    } catch {
      return finish(stamped, stamped === value ? null : { [SETTINGS_STAMPS_FIELD]: ownStamps });
    }
    const cloud = remote?.config;
    if (!cloud || typeof cloud !== 'object') return finish(stamped, stamped === value ? null : { [SETTINGS_STAMPS_FIELD]: ownStamps });
    // The lists of the CLI tools and of the skills are merged item by item, and travel together.
    const merged = { ...mergeCliSettings(stamped, cloud), ...mergeSkillSettings(stamped, cloud) };
    const cliChanged = changedCliFields(stamped, merged).length > 0 || changedSkillFields(stamped, merged).length > 0;
    const settings = mergeSettings(stamped, cloud);
    const settingsChanged = settingsMergeChanged(stamped, settings);
    if (!cliChanged && !settingsChanged) return finish(stamped, stamped === value ? null : { [SETTINGS_STAMPS_FIELD]: ownStamps });
    const cliFields = cliChanged ? Object.fromEntries([...CLI_MERGED_FIELDS, ...SKILL_MERGED_FIELDS].map((field) => [field, merged[field]])) : {};
    const fields = { ...cliFields, ...settings.fields, ...(settingsChanged ? { [SETTINGS_STAMPS_FIELD]: settings.stamps } : {}) };
    // Kept on this device too (what is stored, and what the page holds), so it does not show the old values until the next change.
    const result = await finish({ ...stamped, ...fields }, fields);
    if (cliChanged) window.dispatchEvent(new window.CustomEvent('astra:cloud-cli-merge', { detail: { ...cliFields } }));
    // A setting that came from the cloud is applied by the page as one that came in a download (the theme, the language, what is drawn).
    if (Object.keys(settings.fields).length) window.dispatchEvent(new window.CustomEvent('astra:cloud-config', { detail: result }));
    return result;
  }

  async function prepareUpload(kind) {
    let value;
    try {
      value = await readLocal(kind);
    } catch (error) {
      // The keys of this device are locked (the protection with a passkey): that is not "no keys", so nothing is sent and the keys in the cloud stay; it waits.
      if (error?.code === 'local-keys-locked') return undefined;
      throw error;
    }
    if (kind === 'config') return value ? assets.externalize(await mergeConfigWithCloud(value)) : null;
    const rotation = parseJson(await storage.getItem(rotationKey));
    if (kind === 'vault') {
      if (rotation || meta.sensitive?.dirty) return undefined;
      return value;
    }
    if (!await readLocal('vault')) return null;
    if (rotation?.state && rotation.state !== 'pending') return undefined;
    const key = getUnlockedSyncVaultKey(username);
    // Locked: the keys wait. Only their deletion does not: the cloud's copy goes at once, and the moments of the deletion follow after the unlock (so that the other devices delete theirs too).
    if (!key) return keysWereCleared(value) ? null : undefined;
    const merged = await mergeKeysWithCloud(value, key);
    return holdsKeys(merged) ? encryptSyncVaultPayload(merged, key) : null;
  }

  // The keys are merged with the cloud's, provider by provider, before they go up (sync/api-key-merge.js): a key another device added meanwhile is not lost. What this device did not have is given to it.
  async function mergeKeysWithCloud(value, key) {
    let cloud = null;
    try {
      await fetchRemote();
      if (remote?.sensitive_config) cloud = await decryptRotatedSensitivePayload(remote.sensitive_config, [key, ...getPreviousSyncVaultKeys(username)]);
    } catch (error) {
      // Not reachable (the upload fails too then), or sealed with a password that is gone: this device's keys are what there is.
      console.warn('Noureon could not read the API keys in the cloud before sending; this device\'s are sent.', error);
    }
    if (!cloud) return value;
    const { value: merged, changesLocal } = mergeKeyConfigs(value, cloud, { prefer: 'local' });
    if (changesLocal) await keepKeys(merged);
    return merged;
  }

  /** Writes keys that came from another device (over what is stored now, which may be newer), and tells the page. */
  async function keepKeys(value) {
    let kept = value;
    await withWorkspaceStorageExclusive(async () => {
      kept = mergeKeyConfigs(parseJson(await storage.getItem(keys.sensitive)), value).value;
      await storage.setItem(keys.sensitive, JSON.stringify(kept));
    });
    window.dispatchEvent(new window.CustomEvent('astra:cloud-sensitive-config', { detail: kept }));
  }

  async function uploadKind(kind) {
    if (activeUploads.has(kind)) return { complete: false };
    const definition = CLOUD_SYNC_KINDS[kind];
    if (!definition) return { complete: true };
    await refreshMeta();
    let localRevision = meta[kind]?.localRevision;
    const isChange = !localRevision || meta[kind]?.dirty;
    if (!localRevision) {
      localRevision = crypto.randomUUID();
      await setMeta(kind, { localRevision, dirty: true });
    }
    activeUploads.set(kind, localRevision);
    try {
      const value = await prepareUpload(kind);
      if (value === undefined) {
        waiting.add(kind);
        return { complete: false };
      }
      waiting.delete(kind);
      // Nothing to say to a cloud that has nothing: the keys of an account without a sync password, of which only an empty value goes up. It was sent again for every echo of the sending itself, dozens of
      // times a second for as long as the page was open (2026-12-26).
      if (value == null && !isChange && remote && remote[definition.column] == null) return { complete: true, localRevision };
      const clientTimestamp = new Date().toISOString();
      const payload = {
        user_id: user.id,
        [definition.column]: value,
        [definition.timestamp]: clientTimestamp,
        updated_at: clientTimestamp
      };
      const uploadEpoch = ++remoteWriteEpoch;
      const { data, error } = await supabase.from(TABLE).upsert(payload, { onConflict: 'user_id' }).select(REMOTE_SYNC_COLUMNS).single();
      if (error) throw error;
      if (uploadEpoch === remoteWriteEpoch) remote = data;
      const remoteUpdatedAt = data[definition.timestamp] || data.updated_at || clientTimestamp;
      let settled;
      await mutateMeta(latest => {
        settled = settleCloudUpload(latest[kind], localRevision, remoteUpdatedAt);
        return { ...latest, [kind]: settled.state };
      });
      if (settled.complete) {
        kindErrors.delete(kind);
        lastSyncedAt = Date.now();
      }
      if (kind === 'sensitive' && settled.complete && await storage.getItem(rotationKey)) {
        await storage.removeItem(rotationKey);
        clearPreviousSyncVaultKeys(username);
        await queueLocalChange('vault');
      }
      return { complete: settled.complete, localRevision };
    } finally {
      activeUploads.delete(kind);
    }
  }

  async function applyRemote(kind) {
    const definition = CLOUD_SYNC_KINDS[kind];
    if (!definition) return false;
    await refreshMeta();
    const remoteSnapshot = remote;
    const startedRevision = meta[kind]?.localRevision;
    const value = remoteSnapshot?.[definition.column];
    if (value == null && !remoteSnapshot?.[definition.timestamp]) return false;
    let hydrated = value;
    if (kind === 'config') hydrated = await assets.hydrate(value);
    if (kind === 'sensitive') {
      const key = getUnlockedSyncVaultKey(username);
      if (value != null) {
        if (!key) return false;
        hydrated = await decryptSyncVaultPayload(value, key);
      }
    }
    const timestamp = remoteSnapshot[definition.timestamp] || remoteSnapshot.updated_at;
    let applied = false;
    let cloudLacks = false;
    await withWorkspaceStorageExclusive(async () => {
      const latest = await readStoredMeta();
      meta = latest;
      if (!canCommitHydratedRemote({
        startedRevision,
        currentState: latest[kind],
        activeUpload: activeUploads.has(kind),
        remoteUnchanged: remote === remoteSnapshot
      })) return;
      if (kind === 'sensitive') {
        // Merged with what is here: a key only this device has stays, and goes up afterwards.
        const merged = mergeKeyConfigs(parseJson(await storage.getItem(keys.sensitive)), hydrated);
        cloudLacks = merged.changesRemote;
        hydrated = holdsKeys(merged.value) ? merged.value : null;
      }
      if (hydrated == null) await storage.removeItem(keys[kind]);
      else await storage.setItem(keys[kind], JSON.stringify(hydrated));
      meta = {
        ...latest,
        [kind]: { ...(latest[kind] || {}), remoteUpdatedAt: timestamp, dirty: false }
      };
      await storage.setItem(metaKey, JSON.stringify(meta));
      applied = true;
    });
    if (!applied) {
      scheduleRemoteRefresh();
      console.info('Noureon discarded a stale hydrated workspace snapshot.', { kind });
      return false;
    }
    if (kind === 'config') window.dispatchEvent(new window.CustomEvent('astra:cloud-config', { detail: hydrated }));
    if (kind === 'sensitive') {
      window.dispatchEvent(new window.CustomEvent('astra:cloud-sensitive-config', { detail: hydrated }));
      // (Without a sync password on this account nothing of the keys goes up.)
      if (cloudLacks && await readLocal('vault') && getUnlockedSyncVaultKey(username)) await queueLocalChange('sensitive');
    }
    if (kind === 'vault') {
      lockSyncVault(username);
      window.dispatchEvent(new window.CustomEvent('astra:cloud-vault', { detail: hydrated }));
    }
    return true;
  }

  async function reconcileKind(kind) {
    const definition = CLOUD_SYNC_KINDS[kind];
    if (!definition) return false;
    await refreshMeta();
    let local;
    try {
      local = await readLocal(kind);
    } catch (error) {
      // Locked (the protection with a passkey): the cloud's copy cannot be opened either until the vault is unlocked; nothing is decided now.
      if (error?.code === 'local-keys-locked') return false;
      throw error;
    }
    const remoteValue = remote?.[definition.column];
    const remoteUpdatedAt = remote?.[definition.timestamp] || remote?.updated_at;

    if (activeUploads.has(kind) || meta[kind]?.dirty) return false;
    if (remoteValue == null) {
      if (remote?.[definition.timestamp] && shouldApplyCloudRemote(meta[kind], remoteUpdatedAt)) return applyRemote(kind);
      // (The cloud was emptied and that is known here already: what is here is not news. A change is marked `dirty`, above.)
      if (remote?.[definition.timestamp] && meta[kind]?.remoteUpdatedAt) return false;
      if (local != null) return uploadKind(kind);
      return false;
    }
    if (shouldApplyCloudRemote(meta[kind], remoteUpdatedAt)) return applyRemote(kind);
    return false;
  }

  async function reconcileRemoteKinds() {
    for (const kind of Object.keys(CLOUD_SYNC_KINDS)) {
      try {
        await reconcileKind(kind);
      } catch (error) {
        console.warn(`Noureon realtime ${kind} sync failed:`, error);
      }
    }
  }

  async function upgradeSyncMetadata() {
    if (!upgradingMeta) return;
    await mutateMeta(latest => {
      if (latest.version === SYNC_META_VERSION) return latest;
      const upgraded = { ...latest };
      delete upgraded.appData;
      for (const [key, state] of Object.entries(upgraded)) {
        if (state && typeof state === 'object') {
          const nextState = { ...state };
          delete nextState.remoteUpdatedAt;
          upgraded[key] = nextState;
        }
      }
      upgraded.version = SYNC_META_VERSION;
      return upgraded;
    });
  }

  let stuck = 0;
  async function flush() {
    if (syncing || !navigator.onLine) return;
    syncing = true;
    let moved = false;
    try {
      const kinds = [...pending];
      for (const kind of kinds) {
        // One that fails does not stop the others from going; it is shown on the settings page and retried.
        try {
          const result = await uploadKind(kind);
          if (result.complete && meta[kind]?.localRevision === result.localRevision) { pending.delete(kind); moved = true; }
        } catch (error) {
          kindErrors.set(kind, String(error?.message || error));
          console.warn('Noureon cloud sync is waiting to retry:', error);
        }
      }
    } finally {
      syncing = false;
      if (realtimeDeferred) scheduleRemoteRefresh();
      // What cannot go yet (the vault is locked, the cloud refuses) is tried less and less often; a change, an unlock and the connection coming back ask at once.
      stuck = moved ? 0 : stuck + 1;
      if (pending.size) {
        clearTimeout(timer);
        timer = setTimeout(flush, Math.min(SYNC_DEBOUNCE_MS * 2 ** Math.max(0, stuck - 1), RETRY_MAX_MS));
      }
    }
  }

  async function queueLocalChange(kind) {
    if (!CLOUD_SYNC_KINDS[kind]) return false;
    stuck = 0;
    const localRevision = crypto.randomUUID();
    pending.add(kind);
    try {
      await setMeta(kind, { localRevision, dirty: true });
      const pendingKey = getCloudSyncBootstrapPendingKey(username, kind);
      if (pendingKey) {
        try { await storage.removeItem(pendingKey); } catch {}
      }
      clearTimeout(timer);
      timer = setTimeout(flush, SYNC_DEBOUNCE_MS);
      return localRevision;
    } catch (error) {
      console.warn(`Noureon could not queue ${kind} for cloud sync:`, error);
      const pendingKey = getCloudSyncBootstrapPendingKey(username, kind);
      if (pendingKey) {
        try { await storage.setItem(pendingKey, '1'); } catch {}
      }
      clearTimeout(timer);
      timer = setTimeout(flush, SYNC_DEBOUNCE_MS);
      return false;
    }
  }

  function scheduleRemoteRefresh() {
    realtimeDeferred = true;
    if (remoteRefreshTimer !== null) return;
    remoteRefreshTimer = setTimeout(() => {
      remoteRefreshTimer = null;
      queueRealtimeWork(async () => {
        if (activeUploads.size) {
          scheduleRemoteRefresh();
          return;
        }
        try {
          await fetchRemote();
          await reconcileRemoteKinds();
          realtimeDeferred = false;
        } catch (error) {
          realtimeDeferred = true;
          throw error;
        }
      });
    }, SYNC_DEBOUNCE_MS);
  }

  async function decryptRotatedSensitivePayload(payload, candidateKeys) {
    let lastError;
    for (const candidateKey of candidateKeys) {
      if (!candidateKey) continue;
      try {
        return await decryptSyncVaultPayload(payload, candidateKey);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error('No sync-vault key could decrypt the sensitive payload.');
  }

  async function handleSyncVaultUnlocked(event) {
    if (event?.detail?.username !== username) return;
    const rotation = parseJson(await storage.getItem(rotationKey));
    const previousKeys = getPreviousSyncVaultKeys(username);
    await queueLocalChange('vault');
    const rotationSensitiveRevision = rotation || previousKeys.length
      ? await queueLocalChange('sensitive')
      : null;
    try {
      await fetchRemote();
      if ((rotation || previousKeys.length) && remote?.sensitive_config) {
        const decrypted = await decryptRotatedSensitivePayload(
          remote.sensitive_config,
          [...previousKeys, getUnlockedSyncVaultKey(username)]
        );
        let kept = null;
        await withWorkspaceStorageExclusive(async () => {
          const latest = await readStoredMeta();
          if (!rotationSensitiveRevision || latest.sensitive?.localRevision !== rotationSensitiveRevision) return;
          kept = mergeKeyConfigs(parseJson(await storage.getItem(keys.sensitive)), decrypted).value;
          await storage.setItem(keys.sensitive, JSON.stringify(kept));
        });
        if (kept) {
          window.dispatchEvent(new window.CustomEvent('astra:cloud-sensitive-config', { detail: kept }));
          await queueLocalChange('sensitive');
        }
      } else if (!rotation && !previousKeys.length) {
        await reconcileKind('sensitive');
        if (!remote?.sensitive_config) await queueLocalChange('sensitive');
      }
    } catch (error) {
      console.warn('Noureon encrypted API key sync failed; the local rotation remains queued:', error);
    }
  }

  let conversationShadowSync = null;
  const conversationRefreshScheduler = createConversationRealtimeRefreshScheduler({
    getSync: () => conversationShadowSync,
    logger: console
  });
  const scheduleConversationRemoteRefresh = payload => conversationRefreshScheduler.request(payload);
  const handleOnline = () => {
    stuck = 0;
    void flush();
    scheduleConversationRemoteRefresh();
    if (realtimeDeferred) scheduleRemoteRefresh();
  };

  const kindState = (kind) => {
    if (kindErrors.has(kind)) return { state: 'failed', reason: kindErrors.get(kind) };
    if (waiting.has(kind)) return { state: 'waiting' };
    return { state: pending.has(kind) || meta[kind]?.dirty ? 'pending' : 'synced' };
  };
  /** What the settings page shows: whether each kind (config, sensitive = API keys, vault = the sync password) is up to date. */
  const getStatus = () => ({
    online: globalThis.navigator?.onLine !== false,
    syncing,
    lastSyncedAt,
    kinds: Object.fromEntries(Object.keys(CLOUD_SYNC_KINDS).map((kind) => [kind, kindState(kind)]))
  });

  const waitForRunningFlush = async () => {
    for (let waited = 0; syncing && waited < 150; waited += 1) await new Promise((resolve) => setTimeout(resolve, 100));
  };

  /**
   * "Sync now": sends what is waiting, fetches what the cloud has and applies it (the newer side wins, as always), sends what
   * that queued, and says how it stands. The conversations sync by their own way: they are brought in too, and looked over against the cloud (cloud-sync-v2-check.js).
   */
  async function syncNow() {
    if (globalThis.navigator?.onLine === false) return { ok: false, reason: 'offline', status: getStatus() };
    kindErrors.clear();
    await waitForRunningFlush();
    await flush();
    try {
      await fetchRemote();
      for (const kind of Object.keys(CLOUD_SYNC_KINDS)) {
        try {
          await reconcileKind(kind);
        } catch (error) {
          kindErrors.set(kind, String(error?.message || error));
          console.warn(`Noureon ${kind} sync failed:`, error);
        }
      }
    } catch (error) {
      for (const kind of Object.keys(CLOUD_SYNC_KINDS)) kindErrors.set(kind, String(error?.message || error));
      console.warn('Noureon could not reach the cloud:', error);
    }
    await waitForRunningFlush();
    await flush();
    await conversationShadowSync?.refresh?.({ check: 'now' });
    await refreshMeta();
    const status = getStatus();
    const ok = Object.values(status.kinds).every((entry) => entry.state === 'synced');
    if (ok) lastSyncedAt = Date.now();
    return { ok, status: getStatus() };
  }

  const api = { enabled: true, queueLocalChange, flush, getStatus, syncNow, refresh: async () => {
    await fetchRemote();
    for (const kind of Object.keys(CLOUD_SYNC_KINDS)) await reconcileKind(kind);
  } };
  if (bootstrapQueue?.handoff) await bootstrapQueue.handoff(api);
  else provideService(SERVICES.workspaceSync, api);
  window.addEventListener('online', handleOnline);
  window.addEventListener('astra:sync-vault-unlocked', handleSyncVaultUnlocked);
  // The unlock kept on this device (until the person locks or signs out): the vault opens by itself, so a new visit does not ask for the sync password again.
  const restoredUnlock = await restoreRememberedSyncVault({ storage, username });
  // The protection of the keys with a passkey (for an account that turned it on; otherwise nothing shows): when a key is needed while they are locked, a text says to unlock them in the settings.
  void import('../runtime/security/local-key-runtime.js').then((module) => module.startLocalKeyRuntime({ window, storage, username, supabase })).catch((error) => console.warn('The protection of the keys did not start.', error));
  if (bootstrapQueue?.takePendingVaultUnlock?.()) {
    await handleSyncVaultUnlocked({ detail: { username } });
  } else if (restoredUnlock) {
    // The page is told like for any unlock (it reads the API keys that were locked when it started, and the sync goes on).
    window.dispatchEvent(new window.CustomEvent('astra:sync-vault-unlocked', { detail: { username } }));
  }

  const handleWorkspaceRealtimeChange = payload => {
    queueRealtimeWork(async () => {
      // A long value that did not change may be left out of what the database tells of a change; it must not be taken for one that was deleted. The whole row is asked for then.
      if (Object.values(CLOUD_SYNC_KINDS).some(({ column, timestamp }) => payload.new?.[column] == null && payload.new?.[timestamp])) {
        scheduleRemoteRefresh();
        return;
      }
      remoteWriteEpoch += 1;
      remote = payload.new;
      if (activeUploads.size) {
        scheduleRemoteRefresh();
        return;
      }
      await reconcileRemoteKinds();
    });
  };
  const realtimeChannel = supabase
    .channel(`user-workspace:${user.id}`)
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: TABLE,
      filter: `user_id=eq.${user.id}`
    }, handleWorkspaceRealtimeChange)
    .on('postgres_changes', {
      event: 'UPDATE',
      schema: 'public',
      table: TABLE,
      filter: `user_id=eq.${user.id}`
    }, handleWorkspaceRealtimeChange)
    .subscribe(status => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn('Noureon realtime subscription needs to reconnect:', status);
      }
    });

  const conversationRealtimeChannel = supabase
    .channel(`user-conversations:${user.id}`)
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'workspace_conversations',
      filter: `user_id=eq.${user.id}`
    }, scheduleConversationRemoteRefresh)
    .on('postgres_changes', {
      event: 'UPDATE',
      schema: 'public',
      table: 'workspace_conversations',
      filter: `user_id=eq.${user.id}`
    }, scheduleConversationRemoteRefresh)
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'workspace_tombstones',
      filter: `user_id=eq.${user.id}`
    }, scheduleConversationRemoteRefresh)
    .subscribe(status => {
      if (status === 'SUBSCRIBED') {
        scheduleConversationRemoteRefresh();
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.warn('Noureon conversation realtime subscription needs to reconnect:', status);
      }
    });

  try {
    await fetchRemote();
    await upgradeSyncMetadata();
    for (const kind of Object.keys(CLOUD_SYNC_KINDS)) await reconcileKind(kind);
    for (const kind of Object.keys(CLOUD_SYNC_KINDS)) if (meta[kind]?.dirty) pending.add(kind);
    if (pending.size) timer = setTimeout(flush, 0);
  } catch (error) {
    console.warn('Noureon cloud sync is unavailable until its database migration is installed:', error);
  }
  conversationShadowSync = (deps.initializeConversationShadowSync || initializeConversationShadowSync)({
    window,
    supabase,
    storage,
    user,
    username,
    assetTransport: assets,
    getWorkspaceStore
  });
  try {
    await conversationShadowSync.ready;
  } catch (error) {
    console.warn('Noureon conversation refresh did not block local runtime startup:', error);
  }
  conversationRefreshScheduler.resume();
  api.stop = () => {
    window.removeEventListener?.('online', handleOnline);
    conversationRefreshScheduler.stop();
    withdrawService(SERVICES.cloudAssets, cloudAssetRuntime);
    conversationShadowSync.stop();
    return Promise.all([
      supabase.removeChannel(realtimeChannel),
      supabase.removeChannel(conversationRealtimeChannel)
    ]);
  };
  return api;
}
