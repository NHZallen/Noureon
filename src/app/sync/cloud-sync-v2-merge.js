// How the local workspace and the cloud's rows are put together (Sync V2): the message ids of an upload made to match the ones the cloud
// already has, a conversation whose folder change waits, and the merge of a cloud workspace into a local one (with the entities changed
// here kept as they are).

import { mergeConversationVersions, mergeFields, mergeWorkspaceAppData } from './cloud-sync-versioning.js';
import { messageSequenceKey } from './cloud-sync-v2-shared.js';

export function preserveDeferredConversationFolderRows(encoded, baseline, deferredIds) {
  if (!deferredIds.size) return encoded;
  const baselineById = new Map((baseline?.conversations || []).map(row => [row?.id, row]));
  const encodedIds = new Set();
  const conversations = (encoded?.conversations || []).map(row => {
    if (!row?.id || !deferredIds.has(row.id)) return row;
    encodedIds.add(row.id);
    const baselineRow = baselineById.get(row.id);
    const currentFolderId = row.folder_id || null;
    const baselineFolderId = baselineRow?.folder_id || null;
    if (currentFolderId === baselineFolderId) {
      deferredIds.delete(row.id);
      return row;
    }
    const metadata = { ...(row.metadata || {}) };
    const baselineLegacyFolderId = baselineRow?.metadata?.legacyFolderId || baselineFolderId;
    if (baselineLegacyFolderId) metadata.legacyFolderId = baselineLegacyFolderId;
    else delete metadata.legacyFolderId;
    return { ...row, folder_id: baselineFolderId, metadata };
  });
  for (const id of deferredIds) {
    if (!encodedIds.has(id)) deferredIds.delete(id);
  }
  return { ...encoded, conversations };
}

// (An id made from the place and the time of a message that had none: codecs `deterministicUuid`.)
const isMadeId = id => String(id || '')[14] === '5';
const sameMoment = (left, right) => { const at = Date.parse(left || ''); return Number.isFinite(at) && at === Date.parse(right || ''); };

/**
 * The rows of an upload with the ids the cloud has. `safe: false` when that cannot be told, or (reason 'place-taken') when somebody else's message stands where one of this device would go: the two have to be
 * put together first (cloud-sync-v2-controller.js), or one would be written over the other.
 */
export function reconcileEncodedMessageIds(encoded, baseline) {
  const remoteIdByKey = new Map();
  const remoteRowById = new Map();
  const remoteKeyById = new Map();
  const remoteDeletedIds = new Set();
  for (const row of baseline?.messages || []) {
    const key = messageSequenceKey(row);
    if (!key || !row?.id || remoteIdByKey.has(key)) {
      return { encoded, safe: false, reason: 'ambiguous-remote-message-sequence' };
    }
    const existingKey = remoteKeyById.get(row.id);
    if (existingKey && existingKey !== key) {
      return { encoded, safe: false, reason: 'ambiguous-remote-message-id' };
    }
    remoteIdByKey.set(key, row.id);
    remoteKeyById.set(row.id, key);
    remoteRowById.set(row.id, row);
    if (row.deleted_at) remoteDeletedIds.add(row.id);
  }

  const cutOf = new Map((encoded?.conversations || []).map(row => [row?.id, Date.parse(row?.metadata?.messagesCutAt || '')]));
  const localIds = new Set((encoded?.messages || []).map(row => row?.id));
  // The message of the cloud at a place, and one of this device that goes there: the same one under another id (it takes the cloud's), or one that is no longer meant to be there (deleted, or from before the cut
  // of an edit). That one is put aside (cloud-sync-v2-delta.js markCutMessagesDeleted), and the new one keeps its own id: it used to take the other's, and a device that still had the old message took the two
  // for one (NOU-284).
  const isSame = (row, other) => row.role === other.role && (JSON.stringify(row.parts) === JSON.stringify(other.parts) || (sameMoment(row.created_at, other.created_at) && (isMadeId(row.id) || isMadeId(other.id))));
  const isAway = (row, other) => Boolean(other.deleted_at) || Date.parse(other.created_at || '') <= cutOf.get(row.conversation_id);
  const localKeys = new Set();
  const finalLocalIds = new Set();
  const messages = [];
  for (const row of encoded?.messages || []) {
    const key = messageSequenceKey(row);
    const remoteOwnerKey = row?.id ? remoteKeyById.get(row.id) : null;
    // The cloud moved this message out of its place and deleted it (the server's reply took the place, or another device cut it away): the
    // cloud's deletion stands, so the stale local copy is left out of the upload instead of stopping the whole sync.
    if (remoteOwnerKey && key && remoteOwnerKey !== key && remoteDeletedIds.has(row.id)) continue;
    if (!key || !row?.id || localKeys.has(key)) {
      return { encoded, safe: false, reason: 'ambiguous-local-message-sequence' };
    }
    localKeys.add(key);
    const remoteId = remoteIdByKey.get(key);
    // (A message that moved: another one was put before it. The message that stands at its new place moves too, being one of this chat here.)
    const other = remoteId && remoteId !== row.id && !localIds.has(remoteId) ? remoteRowById.get(remoteId) : null;
    const takes = Boolean(other && !remoteOwnerKey && !other.deleted_at && isSame(row, other));
    if (other && !takes && !isAway(row, other)) {
      return { encoded, safe: false, reason: 'place-taken' };
    }
    const finalId = takes ? remoteId : row.id;
    if (finalLocalIds.has(finalId)) {
      return { encoded, safe: false, reason: 'duplicate-reconciled-message-id' };
    }
    finalLocalIds.add(finalId);
    messages.push(finalId !== row.id ? { ...row, id: finalId } : row);
  }
  return { encoded: { ...encoded, messages }, safe: true, reason: null };
}

/** `baseOf`: mergeWorkspaceAppData. `asSent: true`: everything here is as it was sent (the journal is clean), so whatever differs was changed by the cloud. */
export function mergeWorkspacePreservingLocalTopLevel(local = {}, remote = {}, { asSent = false, baseOf = asSent ? conversation => conversation : undefined } = {}) {
  return { ...local, ...mergeWorkspaceAppData(local, remote, { baseOf }) };
}

// `entity` as it was before this device changed the fields `names`: what those were does not matter, only that they were something else (mergeFields).
const CHANGED = Object.freeze({ changedHere: true });
const baseFrom = (entity, names) => (names && entity ? { ...entity, ...Object.fromEntries(names.map(name => [name, CHANGED])) } : null);

/** `dirtyFields`: which fields of the things changed here were changed (cloud-sync-journal.js); one of which that is not known is kept as this device has it, as a whole. */
export function mergeRemoteIntoEntityDirtyLocal(local = {}, remote = {}, dirtyEntities = {}, dirtyFields = {}) {
  const changedHere = new Set(dirtyEntities.conversations || []);
  // (A chat that is not named as changed here is as it was sent, when the names are all known.)
  const normallyMerged = mergeWorkspacePreservingLocalTopLevel(local, remote, {
    baseOf: conversation => (changedHere.has(conversation?.id) ? baseFrom(conversation, dirtyFields.conversations?.[conversation.id]) : dirtyEntities.unknown === false ? conversation : null)
  });
  const localConversations = new Map((local.conversations || []).map(item => [item?.id, item]));
  const remoteConversations = new Map((remote.conversations || []).map(item => [item?.id, item]));
  const dirtyFolderIds = new Set(dirtyEntities.folders || []);
  const dirtyAstraIds = new Set(dirtyEntities.astras || []);
  const conversations = normallyMerged.conversations.map(preferred => {
    if (!changedHere.has(preferred?.id) || dirtyFields.conversations?.[preferred.id]) return preferred;
    const localConversation = localConversations.get(preferred?.id);
    const remoteConversation = remoteConversations.get(preferred?.id);
    if (!localConversation || !remoteConversation) return preferred;
    const stateResolved = mergeConversationVersions(localConversation, remoteConversation);
    const merged = {
      ...remoteConversation,
      ...localConversation,
      messages: preferred.messages
    };
    merged.deletedAt = stateResolved.deletedAt || null;
    if (stateResolved.stateUpdatedAt !== undefined) {
      merged.stateUpdatedAt = stateResolved.stateUpdatedAt;
    }
    merged.trashStateUpdatedAt = stateResolved.trashStateUpdatedAt || stateResolved.deletedAt || null;
    if (Boolean(localConversation.deletedAt) !== Boolean(remoteConversation.deletedAt)) {
      merged.folderId = stateResolved.folderId || null;
      merged.archived = Boolean(stateResolved.archived);
    }
    return merged;
  });
  const localFolders = new Map((local.folders || []).map(item => [item?.id, item]));
  const remoteFolders = new Map((remote.folders || []).map(item => [item?.id, item]));
  const folders = normallyMerged.folders.map(folder => {
    const selected = dirtyFolderIds.has(folder?.id) && localFolders.has(folder.id)
      ? remoteFolders.has(folder.id) && dirtyFields.folders?.[folder.id]
        ? mergeFields(baseFrom(localFolders.get(folder.id), dirtyFields.folders[folder.id]), localFolders.get(folder.id), remoteFolders.get(folder.id), ['conversationIds', 'isOpen'])
        : localFolders.get(folder.id)
      : folder;
    return {
      ...selected,
      conversationIds: conversations
        .filter(conversation => conversation?.folderId === folder?.id && !conversation.deletedAt)
        .map(conversation => conversation.id)
    };
  });
  const localAstras = new Map((local.astras || []).map(item => [item?.id, item]));
  const remoteAstras = new Map((remote.astras || []).map(item => [item?.id, item]));
  const astras = normallyMerged.astras.map(astra => {
    if (!dirtyAstraIds.has(astra?.id) || !localAstras.has(astra.id)) return astra;
    const base = baseFrom(localAstras.get(astra.id), dirtyFields.astras?.[astra.id]);
    return base && remoteAstras.has(astra.id) ? mergeFields(base, localAstras.get(astra.id), remoteAstras.get(astra.id)) : localAstras.get(astra.id);
  });
  return {
    ...normallyMerged,
    conversations,
    folders,
    astras
  };
}
