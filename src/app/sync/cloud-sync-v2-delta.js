import { nameChangedFields, shadowRowsEqual } from './cloud-sync-v2-codecs.js';

const SHADOW_COLLECTIONS = Object.freeze([
  'folders',
  'conversations',
  'messages',
  'astras'
]);

const SERVER_ONLY_FIELDS = new Set(['updated_at', 'sync_seq']);
const COMPARABLE_FIELDS = Object.freeze({
  folders: Object.freeze([
    'id', 'user_id', 'name', 'color', 'icon', 'text_color', 'instructions', 'pinned', 'sources', 'memory_scope', 'deleted_at'
  ]),
  conversations: Object.freeze([
    'id', 'user_id', 'folder_id', 'title', 'summary', 'model', 'provider',
    'metadata', 'archived', 'pinned', 'created_at', 'deleted_at'
  ]),
  messages: Object.freeze([
    'id', 'user_id', 'conversation_id', 'role', 'parts', 'metadata', 'status', 'sequence',
    'created_at', 'deleted_at'
  ]),
  astras: Object.freeze([
    'id', 'user_id', 'name', 'description', 'instructions', 'metadata', 'deleted_at'
  ])
});

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isValidRowId(value) {
  return typeof value === 'string' && Boolean(value.trim());
}

function normalizeComparableRow(collection, row, { local = false } = {}) {
  if (!isRecord(row) || !isValidRowId(row.id)) return null;
  const fields = COMPARABLE_FIELDS[collection];
  const allowedFields = new Set(fields);
  // A column of the cloud that this page does not know (one added later, or one only the server uses, like `shared_at`) is no difference: sending the row again would not change it.
  // Taken for one, it made every save send every conversation and every project again, from 2026-11-06 on.
  if (local && Object.keys(row).some(key => !allowedFields.has(key) && !SERVER_ONLY_FIELDS.has(key))) {
    return null;
  }

  const normalized = {};
  for (const field of fields) {
    if (collection === 'astras' && field === 'deleted_at' && local && !Object.prototype.hasOwnProperty.call(row, field)) {
      normalized[field] = null;
      continue;
    }
    // A folder from before projects has no instructions: the same as an empty text (the column may not be in a database that is not yet migrated).
    if (collection === 'folders' && (field === 'instructions' || field === 'pinned' || field === 'sources' || field === 'memory_scope') && !Object.prototype.hasOwnProperty.call(row, field)) {
      normalized[field] = field === 'pinned' ? false : field === 'sources' ? [] : field === 'memory_scope' ? 'default' : '';
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(row, field)) return null;
    normalized[field] = row[field];
  }
  return normalized;
}

function analyzeRemoteRows(collection, rows) {
  const comparableById = new Map();
  const unsafeIds = new Set();
  let containsUnscopedInvalidRow = false;

  for (const row of rows) {
    if (!isRecord(row) || !isValidRowId(row.id)) {
      containsUnscopedInvalidRow = true;
      continue;
    }
    const comparable = normalizeComparableRow(collection, row);
    if (!comparable || comparableById.has(row.id) || unsafeIds.has(row.id)) {
      comparableById.delete(row.id);
      unsafeIds.add(row.id);
      continue;
    }
    comparableById.set(row.id, comparable);
  }

  return { comparableById, unsafeIds, containsUnscopedInvalidRow };
}

function duplicateLocalIds(rows) {
  const seen = new Set();
  const duplicates = new Set();
  for (const row of rows) {
    if (!isRecord(row) || !isValidRowId(row.id)) continue;
    if (seen.has(row.id)) duplicates.add(row.id);
    else seen.add(row.id);
  }
  return duplicates;
}

export function createShadowUploadDelta(encoded = {}, remoteRows = {}, {
  forceFull = false
} = {}) {
  const delta = {};
  for (const collection of SHADOW_COLLECTIONS) {
    const localRows = Array.isArray(encoded[collection]) ? encoded[collection] : [];
    if (forceFull) {
      delta[collection] = [...localRows];
      continue;
    }
    const remote = Array.isArray(remoteRows[collection]) ? remoteRows[collection] : [];
    const analysis = analyzeRemoteRows(collection, remote);
    const localDuplicates = duplicateLocalIds(localRows);
    delta[collection] = localRows.filter(row => {
      if (analysis.containsUnscopedInvalidRow) return true;
      const comparableLocal = normalizeComparableRow(collection, row, { local: true });
      if (!comparableLocal || localDuplicates.has(row.id) || analysis.unsafeIds.has(row.id)) return true;
      const comparableRemote = analysis.comparableById.get(row.id);
      return !comparableRemote || !shadowRowsEqual(comparableLocal, comparableRemote);
    });
  }
  return {
    ...delta,
    skippedConversationIds: encoded.skippedConversationIds || []
  };
}

/**
 * Whether the row the cloud holds (`stored`) says what this device has (`local`, as it is encoded): whoever wrote it knows it already. Not when a file is named in it: where that is in the cloud is learned from the
 * cloud's row.
 */
export function isStoredAsHere(collection, local, stored) {
  const [here, there] = [normalizeComparableRow(collection, local), normalizeComparableRow(collection, stored)];
  if (!here || !there || !shadowRowsEqual(here, there)) return false;
  return collection !== 'messages' || !/"(?:__astraCloudAsset|cloudAssetPending)"/.test(JSON.stringify(local.parts));
}

/** The rows as they are sent: a conversation or a project the cloud has already says which of its fields this device changed (`changed`). */
export function withChangedFields(uploadRows = {}, cloudRows = {}) {
  const named = collection => {
    const known = new Map((cloudRows[collection] || []).map(row => [row?.id, row]));
    return (uploadRows[collection] || []).map(row => (known.has(row?.id) ? { ...row, changed: nameChangedFields(row, known.get(row.id)) } : row));
  };
  return { ...uploadRows, folders: named('folders'), conversations: named('conversations') };
}

export function mergeShadowUploadIntoBaseline(remoteRows = {}, uploadedRows = {}) {
  const next = {};
  for (const collection of SHADOW_COLLECTIONS) {
    const remote = Array.isArray(remoteRows[collection]) ? remoteRows[collection] : [];
    const uploaded = Array.isArray(uploadedRows[collection]) ? uploadedRows[collection] : [];
    const merged = remote.map(row => isRecord(row) ? { ...row } : row);
    const remoteIndexes = new Map();
    for (let index = 0; index < remote.length; index += 1) {
      const row = remote[index];
      if (!isRecord(row) || !isValidRowId(row.id)) continue;
      const indexes = remoteIndexes.get(row.id) || [];
      indexes.push(index);
      remoteIndexes.set(row.id, indexes);
    }
    const uploadedCounts = new Map();
    for (const row of uploaded) {
      if (!isRecord(row) || !isValidRowId(row.id)) continue;
      uploadedCounts.set(row.id, (uploadedCounts.get(row.id) || 0) + 1);
    }
    for (const row of uploaded) {
      if (!isRecord(row) || !isValidRowId(row.id)) {
        merged.push(row);
        continue;
      }
      const indexes = remoteIndexes.get(row.id) || [];
      if (indexes.length === 1 && uploadedCounts.get(row.id) === 1) {
        const index = indexes[0];
        merged[index] = { ...merged[index], ...row };
      } else {
        merged.push({ ...row });
      }
    }
    next[collection] = merged;
  }
  return next;
}

export function countShadowUploadRows(rows = {}) {
  return SHADOW_COLLECTIONS.reduce(
    (total, collection) => total + (Array.isArray(rows[collection]) ? rows[collection].length : 0),
    0
  );
}

const MESSAGE_ROW_FIELDS = COMPARABLE_FIELDS.messages;

/**
 * The messages the cloud still has for a conversation that was cut back (an edit removed a message and all after it): its
 * rows that this device does not have any more, made before the cut, are sent as deleted. Without it the cloud kept them, and they
 * came back into the conversation. Only conversations marked with a cut (`metadata.messagesCutAt`) are touched, and only the
 * rows that were already there at the time of the cut, so messages another device wrote since are left alone.
 * One whose place a message of this device takes now (written after the cut on another device, it moved up) is put aside: its
 * place is below zero, as the server puts one aside. It stayed where it was before, and nothing could be sent from then on (NOU-284).
 */
export function markCutMessagesDeleted(encoded = {}, baseline = {}, deletedAt = new Date().toISOString()) {
  const baselineMessages = Array.isArray(baseline.messages) ? baseline.messages : [];
  const localMessages = Array.isArray(encoded.messages) ? encoded.messages : [];
  const cutOf = new Map((Array.isArray(encoded.conversations) ? encoded.conversations : [])
    .filter((conversation) => conversation?.id)
    .map((conversation) => [conversation.id, Date.parse(conversation?.metadata?.messagesCutAt || '')]));
  const localIds = new Set(localMessages.map((row) => row?.id));
  const places = new Set(localMessages.map((row) => `${row?.conversation_id}:${row?.sequence}`));
  const aside = (Date.parse(deletedAt) || 0) * 1000;
  const removed = [];
  for (const row of baselineMessages) {
    if (!cutOf.has(row?.conversation_id) || localIds.has(row.id)) continue;
    const inTheWay = places.has(`${row.conversation_id}:${row.sequence}`);
    const cutAway = !row.deleted_at && Date.parse(row.created_at || '') <= cutOf.get(row.conversation_id);
    if (!cutAway && !(inTheWay && row.deleted_at)) continue;
    const changes = { deleted_at: row.deleted_at || deletedAt, ...(inTheWay ? { sequence: -(aside + removed.length) } : {}) };
    removed.push({ ...Object.fromEntries(MESSAGE_ROW_FIELDS.map((field) => [field, row[field] ?? null])), ...changes });
  }
  // (First, so that a place is free before the message that goes there is sent.)
  return removed.length ? { ...encoded, messages: [...removed, ...localMessages] } : encoded;
}
