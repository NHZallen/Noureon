// The search over the past conversations of this page (memory-notes/history-index.js): made from the conversations the page holds, brought up to date when it is used (only what changed is cut
// again), with no model and nothing sent anywhere. The slip of the memory and the tool `search_memory` use it. Temporary conversations, deleted ones and the one being written are left out.

import { forEachConversationMessages, keptWords } from '../kernel/on-demand-loading.js';
import { summarizeFileBlocks } from '../../ui/files/file-history-compaction.js';
import { createHistoryIndex } from '../memory-notes/history-index.js';
import { mediaKindOf, mediaPiecesOf, searchable as mediaSearchable } from '../memory-notes/media-pieces.js';
import { ensureConversationsLoaded } from '../kernel/on-demand-loading.js';
import { messageCountOf } from '../kernel/conversation-stub.js';

import { canSearchConversation } from '../memory-notes/scope.js';

export function createPageHistory({ getConversations, getProjectOf = () => '' }) {
  // Which past conversations a search may look into (memory-notes/scope.js, canSearchConversation): the chats of a project are seen from that project only, never from a chat outside it.
  const allowFor = (scopeId = '', projectId = '') => (conversationId) => canSearchConversation({ scopeId, projectId }, getProjectOf(conversationId));
  const withAllow = ({ scopeId = '', projectId = '', ...options } = {}) => ({ ...options, allow: allowFor(scopeId, projectId) });
  // A file the person attached or a reply made is in the text as a block: the index sees a short summary of it, not the whole body.
  const index = createHistoryIndex({ clean: summarizeFileBlocks, scan: forEachConversationMessages, kept: keptWords, hasMedia: (messages) => messages.some((message) => (Array.isArray(message?.parts) ? message.parts : []).some((part) => mediaKindOf(part?.inlineData?.mimeType))) });
  // The conversations that are only stubs are taken up in the background (a few at a time); what is asked meanwhile is answered from what the index holds.
  let vectors = null;
  let warming = null;
  let mediaAsked = false;
  const warm = () => {
    if (warming) return;
    const conversations = getConversations() || [];
    // (The files are only for the vectors: with those off every conversation was read a second time, with its files, for nothing. After the words: they say in which of them there are files.)
    warming = index.warm(conversations).catch(() => 0).then(() => (mediaAsked || vectors?.isEnabled?.() ? warmMedia(conversations) : 0)).catch(() => 0).finally(() => { warming = null; });
  };
  // The files of the conversations as pieces for the vectors. A conversation kept as a stub shows the pieces it had (without the bytes: `loadMedia` reads the conversation
  // when the piece has to be sent); until a stub has been looked at once, the set is not complete, and the vectors of what is missing from it must not be thrown away.
  const mediaMeta = new Map(); // conversation id -> { signature, pieces }
  const mediaSignature = (conversation) => `${messageCountOf(conversation)}|${conversation.lastUpdatedAt || ''}`;
  const lazyPiece = ({ media, ...piece }) => ({
    ...piece,
    loadMedia: async () => {
      await ensureConversationsLoaded([piece.conversationId]);
      const conversation = (getConversations() || []).find((entry) => entry?.id === piece.conversationId);
      return conversation ? mediaPiecesOf(conversation).find((entry) => entry.id === piece.id)?.media || null : null;
    }
  });
  const warmMedia = (conversations) => {
    const todo = conversations.filter((conversation) => conversation?.__stub && mediaSearchable(conversation) && !mediaMeta.has(conversation.id));
    const take = (conversation, pieces) => { mediaMeta.set(conversation.id, { signature: mediaSignature(conversation), pieces }); };
    for (const conversation of todo) if (index.hasMedia(conversation.id) === false) take(conversation, []);
    const withFiles = todo.filter((conversation) => !mediaMeta.has(conversation.id));
    if (!withFiles.length) return Promise.resolve(0);
    return forEachConversationMessages(withFiles, (conversation, messages) => take(conversation, mediaPiecesOf({ ...conversation, messages }).map(lazyPiece))).then(() => withFiles.length);
  };
  const fresh = () => {
    const count = index.update(getConversations() || []);
    warm();
    return count;
  };
  return {
    /** For the slip: at most two pieces from two other conversations that clearly bear on the question. */
    search(question, options = {}) {
      fresh();
      return index.search(question, { limit: 2, ...withAllow(options) });
    },
    /** For the tool: a few more, with a lower bar (the model asked for them). */
    lookup(query, limit = 5, options = {}) {
      fresh();
      return index.search(query, { limit, minNorm: 0.1, minStrong: 1, coverage: 0, soleNorm: 0.1, ...withAllow(options) }).map((piece) => ({ conversationId: piece.conversationId, at: piece.at, role: piece.role, text: piece.text.slice(0, 400) }));
    },
    /** Every piece the index holds (the search by meaning gives each a vector). */
    pieces() {
      fresh();
      return index.pieces();
    },
    /** The files of the conversations (pictures, videos, sounds, documents) as pieces for the vectors; the keyword index does not hold them. */
    mediaPieces() {
      const out = [];
      mediaAsked = true;
      for (const conversation of getConversations() || []) {
        if (!mediaSearchable(conversation)) continue;
        if (conversation.__stub) {
          out.push(...(mediaMeta.get(conversation.id)?.pieces || []));
          continue;
        }
        const pieces = mediaPiecesOf(conversation);
        mediaMeta.set(conversation.id, { signature: mediaSignature(conversation), pieces: pieces.map(lazyPiece) });
        out.push(...pieces);
      }
      return out;
    },
    /** Whether every text and every file of every conversation is among the pieces (false while a stub has not been looked at: the vectors of the missing ones are kept). */
    complete: () => (getConversations() || []).every((conversation) => !conversation?.__stub || !mediaSearchable(conversation) || (mediaMeta.has(conversation.id) && index.has(conversation.id))),
    /** The search by meaning, when the person turned it on (page-vectors.js); the tool then puts it together with the keywords. */
    setVectors(value) { vectors = value || null; },
    /** For the tool, async: the keyword hits, and when the search by meaning is on, the nearest in meaning, put together. Always resolves a list. */
    async lookupHybrid(query, limit = 5, options = {}) {
      const keywords = this.lookup(query, limit, options);
      if (!vectors?.available?.()) return keywords;
      const meaning = (await vectors.search(query, { limit, excludeConversationId: options.excludeConversationId || '', allow: allowFor(options.scopeId, options.projectId) })).map((hit) => ({ conversationId: hit.conversationId, at: hit.at, role: hit.role, text: hit.text.slice(0, 400) }));
      return meaning.length ? vectors.fuse(keywords, meaning, limit) : keywords;
    },
    /**
     * For the slip, when the keywords found nothing: the pieces nearest in meaning to the question, at a higher bar than the tool's, and the wait is cut short after `waitMs`
     * (the reply must not wait for the network). Always resolves a list (at most two), marked `meaning: true`.
     */
    async meaning(question, { excludeConversationId = '', scopeId = '', projectId = '', waitMs = 700, minCosine = 0.6 } = {}) {
      if (!vectors?.available?.() || !String(question || '').trim()) return [];
      const controller = new AbortController();
      let timer = null;
      const wait = new Promise((resolve) => { timer = setTimeout(() => { controller.abort(); resolve([]); }, waitMs); });
      try {
        const hits = await Promise.race([vectors.search(question, { limit: 2, excludeConversationId, allow: allowFor(scopeId, projectId), minCosine, signal: controller.signal }), wait]);
        return hits.map((hit) => ({ conversationId: hit.conversationId, at: hit.at, role: hit.role, text: hit.text.slice(0, 400), meaning: true }));
      } catch {
        return [];
      } finally {
        clearTimeout(timer);
      }
    },
    /** The conversations the page holds (the rebuild reads them). */
    conversations: () => getConversations() || [],
    stats() {
      fresh();
      return { conversations: getConversations()?.length || 0, pieces: index.pieceCount };
    }
  };
}
