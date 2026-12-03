// The benchmarks: each is a piece of the app that runs again and again (a search, an index, a tokenizer) with a fixed input. A new hot spot gets a new entry here before it is changed.
import { createBm25Index } from '../../src/app/runtime/memory-notes/bm25.js';
import { createHistoryIndex } from '../../src/app/runtime/memory-notes/history-index.js';
import { selectPrefetch } from '../../src/app/runtime/memory-notes/inject.js';
import { terms } from '../../src/app/runtime/memory-notes/tokenize.js';
import { conversations, seeded, words } from './data.mjs';

const QUESTIONS = [
  'what travel plans and budget did we make for the flights',
  '使用者喜歡簡短的回答 旅行計畫',
  'python code review database schema migration',
  'weekly report meeting deadline project',
  '台北 台中 日本 東京 飯店',
  'recipes cooking dinner ideas',
  'sync memory notes backup',
  'le chat mange la souris'
];

const hits = (found) => found.map((hit) => `${hit.conversationId}:${hit.at}:${hit.strong}`).join('|');

export const BENCHMARKS = [
  {
    // The cutting itself, with no help from the memory of short texts: every text of every round is new (a number is added to it), so nothing can be answered from what was kept.
    name: 'tokenize-mixed',
    setup: () => { const random = seeded(11); return { texts: Array.from({ length: 3000 }, () => words(random, 80)), round: 0 }; },
    prepare: (context) => { context.round += 1; return context.round; },
    run: (context, round) => context.texts.reduce((sum, text) => sum + terms(`${text} r${round}`).length, 0)
  },
  {
    name: 'bm25-build',
    setup: () => { const random = seeded(19); return Array.from({ length: 8000 }, (_, id) => ({ id: `d${id}`, terms: terms(words(random, 60)) })); },
    rounds: 7,
    run: (documents) => createBm25Index(documents).size
  },
  {
    name: 'bm25-search',
    setup: () => {
      const random = seeded(13);
      const index = createBm25Index(Array.from({ length: 20000 }, (_, id) => ({ id: `d${id}`, terms: terms(words(random, 60)) })));
      return { index, queries: QUESTIONS.map((question) => terms(question)) };
    },
    run: ({ index, queries }) => { const out = []; for (let round = 0; round < 40; round += 1) for (const query of queries) out.push(index.search(query, { limit: 5 }).map((hit) => hit.id).join(',')); return out.slice(0, 16); }
  },
  {
    // What every message sent does with the notes of the person: all of them are cut into terms, the index is made, the question is searched (inject.js selectPrefetch).
    name: 'notes-prefetch',
    setup: () => {
      const random = seeded(17);
      const notes = Array.from({ length: 400 }, (_, id) => ({ id: `n${id}`, text: words(random, 14), keywords: words(random, 3).split(' '), hint: '', kind: 'fact', status: 'active', surface: 'normal', observedAt: '2026-11-01T00:00:00Z', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z' }));
      return { notes, questions: QUESTIONS };
    },
    run: ({ notes, questions }) => { const out = []; for (let round = 0; round < 6; round += 1) for (const question of questions) out.push(selectPrefetch(notes, question, { minNorm: 0.05, minStrong: 1, soleNorm: 0.1, max: 3 }).map((hit) => `${hit.note.id}:${hit.norm.toFixed(6)}`).join(',')); return out.slice(0, 16); }
  },
  {
    name: 'history-index-build',
    setup: () => conversations(300),
    rounds: 5,
    run: (chats) => { const index = createHistoryIndex(); index.update(chats); return [index.pieceCount, hits(index.search(QUESTIONS[0], { limit: 5, minStrong: 1, coverage: 0.2 }))]; }
  },
  {
    name: 'history-index-incremental',
    setup: () => { const chats = conversations(300); const index = createHistoryIndex(); index.update(chats); index.search(QUESTIONS[0]); return { chats, index, tick: 0 }; },
    prepare: (context) => {
      // One chat got a new message (what happens after every reply): the index is told, the next search has to see it.
      const chat = context.chats[(context.tick * 37) % context.chats.length];
      context.tick += 1;
      chat.messages.push({ role: 'user', parts: [{ text: `travel budget flights note ${context.tick}` }], createdAt: '2026-12-03T00:00:00Z' });
      chat.lastUpdatedAt = `2026-12-03T00:00:${String(context.tick).padStart(2, '0')}Z`;
    },
    run: (context) => { context.index.update(context.chats); return hits(context.index.search(QUESTIONS[0], { limit: 5, minStrong: 1, coverage: 0.2 })); }
  },
  {
    name: 'history-index-search',
    setup: () => { const index = createHistoryIndex(); index.update(conversations(300)); index.search(QUESTIONS[0]); return index; },
    run: (index) => { const out = []; for (let round = 0; round < 25; round += 1) for (const question of QUESTIONS) out.push(hits(index.search(question, { limit: 5, minStrong: 1, coverage: 0.2 }))); return out.slice(0, 8); }
  }
];
