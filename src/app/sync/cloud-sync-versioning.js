import { conversationsAlike } from '../runtime/kernel/conversation-alike.js';
import { sameJson } from '../runtime/kernel/same-json.js';
import { panelsChangedAt } from '../../shared/apps/app-state.js';

export function settleCloudUpload(state = {}, attemptedRevision, remoteUpdatedAt) {
  const complete = state.localRevision === attemptedRevision;
  return {
    complete,
    state: {
      ...state,
      remoteUpdatedAt,
      ...(complete ? { dirty: false } : {})
    }
  };
}

export function shouldApplyCloudRemote(state = {}, remoteUpdatedAt) {
  if (state.dirty) return false;
  return Date.parse(remoteUpdatedAt || 0) > Date.parse(state.remoteUpdatedAt || 0);
}

export function canCommitHydratedRemote({
  startedRevision,
  currentState = {},
  activeUpload = false,
  remoteUnchanged = true
} = {}) {
  return remoteUnchanged
    && !activeUpload
    && !currentState.dirty
    && currentState.localRevision === startedRevision;
}

function conversationContentScore(conversation = {}) {
  const messages = conversation.messages || [];
  const contentSize = messages.reduce((total, message) => total + (message.parts || []).reduce(
    (partTotal, part) => partTotal + (part.text?.length || 0) + (part.inlineData ? 1 : 0) + (part.generatedImage ? 1 : 0) + (part.sandboxFile ? 1 : 0),
    0
  ), 0);
  // A conversation cut back on purpose (an edited message and everything after it removed) is newer than the longer one it was
  // cut from: the time of the cut comes before the number of messages, or the removed messages would come back from the copy
  // that still has them.
  return [
    Date.parse(conversation.messagesCutAt || '') || 0,
    messages.length,
    contentSize,
    conversation.isNaming ? 0 : 1,
    Date.parse(conversation.lastUpdatedAt || conversation.createdAt || 0) || 0,
    panelsChangedAt(conversation)
  ];
}

function shouldPreferLocalConversationContent(local, remote) {
  const localScore = conversationContentScore(local);
  const remoteScore = conversationContentScore(remote);
  for (let index = 0; index < localScore.length; index += 1) {
    if (localScore[index] !== remoteScore[index]) return localScore[index] > remoteScore[index];
  }
  return false;
}

function trashStateTimestamp(conversation = {}) {
  const marker = Date.parse(conversation.trashStateUpdatedAt || '');
  if (Number.isFinite(marker)) return marker;
  const deletedAt = Date.parse(conversation.deletedAt || '');
  return Number.isFinite(deletedAt) ? deletedAt : 0;
}

function trashStatesEqual(left = {}, right = {}) {
  return Boolean(left.deletedAt) === Boolean(right.deletedAt)
    && trashStateTimestamp(left) === trashStateTimestamp(right);
}

export function shouldPreferLocalConversationState(local = {}, remote = {}) {
  const localStateAt = trashStateTimestamp(local);
  const remoteStateAt = trashStateTimestamp(remote);
  if (localStateAt !== remoteStateAt) return localStateAt > remoteStateAt;
  if (Boolean(local.deletedAt) !== Boolean(remote.deletedAt)) return Boolean(local.deletedAt);
  return false;
}

const momentOf = (value) => { const at = Date.parse(value || ''); return Number.isFinite(at) ? at : null; };
const textOf = (message = {}) => (message.parts || []).map((part) => part?.text || '').join('\n').trim();

/**
 * Whether two entries of a chat are one message: the same id, or the same role at the same moment when one of them has no id yet (a message of an older version of the page has none before it comes back from
 * the cloud) or the words are the same too.
 */
export const isSameMessage = (left = {}, right = {}) => (left.id && right.id && left.id === right.id)
  || (left.role === right.role && momentOf(left.createdAt) !== null && momentOf(left.createdAt) === momentOf(right.createdAt) && (!left.id || !right.id || textOf(left) === textOf(right)));

/**
 * The messages of a chat that was written in at two places at once (two devices, or a device and a scheduled task): each side has messages the other has not, and choosing one side as a whole lost the other's
 * (2026-12-26). The cloud's order stays; what only this side has comes before the message it stood before here (its answer, which the server may have written already), else at the end. What one side cut away
 * (`messagesCutAt`, the only way a message leaves a chat) and the other has not heard of stays away. `preferred`: whose version of a message both have is taken. Null when one side has all there is.
 */
function messagesOfBoth(local, remote, preferred) {
  const here = Array.isArray(local.messages) ? local.messages : [];
  const there = Array.isArray(remote.messages) ? remote.messages : [];
  if (!here.length || !there.length) return null;
  const pairOf = new Map();
  const taken = new Set();
  const idsThere = new Map(there.map((message, index) => [message?.id, index]));
  const pair = (index, other) => { pairOf.set(index, other); taken.add(other); };
  here.forEach((message, index) => { const other = message?.id ? idsThere.get(message.id) : undefined; if (other !== undefined && !taken.has(other)) pair(index, other); });
  here.forEach((message, index) => {
    if (pairOf.has(index)) return;
    let other = there.findIndex((entry, at) => !taken.has(at) && isSameMessage(message, entry));
    // (The same words at the same place: one message whose id and time were made twice.)
    if (other < 0 && there[index] && !taken.has(index) && there[index].role === message?.role && textOf(there[index]) === textOf(message)) other = index;
    if (other >= 0) pair(index, other);
  });
  const cutHere = momentOf(local.messagesCutAt) || 0;
  const cutThere = momentOf(remote.messagesCutAt) || 0;
  const wasCut = (message, cut) => (momentOf(message?.createdAt) ?? 0) <= cut;
  const onlyHere = new Set(here.map((_message, index) => index).filter((index) => !pairOf.has(index) && !(cutThere > cutHere && wasCut(here[index], cutThere))));
  const onlyThere = new Set(there.map((_message, index) => index).filter((index) => !taken.has(index) && !(cutHere > cutThere && wasCut(there[index], cutHere))));
  if (!(preferred === local ? onlyThere : onlyHere).size) return null;
  // (A message with neither an id nor a time cannot be told from another: then one side is taken as a whole, as ever.)
  const isKnown = (message) => Boolean(message?.id) || momentOf(message?.createdAt) !== null;
  if (![...here, ...there].every(isKnown)) return null;

  const hereOf = new Map([...pairOf].map(([index, other]) => [other, index]));
  const before = new Map();
  let waiting = [];
  here.forEach((message, index) => {
    if (onlyHere.has(index)) waiting.push(message);
    else if (pairOf.has(index) && waiting.length) { before.set(pairOf.get(index), waiting); waiting = []; }
  });
  const messages = [];
  there.forEach((message, index) => {
    messages.push(...(before.get(index) || []));
    if (hereOf.has(index)) {
      const mine = here[hereOf.get(index)];
      messages.push(preferred === local ? (mine.id || !message.id ? mine : { ...mine, id: message.id }) : message);
    } else if (onlyThere.has(index)) messages.push(message);
  });
  return [...messages, ...waiting];
}

// (A field that is not there, that is null and that is false say the same: the page and the cloud write an empty field each in its own way.)
const alike = (left, right) => sameJson(left || null, right || null);
const laterOf = (left, right) => ((momentOf(left) ?? -Infinity) > (momentOf(right) ?? -Infinity) ? left : right ?? left);

/**
 * The fields of a thing that two sides hold: one that `local` did not change since `base` (what it was like when this side got it) is `remote`'s, every other one is `local`'s. Taken as a whole, a rename on one
 * device undid a pin made on another (NOU-284). Without a base `local`'s stand. `leave`: fields somebody else decides.
 */
export function mergeFields(base, local, remote, leave = []) {
  const merged = { ...remote, ...local };
  if (base) for (const key of Object.keys(remote)) if (!leave.includes(key) && alike(local[key], base[key])) merged[key] = remote[key];
  return merged;
}

function fieldsOfBoth(base, local, remote) {
  const merged = mergeFields(base, local, remote, ['messages']);
  for (const key of ['messagesCutAt', 'lastUpdatedAt', 'stateUpdatedAt']) {
    const later = laterOf(local[key], remote[key]);
    if (later != null) merged[key] = later;
  }
  return merged;
}

/**
 * Two versions of a chat made into one. The messages: those of both (`messagesOfBoth`), or the fuller side's. The rest of it: field by field when `base` is given (the chat as it was when `local` got it, its
 * messages are not needed; `local` itself says that nothing was changed here), else that of the side whose messages are taken. The trash has its own clock.
 * What comes out saying the same as `local` is `local` itself, so that nobody takes it for a change.
 */
export function mergeConversationVersions(local = {}, remote = {}, base = null) {
  const merged = versionsMerged(local, remote, base);
  return conversationsAlike(merged, local) ? local : merged;
}

function versionsMerged(local, remote, base) {
  const preferred = shouldPreferLocalConversationContent(local, remote) ? local : remote;
  const messages = messagesOfBoth(local, remote, preferred);
  if (base) {
    const merged = { ...fieldsOfBoth(base, local, remote), messages: messages || preferred.messages };
    if (!trashStatesEqual(local, remote)) {
      const winner = shouldPreferLocalConversationState(local, remote) ? local : remote;
      Object.assign(merged, { deletedAt: winner.deletedAt || null, stateUpdatedAt: winner.stateUpdatedAt, trashStateUpdatedAt: winner.trashStateUpdatedAt || winner.deletedAt || null });
      if (Boolean(local.deletedAt) !== Boolean(remote.deletedAt)) Object.assign(merged, { folderId: winner.folderId || null, archived: Boolean(winner.archived) });
    }
    return sameJson(merged, remote) ? remote : merged;
  }
  const contentWinner = messages ? { ...preferred, messages } : preferred;
  const stateWinner = shouldPreferLocalConversationState(local, remote) ? local : remote;
  if (trashStatesEqual(local, remote)) return contentWinner;
  if (preferred === stateWinner) return contentWinner;
  const merged = {
    ...contentWinner,
    deletedAt: stateWinner.deletedAt || null,
    stateUpdatedAt: stateWinner.stateUpdatedAt,
    trashStateUpdatedAt: stateWinner.trashStateUpdatedAt || stateWinner.deletedAt || null
  };
  if (Boolean(local.deletedAt) !== Boolean(remote.deletedAt)) {
    merged.folderId = stateWinner.folderId || null;
    merged.archived = Boolean(stateWinner.archived);
  }
  return merged;
}

export function enqueueRecoveringTask(previous, task, onError = () => {}) {
  // (The end of the task, not what it gave: what is kept for the next one must not hold it.)
  return previous.catch(onError).then(task).then(() => {}, onError);
}

function mergeById(remoteItems = [], localItems = [], select = (_local, remote) => remote) {
  const localById = new Map(localItems.map(item => [item?.id, item]));
  const merged = remoteItems.map(remote => {
    const local = localById.get(remote?.id);
    localById.delete(remote?.id);
    return local ? select(local, remote) : remote;
  });
  return [...merged, ...localById.values()];
}

/** `baseOf(conversation)`: what a chat of `local` was like when this side got it (mergeConversationVersions), or null when it is not known. */
export function mergeWorkspaceAppData(local = {}, remote = {}, { baseOf = () => null } = {}) {
  const memories = new Map();
  for (const memory of [...(remote.personalMemories || []), ...(local.personalMemories || [])]) {
    memories.set(JSON.stringify(memory), memory);
  }
  return {
    ...local,
    conversations: mergeById(remote.conversations, local.conversations, (localConversation, remoteConversation) => (
      mergeConversationVersions(localConversation, remoteConversation, baseOf(localConversation))
    )),
    folders: mergeById(remote.folders, local.folders),
    astras: mergeById(remote.astras, local.astras),
    personalMemories: [...memories.values()]
  };
}

export function mergeRemoteWorkspaceAppData(live = {}, remote = {}, protectedConversation = null) {
  const liveConversations = new Map((live.conversations || []).map(conversation => [conversation?.id, conversation]));
  const conversations = (remote.conversations || []).map(remoteConversation => {
    const liveConversation = liveConversations.get(remoteConversation?.id);
    if (!liveConversation) return remoteConversation;
    return mergeConversationVersions(liveConversation, remoteConversation);
  });
  const deviceOnlyDrafts = [...liveConversations.values()].filter(conversation => (
    conversation?.id
    && (conversation.isTemporary || conversation.retentionMode === 'ephemeral')
    && !conversation.archived
    && !conversation.deletedAt
    && (conversation.retentionMode === 'ephemeral' || (conversation.messages?.length || 0) === 0)
  ));
  for (const conversation of [protectedConversation, ...deviceOnlyDrafts]) {
    if (conversation?.id && !conversations.some(item => item?.id === conversation.id)) {
      conversations.push(conversation);
    }
  }
  return {
    ...remote,
    conversations
  };
}

function mergeConcurrentRecord(base = {}, local = {}, remote = {}, resolveConflict = (_key, _local, remoteValue) => remoteValue) {
  const output = {};
  for (const key of new Set([...Object.keys(base || {}), ...Object.keys(local || {}), ...Object.keys(remote || {})])) {
    const baseValue = base?.[key];
    const localValue = local?.[key];
    const remoteValue = remote?.[key];
    const localChanged = !cloudValuesEqual(localValue, baseValue);
    const remoteChanged = !cloudValuesEqual(remoteValue, baseValue);
    const selected = localChanged && !remoteChanged
      ? localValue
      : localChanged && remoteChanged
        ? resolveConflict(key, localValue, remoteValue)
        : remoteValue;
    if (selected !== undefined) output[key] = selected;
  }
  return output;
}

function mergeConcurrentConversation(base = {}, local = {}, remote = {}) {
  const merged = mergeConcurrentRecord(
    base,
    local,
    remote,
    (key, localValue, remoteValue) => {
      if (key !== 'messages') return remoteValue;
      const preferred = shouldPreferLocalConversationContent(local, remote) ? local : remote;
      return messagesOfBoth(local, remote, preferred) || (preferred === local ? localValue : remoteValue);
    }
  );
  const localChanged = !trashStatesEqual(local, base);
  const remoteChanged = !trashStatesEqual(remote, base);
  const stateWinner = localChanged && !remoteChanged
    ? local
    : remoteChanged && !localChanged
      ? remote
      : localChanged && remoteChanged && shouldPreferLocalConversationState(local, remote)
        ? local
        : remote;
  merged.deletedAt = stateWinner?.deletedAt || null;
  merged.trashStateUpdatedAt = stateWinner?.trashStateUpdatedAt || stateWinner?.deletedAt || null;
  if (stateWinner?.stateUpdatedAt !== undefined) merged.stateUpdatedAt = stateWinner.stateUpdatedAt;
  if (merged.deletedAt) {
    merged.folderId = null;
    merged.archived = false;
  }
  return merged;
}

function mergeConcurrentItems(baseItems = [], localItems = [], remoteItems = [], mergeRecord = mergeConcurrentRecord) {
  const baseById = new Map(baseItems.map(item => [item?.id, item]));
  const localById = new Map(localItems.map(item => [item?.id, item]));
  const remoteById = new Map(remoteItems.map(item => [item?.id, item]));
  const orderedIds = [...new Set([...remoteById.keys(), ...localById.keys(), ...baseById.keys()])];
  const output = [];
  for (const id of orderedIds) {
    const base = baseById.get(id);
    const local = localById.get(id);
    const remote = remoteById.get(id);
    const localChanged = !cloudValuesEqual(local, base);
    const remoteChanged = !cloudValuesEqual(remote, base);
    let selected;
    if (localChanged && !remoteChanged) selected = local;
    else if (remoteChanged && !localChanged) selected = remote;
    else if (!localChanged && !remoteChanged) selected = remote ?? local;
    else if (local && remote) selected = mergeRecord(base, local, remote);
    else selected = remote ?? local;
    if (selected) output.push(selected);
  }
  return output;
}

export function mergeConcurrentWorkspaceAppData(base = {}, local = {}, remote = {}) {
  const conversations = mergeConcurrentItems(
    base.conversations,
    local.conversations,
    remote.conversations,
    mergeConcurrentConversation
  );
  const folders = mergeConcurrentItems(base.folders, local.folders, remote.folders);
  const folderIds = new Set(folders.map(folder => folder.id));
  for (const conversation of conversations) {
    if (conversation.folderId && !folderIds.has(conversation.folderId)) conversation.folderId = null;
  }
  for (const folder of folders) {
    folder.conversationIds = conversations
      .filter(conversation => conversation.folderId === folder.id && !conversation.deletedAt)
      .map(conversation => conversation.id);
  }
  const memories = new Map();
  for (const memory of [...(remote.personalMemories || []), ...(local.personalMemories || [])]) {
    memories.set(JSON.stringify(memory), memory);
  }
  return {
    ...local,
    conversations,
    folders,
    astras: mergeConcurrentItems(base.astras, local.astras, remote.astras),
    personalMemories: [...memories.values()]
  };
}

/** Whether both would be stored as the same JSON (kernel/same-json.js). */
export const cloudValuesEqual = sameJson;
