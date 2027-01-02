import { mergeConversationVersions } from './cloud-sync-versioning.js';
import { normalizeSources } from '../runtime/projects/project-source-model.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MESSAGE_STATUSES = new Set(['streaming', 'complete', 'error']);
const MESSAGE_ROLES = new Set(['user', 'model', 'system']);
const CLOUD_ASSET_MARKER = '__astraCloudAsset';

function toIsoTimestamp(value, fallback) {
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : fallback;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalize(value[key])]));
}

function canonicalizeTimestamp(value) {
  const parsed = Date.parse(value || '');
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : value;
}

function canonicalizeFirstValidTimestamp(...values) {
  for (const value of values) {
    const parsed = Date.parse(value || '');
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();
  }
  return null;
}

function canonicalizeShadowRow(value) {
  // A folder written before projects has no instructions and is not pinned: the same as an empty text and no pin.
  const source = value && typeof value === 'object' && 'text_color' in value && (value.instructions == null || value.pinned == null || value.sources == null || value.memory_scope == null)
    ? { ...value, instructions: value.instructions ?? '', pinned: value.pinned ?? false, sources: value.sources ?? [], memory_scope: value.memory_scope ?? 'default' }
    : value;
  const row = canonicalize(source || {});
  // A message the server wrote without any notes has none (null), the page's copy has an empty list of them: the same. Taken for a change, the page sent its old copy of the message again (NOU-284).
  if ('parts' in row && row.metadata == null) row.metadata = {};
  for (const key of ['created_at', 'updated_at', 'deleted_at']) {
    if (row[key]) row[key] = canonicalizeTimestamp(row[key]);
  }
  if (row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)) {
    for (const key of ['clientUpdatedAt', 'stateUpdatedAt', 'trashStateUpdatedAt', 'messagesCutAt']) {
      if (row.metadata[key]) row.metadata[key] = canonicalizeTimestamp(row.metadata[key]);
    }
    if (row.metadata.trashStateUpdatedAt == null) delete row.metadata.trashStateUpdatedAt;
  }
  return row;
}

function isCloudAssetMarker(value) {
  return Boolean(value && typeof value === 'object' && value[CLOUD_ASSET_MARKER]);
}

function sanitizePartForShadow(part = {}) {
  const output = { ...part };
  if (part.inlineData) {
    const { data, cloudAssetPending, ...metadata } = part.inlineData;
    output.inlineData = { ...metadata };
    if (isCloudAssetMarker(data)) {
      output.inlineData.data = data;
    } else if (data || cloudAssetPending) {
      output.inlineData.cloudAssetPending = true;
    }
  }
  // A file made in Advanced mode: like an attachment, its bytes travel as a
  // cloud asset, never in the shadow row.
  if (part.sandboxFile) {
    const { data, cloudAssetPending, ...metadata } = part.sandboxFile;
    output.sandboxFile = { ...metadata };
    if (isCloudAssetMarker(data)) {
      output.sandboxFile.data = data;
    } else if (data || cloudAssetPending) {
      output.sandboxFile.cloudAssetPending = true;
    }
  }
  if (part.generatedImage) {
    const { cloudAsset, _zipRef: _zipRef, cloudAssetPending, ...descriptor } = part.generatedImage;
    output.generatedImage = { ...descriptor };
    if (isCloudAssetMarker(cloudAsset)) {
      output.generatedImage.cloudAsset = cloudAsset;
    } else if (cloudAsset || cloudAssetPending || descriptor.storageKey) {
      output.generatedImage.cloudAssetPending = true;
    }
  }
  return output;
}

function conversationMetadata(conversation = {}) {
  const trashStateUpdatedAt = canonicalizeFirstValidTimestamp(
    conversation.trashStateUpdatedAt,
    conversation.deletedAt
  );
  return {
    genConfig: conversation.genConfig || null,
    imageConfig: conversation.imageConfig || null,
    council: conversation.council || null,
    // How much each model thinks in this conversation (src/app/runtime/shell/reasoning-memory.js): the level of the model it is on, and the one chosen for each model.
    ...(conversation.reasoningEffort ? { reasoningEffort: conversation.reasoningEffort } : {}),
    ...(conversation.reasoningEfforts && typeof conversation.reasoningEfforts === 'object' && Object.keys(conversation.reasoningEfforts).length ? { reasoningEfforts: conversation.reasoningEfforts } : {}),
    isRenamed: Boolean(conversation.isRenamed),
    astrasId: conversation.astrasId || null,
    isWebSearchEnabled: Boolean(conversation.isWebSearchEnabled),
    isTemporary: Boolean(conversation.isTemporary),
    isNaming: false,
    ...(!conversation.deletedAt && conversation.folderId
      ? { legacyFolderId: conversation.folderId }
      : {}),
    ...(conversation.messagesCutAt ? { messagesCutAt: conversation.messagesCutAt } : {}),
    // Made from a link someone shared (src/app/runtime/share/): kept for good, the tag "from a share" is drawn from it.
    ...marksOf(conversation),
    clientUpdatedAt: conversation.lastUpdatedAt || conversation.updatedAt || null,
    stateUpdatedAt: conversation.stateUpdatedAt || conversation.lastUpdatedAt || conversation.updatedAt || null,
    ...(trashStateUpdatedAt ? { trashStateUpdatedAt } : {})
  };
}

// councilTurn: a message sent to a council, so that a conversation stays known as a council's after it is opened again or comes from another device.
// memoryUsed, memoryUpdated: the notes of the memory that were given to the model for a reply and the changes it made (ids), shown under the reply. memoryHistory: the conversations it looked into ({ id, title, at }), shown in the sources.
// scheduledTask: the scheduled task whose run this message is ({ id, title, at }); scheduleUpdates: the tasks the model made or changed in this reply (src/app/ui/schedule/schedule-marks.js).
// spaceUpdates: the spaces the model made or changed in this reply (src/app/ui/spaces/space-card.js).
// besidePage: the page that was beside the side panel of the extension when the message was sent ({ title, url }).
// uiState: what the person has set in the interactive panels of a reply (src/shared/apps/app-state.js).
// What a conversation keeps for good about where it came from: made from a link someone shared (src/app/runtime/share/) or as a branch of another conversation (src/app/runtime/branch/).
const marksOf = (source) => Object.fromEntries(['sharedFrom', 'branchedFrom', 'sharedProject'].filter((key) => source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])).map((key) => [key, source[key]]));
const KEPT_MESSAGE_METADATA = ['visionCheck', 'visionChecked', 'serverError', 'replyNotice', 'councilTurn', 'steer', 'besidePage', 'memoryUsed', 'memoryUpdated', 'memoryHistory', 'projectFilesUsed', 'uiState', 'scheduledTask', 'scheduleUpdates', 'spaceUpdates'];
const KEPT_METADATA_CHARS = 20_000;

function messageMetadata(message = {}) {
  const historySourceConversationIds = [...new Set(
    (Array.isArray(message?.metadata?.historySourceConversationIds)
      ? message.metadata.historySourceConversationIds
      : [])
      .map((id) => String(id || '').trim())
      .filter(isUuid)
  )];
  const metadata = historySourceConversationIds.length > 0 ? { historySourceConversationIds } : {};
  // What the visual check and the server leave on a message: kept in the cloud too, or a copy that comes back from it loses the label of a
  // checked reply, the marks of the decks already checked, and the error a reply ended with.
  for (const key of KEPT_MESSAGE_METADATA) {
    const value = message?.metadata?.[key];
    if (value && typeof value === 'object' && JSON.stringify(value).length <= KEPT_METADATA_CHARS) metadata[key] = value;
  }
  return metadata;
}

function folderFromRow(row = {}, conversationIds = []) {
  return {
    id: row.id,
    name: row.name || 'Folder',
    conversationIds,
    color: row.color || 'gray',
    icon: row.icon || 'default',
    textColor: row.text_color || row.textColor || 'gray',
    // The instructions of the project (a folder of an older version has none).
    instructions: typeof row.instructions === 'string' ? row.instructions : '',
    pinned: row.pinned === true,
    sources: normalizeSources(row.sources),
    // Where the notes of its chats are kept: 'project' (only in this project) or 'default' (the memory of the account); set when the project is made and never changed.
    memoryScope: row.memory_scope === 'project' ? 'project' : 'default',
    deletedAt: row.deleted_at || null
  };
}

function conversationFromRow(row = {}, messages = []) {
  const metadata = row.metadata || {};
  return {
    id: row.id,
    title: row.title || 'New chat',
    model: row.model || 'unknown',
    provider: row.provider || 'unknown',
    messages,
    archived: Boolean(row.archived),
    pinned: Boolean(row.pinned),
    folderId: row.deleted_at ? null : row.folder_id || metadata.legacyFolderId || null,
    createdAt: canonicalizeTimestamp(row.created_at) || new Date(0).toISOString(),
    lastUpdatedAt: canonicalizeTimestamp(metadata.clientUpdatedAt || row.updated_at || row.created_at),
    stateUpdatedAt: canonicalizeTimestamp(metadata.stateUpdatedAt || metadata.clientUpdatedAt || row.updated_at || row.created_at),
    trashStateUpdatedAt: canonicalizeFirstValidTimestamp(metadata.trashStateUpdatedAt, row.deleted_at),
    deletedAt: row.deleted_at || null,
    genConfig: metadata.genConfig || null,
    imageConfig: metadata.imageConfig || null,
    council: metadata.council || null,
    ...(typeof metadata.reasoningEffort === 'string' && metadata.reasoningEffort ? { reasoningEffort: metadata.reasoningEffort } : {}),
    ...(metadata.reasoningEfforts && typeof metadata.reasoningEfforts === 'object' && !Array.isArray(metadata.reasoningEfforts) ? { reasoningEfforts: metadata.reasoningEfforts } : {}),
    isRenamed: Boolean(metadata.isRenamed),
    astrasId: metadata.astrasId || null,
    isWebSearchEnabled: Boolean(metadata.isWebSearchEnabled),
    isTemporary: Boolean(metadata.isTemporary),
    isNaming: false,
    ...(canonicalizeTimestamp(metadata.messagesCutAt) ? { messagesCutAt: canonicalizeTimestamp(metadata.messagesCutAt) } : {}),
    ...marksOf(metadata)
  };
}

function messageFromRow(row = {}) {
  const metadata = messageMetadata({ metadata: row.metadata });
  return {
    id: row.id,
    role: MESSAGE_ROLES.has(row.role) ? row.role : 'model',
    parts: Array.isArray(row.parts) ? row.parts : [],
    status: row.status === 'error' ? 'error' : 'complete',
    createdAt: canonicalizeTimestamp(row.created_at) || new Date(0).toISOString(),
    deletedAt: row.deleted_at || null,
    ...(Object.keys(metadata).length > 0 ? { metadata } : {})
  };
}

function astraFromRow(row = {}) {
  const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
  return {
    ...metadata,
    id: row.id,
    name: row.name || 'Noura',
    description: row.description || '',
    instructions: row.instructions || '',
    avatarUrl: metadata.avatarUrl ?? null,
    officialId: metadata.officialId ?? null,
    lastUpdatedAt: canonicalizeTimestamp(row.updated_at) || new Date(0).toISOString()
  };
}

function encodeAstraShadow(astra = {}, userId) {
  if (!isUuid(astra.id) || !isUuid(userId)) return null;
  const {
    id,
    name,
    description,
    instructions,
    lastUpdatedAt: _lastUpdatedAt,
    updatedAt: _updatedAt,
    deletedAt: _deletedAt,
    ...metadata
  } = astra;
  return {
    id,
    user_id: userId,
    name: String(name || 'Noura'),
    description: String(description || ''),
    instructions: String(instructions || ''),
    metadata: canonicalize(metadata)
  };
}

function uniqueWorkspaceConversations(conversations = []) {
  const byId = new Map();
  const unique = [];
  for (const conversation of conversations || []) {
    if (!conversation?.id) continue;
    const id = String(conversation.id);
    const existing = byId.get(id);
    if (!existing) {
      byId.set(id, conversation);
      unique.push(conversation);
      continue;
    }
    const selected = mergeConversationVersions(existing, conversation);
    if (selected !== existing) {
      byId.set(id, selected);
      const index = unique.indexOf(existing);
      if (index >= 0) unique[index] = selected;
    }
  }
  return unique;
}

function messageContentSize(row = {}) {
  return JSON.stringify(row.parts || []).length;
}

function messageRank(row = {}) {
  return [
    row.deleted_at ? 0 : 1,
    row.status === 'complete' ? 2 : row.status === 'error' ? 1 : 0,
    messageContentSize(row),
    Date.parse(row.created_at || 0) || 0
  ];
}

function preferMessageRow(left, right) {
  const leftRank = messageRank(left);
  const rightRank = messageRank(right);
  for (let index = 0; index < leftRank.length; index += 1) {
    if (leftRank[index] !== rightRank[index]) return leftRank[index] > rightRank[index] ? left : right;
  }
  return right || left;
}

async function uniqueWorkspaceMessages(rows = [], cryptoProvider = globalThis.crypto) {
  const byConversationSequence = new Map();
  for (const row of rows || []) {
    if (!row?.conversation_id) continue;
    const key = `${row.conversation_id}:${row.sequence}`;
    const existing = byConversationSequence.get(key);
    byConversationSequence.set(key, existing ? preferMessageRow(existing, row) : row);
  }

  const seenIds = new Set();
  const unique = [];
  for (const row of byConversationSequence.values()) {
    let nextRow = row;
    let id = row.id;
    if (seenIds.has(id)) {
      let collisionIndex = 0;
      do {
        id = await deterministicUuid(JSON.stringify(canonicalize({
          originalId: row.id,
          conversationId: row.conversation_id,
          sequence: row.sequence,
          role: row.role,
          createdAt: row.created_at,
          collisionIndex
        })), cryptoProvider);
        collisionIndex += 1;
      } while (seenIds.has(id));
      nextRow = { ...row, id };
    }
    seenIds.add(id);
    unique.push(nextRow);
  }
  return unique;
}

export function isUuid(value) {
  return UUID_PATTERN.test(String(value || ''));
}

export async function deterministicUuid(value, cryptoProvider = globalThis.crypto) {
  if (!cryptoProvider?.subtle) throw new Error('Web Crypto is required for deterministic message IDs.');
  const digest = await cryptoProvider.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  const bytes = new Uint8Array(digest).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function encodeConversationShadow({
  conversation,
  userId,
  cryptoProvider = globalThis.crypto
} = {}) {
  if (!isUuid(conversation?.id) || !isUuid(userId)) return null;
  const createdAt = toIsoTimestamp(conversation.createdAt, new Date(0).toISOString());
  const updatedAt = toIsoTimestamp(
    conversation.lastUpdatedAt || conversation.updatedAt,
    createdAt
  );
  const conversationRow = {
    id: conversation.id,
    user_id: userId,
    folder_id: null,
    title: String(conversation.title || 'New chat'),
    summary: '',
    model: String(conversation.model || 'unknown'),
    provider: String(conversation.provider || 'unknown'),
    metadata: conversationMetadata(conversation),
    archived: conversation.deletedAt ? false : Boolean(conversation.archived),
    pinned: Boolean(conversation.pinned),
    created_at: createdAt,
    deleted_at: conversation.deletedAt || null
  };
  const messages = [];
  for (let sequence = 0; sequence < (conversation.messages || []).length; sequence += 1) {
    const message = conversation.messages[sequence] || {};
    const role = MESSAGE_ROLES.has(message.role) ? message.role : 'model';
    const messageCreatedAt = toIsoTimestamp(
      message.createdAt,
      new Date(Date.parse(createdAt) + sequence).toISOString()
    );
    const parts = (message.parts || []).map(sanitizePartForShadow);
    const seed = JSON.stringify(canonicalize({
      conversationId: conversation.id,
      sequence,
      role,
      createdAt: messageCreatedAt
    }));
    const id = isUuid(message.id) ? message.id : await deterministicUuid(seed, cryptoProvider);
    messages.push({
      id,
      user_id: userId,
      conversation_id: conversation.id,
      role,
      parts,
      metadata: messageMetadata(message),
      status: MESSAGE_STATUSES.has(message.status)
        ? message.status
        : message.error ? 'error' : 'complete',
      sequence,
      created_at: messageCreatedAt,
      deleted_at: message.deletedAt || null
    });
  }
  return { conversation: conversationRow, messages, clientUpdatedAt: updatedAt };
}

export async function encodeWorkspaceConversationShadow({
  workspace = {},
  userId,
  cryptoProvider = globalThis.crypto
} = {}) {
  const folderIds = new Set((workspace.folders || [])
    .map(folder => folder?.id)
    .filter(isUuid));
  const folders = (workspace.folders || [])
    .filter(folder => isUuid(folder?.id))
    .map(folder => ({
      id: folder.id,
      user_id: userId,
      name: String(folder.name || 'Folder'),
      color: String(folder.color || 'gray'),
      icon: String(folder.icon || 'default'),
      text_color: String(folder.textColor || folder.text_color || 'gray'),
      instructions: String(folder.instructions || ''),
      pinned: folder.pinned === true,
      sources: normalizeSources(folder.sources),
      memory_scope: folder.memoryScope === 'project' ? 'project' : 'default',
      deleted_at: folder.deletedAt || null
    }));
  const conversations = [];
  const messages = [];
  const astras = (workspace.astras || [])
    .map(astra => encodeAstraShadow(astra, userId))
    .filter(Boolean);
  const skippedConversationIds = [];
  for (const conversation of uniqueWorkspaceConversations(workspace.conversations || [])) {
    if (conversation?.retentionMode === 'ephemeral') continue;
    if (conversation?.isTemporary && !(conversation.messages?.length)) continue;
    const encoded = await encodeConversationShadow({ conversation, userId, cryptoProvider });
    if (!encoded) {
      skippedConversationIds.push(conversation?.id || null);
      continue;
    }
    const encodedFolderId = !conversation.deletedAt && folderIds.has(conversation.folderId)
      ? conversation.folderId
      : null;
    encoded.conversation.folder_id = encodedFolderId;
    if (encodedFolderId) {
      encoded.conversation.metadata.legacyFolderId = encodedFolderId;
    } else {
      delete encoded.conversation.metadata.legacyFolderId;
    }
    conversations.push(encoded.conversation);
    messages.push(...encoded.messages);
  }
  return {
    folders,
    conversations,
    messages: await uniqueWorkspaceMessages(messages, cryptoProvider),
    astras,
    skippedConversationIds
  };
}

export function shadowRowsEqual(left, right) {
  return JSON.stringify(canonicalizeShadowRow(left)) === JSON.stringify(canonicalizeShadowRow(right));
}

export function getShadowRowDifferingFields(left, right) {
  const local = canonicalizeShadowRow(left);
  const remote = canonicalizeShadowRow(right);
  const keys = [...new Set([...Object.keys(local), ...Object.keys(remote)])].sort();
  return keys.filter(key => JSON.stringify(local[key]) !== JSON.stringify(remote[key]));
}

const isPlain = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const differingKeys = (left, right) => [...new Set([...Object.keys(left), ...Object.keys(right)])].sort().filter(key => JSON.stringify(left[key]) !== JSON.stringify(right[key]));

/**
 * The fields of an upload row that are not as the cloud's row had them: 'title', or 'metadata.council' for one entry of the metadata. Sent along as `changed`, so that the database puts only these over what it
 * has: another device may have changed the others since (upsert_workspace_conversations, upsert_workspace_folders; NOU-284).
 */
export function nameChangedFields(row, cloudRow) {
  const local = canonicalizeShadowRow(row);
  const cloud = canonicalizeShadowRow(cloudRow);
  return differingKeys(local, cloud).filter(key => Object.hasOwn(row, key) && key !== 'id' && key !== 'user_id').flatMap(key => (
    key === 'metadata' && isPlain(local.metadata) && isPlain(cloud.metadata) ? differingKeys(local.metadata, cloud.metadata).map(entry => `metadata.${entry}`) : [key]
  ));
}

/** Whether the cloud's row holds what was sent: all of it, or only the fields named in `changed`. The names of those that differ. */
export function getSentFieldsMissing(row, cloudRow) {
  if (!Array.isArray(row?.changed) || !cloudRow) {
    const { changed: _changed, ...whole } = row || {};
    return getShadowRowDifferingFields(whole, cloudRow);
  }
  const { changed, ...sent } = row;
  const { sync_seq: _sequence, updated_at: _updatedAt, ...cloud } = cloudRow;
  const named = new Set(changed);
  return nameChangedFields(sent, cloud).filter(field => named.has(field));
}

export function decodeWorkspaceConversationShadow({
  folders = [],
  conversations = [],
  messages = [],
  astras = []
} = {}) {
  const messagesByConversation = new Map();
  for (const row of [...messages].sort((left, right) => (left.sequence || 0) - (right.sequence || 0))) {
    // A message cut away by an edit is kept in the cloud as deleted, and is not part of the conversation.
    if (!row?.conversation_id || row.deleted_at) continue;
    const list = messagesByConversation.get(row.conversation_id) || [];
    list.push(messageFromRow(row));
    messagesByConversation.set(row.conversation_id, list);
  }
  const decodedConversations = conversations.map(row => conversationFromRow(
    row,
    messagesByConversation.get(row.id) || []
  ));
  const visibleConversations = decodedConversations.filter(conversation => !conversation.deletedAt);
  const decodedFolders = folders
    .filter(row => !row?.deleted_at)
    .map(row => folderFromRow(
      row,
      visibleConversations
        .filter(conversation => conversation.folderId === row.id)
        .map(conversation => conversation.id)
    ));

  return {
    conversations: decodedConversations,
    folders: decodedFolders,
    astras: astras.filter(row => !row?.deleted_at).map(astraFromRow),
    personalMemories: []
  };
}
