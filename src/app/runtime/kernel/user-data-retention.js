import { getCloudCopyPrefix } from '../../sync/cloud-sync-v2-copy.js';
import { getWorkspaceV2Keys } from './workspace-store-v2.js';

export const STORAGE_OWNER_KEY = 'chat_storageOwnerUser';

export function getStoredUserWorkspaceKeys(username) {
  if (!username) return [];
  return [
    `chatUser_${username}`,
    `chatConfig_v_v8.6_${username}`,
    `chatAppData_v8.6_${username}`,
    `chatSensitiveConfig_v1_${username}`,
    `chatSyncVault_v1_${username}`,
    `chatSyncVaultRecovery_v1_${username}`,
    `chatSyncVaultRemembered_v1_${username}`,
    `chatSyncVaultRotationPending_v1_${username}`,
    `chatCloudSyncMeta_v1_${username}`,
    `chatCloudSyncJournal_v1_${username}`,
    // (What the sync has read of the cloud: with every message, so it goes with its owner like the workspace itself.)
    `chatCloudSyncRemoteBaseline_v1_${username}`,
    `chatCloudSyncRemoteUnapplied_v1_${username}`,
    `chatCloudSyncChecked_v1_${username}`,
    `chatImageKeysChecked_v1_${username}`,
    `chatCloudSyncBootstrapPending_v1_${username}_config`,
    `chatCloudSyncBootstrapPending_v1_${username}_sensitive`,
    `chatCloudSyncBootstrapPending_v1_${username}_vault`,
    `chatCloudAppDataBase_v1_${username}`,
    `chatRecoveryBackup_v1_${username}`,
    `chatFolderUiState_v1_${username}`
  ];
}

export async function removeStoredUserWorkspace({
  username,
  removeItem,
  storageAdapter
} = {}) {
  if (!username || typeof removeItem !== 'function') return;
  for (const key of getStoredUserWorkspaceKeys(username)) {
    await removeItem(key);
  }
  await storageAdapter?.removeItemsByPrefix?.(`generatedImage:${username}:`);
  // The workspace kept as one record per conversation (workspace-store-v2.js).
  await storageAdapter?.removeItemsByPrefix?.(getWorkspaceV2Keys(username).prefix);
  await storageAdapter?.removeItemsByPrefix?.(getCloudCopyPrefix(username));
}

export async function reconcileStoredWorkspaceOwner({
  nextUsername,
  getItem,
  setItem,
  removeItem,
  storageAdapter
} = {}) {
  if (!nextUsername || typeof getItem !== 'function' || typeof setItem !== 'function') return;
  const previousUsername = await getItem(STORAGE_OWNER_KEY);
  if (previousUsername && previousUsername !== nextUsername) {
    await removeStoredUserWorkspace({
      username: previousUsername,
      removeItem,
      storageAdapter
    });
  }
  if (previousUsername !== nextUsername) await setItem(STORAGE_OWNER_KEY, nextUsername);
}
