// The workspace stored as one record per conversation ("WS2"), instead of one record holding every conversation.
//
// Why: the old format is a single item, so every save turned ALL conversations into one string and wrote it again, however little had
// changed (docs/superpowers/specs/2026-10-06-split-storage-design.md). Here a save serializes the conversations one at a time, compares each
// to the fingerprint kept in the index, and writes only what changed, together with the index, in one atomic transaction.
//
// The module is pure: it is given a storage object (the storage adapter, or a fake in the tests) and knows nothing about the page, the
// current user or the sync code. The old item is only ever READ here (migrateFromLegacy / mergeStaleLegacy); it is never changed or deleted.
//
// Records (prefix chatWS2:<encoded user>:):
//   meta          the index: the order of the conversations, the fingerprint and size of every record, where the data came from
//   conv:<id>     one conversation as JSON (its large attachments replaced by a short marker, see below)
//   att:<id>      one attachment: the base64 text of a file a person sent, named by a hash of its content (a file used twice is stored once)
//   words:<id>    what the search over the past conversations keeps of one, made from it and made again when it is not there (keepWords); goes with it
//   shared        everything else except the conversations and the memory state (folders, astras, personal memories, ...)
//   memory        the memory state (it can be large, so it is a record of its own)
//   failed        a marker left by a migration that did not pass its check
//   disabled      a marker that makes the app ignore this format and use the old item (the way back)

import { conversationsAlike } from './conversation-alike.js';
import { sameJson } from './same-json.js';
import { createPageBase, nextRemoved, weaveOrder } from './workspace-page-base.js';

export const WS2_VERSION = 2;

// ---- the stub of a conversation (see conversation-stub.js, which adds what the app does with one) ----
export const EMPTY_MESSAGES = Object.freeze([]);
export const isStub = conversation => Boolean(conversation) && conversation.__stub === true;

/** What is stored of a conversation as its stub: every field but the messages, and the number of messages. `extra(conversation)` adds more (flags). */
export function defaultStubOf(conversation, extra = null) {
  const { messages, ...rest } = conversation || {};
  const stub = { ...rest, __count: Array.isArray(messages) ? messages.length : 0 };
  const flags = typeof extra === 'function' ? extra(conversation) : null;
  if (flags && typeof flags === 'object' && Object.keys(flags).length) stub.__flags = flags;
  return stub;
}

/** The object the app holds for a stored stub record (messages frozen empty, marked). */
export const stubObjectFrom = record => ({ ...record, messages: EMPTY_MESSAGES, __stub: true });

// The same text for the same content whatever the order of the keys: what tells that the fields of a stub were changed since it was stored.
const canonical = value => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().filter(key => value[key] !== undefined).map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
};
/** The fields of a conversation as a stub holds them, whatever the object that carries it: not its messages, and not what the page adds for its own use (the keys that start with two underscores). */
const stubShape = conversation => Object.fromEntries(Object.entries(conversation || {}).filter(([key]) => key !== 'messages' && !key.startsWith('__')));

const LOAD_BATCH_SIZE = 16;
const ATTACHMENT_BATCH_SIZE = 4;
// How long the frozen old item is kept after the migration: days AND good loads, both.
export const LEGACY_KEEP_DAYS = 30;
export const LEGACY_KEEP_LOADS = 10;

export class WorkspaceStoreError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'WorkspaceStoreError';
    this.code = code;
    this.details = details;
  }
}

// Two 32-bit lanes folded to 53 bits: enough to tell "changed" from "unchanged" (it is not a security hash). A wrong "unchanged" costs one
// skipped write, which the next change to that conversation repairs. About 170 ms for 46 million characters.
function hashLanes(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  const length = text.length;
  let index = 0;
  for (; index + 3 < length; index += 4) {
    const a = text.charCodeAt(index) | (text.charCodeAt(index + 1) << 16);
    const b = text.charCodeAt(index + 2) | (text.charCodeAt(index + 3) << 16);
    h1 = Math.imul(h1 ^ a, 2654435761);
    h1 = (h1 << 13) | (h1 >>> 19);
    h2 = Math.imul(h2 ^ b, 1597334677);
    h2 = (h2 << 11) | (h2 >>> 21);
  }
  for (; index < length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return [h1 >>> 0, h2 >>> 0];
}

function hashText(text) {
  const [h1, h2] = hashLanes(text);
  return 4294967296 * (2097151 & h2) + h1;
}

// An attachment is named by its length and both 32-bit lanes (64 bits): two different files with the same name are not a case to plan for.
function attachmentIdOf(data) {
  const [h1, h2] = hashLanes(data);
  return `${data.length.toString(36)}.${h1.toString(36)}.${h2.toString(36)}`;
}

export function fingerprintText(text) {
  const value = String(text);
  return `${value.length.toString(36)}.${hashText(value).toString(36)}`;
}

export function getWorkspaceV2Keys(username) {
  if (typeof username !== 'string' || !username) throw new TypeError('The split workspace needs a user name.');
  // The encoded name cannot contain ":", so the prefix of one user is never the start of another user's prefix.
  const prefix = `chatWS2:${encodeURIComponent(username)}:`;
  return {
    prefix,
    meta: `${prefix}meta`,
    shared: `${prefix}shared`,
    memory: `${prefix}memory`,
    failed: `${prefix}failed`,
    disabled: `${prefix}disabled`,
    conversation: id => `${prefix}conv:${id}`,
    attachment: id => `${prefix}att:${id}`,
    stub: id => `${prefix}stub:${id}`,
    words: id => `${prefix}words:${id}`
  };
}

const isPlainObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function parseJson(text) {
  if (typeof text !== 'string') return { ok: false };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

function indexConversations(conversations) {
  const ids = [];
  const seen = new Set();
  for (const [position, conversation] of conversations.entries()) {
    const id = conversation?.id;
    if (typeof id !== 'string' || !id) {
      throw new WorkspaceStoreError('unindexable-conversation', `Conversation ${position} has no usable id.`, { position });
    }
    if (seen.has(id)) {
      throw new WorkspaceStoreError('unindexable-conversation', `Conversation id ${id} appears twice.`, { id });
    }
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

function splitWorkspace(workspace) {
  const { conversations: rawConversations, memoryState, ...rest } = isPlainObject(workspace) ? workspace : {};
  const conversations = Array.isArray(rawConversations) ? rawConversations : [];
  return { conversations, memoryState, shared: rest };
}

function serialize(value, what) {
  try {
    return JSON.stringify(value);
  } catch (error) {
    throw new WorkspaceStoreError('unserializable', `${what} cannot be turned into JSON: ${error?.message || error}`);
  }
}

// Attachments are the bulk of a big workspace: one photo is a megabyte of base64. Kept inside the conversation they made every record a
// huge string that had to be read, parsed and thrown away again at each start. Here every string under a key "data" that sits in an object
// with a "mimeType" (the shape of a file in a message: parts[].inlineData) and is at least this long is moved out into a record of its own.
const ATTACHMENT_MIN_LENGTH = 32768;
const ATTACHMENT_MARKER = '__att';

// A file is hashed once: the name is remembered against the object that holds it, and used again as long as that object still holds the very
// same string (comparing a string with itself is instant). Loading fills it in without hashing, so saving a workspace whose files did not
// change costs nothing for them.
const knownAttachmentIds = new WeakMap();

function encodeConversation(conversation, what) {
  const attachments = new Map();
  let json;
  try {
    json = JSON.stringify(conversation, function replacer(key, value) {
      if (key === 'data' && typeof value === 'string' && value.length >= ATTACHMENT_MIN_LENGTH && typeof this?.mimeType === 'string') {
        const known = knownAttachmentIds.get(this);
        let id;
        if (known && known.data === value) {
          id = known.id;
        } else {
          id = attachmentIdOf(value);
          knownAttachmentIds.set(this, { data: value, id });
        }
        attachments.set(id, value);
        return { [ATTACHMENT_MARKER]: id };
      }
      return value;
    });
  } catch (error) {
    throw new WorkspaceStoreError('unserializable', `${what} cannot be turned into JSON: ${error?.message || error}`);
  }
  return { json, attachments };
}

// Puts the attachments back where their markers are. Returns the ids that could not be found.
function hydrateConversation(value, attachments) {
  const missing = [];
  const walk = node => {
    if (!node || typeof node !== 'object') return;
    for (const key of Array.isArray(node) ? node.keys() : Object.keys(node)) {
      const child = node[key];
      if (isPlainObject(child) && typeof child[ATTACHMENT_MARKER] === 'string' && Object.keys(child).length === 1) {
        const data = attachments.get(child[ATTACHMENT_MARKER]);
        if (typeof data === 'string') {
          node[key] = data;
          knownAttachmentIds.set(node, { data, id: child[ATTACHMENT_MARKER] });
        } else {
          missing.push(child[ATTACHMENT_MARKER]);
        }
      } else {
        walk(child);
      }
    }
  };
  walk(value);
  return missing;
}

// What the index says about attachments after a change: which are still referenced (with their sizes), and which records to remove.
function planAttachments({ entries, previous, added }) {
  const referenced = new Set();
  for (const entry of Object.values(entries)) for (const id of entry.atts || []) referenced.add(id);
  const index = {};
  for (const id of referenced) index[id] = added.get(id)?.length ?? previous[id] ?? 0;
  const removed = Object.keys(previous).filter(id => !referenced.has(id));
  return { index, removed };
}

const sameList = (left, right) => left.length === right.length && left.every((item, index) => item === right[index]);

function validateMeta(meta) {
  if (!isPlainObject(meta)) return 'meta-not-an-object';
  if (meta.version !== WS2_VERSION) return meta.version > WS2_VERSION ? 'unsupported-version' : 'meta-version';
  if (!Array.isArray(meta.order) || meta.order.some(id => typeof id !== 'string' || !id)) return 'meta-order';
  if (new Set(meta.order).size !== meta.order.length) return 'meta-order-duplicates';
  if (!isPlainObject(meta.conversations)) return 'meta-conversations';
  for (const id of meta.order) {
    if (!isPlainObject(meta.conversations[id]) || typeof meta.conversations[id].fp !== 'string') return 'meta-entry';
  }
  if (meta.attachments !== undefined && !isPlainObject(meta.attachments)) return 'meta-attachments';
  for (const id of meta.order) {
    const atts = meta.conversations[id].atts;
    if (atts !== undefined && (!Array.isArray(atts) || atts.some(item => typeof item !== 'string'))) return 'meta-entry';
  }
  if (!isPlainObject(meta.shared) || typeof meta.shared.fp !== 'string') return 'meta-shared';
  if (meta.memory !== null && (!isPlainObject(meta.memory) || typeof meta.memory.fp !== 'string')) return 'meta-memory';
  return null;
}

export function createWorkspaceStoreV2({
  storage,
  username,
  now = () => new Date().toISOString(),
  logger = console,
  stubFlags = null,
  // Whether a save also writes the stub of every conversation it writes (off until the on-demand loading is switched on).
  stubs = false,
  // Two versions of a conversation, the page's and one another tab stored: gives one of the two objects, or a new one made of both.
  mergeVersions = page => page,
  // Told after every save: { wrote, behind } (`behind`: another tab stored something this page does not show). See workspace-tabs.js.
  onSaved = () => {}
} = {}) {
  for (const method of ['getItem', 'applyAtomic', 'getKeys']) {
    if (typeof storage?.[method] !== 'function') throw new TypeError(`The split workspace needs storage.${method}.`);
  }
  const keys = getWorkspaceV2Keys(username);
  const readMany = typeof storage.readItems === 'function'
    ? names => storage.readItems(names)
    : names => Promise.all(names.map(name => storage.getItem(name)));

  // One operation at a time on this store, and an operation that failed does not stop the ones after it.
  let chain = Promise.resolve();
  const exclusive = operation => {
    const result = chain.then(operation, operation);
    // (What the queue keeps is only the end of the operation, not what it gave: the conversations it read would stay in memory until the next operation.)
    chain = result.then(() => {}, () => {});
    return result;
  };

  // Records that could not be read at the last load: a save keeps them (and their index entries) instead of treating them as deleted.
  // What each stub looked like when it was stored or read (canonical text): a stub that looks otherwise when it is saved had its fields changed (renamed, pinned, archived, moved, put in the trash).
  const storedStubShapes = new Map();
  // The stubs as they were read or written last (id -> { fp, text }), of the version of the conversation `fp`: every step of the sync wants the list, and read all of them again each time (NOU-284). As text, so that
  // whoever is given one has it alone.
  const stubTexts = new Map();
  let unreadable = new Set();
  const page = createPageBase({ canonical });

  async function readMeta() {
    const raw = await storage.getItem(keys.meta);
    if (raw == null) return { state: 'absent' };
    const parsed = parseJson(raw);
    if (!parsed.ok) return { state: 'corrupt', reason: 'meta-not-json' };
    const problem = validateMeta(parsed.value);
    if (problem) return { state: problem === 'unsupported-version' ? 'unsupported' : 'corrupt', reason: problem };
    return { state: 'ok', meta: parsed.value };
  }

  // Reads the attachments a conversation needs (those already read for another conversation are reused, so one file is one string in memory).
  async function readAttachments(ids, cache) {
    const wanted = ids.filter(id => !cache.has(id));
    for (let start = 0; start < wanted.length; start += ATTACHMENT_BATCH_SIZE) {
      const batch = wanted.slice(start, start + ATTACHMENT_BATCH_SIZE);
      const values = await readMany(batch.map(id => keys.attachment(id)));
      batch.forEach((id, offset) => {
        if (typeof values[offset] === 'string') cache.set(id, values[offset]);
      });
    }
  }

  // The conversation as the app uses it: parsed, with its attachments back in place. { ok: false, reason } when it cannot be completed.
  async function hydrateRecord(meta, id, raw, cache, withFiles = true) {
    const parsed = parseJson(raw);
    if (!parsed.ok || !isPlainObject(parsed.value)) return { ok: false, reason: 'unreadable' };
    const atts = withFiles ? meta.conversations[id].atts || [] : [];
    if (atts.length) {
      await readAttachments(atts, cache);
      if (hydrateConversation(parsed.value, cache).length) return { ok: false, reason: 'attachment-missing' };
    }
    return { ok: true, value: parsed.value };
  }

  async function readAllRecords(meta, wanted = meta.order, withFiles = true) {
    const records = { conversations: new Map(), problems: [] };
    const cache = new Map();
    for (let start = 0; start < wanted.length; start += LOAD_BATCH_SIZE) {
      const ids = wanted.slice(start, start + LOAD_BATCH_SIZE);
      const values = await readMany(ids.map(id => keys.conversation(id)));
      for (const [offset, id] of ids.entries()) {
        const raw = values[offset];
        if (raw == null) {
          records.problems.push({ id, reason: 'missing' });
          continue;
        }
        const hydrated = await hydrateRecord(meta, id, raw, cache, withFiles);
        if (!hydrated.ok) {
          records.problems.push({ id, reason: hydrated.reason });
          continue;
        }
        if (fingerprintText(raw) !== meta.conversations[id].fp) records.problems.push({ id, reason: 'fingerprint-changed', usable: true });
        records.conversations.set(id, hydrated.value);
      }
    }
    return records;
  }

  function load() {
    return exclusive(async () => {
      const result = await readMeta();
      if (result.state !== 'ok') {
        unreadable = new Set();
        return result;
      }
      const { meta } = result;
      const [sharedRaw, memoryRaw] = await readMany([keys.shared, keys.memory]);
      const shared = parseJson(sharedRaw);
      if (!shared.ok || !isPlainObject(shared.value)) return { state: 'corrupt', reason: 'shared-unreadable' };
      let memoryState;
      if (meta.memory !== null) {
        const memory = parseJson(memoryRaw);
        if (!memory.ok) return { state: 'corrupt', reason: 'memory-unreadable' };
        memoryState = memory.value;
      }
      const { conversations, problems } = await readAllRecords(meta);
      const lost = problems.filter(problem => !problem.usable);
      const warnings = problems.filter(problem => problem.usable);
      unreadable = new Set(lost.map(problem => problem.id));
      const workspace = {
        conversations: meta.order.filter(id => conversations.has(id)).map(id => conversations.get(id)),
        ...shared.value
      };
      if (meta.memory !== null) workspace.memoryState = memoryState;
      return { state: lost.length ? 'degraded' : 'ready', workspace, meta, problems: lost, warnings };
    });
  }

  // beforeWrite(plan) runs inside the same exclusive section, after the changes are known and before anything is written. It may return
  // { skip: true } to write nothing, or { extraPuts } to write more records in the SAME transaction (the cloud sync journal, which must
  // never disagree with the conversations it describes). plan.readPrevious* give what is stored now, for working out what changed.
  // What a conversation says, whatever the order its fields come in (its files by their marker).
  const said = (conversation, json = encodeConversation(conversation, `Conversation ${conversation.id}`).json) => canonical(JSON.parse(json));

  // `ofPage`: the snapshot is what this page holds (not something just read from here), so what other tabs stored meanwhile is kept (workspace-page-base.js).
  function save(snapshot, { conversationIds = null, beforeWrite = null, ofPage = false } = {}) {
    const mine = ofPage && page.following;
    return exclusive(async () => {
      const current = await readMeta();
      if (current.state === 'corrupt' || current.state === 'unsupported') {
        throw new WorkspaceStoreError('corrupt-meta', `The split workspace index cannot be used (${current.reason}); nothing was written.`, { reason: current.reason });
      }
      const previous = current.state === 'ok' ? current.meta : null;
      const { conversations, memoryState, shared } = splitWorkspace(snapshot);
      const ids = indexConversations(conversations);
      const hinted = Array.isArray(conversationIds) ? new Set(conversationIds) : null;

      const puts = [];
      const removes = [];
      const entries = {};
      const stubsWritten = new Map();
      // (The conversations read to see what the page changed in them: whoever asks what was stored before gets them from here.)
      const storedNow = new Map();
      const changedIds = [];
      const changed = new Map();
      const added = new Map();
      // What the page is based on once this is written; what another tab took out since the page got it, and what it stored that the page has not seen.
      const based = new Map();
      const alike = new Map();
      // What the conversations of the page are like as they are written now (the page may change them again before the write is done): what it changes them from later. Also when the page is behind: what it
      // changed is stored now, and changed back it was taken for never changed (a chat pinned and unpinned while the sync had just stored it stayed pinned, NOU-284).
      const fieldsWritten = new Map();
      const takenOut = new Set();
      const removedBefore = previous?.removed || {};
      let behind = false;
      for (const [position, conversation] of conversations.entries()) {
        const id = ids[position];
        const known = previous?.conversations[id];
        if (known && hinted && !hinted.has(id)) {
          entries[id] = known;
          continue;
        }
        // A conversation that is only a stub (its messages are not in memory) is never written as it is: what is stored stays as it is, except for its own fields.
        // A stub whose fields were changed (renamed, pinned, archived, moved, put in the trash or taken out) is written as the stored conversation with those fields.
        let toWrite = conversation;
        if (isStub(conversation)) {
          if (!known && mine && removedBefore[id]) {
            takenOut.add(id);
            continue;
          }
          if (!known) throw new WorkspaceStoreError('stub-without-record', `Conversation ${id} is a stub and has no stored record.`, { id });
          const shape = canonical(stubShape(conversation));
          if (!storedStubShapes.has(id)) storedStubShapes.set(id, shape);
          if ((mine && page.stubFields.get(id) || storedStubShapes.get(id)) === shape) {
            entries[id] = known;
            if (mine && page.versions.get(id) !== known.fp) behind = true;
            else if (mine) page.stubFields.set(id, shape);
            continue;
          }
          const { conversations: stored, problems: unreadableStub } = await readAllRecords(previous, [id]);
          const record = stored.get(id);
          if (!record || unreadableStub.some(problem => !problem.usable)) {
            // Not lost: the change stays in memory and is tried again at the next save.
            logger.warn?.(`The changed fields of conversation ${id} could not be saved now: its record cannot be read.`);
            entries[id] = known;
            continue;
          }
          const fields = stubShape(conversation);
          const merged = { ...record };
          if (!mine || !page.applyStubChanges(merged, id, fields)) {
            for (const key of Object.keys(merged)) if (key !== 'messages' && !key.startsWith('__') && !(key in fields)) delete merged[key];
            Object.assign(merged, fields);
          }
          toWrite = merged;
        }
        let { json, attachments } = encodeConversation(toWrite, `Conversation ${id}`);
        let fp = fingerprintText(json);
        const pageFp = fp;
        let overStored = false;
        // (The page changed a field of a stub whose conversation another tab changed as well: it does not hold what is stored now.)
        const wholeHere = !isStub(conversation) || !mine || page.versions.get(id) === known?.fp;
        if (known && known.fp === fp) {
          entries[id] = known;
          if (mine) fieldsWritten.set(id, canonical(stubShape(conversation)));
          if (wholeHere) based.set(id, fp); else behind = true;
          continue;
        }
        if (mine) {
          const base = page.versions.get(id);
          const untouched = !isStub(conversation) && page.untouched(id, fp);
          // Taken out by another tab, and not touched here since: it is not put back.
          if (!known && untouched && removedBefore[id]) {
            takenOut.add(id);
            continue;
          }
          // Untouched here: what is stored stays, whoever stored it.
          if (known && untouched) {
            entries[id] = known;
            behind ||= known.fp !== base;
            continue;
          }
          if (known && known.fp === base && !isStub(conversation)) {
            // Only what the page changed since it got it goes over what is stored; all the rest stays as it is stored.
            const stored = (await readAllRecords(previous, [id])).conversations.get(id);
            const kept = stored ? page.asStored(id, stored, conversation) : null;
            if (stored) storedNow.set(id, stored);
            if (kept) {
              toWrite = kept;
              ({ json, attachments } = encodeConversation(toWrite, `Conversation ${id}`));
              fp = fingerprintText(json);
              overStored = true;
              if (fp === known.fp) {
                entries[id] = known;
                based.set(id, fp);
                alike.set(id, pageFp);
                fieldsWritten.set(id, canonical(stubShape(conversation)));
                continue;
              }
              alike.set(id, pageFp);
            }
          }
          if (known && known.fp !== base && !isStub(conversation)) {
            // Changed here, and another tab stored a newer version: one is made of both.
            const other = (await readAllRecords(previous, [id])).conversations.get(id);
            if (other && said(other) === said(conversation, json)) {
              // (They say the same.)
              entries[id] = known;
              based.set(id, known.fp);
              alike.set(id, fp);
              fieldsWritten.set(id, canonical(stubShape(conversation)));
              continue;
            }
            const both = other ? mergeVersions(toWrite, other, page.fieldsOf(id)) : null;
            if (both && both !== toWrite) {
              if (both !== other) {
                toWrite = both;
                ({ json, attachments } = encodeConversation(toWrite, `Conversation ${id}`));
                fp = fingerprintText(json);
              }
              if (both === other || fp === known.fp || said(both, json) === said(other)) {
                entries[id] = known;
                behind = true;
                fieldsWritten.set(id, canonical(stubShape(conversation)));
                continue;
              }
            }
          }
        }
        if (isStub(conversation) ? wholeHere : overStored || toWrite === conversation) based.set(id, fp); else behind = true;
        if (mine) fieldsWritten.set(id, canonical(stubShape(conversation)));
        puts.push({ key: keys.conversation(id), value: json });
        // Its stub goes in the same transaction; `stubFp` says which version of the conversation the stub is of (a stub that is not of the
        // stored version is not used, so every other way of writing a conversation stays correct without knowing about stubs).
        if (stubs) {
          const stubRecord = defaultStubOf(toWrite, stubFlags);
          const stubText = serialize(stubRecord, `The stub of conversation ${id}`);
          puts.push({ key: keys.stub(id), value: stubText });
          stubsWritten.set(id, { fp, text: stubText });
          storedStubShapes.set(id, canonical(stubShape(stubRecord)));
        }
        const atts = [...attachments.keys()];
        entries[id] = { fp, size: json.length, updatedAt: toWrite.lastUpdatedAt || toWrite.createdAt || null, ...(stubs ? { stubFp: fp } : {}), ...(atts.length ? { atts } : {}) };
        for (const [attachmentId, data] of attachments) added.set(attachmentId, data);
        changedIds.push(id);
        changed.set(id, toWrite);
      }

      // A record that could not be read last time is not a deleted conversation: keep it, at the end of the order.
      let order = ids.filter(id => !takenOut.has(id));
      const present = new Set(order);
      const removedIds = [];
      const others = new Set();
      for (const id of previous?.order || []) {
        if (present.has(id)) continue;
        if (unreadable.has(id)) {
          entries[id] = previous.conversations[id];
          order.push(id);
        } else if (mine && !page.versions.has(id)) {
          // Made by another tab: this page has never had it.
          entries[id] = previous.conversations[id];
          others.add(id);
        } else {
          removes.push(keys.conversation(id));
          if (stubs) removes.push(keys.words(id));
          if (stubs || previous?.conversations[id]?.stubFp) removes.push(keys.stub(id));
          removedIds.push(id);
        }
      }

      if (others.size) order = weaveOrder(order, previous.order, others);
      behind ||= others.size > 0 || takenOut.size > 0;

      // New attachments get a record; attachments no conversation refers to any more lose theirs.
      const previousAttachments = previous?.attachments || {};
      const attachmentPlan = planAttachments({ entries, previous: previousAttachments, added });
      let attachmentsWritten = 0;
      for (const [attachmentId, data] of added) {
        if (attachmentId in previousAttachments) continue;
        puts.push({ key: keys.attachment(attachmentId), value: data });
        attachmentsWritten += 1;
      }
      for (const attachmentId of attachmentPlan.removed) removes.push(keys.attachment(attachmentId));

      let sharedJson = serialize(shared, 'The shared workspace data');
      let sharedEntry = { fp: fingerprintText(sharedJson), size: sharedJson.length };
      let nextShared = shared;
      let sharedBase = { fp: sharedEntry.fp, json: sharedJson };
      if (mine && previous && page.shared && previous.shared.fp === page.shared.fp && previous.shared.fp !== sharedEntry.fp && page.sharedUntouched(JSON.parse(sharedJson))) {
        sharedEntry = previous.shared;
        sharedBase = page.shared;
      } else if (mine && previous && page.shared && previous.shared.fp !== page.shared.fp && previous.shared.fp !== sharedEntry.fp) {
        const stored = parseJson(await storage.getItem(keys.shared));
        if (stored.ok && isPlainObject(stored.value)) {
          nextShared = page.mergeShared(JSON.parse(sharedJson), stored.value);
          if (canonical(nextShared) === canonical(stored.value)) sharedEntry = previous.shared;
          else {
            sharedJson = serialize(nextShared, 'The shared workspace data');
            sharedEntry = { fp: fingerprintText(sharedJson), size: sharedJson.length };
          }
          sharedBase = page.shared;
          behind = true;
        }
      }
      const sharedChanged = !previous || previous.shared.fp !== sharedEntry.fp;
      if (sharedChanged) puts.push({ key: keys.shared, value: sharedJson });

      let memoryEntry = null;
      let memoryChanged = false;
      if (memoryState !== undefined) {
        const memoryJson = serialize(memoryState, 'The memory state');
        memoryEntry = { fp: fingerprintText(memoryJson), size: memoryJson.length };
        // (Another tab changed it and this page did not: that one stays.)
        if (mine && previous?.memory && page.memory === memoryEntry.fp && previous.memory.fp !== memoryEntry.fp) memoryEntry = previous.memory;
        memoryChanged = !previous || previous.memory === null || previous.memory.fp !== memoryEntry.fp;
        if (memoryChanged) puts.push({ key: keys.memory, value: memoryJson });
      } else if (previous && previous.memory !== null) {
        removes.push(keys.memory);
        memoryChanged = true;
      }

      const orderChanged = !previous || !sameList(previous.order, order);
      const unchanged = Boolean(previous) && puts.length === 0 && removes.length === 0 && !orderChanged;
      const stats = () => ({
        written: changedIds.length,
        removed: removedIds.length,
        shared: sharedChanged,
        memory: memoryChanged,
        skipped: ids.length - changedIds.length,
        attachments: attachmentsWritten,
        // Another tab stored something this page does not show yet (changedElsewhere gives it).
        ...(behind ? { behind: true } : {})
      });
      const settle = wrote => {
        if (mine) {
          for (const [id, fp] of based) { page.versions.set(id, fp); page.sameAs.delete(id); }
          for (const [id, fp] of alike) page.sameAs.set(id, fp);
          for (const [id, fields] of fieldsWritten) page.stubFields.set(id, fields);
          for (const id of removedIds) page.forget(id);
          page.shared = sharedBase;
          page.memory = memoryEntry?.fp ?? null;
        }
        onSaved({ wrote, behind });
        return { ...stats(), wrote };
      };

      let extraPuts = [];
      if (beforeWrite) {
        const plan = {
          unchanged,
          hadPrevious: Boolean(previous),
          changedConversationIds: [...changedIds],
          removedConversationIds: [...removedIds],
          // What is stored for them (not always what the page has: another tab may have changed them too).
          nextConversations: changed,
          nextShared,
          sharedChanged,
          memoryChanged,
          readPreviousConversations: async wanted => {
            const found = new Map((wanted || []).filter(id => storedNow.has(id)).map(id => [id, storedNow.get(id)]));
            const cache = new Map();
            const known = (wanted || []).filter(id => previous?.conversations[id] && !found.has(id));
            for (let start = 0; start < known.length; start += LOAD_BATCH_SIZE) {
              const batch = known.slice(start, start + LOAD_BATCH_SIZE);
              const values = await readMany(batch.map(id => keys.conversation(id)));
              for (const [offset, id] of batch.entries()) {
                const hydrated = await hydrateRecord(previous, id, values[offset], cache);
                if (hydrated.ok) found.set(id, hydrated.value);
              }
            }
            return found;
          },
          readPreviousShared: async () => {
            const parsed = parseJson(await storage.getItem(keys.shared));
            return parsed.ok && isPlainObject(parsed.value) ? parsed.value : null;
          }
        };
        const decision = (await beforeWrite(plan)) || {};
        if (decision.skip) return settle(false);
        extraPuts = Array.isArray(decision.extraPuts) ? decision.extraPuts : [];
      }
      if (unchanged && extraPuts.length === 0) return settle(false);

      if (unchanged) {
        await storage.applyAtomic({ puts: extraPuts, removes: [] });
        return settle(true);
      }
      const meta = {
        ...(previous || { createdAt: now(), migratedFrom: null }),
        version: WS2_VERSION,
        savedAt: now(),
        order,
        conversations: entries,
        shared: sharedEntry,
        memory: memoryEntry,
        attachments: attachmentPlan.index
      };
      const removed = nextRemoved(previous?.removed, removedIds, entries, now());
      if (Object.keys(removed).length) meta.removed = removed; else delete meta.removed;
      await storage.applyAtomic({ puts: [...puts, { key: keys.meta, value: JSON.stringify(meta) }, ...extraPuts], removes });
      for (const [id, stub] of stubsWritten) stubTexts.set(id, stub);
      for (const id of removedIds) stubTexts.delete(id);
      return settle(true);
    });
  }

  // ---- this page beside the other tabs (workspace-page-base.js, workspace-tabs.js) ----

  /**
   * The page has taken up what load() or loadStubs() gave (before anything changes it): from now on a save with `ofPage` keeps what other tabs store. `held`: these conversations as the page has them, with what it
   * gives a chat that lacks it; what is changed is told from that.
   */
  function pageLoaded({ workspace = null, meta = null } = {}, held = []) {
    page.follow();
    if (!workspace || !meta) return;
    const heldById = new Map(held.map(conversation => [conversation?.id, conversation]));
    for (const conversation of workspace.conversations) {
      page.versions.set(conversation.id, meta.conversations[conversation.id].fp);
      page.stubFields.set(conversation.id, canonical(stubShape(heldById.get(conversation.id) || conversation)));
    }
    page.shared = { fp: meta.shared.fp, json: serialize(splitWorkspace(workspace).shared, 'The shared workspace data') };
    page.memory = meta.memory?.fp ?? null;
  }

  /** Which versions the whole conversations and the shared data of a workspace just stored are, for pageTook() once the page has taken it up. */
  function versionsIn(workspace) {
    if (!page.following) return null;
    const { conversations, shared } = splitWorkspace(workspace);
    const json = serialize(shared, 'The shared workspace data');
    return {
      // (A stub says only that the page has the conversation, not which version its messages are.)
      held: conversations.filter(isStub).map(conversation => conversation.id),
      conversations: conversations.filter(conversation => conversation?.id && !isStub(conversation)).map(conversation => {
        const { json: text } = encodeConversation(conversation, `Conversation ${conversation.id}`);
        return [conversation.id, fingerprintText(text), text, canonical(stubShape(conversation))];
      }),
      shared: { fp: fingerprintText(json), json }
    };
  }

  /** `workspace`, just stored, as the page is given it: a conversation the page has never had comes as its stub (its messages are read when it is opened). */
  function forPage(workspace) {
    if (!stubs || !page.following) return workspace;
    return { ...workspace, conversations: (workspace.conversations || []).map(conversation => (isStub(conversation) || page.versions.has(conversation?.id) ? conversation : stubObjectFrom(defaultStubOf(conversation, stubFlags)))) };
  }

  /**
   * The page holds these now (the versions of `versionsIn` or `changedElsewhere`). `held`: the conversations of the page after it took them. `given`: the ones it was given, as the page makes them for its own use,
   * before it put them together with what it had.
   */
  function pageTook(versions, held = [], given = []) {
    if (!page.following || !versions) return;
    const heldById = new Map(held.map(conversation => [conversation?.id, conversation]));
    const givenById = new Map(given.map(conversation => [conversation?.id, conversation]));
    for (const [id, fp, text, fields] of versions.conversations || []) {
      page.forget(id);
      page.versions.set(id, fp);
      const own = givenById.get(id);
      if (own || fields) page.stubFields.set(id, own ? canonical(stubShape(own)) : fields);
      const conversation = heldById.get(id);
      if (!conversation || isStub(conversation)) continue;
      if (own) {
        // (Nothing of the page's own is in it: it is what is stored, whatever the page added.)
        if (!isStub(own) && conversationsAlike(conversation, own)) page.sameAs.set(id, fingerprintText(encodeConversation(conversation, `Conversation ${id}`).json));
        continue;
      }
      if (!text) continue;
      const { json } = encodeConversation(conversation, `Conversation ${id}`);
      // (It says the same, whatever the order its fields come in. Every whole conversation comes by here at a start.)
      if (json === text) page.sameAs.set(id, fp);
      else if (sameJson(JSON.parse(json), JSON.parse(text))) page.sameAs.set(id, fingerprintText(json));
    }
    for (const [id, fields] of versions.stubs || []) page.stubFields.set(id, fields);
    for (const id of versions.held || []) if (!page.versions.has(id)) page.versions.set(id, '');
    for (const id of versions.gone || []) page.forget(id);
    if (versions.shared) page.shared = versions.shared;
  }

  /** What other tabs stored that this page does not hold: { workspace (those conversations whole, and the shared data), gone: { conversationIds, folderIds, astraIds }, versions }, or null. */
  function changedElsewhere() {
    return exclusive(async () => {
      const current = page.following ? await readMeta() : null;
      if (current?.state !== 'ok') return null;
      const { meta } = current;
      const ids = meta.order.filter(id => !unreadable.has(id) && page.versions.get(id) !== meta.conversations[id].fp);
      const gone = [...page.versions.keys()].filter(id => !meta.conversations[id] && meta.removed?.[id]);
      if (!ids.length && !gone.length && (!page.shared || page.shared.fp === meta.shared.fp)) return null;
      const { conversations } = await readAllRecords(meta, ids);
      const sharedRaw = await storage.getItem(keys.shared);
      const shared = parseJson(sharedRaw);
      if (!shared.ok || !isPlainObject(shared.value)) return null;
      const had = parseJson(page.shared?.json);
      const goneOf = field => {
        const there = new Set((shared.value[field] || []).map(item => item?.id));
        return ((had.ok && had.value?.[field]) || []).map(item => item?.id).filter(id => id && !there.has(id));
      };
      return {
        workspace: { ...shared.value, conversations: ids.filter(id => conversations.has(id)).map(id => conversations.get(id)) },
        gone: { conversationIds: gone, folderIds: goneOf('folders'), astraIds: goneOf('astras') },
        versions: { conversations: [...conversations].map(([id, conversation]) => [id, meta.conversations[id].fp, encodeConversation(conversation, `Conversation ${id}`).json, canonical(stubShape(conversation))]), gone, shared: { fp: meta.shared.fp, json: sharedRaw } }
      };
    });
  }

  // Applies transform(value, { kind, id }) to every record (each conversation, the shared data, the memory state), one at a time, and writes
  // back only the ones it changed (transform changes the value in place and returns true). For repairs that must touch old data without
  // holding all of it in memory.
  // `concerns(text, info)`: whether a conversation as it is stored can be one to change; one that cannot is not even read into an object.
  // `skip(info)`: whether this record needs no look at all (`info.fp` says which version is stored); it is not read then.
  function rewrite({ transform, beforeWrite = null, concerns = null, skip = () => false } = {}) {
    return exclusive(async () => {
      const current = await readMeta();
      if (current.state !== 'ok') return { changed: false, state: current.state };
      const { meta } = current;
      const puts = [];
      const entries = { ...meta.conversations };
      const changedConversationIds = [];
      const toLookAt = meta.order.map(id => ({ kind: 'conversation', id, fp: meta.conversations[id].fp })).filter(info => !skip(info));
      for (let start = 0; start < toLookAt.length; start += LOAD_BATCH_SIZE) {
        const batch = toLookAt.slice(start, start + LOAD_BATCH_SIZE);
        const values = await readMany(batch.map(info => keys.conversation(info.id)));
        for (const [offset, info] of batch.entries()) {
          const { id } = info;
          if (concerns && typeof values[offset] === 'string' && !concerns(values[offset], info)) continue;
          const parsed = parseJson(values[offset]);
          if (!parsed.ok || !isPlainObject(parsed.value)) continue;
          if (!(await transform(parsed.value, info))) continue;
          const json = serialize(parsed.value, `Conversation ${id}`);
          puts.push({ key: keys.conversation(id), value: json });
          entries[id] = { ...meta.conversations[id], fp: fingerprintText(json), size: json.length, updatedAt: parsed.value.lastUpdatedAt || parsed.value.createdAt || null };
          changedConversationIds.push(id);
        }
      }
      let sharedEntry = meta.shared;
      let sharedChanged = false;
      const sharedInfo = { kind: 'shared', fp: meta.shared.fp };
      const sharedParsed = skip(sharedInfo) ? { ok: false } : parseJson(await storage.getItem(keys.shared));
      if (sharedParsed.ok && isPlainObject(sharedParsed.value) && await transform(sharedParsed.value, sharedInfo)) {
        const json = serialize(sharedParsed.value, 'The shared workspace data');
        puts.push({ key: keys.shared, value: json });
        sharedEntry = { fp: fingerprintText(json), size: json.length };
        sharedChanged = true;
      }
      let memoryEntry = meta.memory;
      let memoryChanged = false;
      const memoryInfo = { kind: 'memory', fp: meta.memory?.fp };
      if (meta.memory !== null && !skip(memoryInfo)) {
        const memoryParsed = parseJson(await storage.getItem(keys.memory));
        if (memoryParsed.ok && await transform(memoryParsed.value, memoryInfo)) {
          const json = serialize(memoryParsed.value, 'The memory state');
          puts.push({ key: keys.memory, value: json });
          memoryEntry = { fp: fingerprintText(json), size: json.length };
          memoryChanged = true;
        }
      }
      if (puts.length === 0) return { changed: false, state: 'ok' };
      const result = { changed: true, state: 'ok', changedConversationIds, sharedChanged, memoryChanged };
      const decision = (beforeWrite && (await beforeWrite(result))) || {};
      const next = { ...meta, savedAt: now(), conversations: entries, shared: sharedEntry, memory: memoryEntry };
      await storage.applyAtomic({
        puts: [...puts, { key: keys.meta, value: JSON.stringify(next) }, ...(Array.isArray(decision.extraPuts) ? decision.extraPuts : [])],
        removes: []
      });
      return result;
    });
  }

  // ---- stubs (docs/superpowers/specs/2026-11-12-on-demand-loading-design.md) ----

  const hasValidStub = (meta, id) => meta.conversations[id].stubFp === meta.conversations[id].fp;

  // Like load(), but a conversation whose stub is stored (and is of the stored version) comes as a stub: no messages, no attachments read.
  // The others come in full, as load() gives them (a stub is made for them later, see backfillStubs).
  function loadStubs() {
    return exclusive(async () => {
      const result = await readMeta();
      if (result.state !== 'ok') {
        unreadable = new Set();
        return result;
      }
      const { meta } = result;
      const [sharedRaw, memoryRaw] = await readMany([keys.shared, keys.memory]);
      const shared = parseJson(sharedRaw);
      if (!shared.ok || !isPlainObject(shared.value)) return { state: 'corrupt', reason: 'shared-unreadable' };
      let memoryState;
      if (meta.memory !== null) {
        const memory = parseJson(memoryRaw);
        if (!memory.ok) return { state: 'corrupt', reason: 'memory-unreadable' };
        memoryState = memory.value;
      }
      const stubs = new Map();
      const needFull = [];
      const take = (id, text) => {
        const parsed = parseJson(text);
        if (!parsed.ok || !isPlainObject(parsed.value) || parsed.value.id !== id) return false;
        stubs.set(id, stubObjectFrom(parsed.value));
        return true;
      };
      const isKnown = id => stubTexts.get(id)?.fp === meta.conversations[id].fp && storedStubShapes.has(id) && take(id, stubTexts.get(id).text);
      const withStub = meta.order.filter(id => hasValidStub(meta, id) && !isKnown(id));
      for (const id of meta.order) if (!hasValidStub(meta, id)) needFull.push(id);
      for (const id of [...stubTexts.keys()]) if (!meta.conversations[id]) stubTexts.delete(id);
      for (let start = 0; start < withStub.length; start += LOAD_BATCH_SIZE) {
        const batch = withStub.slice(start, start + LOAD_BATCH_SIZE);
        const values = await readMany(batch.map(id => keys.stub(id)));
        for (const [offset, id] of batch.entries()) {
          if (take(id, values[offset])) {
            storedStubShapes.set(id, canonical(stubShape(stubs.get(id))));
            stubTexts.set(id, { fp: meta.conversations[id].fp, text: values[offset] });
          }
          else needFull.push(id);
        }
      }
      const { conversations: full, problems } = await readAllRecords(meta, needFull);
      const lost = problems.filter(problem => !problem.usable);
      const warnings = problems.filter(problem => problem.usable);
      unreadable = new Set(lost.map(problem => problem.id));
      const bodies = id => stubs.get(id) || full.get(id);
      const workspace = { conversations: meta.order.filter(id => bodies(id)).map(id => bodies(id)), ...shared.value };
      if (meta.memory !== null) workspace.memoryState = memoryState;
      return { state: lost.length ? 'degraded' : 'ready', workspace, meta, problems: lost, warnings, stubCount: stubs.size, fullCount: full.size };
    });
  }

  // The full conversations (attachments back in place) for these ids, read now: { found: Map(id -> record), problems }. Nothing is changed.
  // `withFiles: false`: the files the messages hold stay where they are (a marker stands for each), for who reads only the words. What comes back is not to be saved.
  function readConversations(ids, { withFiles = true } = {}) {
    return exclusive(async () => {
      const result = await readMeta();
      if (result.state !== 'ok') return { found: new Map(), problems: [{ reason: result.state }] };
      const known = [...new Set(ids)].filter(id => result.meta.conversations[id]);
      const { conversations, problems } = await readAllRecords(result.meta, known, withFiles);
      for (const id of ids) if (!result.meta.conversations[id]) problems.push({ id, reason: 'not-indexed' });
      return { found: conversations, problems, versions: new Map([...conversations.keys()].map(id => [id, result.meta.conversations[id].fp])) };
    });
  }

  /** What was kept of these conversations (keepWords), of those that are stored as they were then: Map(id -> { fp, text }). */
  function readWords(ids) {
    return exclusive(async () => {
      const result = await readMeta();
      const known = result.state === 'ok' ? ids.filter(id => result.meta.conversations[id]) : [];
      const values = known.length ? await readMany(known.map(id => keys.words(id))) : [];
      const found = new Map();
      for (const [offset, id] of known.entries()) {
        const { fp } = result.meta.conversations[id];
        if (typeof values[offset] === 'string' && values[offset].startsWith(`${fp}\n`)) found.set(id, { fp, text: values[offset].slice(fp.length + 1) });
      }
      return found;
    });
  }

  /** Keeps a text beside each of these conversations ([{ id, fp, text }]; `fp`: the version it was made from): not beside one that is not stored any more, or was stored again since. */
  function keepWords(entries) {
    return exclusive(async () => {
      const result = await readMeta();
      const puts = result.state === 'ok' ? entries.filter(({ id, fp }) => result.meta.conversations[id]?.fp === fp).map(({ id, fp, text }) => ({ key: keys.words(id), value: `${fp}\n${text}` })) : [];
      // (A tab of an older version takes a conversation out without its words: those go here.)
      const left = puts.length ? (await storage.getKeys()).filter(name => String(name).startsWith(keys.words('')) && !result.meta.conversations[String(name).slice(keys.words('').length)]) : [];
      if (puts.length) await storage.applyAtomic({ puts, removes: left });
      return puts.length;
    });
  }

  /**
   * The page is about to fill the stub `held` with `conversation` (what readConversations gave, of `version`, as the page makes it for its own use). A field of the stub that was changed and is not saved yet is put on
   * it: a chat that was renamed and opened at once had its old name again.
   */
  function pageFilled(conversation, version, held = null) {
    if (!page.following || !version || isStub(conversation)) return;
    const { id } = conversation;
    const before = held && isStub(held) ? page.fieldsOf(id) : null;
    page.versions.set(id, version);
    page.stubFields.set(id, canonical(stubShape(conversation)));
    page.sameAs.set(id, fingerprintText(encodeConversation(conversation, `Conversation ${id}`).json));
    if (!before) return;
    const now = stubShape(held);
    for (const key of new Set([...Object.keys(before), ...Object.keys(now)])) if (canonical(before[key]) !== canonical(now[key])) conversation[key] = now[key];
  }

  // Whether the conversation as the app holds it is what is stored (nothing unsaved), so it may be emptied back to a stub.
  function isUnchanged(conversation) {
    return exclusive(async () => {
      const result = await readMeta();
      const known = result.state === 'ok' ? result.meta.conversations[conversation?.id] : null;
      if (!known) return false;
      const fp = fingerprintText(encodeConversation(conversation, `Conversation ${conversation.id}`).json);
      const unchanged = fp === known.fp || (page.following && page.versions.get(conversation.id) === known.fp && page.sameAs.get(conversation.id) === fp);
      // (It is let go now: this is what its stub is like as the page has it.)
      if (unchanged && page.following) pageTook({ conversations: [[conversation.id, known.fp]], stubs: [[conversation.id, canonical(stubShape(conversation))]] });
      return unchanged;
    });
  }

  // Makes the stubs that are missing (or of an older version of their conversation), a few at a time, in the background: the records are
  // read, the stubs written and the index told in ONE transaction, and only for a record that is still the one the index describes.
  // Returns { written, remaining }.
  function backfillStubs({ limit = 8 } = {}) {
    return exclusive(async () => {
      const result = await readMeta();
      if (result.state !== 'ok') return { written: 0, remaining: 0 };
      const { meta } = result;
      const missing = meta.order.filter(id => !hasValidStub(meta, id));
      const batch = missing.slice(0, Math.max(1, limit));
      if (!batch.length) return { written: 0, remaining: 0 };
      const values = await readMany(batch.map(id => keys.conversation(id)));
      const puts = [];
      const entries = { ...meta.conversations };
      let written = 0;
      for (const [offset, id] of batch.entries()) {
        const raw = values[offset];
        const parsed = parseJson(raw);
        if (!parsed.ok || !isPlainObject(parsed.value) || fingerprintText(raw) !== meta.conversations[id].fp) continue;
        {
          const backfilled = defaultStubOf(parsed.value, stubFlags);
          puts.push({ key: keys.stub(id), value: serialize(backfilled, `The stub of conversation ${id}`) });
          storedStubShapes.set(id, canonical(stubShape(backfilled)));
        }
        entries[id] = { ...meta.conversations[id], stubFp: meta.conversations[id].fp };
        written += 1;
      }
      if (written) await storage.applyAtomic({ puts: [...puts, { key: keys.meta, value: JSON.stringify({ ...meta, conversations: entries }) }] });
      // A record that could not be used stays missing; the caller stops when a round writes nothing.
      return { written, remaining: missing.length - written };
    });
  }

  // Only the memory state (the cloud memory sync needs nothing else, and must not load the conversations for it).
  async function readMemoryState() {
    const current = await readMeta();
    if (current.state !== 'ok') return { state: current.state };
    if (current.meta.memory === null) return { state: 'ok', memoryState: undefined };
    const parsed = parseJson(await storage.getItem(keys.memory));
    return parsed.ok ? { state: 'ok', memoryState: parsed.value } : { state: 'corrupt', reason: 'memory-unreadable' };
  }

  async function readLegacy(legacyKey) {
    const raw = await storage.getItem(legacyKey);
    if (raw == null) return { state: 'no-legacy' };
    const parsed = parseJson(raw);
    if (!parsed.ok || !isPlainObject(parsed.value)) return { state: 'legacy-unreadable' };
    return { state: 'ok', raw, workspace: parsed.value };
  }

  const countMessages = conversations => conversations.reduce((sum, conversation) => (
    sum + (Array.isArray(conversation?.messages) ? conversation.messages.length : 0)
  ), 0);

  async function readFailure() {
    const parsed = parseJson(await storage.getItem(keys.failed));
    return parsed.ok && isPlainObject(parsed.value) ? parsed.value : null;
  }

  async function recordFailure(reason, details = {}) {
    const attempts = ((await readFailure())?.attempts || 0) + 1;
    try {
      await storage.applyAtomic({
        puts: [{ key: keys.failed, value: JSON.stringify({ reason, attempts, at: now(), ...details }) }]
      });
    } catch (error) {
      logger.warn?.('The split workspace could not record why its migration failed.', error);
    }
    return attempts;
  }

  // Copies the old single item into records. The old item is not touched. The new records and the index are written in ONE transaction,
  // then read back and compared; if anything is off, they are all removed again and the app keeps using the old item.
  function migrateFromLegacy({ legacyKey } = {}) {
    return exclusive(async () => {
      if ((await readMeta()).state !== 'absent') return { state: 'already-migrated' };
      const legacy = await readLegacy(legacyKey);
      if (legacy.state !== 'ok') return { state: legacy.state };

      const { conversations, memoryState, shared } = splitWorkspace(legacy.workspace);
      let ids;
      try {
        ids = indexConversations(conversations);
      } catch (error) {
        if (error instanceof WorkspaceStoreError) {
          const attempts = await recordFailure(error.code, error.details);
          return { state: 'unindexable', reason: error.message, attempts };
        }
        throw error;
      }

      let puts;
      const entries = {};
      const baseline = {};
      const added = new Map();
      try {
        puts = conversations.map((conversation, position) => {
          const { json, attachments } = encodeConversation(conversation, `Conversation ${ids[position]}`);
          const fp = fingerprintText(json);
          const atts = [...attachments.keys()];
          entries[ids[position]] = { fp, size: json.length, updatedAt: conversation.lastUpdatedAt || conversation.createdAt || null, ...(atts.length ? { atts } : {}) };
          for (const [attachmentId, data] of attachments) added.set(attachmentId, data);
          baseline[ids[position]] = fp;
          return { key: keys.conversation(ids[position]), value: json };
        });
        for (const [attachmentId, data] of added) puts.push({ key: keys.attachment(attachmentId), value: data });
        const sharedJson = serialize(shared, 'The shared workspace data');
        puts.push({ key: keys.shared, value: sharedJson });
        let memoryEntry = null;
        if (memoryState !== undefined) {
          const memoryJson = serialize(memoryState, 'The memory state');
          memoryEntry = { fp: fingerprintText(memoryJson), size: memoryJson.length };
          puts.push({ key: keys.memory, value: memoryJson });
        }
        const messageCount = countMessages(conversations);
        const meta = {
          version: WS2_VERSION,
          createdAt: now(),
          savedAt: now(),
          order: ids,
          conversations: entries,
          shared: { fp: fingerprintText(sharedJson), size: sharedJson.length },
          memory: memoryEntry,
          attachments: planAttachments({ entries, previous: {}, added }).index,
          migratedFrom: {
            key: legacyKey,
            bytes: legacy.raw.length,
            fingerprint: fingerprintText(legacy.raw),
            conversationCount: ids.length,
            messageCount,
            conversations: baseline,
            at: now()
          }
        };
        puts.push({ key: keys.meta, value: JSON.stringify(meta) });
        await storage.applyAtomic({ puts, removes: [keys.failed] });
        const verified = await verifyWritten(meta, puts);
        if (!verified.ok) throw new WorkspaceStoreError('verification-failed', verified.reason);
        return { state: 'migrated', conversations: ids.length, messages: messageCount, bytes: legacy.raw.length };
      } catch (error) {
        // Nothing may stay of a migration that did not pass: the index goes first, so even a failure of this cleanup leaves no "meta".
        try {
          await storage.applyAtomic({ removes: [keys.meta, keys.shared, keys.memory, ...ids.map(id => keys.conversation(id)), ...[...added.keys()].map(id => keys.attachment(id))] });
        } catch (cleanupError) {
          logger.warn?.('The split workspace could not remove a migration that failed its check.', cleanupError);
        }
        const attempts = await recordFailure(error?.code || 'write-failed', { message: String(error?.message || error) });
        return { state: 'failed', reason: error?.code || 'write-failed', message: String(error?.message || error), attempts };
      }
    });
  }

  async function verifyWritten(meta, puts) {
    const byKey = new Map(puts.map(entry => [entry.key, entry.value]));
    const names = [...byKey.keys()];
    let messages = 0;
    for (let start = 0; start < names.length; start += LOAD_BATCH_SIZE) {
      const batch = names.slice(start, start + LOAD_BATCH_SIZE);
      const values = await readMany(batch);
      for (const [offset, name] of batch.entries()) {
        const stored = values[offset];
        if (stored !== byKey.get(name)) return { ok: false, reason: `${name} does not read back as written` };
        if (name.startsWith(`${keys.prefix}conv:`)) {
          const parsed = parseJson(stored);
          if (!parsed.ok) return { ok: false, reason: `${name} does not parse` };
          messages += Array.isArray(parsed.value.messages) ? parsed.value.messages.length : 0;
        }
      }
    }
    if (messages !== meta.migratedFrom.messageCount) return { ok: false, reason: 'the message count differs from the old data' };
    return { ok: true };
  }

  // After the migration an older tab (not reloaded since the new version was deployed) may still write the old item. What it created or
  // changed since is merged in: a conversation is added when it is new there, replaced when it was changed there AND is newer than ours.
  // A conversation deleted here is not brought back, and a deletion made there is not copied.
  function mergeStaleLegacy({ legacyKey } = {}) {
    return exclusive(async () => {
      const current = await readMeta();
      if (current.state !== 'ok' || !current.meta.migratedFrom) return { state: 'not-migrated' };
      const { meta } = current;
      // (The old item is compared by its text first: it is megabytes, and reading it into an object on every start only to find it unchanged cost time.)
      const raw = await storage.getItem(legacyKey);
      if (typeof raw === 'string' && fingerprintText(raw) === meta.migratedFrom.fingerprint) return { state: 'unchanged' };
      const legacy = await readLegacy(legacyKey);
      if (legacy.state !== 'ok') return { state: legacy.state };
      const currentFingerprint = fingerprintText(legacy.raw);
      if (currentFingerprint === meta.migratedFrom.fingerprint) return { state: 'unchanged' };

      const { conversations } = splitWorkspace(legacy.workspace);
      const ids = indexConversations(conversations);
      const puts = [];
      const entries = { ...meta.conversations };
      const baseline = {};
      const order = [...meta.order];
      const added = [];
      const replaced = [];
      const newAttachments = new Map();
      for (const [position, conversation] of conversations.entries()) {
        const id = ids[position];
        const { json, attachments } = encodeConversation(conversation, `Conversation ${id}`);
        const fp = fingerprintText(json);
        const atts = [...attachments.keys()];
        const entryFor = updatedAt => ({ fp, size: json.length, updatedAt, ...(atts.length ? { atts } : {}) });
        baseline[id] = fp;
        const before = meta.migratedFrom.conversations[id];
        if (before === fp) continue;
        const updatedAt = conversation.lastUpdatedAt || conversation.createdAt || null;
        if (before === undefined) {
          if (entries[id]) continue;
          puts.push({ key: keys.conversation(id), value: json });
          entries[id] = entryFor(updatedAt);
          for (const [attachmentId, data] of attachments) newAttachments.set(attachmentId, data);
          order.unshift(id);
          added.push(id);
        } else if (entries[id] && Date.parse(updatedAt || '') > Date.parse(entries[id].updatedAt || '')) {
          puts.push({ key: keys.conversation(id), value: json });
          entries[id] = entryFor(updatedAt);
          for (const [attachmentId, data] of attachments) newAttachments.set(attachmentId, data);
          replaced.push(id);
        }
      }
      const previousAttachments = meta.attachments || {};
      const attachmentPlan = planAttachments({ entries, previous: previousAttachments, added: newAttachments });
      for (const [attachmentId, data] of newAttachments) {
        if (!(attachmentId in previousAttachments)) puts.push({ key: keys.attachment(attachmentId), value: data });
      }
      const next = {
        ...meta,
        savedAt: now(),
        order,
        conversations: entries,
        attachments: attachmentPlan.index,
        migratedFrom: { ...meta.migratedFrom, fingerprint: currentFingerprint, conversations: baseline, mergedAt: now() }
      };
      puts.push({ key: keys.meta, value: JSON.stringify(next) });
      await storage.applyAtomic({ puts, removes: attachmentPlan.removed.map(id => keys.attachment(id)) });
      return { state: 'merged', added, replaced };
    });
  }

  // The old single item is frozen after the migration and only kept as a safety net. This counts a load that went well (the store was read
  // completely), and removes the old item once the net is no longer needed: at least `minDays` after the migration AND `minLoads` good loads,
  // the records all there, and nothing in the old item that the split storage does not have. Returns { state, loads }.
  async function recordSuccessfulLoad({ legacyKey, minDays = LEGACY_KEEP_DAYS, minLoads = LEGACY_KEEP_LOADS } = {}) {
    if (!legacyKey) throw new TypeError('recordSuccessfulLoad needs the key of the old item.');
    const counted = await exclusive(async () => {
      const current = await readMeta();
      if (current.state !== 'ok' || !current.meta.migratedFrom) return { state: 'not-migrated' };
      const { meta } = current;
      if (meta.migratedFrom.legacyRemovedAt) return { state: 'removed', loads: meta.migratedFrom.successfulLoads || 0 };
      if (await isDisabled()) return { state: 'disabled' };
      const loads = (meta.migratedFrom.successfulLoads || 0) + 1;
      // Past the threshold the count stops growing (no needless writes while the other conditions are waited for).
      if (loads <= minLoads) {
        await storage.applyAtomic({ puts: [{ key: keys.meta, value: JSON.stringify({ ...meta, migratedFrom: { ...meta.migratedFrom, successfulLoads: loads } }) }] });
      }
      const age = Date.parse(now()) - Date.parse(meta.migratedFrom.at || '');
      const due = loads >= minLoads && Number.isFinite(age) && age >= minDays * 86400000;
      return { state: due ? 'due' : 'counted', loads: Math.min(loads, minLoads) };
    });
    if (counted.state !== 'due') return counted;

    const integrity = await checkIntegrity();
    if (integrity.state !== 'ok' || integrity.missing.length || integrity.missingAttachments.length) return { state: 'kept-incomplete', loads: counted.loads };
    return exclusive(async () => {
      const current = await readMeta();
      if (current.state !== 'ok' || !current.meta.migratedFrom || current.meta.migratedFrom.legacyRemovedAt || await isDisabled()) return { state: 'kept', loads: counted.loads };
      const { meta } = current;
      const raw = await storage.getItem(legacyKey);
      if (raw == null) {
        await storage.applyAtomic({ puts: [{ key: keys.meta, value: JSON.stringify({ ...meta, migratedFrom: { ...meta.migratedFrom, legacyRemovedAt: now() } }) }] });
        return { state: 'removed', loads: counted.loads };
      }
      // Something changed the old item since the last merge: it is not removed (the next load merges it first).
      if (fingerprintText(raw) !== meta.migratedFrom.fingerprint) return { state: 'kept-changed', loads: counted.loads };
      const next = { ...meta, migratedFrom: { ...meta.migratedFrom, legacyRemovedAt: now() } };
      await storage.applyAtomic({ puts: [{ key: keys.meta, value: JSON.stringify(next) }], removes: [legacyKey] });
      return { state: 'removed', loads: counted.loads, bytes: raw.length };
    });
  }

  // Records that the index does not know (orphans) and records the index lists but the storage lacks (missing). Reporting only.
  function checkIntegrity() {
    return exclusive(async () => {
      const result = await readMeta();
      if (result.state !== 'ok') return { state: result.state, missing: [], orphans: [], missingAttachments: [] };
      const { meta } = result;
      const stored = new Set((await storage.getKeys()).filter(name => String(name).startsWith(keys.prefix)));
      const expected = new Set(meta.order.map(id => keys.conversation(id)));
      const expectedAttachments = new Set(Object.keys(meta.attachments || {}).map(id => keys.attachment(id)));
      return {
        state: 'ok',
        missing: meta.order.filter(id => !stored.has(keys.conversation(id))),
        orphans: [...stored].filter(name => (name.startsWith(`${keys.prefix}conv:`) && !expected.has(name)) || (name.startsWith(`${keys.prefix}att:`) && !expectedAttachments.has(name)) || ['stub:', 'words:'].some(kind => name.startsWith(keys.prefix + kind) && !expected.has(name.replace(keys.prefix + kind, `${keys.prefix}conv:`)))),
        missingAttachments: [...expectedAttachments].filter(name => !stored.has(name))
      };
    });
  }

  // The way back: writes the whole workspace into the old single item and sets the "disabled" marker, in ONE transaction, after reading it
  // all back from the split records. The split records stay (nothing is deleted), so the move can be undone by asking for the split
  // storage again, which clears them and migrates the old item afresh. A workspace with a record that cannot be read is not exported (the
  // old item would lose it); allowDamaged overrides that.
  function exportToLegacy({ legacyKey, allowDamaged = false } = {}) {
    return exclusive(async () => {
      if (!legacyKey) throw new TypeError('exportToLegacy needs the key of the old item.');
      const result = await readMeta();
      if (result.state !== 'ok') return { state: result.state };
      const { meta } = result;
      const [sharedRaw, memoryRaw] = await readMany([keys.shared, keys.memory]);
      const shared = parseJson(sharedRaw);
      if (!shared.ok || !isPlainObject(shared.value)) return { state: 'corrupt', reason: 'shared-unreadable' };
      const workspace = { conversations: [], ...shared.value };
      if (meta.memory !== null) {
        const memory = parseJson(memoryRaw);
        if (!memory.ok) return { state: 'corrupt', reason: 'memory-unreadable' };
        workspace.memoryState = memory.value;
      }
      const { conversations, problems } = await readAllRecords(meta);
      const lost = problems.filter(problem => !problem.usable);
      if (lost.length && !allowDamaged) return { state: 'degraded', problems: lost };
      workspace.conversations = meta.order.filter(id => conversations.has(id)).map(id => conversations.get(id));
      const json = JSON.stringify(workspace);
      await storage.applyAtomic({ puts: [{ key: legacyKey, value: json }, { key: keys.disabled, value: now() }] });
      if ((await storage.getItem(legacyKey)) !== json) {
        await storage.applyAtomic({ removes: [keys.disabled] });
        return { state: 'failed', reason: 'the old item does not read back as written' };
      }
      return { state: 'exported', conversations: workspace.conversations.length, bytes: json.length, skipped: lost.length };
    });
  }

  async function getUsage() {
    const result = await readMeta();
    if (result.state !== 'ok') return { conversations: 0, bytes: 0 };
    const { meta } = result;
    const bytes = meta.order.reduce((sum, id) => sum + (meta.conversations[id].size || 0), 0)
      + Object.values(meta.attachments || {}).reduce((sum, size) => sum + (size || 0), 0)
      + (meta.shared.size || 0) + (meta.memory?.size || 0);
    return { conversations: meta.order.length, bytes };
  }

  // The marker that sends the app back to the old item, and the one that records a failed migration.
  const setDisabled = disabled => exclusive(() => (disabled
    ? storage.applyAtomic({ puts: [{ key: keys.disabled, value: now() }] })
    : storage.applyAtomic({ removes: [keys.disabled] })));
  const isDisabled = async () => (await storage.getItem(keys.disabled)) != null;

  function removeAll() {
    return exclusive(async () => {
      if (typeof storage.removeItemsByPrefix === 'function') await storage.removeItemsByPrefix(keys.prefix);
      else await storage.applyAtomic({ removes: (await storage.getKeys()).filter(name => String(name).startsWith(keys.prefix)) });
      unreadable = new Set();
    });
  }

  return {
    keys,
    load,
    loadStubs,
    readConversations,
    isUnchanged,
    backfillStubs,
    save,
    pageLoaded,
    versionsIn,
    pageTook,
    forPage,
    pageFilled,
    // What a conversation was like when this page got it (without its messages), or null.
    pageBaseOf: id => (page.following ? page.fieldsOf(id) : null),
    changedElsewhere,
    rewrite,
    readWords,
    keepWords,
    readMemoryState,
    migrateFromLegacy,
    mergeStaleLegacy,
    exportToLegacy,
    checkIntegrity,
    recordSuccessfulLoad,
    getUsage,
    getMigrationFailure: readFailure,
    setDisabled,
    isDisabled,
    removeAll
  };
}
