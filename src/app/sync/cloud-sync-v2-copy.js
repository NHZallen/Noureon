// The copy of the cloud this device keeps (what the cloud was like when it was last read), as records of its own (docs/superpowers/specs/2026-12-30-sync-plan.md, second step; NOU-284). It was one item with every
// message of the account in it: read, parsed and written again as a whole for every change, however small.
//
// Records (prefix chatCloudCopy_v2_<user>:):
//   head        { version, userId, watermark, chats: { id: [number of the chat, how many messages, how many of them not deleted, their numbers added up] } }
//   shared      { folders, astras, tombstones }: the cloud's rows
//   chat:<id>   { row, messages }: the cloud's row of a chat and those of its messages, in their order
// The functions here are pure, except createCloudCopyStore, which reads and writes the records with the storage it is given.

import { normalizeCloudSequence as sequenceOf } from './cloud-sync-v2-baseline.js';

export const CLOUD_COPY_VERSION = 2;
export const getCloudCopyPrefix = username => `chatCloudCopy_v${CLOUD_COPY_VERSION}_${String(username || '').trim()}:`;

const number = value => BigInt(value ?? 0);
const SHARED = Object.freeze(['folders', 'astras', 'tombstones']);
const EMPTY_CHAT = Object.freeze({ row: null, messages: Object.freeze([]) });
// (In the order the cloud numbered them, whichever way they came in: the same on every device.)
const byNumber = rows => {
  const placed = rows.map(row => [number(row.sync_seq), row]);
  return placed.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)).map(([, row]) => row);
};
const isRecord = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const newer = (row, known) => !known || number(row.sync_seq) >= number(known.sync_seq);
const byPlace = (left, right) => (Number(left.sequence) || 0) - (Number(right.sequence) || 0) || String(left.id).localeCompare(String(right.id));
const sharedKeyOf = (collection, row) => (collection === 'tombstones' ? `${row.entity_type}:${row.entity_id}` : row.id);

export const emptyCloudCopy = userId => ({
  head: { version: CLOUD_COPY_VERSION, userId, watermark: '0', chats: {} },
  shared: { folders: [], astras: [], tombstones: [] }
});

const entryOf = ({ row, messages }) => [
  String(row?.sync_seq ?? '0'),
  messages.length,
  messages.filter(message => !message.deleted_at).length,
  String(messages.reduce((sum, message) => sum + number(message.sync_seq), 0n))
];

/** Whether a chat as it was read from its record is the one the head describes (another tab may have read further meanwhile). */
const isChatOfHead = (head, id, chat) => JSON.stringify(entryOf(chat)) === JSON.stringify(head.chats[id]);

/** The chats the changes of these pages are about. */
export function chatsIn(pages) {
  const ids = new Set();
  for (const page of pages) for (const { collection, row } of page.changes) {
    if (collection === 'conversations') ids.add(row.id);
    else if (collection === 'messages') ids.add(row.conversation_id);
    else if (collection === 'tombstones' && row.entity_type === 'conversation') ids.add(row.entity_id);
  }
  ids.delete(undefined);
  ids.delete(null);
  return ids;
}

function assertPage(page, watermark, userId) {
  if (!page || typeof page !== 'object' || !Array.isArray(page.changes)) throw new TypeError('Remote delta page is malformed.');
  if (typeof page.has_more !== 'boolean') throw new TypeError('Remote delta page has_more must be boolean.');
  let previous = number(watermark);
  const changes = page.changes.map(change => {
    if (!['conversations', 'messages', ...SHARED].includes(change?.collection)) throw new TypeError('Remote delta collection is unsupported.');
    const sequence = sequenceOf(change.sync_seq);
    if (sequence == null || number(sequence) <= previous) throw new TypeError('Remote delta sequence must be strictly increasing.');
    if (!isRecord(change.row)) throw new TypeError('Remote delta row is malformed.');
    if (change.row.user_id != null && change.row.user_id !== userId) throw new TypeError('Remote delta row belongs to another user.');
    const rowSequence = sequenceOf(change.row.sync_seq);
    if (rowSequence != null && rowSequence !== sequence) throw new TypeError('Remote delta row sequence does not match its envelope.');
    const row = { ...change.row, sync_seq: sequence };
    const named = change.collection === 'tombstones' ? ['conversation', 'folder'].includes(row.entity_type) && row.entity_id : typeof row.id === 'string' && row.id;
    if (!named || (change.collection === 'messages' && !row.conversation_id)) throw new TypeError('Remote delta row has no stable identity.');
    previous = number(sequence);
    return { collection: change.collection, row };
  });
  const next = sequenceOf(page.next_seq);
  if (next == null || number(next) !== previous) throw new TypeError('Remote delta next_seq does not match the applied page.');
  return { changes, next };
}

/**
 * The copy with the changes of `pages` put in. `chats`: the chats the changes are about, as they are kept (Map id -> { row, messages }); one that is not there is new.
 * Resolves nothing, changes nothing it is given: { head, shared, sharedChanged, chats: Map(id -> { row, messages }, or null when it was deleted forever) }.
 */
export function applyPagesToCopy({ head, shared }, pages, chats = new Map()) {
  let watermark = head.watermark;
  const working = new Map();
  const chatOf = id => {
    if (!working.get(id)) {
      const { row, messages } = chats.get(id) || EMPTY_CHAT;
      working.set(id, { row, messages: new Map(messages.map(message => [message.id, message])) });
    }
    return working.get(id);
  };
  const tables = Object.fromEntries(SHARED.map(kind => [kind, new Map(shared[kind].map(row => [sharedKeyOf(kind, row), row]))]));
  let sharedChanged = false;
  for (const page of pages) {
    const { changes, next } = assertPage(page, watermark, head.userId);
    for (const { collection, row } of changes) {
      if (collection === 'conversations') {
        const chat = chatOf(row.id);
        if (newer(row, chat.row)) chat.row = row;
      } else if (collection === 'messages') {
        const { messages } = chatOf(row.conversation_id);
        if (newer(row, messages.get(row.id))) messages.set(row.id, row);
      } else {
        sharedChanged = true;
        const key = sharedKeyOf(collection, row);
        if (newer(row, tables[collection].get(key))) tables[collection].set(key, row);
        if (collection === 'tombstones' && row.entity_type === 'conversation') working.set(row.entity_id, null);
        if (collection === 'tombstones' && row.entity_type === 'folder') tables.folders.delete(row.entity_id);
      }
    }
    watermark = next;
  }
  const nextChats = new Map([...working].map(([id, chat]) => [id, chat && { row: chat.row, messages: [...chat.messages.values()].sort(byPlace) }]));
  const entries = { ...head.chats };
  for (const [id, chat] of nextChats) {
    if (chat) entries[id] = entryOf(chat); else delete entries[id];
  }
  return {
    head: { ...head, watermark, chats: entries },
    shared: sharedChanged ? Object.fromEntries(SHARED.map(kind => [kind, byNumber([...tables[kind].values()])])) : shared,
    sharedChanged,
    chats: nextChats
  };
}

/** The copy made of the rows of the old single item (cloud-sync-v2-baseline.js). */
export function cloudCopyFromBaseline({ userId, watermark, rows }) {
  const chats = new Map(rows.conversations.map(row => [row.id, { row, messages: [] }]));
  for (const row of rows.messages) {
    if (!chats.has(row.conversation_id)) chats.set(row.conversation_id, { row: null, messages: [] });
    chats.get(row.conversation_id).messages.push(row);
  }
  for (const chat of chats.values()) chat.messages.sort(byPlace);
  return {
    head: { version: CLOUD_COPY_VERSION, userId, watermark, chats: Object.fromEntries([...chats].map(([id, chat]) => [id, entryOf(chat)])) },
    shared: Object.fromEntries(SHARED.map(kind => [kind, rows[kind]])),
    sharedChanged: true,
    chats
  };
}

/** Chats as the rows the rest of the sync reads: { conversations, messages }. */
export function rowsOfChats(chats) {
  const conversations = [];
  const messages = [];
  for (const chat of chats.values()) {
    if (!chat) continue;
    if (chat.row) conversations.push(chat.row);
    messages.push(...chat.messages);
  }
  return { conversations: byNumber(conversations), messages };
}

/** The ids of the conversations the cloud has, and how many messages (not deleted) each has. */
export const conversationsOfHead = head => new Map(Object.entries(head.chats).filter(([, entry]) => entry[0] !== '0').map(([id, entry]) => [id, entry[2]]));

/** A record of the copy is not the one its head describes: another tab has read further meanwhile, and what is asked now starts again. */
export const COPY_MOVED_ON = 'ASTRA_CLOUD_COPY_MOVED_ON';
export const isCopyMovedOn = error => error?.code === COPY_MOVED_ON;
const movedOn = () => Object.assign(new Error('The copy of the cloud was read further meanwhile.'), { code: COPY_MOVED_ON });

const parse = raw => { try { return typeof raw === 'string' ? JSON.parse(raw) : null; } catch { return null; } };

/** The records in the storage. Nothing here takes the lock of the storage: who writes holds it. */
export function createCloudCopyStore({ storage, userId, username }) {
  const prefix = getCloudCopyPrefix(username);
  const keys = { head: `${prefix}head`, shared: `${prefix}shared`, chat: id => `${prefix}chat:${id}` };
  const readMany = names => (typeof storage.readItems === 'function' ? storage.readItems(names) : Promise.all(names.map(name => storage.getItem(name))));

  /** The head and the shared rows out of what was read from `keys.head` and `keys.shared`, or null. */
  function open(headRaw, sharedRaw) {
    const [head, shared] = [parse(headRaw), parse(sharedRaw)];
    if (head?.version !== CLOUD_COPY_VERSION || head.userId !== userId || sequenceOf(head.watermark) == null || !isRecord(head.chats)) return null;
    if (!isRecord(shared) || !SHARED.every(kind => Array.isArray(shared[kind]))) return null;
    return { head, shared };
  }

  /** These chats as they are kept (Map id -> { row, messages }), those the head does not name left out. Throws COPY_MOVED_ON when a record is not the one the head describes. */
  async function readChats(head, ids) {
    const wanted = [...ids].filter(id => head.chats[id]);
    const chats = new Map();
    const texts = wanted.length ? await readMany(wanted.map(keys.chat)) : [];
    for (const [index, id] of wanted.entries()) {
      const chat = parse(texts[index]);
      if (!isRecord(chat) || !Array.isArray(chat.messages)) throw movedOn();
      const kept = { row: chat.row || null, messages: chat.messages };
      if (!isChatOfHead(head, id, kept)) throw movedOn();
      chats.set(id, kept);
    }
    return chats;
  }

  /** The records to write for `next` (applyPagesToCopy, cloudCopyFromBaseline) and those to take out. `before`: the head it takes the place of, when the copy is made anew. */
  const changesFor = (next, { before = null } = {}) => ({
    puts: [
      { key: keys.head, value: JSON.stringify(next.head) },
      ...(next.sharedChanged ? [{ key: keys.shared, value: JSON.stringify(next.shared) }] : []),
      ...[...next.chats].filter(([, chat]) => chat).map(([id, chat]) => ({ key: keys.chat(id), value: JSON.stringify(chat) }))
    ],
    removes: [
      ...[...next.chats].filter(([, chat]) => !chat).map(([id]) => keys.chat(id)),
      ...Object.keys(before?.chats || {}).filter(id => !next.head.chats[id]).map(keys.chat)
    ]
  });

  /** Every key of `puts` and `removes` in one step, or, where the storage cannot, one after another with the head last. */
  async function write({ puts, removes }) {
    if (typeof storage.applyAtomic === 'function') return void await storage.applyAtomic({ puts, removes });
    if (typeof storage.setItemsAtomic === 'function') await storage.setItemsAtomic(puts);
    else for (const { key, value } of [...puts].sort((left, right) => (left.key === keys.head) - (right.key === keys.head))) await storage.setItem(key, value);
    for (const key of removes) await storage.removeItem?.(key);
  }

  return { prefix, keys, open, readMany, readChats, changesFor, write };
}
