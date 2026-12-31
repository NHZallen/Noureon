// What the page's copy of the workspace is based on (workspace-store-v2.js). Two tabs keep one store: a save used to write the whole picture of its own tab, so a chat made in the other tab was "not there" and was
// removed from this device (Allen, 2026-12-26). Now the store remembers, for this page, which stored version each thing it holds came from. With that a save can tell what the page changed from what another tab did:
// only the first is written, what the page has never seen is left alone, and what both changed is put together.

import { messagesAlike } from './conversation-alike.js';

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const hasIds = (value) => Array.isArray(value) && value.every((item) => isObject(item) && item.id != null);

export function createPageBase({ canonical }) {
  const same = (left, right) => canonical(left) === canonical(right);
  /** id -> the fingerprint of the stored version the page's copy came from. An id that is not here was never on the page. */
  const versions = new Map();
  /** id -> the fingerprint of the page's own text of a conversation that says the same as the stored one (its fields come in another order): nothing the page changed. */
  const sameAs = new Map();
  /** id -> the fields (canonical text, no messages) a conversation had when the page got it, a stub or whole: what the page changed since is told from them, field by field. */
  const stubFields = new Map();
  let shared = null; // { fp, json }: the folders, the Nouras… as they were stored when the page took them
  let memory; // the fingerprint of the memory state
  let following = false;

  /** By id: what the page changed since `base` wins, for the rest what is stored; what the page took out is gone, what it has never seen stays. */
  function mergeList(base, page, stored) {
    const baseById = new Map(base.map((item) => [item.id, item]));
    const storedById = new Map(stored.map((item) => [item.id, item]));
    const merged = [];
    for (const item of page) {
      const before = baseById.get(item.id);
      const now = storedById.get(item.id);
      if (!before || !same(item, before)) merged.push(item);
      else if (now) merged.push(now);
      storedById.delete(item.id);
    }
    for (const item of storedById.values()) if (!baseById.has(item.id)) merged.push(item);
    return merged;
  }

  return {
    get following() { return following; },
    versions,
    sameAs,
    stubFields,
    /** Whether the page's text of this conversation (its fingerprint) is what it got, unchanged. */
    untouched: (id, fp) => versions.get(id) === fp || sameAs.get(id) === fp,
    /** The conversation `id` as the page got it (without its messages), or null. */
    fieldsOf(id) { try { return JSON.parse(stubFields.get(id)); } catch { return null; } },
    forget(id) { versions.delete(id); sameAs.delete(id); stubFields.delete(id); },
    get shared() { return shared; },
    set shared(value) { shared = value; },
    get memory() { return memory; },
    set memory(value) { memory = value; },
    follow() { following = true; versions.clear(); sameAs.clear(); stubFields.clear(); shared = null; memory = undefined; },

    /** Whether the page's shared data says what it said when the page took it. */
    sharedUntouched(page) {
      try { return same(page, JSON.parse(shared.json)); } catch { return false; }
    },

    /** The shared data to store when another tab changed it since the page took it. */
    mergeShared(page, stored) {
      let base = {};
      try { base = JSON.parse(shared?.json || '{}'); } catch { /* everything of the page counts as changed */ }
      const merged = {};
      for (const key of new Set([...Object.keys(stored), ...Object.keys(page)])) {
        const value = same(page[key], base[key]) ? stored[key]
          : same(stored[key], base[key]) ? page[key]
            : hasIds(page[key]) && hasIds(stored[key]) ? mergeList(hasIds(base[key]) ? base[key] : [], page[key], stored[key]) : page[key];
        if (value !== undefined) merged[key] = value;
      }
      return merged;
    },

    /**
     * The page's conversation as it is to be stored over `stored` (the version the page got): a field the page did not change, and a message, stay as they are stored. The page gives a chat what is missing in it (the
     * settings of a new chat, a model it knows for one it does not) when it takes it, and all of that was written and sent to the cloud as if the person had chosen it: a device that did not know a model yet
     * changed the model of every chat that was on it, everywhere (NOU-284). Null when it is not known what the page got.
     */
    asStored(id, stored, conversation) {
      let before;
      try { before = JSON.parse(stubFields.get(id)); } catch { return null; }
      const kept = { ...stored };
      const messages = conversation.messages || [];
      const there = stored.messages || [];
      // (Written in here: the model the page has it on is the one that is used.)
      const isWrittenIn = messages.length > there.length;
      for (const key of new Set([...Object.keys(before), ...Object.keys(conversation)])) {
        if (key === 'messages' || (same(before[key], conversation[key]) && !(isWrittenIn && (key === 'model' || key === 'provider')))) continue;
        if (conversation[key] === undefined) delete kept[key]; else kept[key] = conversation[key];
      }
      const byId = new Map(there.filter((message) => message?.id).map((message) => [message.id, message]));
      kept.messages = messages.map((message, index) => {
        const was = message?.id ? byId.get(message.id) : there[index];
        return was && messagesAlike(message, was) ? was : message;
      });
      return kept;
    },

    /** Puts on `record` only the fields the page changed on a stub since it got it. Returns false when it is not known what the stub was like. */
    applyStubChanges(record, id, fields) {
      let before;
      try { before = JSON.parse(stubFields.get(id)); } catch { return false; }
      for (const key of new Set([...Object.keys(before), ...Object.keys(fields)])) {
        if (same(before[key], fields[key])) continue;
        if (key in fields) record[key] = fields[key]; else delete record[key];
      }
      return true;
    }
  };
}

/** `order` with the ids of `others` put where they are in `stored` (before the one that follows them there). */
export function weaveOrder(order, stored, others) {
  const woven = [...order];
  for (let at = stored.length - 1; at >= 0; at -= 1) {
    if (!others.has(stored[at])) continue;
    let place = woven.length;
    for (let next = at + 1; next < stored.length; next += 1) {
      const found = woven.indexOf(stored[next]);
      if (found >= 0) { place = found; break; }
    }
    woven.splice(place, 0, stored[at]);
  }
  return woven;
}

const KEEP_REMOVED = 300;

/** The conversations that were taken out on purpose, in the index (id -> when), so that a tab that still has one does not put it back. */
export function nextRemoved(previous, removedIds, present, at) {
  const kept = Object.entries({ ...(previous || {}), ...Object.fromEntries(removedIds.map((id) => [id, at])) }).filter(([id]) => !present[id]);
  return Object.fromEntries(kept.slice(-KEEP_REMOVED));
}
