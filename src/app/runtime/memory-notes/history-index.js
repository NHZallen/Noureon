// A search over the person's past conversations (docs/superpowers/specs/2026-10-30-memory-redesign-design.md, §4.9): each message is cut into pieces of at most 800 characters, each kept with its
// conversation, its time and who said it, and found by the same terms and BM25 as the notes (tokenize.js, bm25.js). It is made from the messages the page already has, with no model and
// nothing sent anywhere, so it can be thrown away and made again (a new device makes its own). What it holds of a conversation is kept on the device beside it (segment.js), so that a start does not have to read and
// cut every conversation again (docs/superpowers/specs/2026-12-30-sync-plan.md §12, NOU-284). A temporary conversation, a deleted one and the one being written are not searched.
// Shared by the page and the tests: no window, no document, no browser storage.

import { createSegmentSearch } from './bm25.js';
import { keepPieces, makeSegment, takePieces } from './segment.js';
import { isStrongTerm, terms } from './tokenize.js';

export const PIECE_CHARS = 800;
const MAX_PIECES_PER_CONVERSATION = 2000;

const textOf = (message) => (Array.isArray(message?.parts) ? message.parts.filter((part) => typeof part?.text === 'string').map((part) => part.text).join('\n') : '');
const squash = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

/** A text cut into pieces of at most `size` characters, at the end of a sentence or a space when there is one near. */
export function cutIntoPieces(text, size = PIECE_CHARS) {
  const clean = squash(text);
  if (!clean) return [];
  const pieces = [];
  let rest = clean;
  while (rest.length > size) {
    const span = rest.slice(0, size);
    // The end of a sentence is the best place to cut; failing that a space; failing that the size.
    const sentence = Math.max(span.lastIndexOf('。'), span.lastIndexOf('. '), span.lastIndexOf('！'), span.lastIndexOf('？'), span.lastIndexOf('\n'));
    const space = span.lastIndexOf(' ');
    const stop = sentence > size * 0.5 ? sentence : space > size * 0.5 ? space : -1;
    const at = stop > 0 ? stop + 1 : size;
    pieces.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/**
 * The pieces of one conversation: [{ id, conversationId, at, role, text }]. `clean(text)` may shorten a text first (the page gives it a summary of the files in a message, so that the body of an
 * attached file is not indexed).
 */
export function piecesOf(conversation, clean = (text) => text, messages = conversation?.messages) {
  const out = [];
  (messages || []).forEach((message, index) => {
    if (message?.role !== 'user' && message?.role !== 'model') return;
    cutIntoPieces(clean(textOf(message))).forEach((text, part) => {
      if (out.length < MAX_PIECES_PER_CONVERSATION) out.push({ id: `${conversation.id}:${index}:${part}`, conversationId: conversation.id, at: message.createdAt || conversation.lastUpdatedAt || conversation.createdAt || '', role: message.role, text });
    });
  });
  return out;
}

const searchable = (conversation) => Boolean(conversation?.id) && !conversation.deletedAt && !conversation.isTemporary && conversation.retentionMode !== 'ephemeral';
// (A conversation kept only as a stub has no messages in memory; it keeps the number it had, so it reads as the conversation it was.)
const countOf = (conversation) => (conversation.__stub ? Number(conversation.__count) || 0 : conversation.messages?.length || 0);
const signatureOf = (conversation) => `${countOf(conversation)}|${conversation.lastUpdatedAt || ''}|${conversation.deletedAt || ''}|${conversation.isTemporary ? 't' : ''}`;

// How many conversations are taken up from what is kept, or made and kept, before the page gets a turn.
const TAKE = 64;
const MAKE = 16;
const turn = () => new Promise((resolve) => { setTimeout(resolve, 0); });

/**
 * The index. `update(conversations)` takes the conversations as they are now: the ones that changed are cut again, the ones gone (or deleted, or temporary) leave. `search(question, options)` gives
 * [{ conversationId, at, role, text, norm, strong }], the best first, at most one piece for each conversation.
 * `kept`: what was kept of the index on this device: read(ids) -> Map(id -> { text }) of those that are of the stored version, and keep([{ id, fp, text }]) (`fp`: the version of the record they were made from).
 * `hasMedia(messages)`: whether there is a file in them that the search by meaning looks at (`hasMedia(id)` tells it then).
 */
export function createHistoryIndex({ clean = (text) => text, scan = null, kept = null, hasMedia = (_messages) => undefined } = {}) {
  // id -> { signature, pieces, segment (made when it is first needed), media (whether files are in it; undefined when it is not known) }
  const byConversation = new Map();
  let bm25 = null;
  let all = [];
  let dirty = true;

  // The words of the pieces of a conversation are worked out once and stay with it until it changes: a new message in one chat does not touch the others.
  const segmentOf = (entry) => (entry.segment ||= makeSegment(entry.pieces.map((piece) => terms(piece.text))));

  const refresh = () => {
    const entries = [...byConversation.values()];
    all = entries.flatMap((entry) => entry.pieces);
    bm25 = all.length ? createSegmentSearch(entries.map(segmentOf)) : null;
    dirty = false;
  };

  const set = (conversation, entry) => {
    byConversation.set(conversation.id, { signature: signatureOf(conversation), ...entry });
    dirty = true;
  };

  // What is kept of these stubs, taken up; resolves those of which nothing is.
  async function takeUp(todo) {
    if (!kept) return todo;
    const left = [];
    for (let start = 0; start < todo.length; start += TAKE) {
      const batch = todo.slice(start, start + TAKE);
      const found = await kept.read(batch.map((conversation) => conversation.id));
      for (const conversation of batch) {
        const taken = found.has(conversation.id) ? takePieces(conversation.id, found.get(conversation.id).text) : null;
        if (!taken) left.push(conversation);
        // (Opened meanwhile: it is cut from the messages it has now.)
        else if (conversation.__stub) set(conversation, { pieces: taken.pieces, segment: taken.segment, media: taken.more.media });
      }
    }
    return left;
  }

  return {
    update(conversations) {
      const seen = new Set();
      for (const conversation of conversations || []) {
        if (!searchable(conversation)) continue;
        seen.add(conversation.id);
        if (byConversation.get(conversation.id)?.signature === signatureOf(conversation)) continue;
        // A stub is not cut from the messages it does not have (that would empty it); it keeps what the index holds until `warm` reads it.
        if (conversation.__stub) continue;
        set(conversation, { pieces: piecesOf(conversation, clean) });
      }
      for (const id of [...byConversation.keys()]) {
        if (!seen.has(id)) {
          byConversation.delete(id);
          dirty = true;
        }
      }
      return byConversation.size;
    },
    /**
     * Takes up the conversations that are only stubs and that the index does not hold yet (or holds from an older state): from what is kept, or read from their records a few at a time
     * (`scan(conversations, visit)`, kernel/on-demand-loading.js) without keeping the messages; what was made is kept. Resolves how many there were.
     */
    async warm(conversations) {
      if (!scan) return 0;
      const todo = (conversations || []).filter((conversation) => conversation?.__stub && searchable(conversation) && byConversation.get(conversation.id)?.signature !== signatureOf(conversation));
      if (!todo.length) return 0;
      const left = await takeUp(todo).catch(() => todo);
      for (let start = 0; start < left.length; start += MAKE) {
        const made = [];
        await scan(left.slice(start, start + MAKE), (conversation, messages, version) => {
          const pieces = piecesOf(conversation, clean, messages);
          const segment = makeSegment(pieces.map((piece) => terms(piece.text)));
          const media = hasMedia(messages);
          set(conversation, { pieces, segment, media });
          if (kept && version && conversation.__stub) made.push({ id: conversation.id, fp: version, text: keepPieces(pieces, segment, { media }) });
        }, { textOnly: true });
        // (Not kept is no harm: it is made again at the next start.)
        if (made.length) await kept.keep(made).catch(() => {});
        await turn();
      }
      return todo.length;
    },
    /** Whether the index holds this conversation (a stub that has not been read yet is not held). */
    has(conversationId) {
      return byConversation.has(conversationId);
    },
    /** Whether a picture, a sound or a document is in this conversation; undefined when that is not known. */
    hasMedia(conversationId) {
      return byConversation.get(conversationId)?.media;
    },
    remove(conversationId) {
      if (byConversation.delete(conversationId)) dirty = true;
    },
    get pieceCount() {
      return this.pieces().length;
    },
    /** Every piece, [{ id, conversationId, at, role, text }] (the search by meaning gives each a vector). */
    pieces() {
      if (dirty) all = [...byConversation.values()].flatMap((entry) => entry.pieces);
      return all;
    },
    /**
     * The bar for a piece: it shares at least `minStrong` words of weight with the question and covers `coverage` of the question's strong words (a piece of a long text holds each word once, so
     * its BM25 share is lower than a note's; coverage is what says it is about the same thing); a question of one or two words may be met by one word that only this piece holds.
     * `allow(conversationId)` leaves out the conversations it refuses (the chats of other projects, see scope.js).
     */
    search(question, { excludeConversationId = '', allow = null, limit = 2, minNorm = 0.25, minStrong = 2, coverage = 0.6, soleNorm = 0.3 } = {}) {
      if (dirty) refresh();
      if (!bm25) return [];
      const queryTerms = terms(question);
      const queryStrong = new Set(queryTerms.filter(isStrongTerm)).size;
      if (!queryStrong) return [];
      const taken = new Set();
      const found = [];
      const accept = (candidate) => (candidate.strong >= minStrong && candidate.strong / queryStrong >= coverage)
        || (queryStrong <= 2 && candidate.strong >= 1 && candidate.specific >= 1 && candidate.norm >= soleNorm);
      for (const hit of bm25.search(queryTerms, { limit: 40, minNorm, accept })) {
        const piece = all[hit.at];
        if (!piece || piece.conversationId === excludeConversationId || taken.has(piece.conversationId) || (allow && !allow(piece.conversationId))) continue;
        taken.add(piece.conversationId);
        found.push({ conversationId: piece.conversationId, at: piece.at, role: piece.role, text: piece.text, norm: hit.norm, strong: hit.strong });
        if (found.length >= limit) break;
      }
      return found;
    }
  };
}
