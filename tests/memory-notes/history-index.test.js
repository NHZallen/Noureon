import assert from 'node:assert/strict';
import test from 'node:test';

import { createHistoryIndex, cutIntoPieces, piecesOf } from '../../src/app/runtime/memory-notes/history-index.js';
import { createPageHistory } from '../../src/app/runtime/memory-store/page-history.js';
import { createNotesMemory } from '../../src/app/runtime/memory-store/notes-memory.js';
import { createPageMemoryTools } from '../../src/app/runtime/memory-store/page-memory-loader.js';
import { createStreamApiCall } from '../../src/app/runtime/reply/stream-api-call.js';

const conv = (id, turns, extra = {}) => ({ id, title: id, createdAt: '2026-09-01T00:00:00.000Z', lastUpdatedAt: '2026-09-01T00:00:00.000Z', messages: turns.map(([role, text], index) => ({ role, parts: [{ text }], createdAt: `2026-09-01T00:0${index}:00.000Z` })), ...extra });

const OLD = conv('old', [['user', 'My Shiba Inu named Mochi keeps chewing the sofa, how do I stop the chewing?'], ['model', 'Give Mochi chew toys and redirect the chewing.']]);
const OTHER = conv('other', [['user', 'Plan my trip to Kyoto in April with temples and tea houses'], ['model', 'Day one: Fushimi Inari.']]);

test('a long text is cut into pieces of at most 800 characters, at a sentence end when there is one', () => {
  const text = `${'First sentence is here. '.repeat(60)}`;
  const pieces = cutIntoPieces(text);
  assert.ok(pieces.length >= 2);
  assert.ok(pieces.every((piece) => piece.length <= 800));
  assert.ok(pieces.slice(0, -1).every((piece) => piece.endsWith('.')), 'cut at the end of a sentence');
  assert.deepEqual(cutIntoPieces('   '), []);
  assert.deepEqual(piecesOf(OLD).map((piece) => piece.role), ['user', 'model']);
});

test('the index finds a past conversation by what is asked, one piece for each, and leaves out the one being written', () => {
  const index = createHistoryIndex();
  index.update([OLD, OTHER]);
  const found = index.search('how to stop my Shiba Inu Mochi chewing the sofa');
  assert.equal(found[0].conversationId, 'old');
  assert.ok(found[0].norm >= 0.25);
  assert.equal(index.search('how to stop my Shiba Inu Mochi chewing the sofa', { excludeConversationId: 'old' }).length, 0);
  assert.deepEqual(index.search('what is the capital of France'), [], 'a question about nothing in the past finds nothing');
});

test('a temporary conversation, a deleted one and one that was taken away are not searched; only what changed is cut again', () => {
  const index = createHistoryIndex();
  const temporary = { ...OLD, id: 'temp', isTemporary: true };
  const ephemeral = { ...OLD, id: 'eph', retentionMode: 'ephemeral' };
  const deleted = { ...OLD, id: 'del', deletedAt: '2026-10-01T00:00:00.000Z' };
  assert.equal(index.update([temporary, ephemeral, deleted, OLD, OTHER]), 2);
  assert.equal(index.search('Shiba Inu Mochi chewing the sofa').every((piece) => piece.conversationId === 'old'), true);
  const before = index.pieceCount;
  index.update([OLD, OTHER]);
  assert.equal(index.pieceCount, before);
  index.update([OTHER]);
  assert.equal(index.search('Shiba Inu Mochi chewing the sofa').length, 0, 'a conversation that is gone leaves the index');
  const grown = conv('other', [['user', 'Plan my trip to Kyoto in April with temples and tea houses'], ['model', 'ok'], ['user', 'Also add a day trip to Nara with the deer park']]);
  index.update([grown]);
  assert.equal(index.search('day trip to Nara deer park')[0]?.conversationId, 'other');
});

test('the slip holds a piece of a past conversation even when there are no notes, and the sources are told', async () => {
  const data = new Map([['noureon.memoryNotes.v1.tester', JSON.stringify({ version: 1, rows: [] })]]);
  const memory = createNotesMemory({ storage: { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } }, logger: { warn() {} } });
  await memory.attach({ username: 'tester' });
  const history = createPageHistory({ getConversations: () => [OLD, OTHER] });
  memory.setHistorySearch((question, options) => history.search(question, options));
  const asked = memory.contextFor({ question: 'how to stop my Shiba Inu Mochi chewing the sofa', excludeConversationId: 'now' });
  assert.match(asked.slipText, /Earlier conversation/);
  assert.match(asked.slipText, /chewing the sofa/);
  assert.deepEqual(asked.historyIds, ['old']);
  assert.equal(memory.contextFor({ question: 'translate this into French', excludeConversationId: 'now' }).slipText, '');
  // A search that fails never stops the reply.
  memory.setHistorySearch(() => { throw new Error('broken'); });
  assert.equal(memory.contextFor({ question: 'anything at all here' }).slipText, '');
});

test('a request reports the past conversations the slip drew on, for the references under the reply', async () => {
  const data = new Map([['noureon.memoryNotes.v1.tester', JSON.stringify({ version: 1, rows: [] })]]);
  const memory = createNotesMemory({ storage: { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } }, logger: { warn() {} } });
  await memory.attach({ username: 'tester' });
  const history = createPageHistory({ getConversations: () => [OLD] });
  memory.setHistorySearch((question, options) => history.search(question, options));
  const requests = [];
  const model = { id: 'm', apiId: 'm/x', name: 'M', provider: 'openrouter' };
  const conversation = { id: 'now', model: 'm', messages: [{ role: 'user', parts: [{ text: 'q' }] }], genConfig: { temperature: 0.4, topP: 0.8, maxTokens: 100 } };
  const encoder = new TextEncoder();
  const call = createStreamApiCall({
    getActiveConversation: () => conversation, normalizeConversationModel: () => model, getModelApiId: (info) => info.apiId, getApiKeyForProvider: () => 'key',
    getDefaultGenConfig: () => ({ temperature: 0.7, topP: 0.95, maxTokens: null }), getConfig: () => ({ aiDefaultLanguage: 'en' }),
    getAstras: () => [], getPersonalMemories: () => [], getNotesMemory: () => memory, modelSupportsUploadedFile: () => true, modelSupportsVision: () => true,
    fetchImpl: async (url, options) => { requests.push(JSON.parse(options.body)); return { ok: true, status: 200, statusText: 'OK', body: new ReadableStream({ start(controller) { controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\ndata: [DONE]\n\n')); controller.close(); } }) }; },
    warn() {}
  });
  const sources = [];
  await call([{ text: 'how to stop my Shiba Inu Mochi chewing the sofa' }], () => {}, undefined, false, { onMemoryContextResolved: (context) => sources.push(...context.historyResults.map((result) => result.conversationId)) });
  assert.deepEqual(sources, ['old']);
  assert.match(JSON.stringify(requests[0].messages), /Earlier conversation/);
});

test('search_memory takes a scope on this page and gives pieces of past conversations; the one being written is left out', async () => {
  const data = new Map([['noureon.memoryNotes.v1.tester', JSON.stringify({ version: 1, rows: [] })]]);
  const memory = createNotesMemory({ storage: { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } }, logger: { warn() {} } });
  await memory.attach({ username: 'tester' });
  const history = createPageHistory({ getConversations: () => [OLD, OTHER] });
  const tools = await createPageMemoryTools({ getConfig: () => ({}), getMemory: () => memory, getHistory: () => history, conversation: { id: 'other', messages: [] } });
  const loader = tools.make('en');
  const answer = JSON.parse(await loader.run({ name: 'search_memory', args: { query: 'Shiba chewing sofa', scope: 'history' } }));
  assert.equal(answer.conversations[0].conversationId, 'old');
  assert.match(await loader.run({ name: 'search_memory', args: { query: 'trip to Kyoto temples', scope: 'history' } }), /Nothing in the memory matches/, 'the conversation being written is not looked in');
  assert.deepEqual(loader.tools.map((tool) => tool.name).sort(), ['memory_write', 'search_memory'], 'with a history to look in the search is offered even with no notes');
});

test('the slip asks the vectors only when the keywords found nothing, waits at most the time given, and never breaks the reply', async () => {
  const data = new Map([['noureon.memoryNotes.v1.tester', JSON.stringify({ version: 1, rows: [] })]]);
  const memory = createNotesMemory({ storage: { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } }, logger: { warn() {} } });
  await memory.attach({ username: 'tester' });
  const history = createPageHistory({ getConversations: () => [OLD] });
  memory.setHistorySearch((question, options) => history.search(question, options));
  const asks = [];
  const nearest = { conversationId: 'old', at: '2026-03-01T00:00:00.000Z', role: 'user', text: 'my dog keeps ripping up the couch cushions', meaning: true };
  let answer = async (question, options) => { asks.push({ question, options }); return [nearest]; };
  memory.setHistoryMeaning((question, options) => answer(question, options));

  const byMeaning = await memory.contextWithMeaning({ question: 'puppy destroys furniture when alone', excludeConversationId: 'now' });
  assert.deepEqual(byMeaning.historyIds, ['old'], 'no keyword matched, the vectors did');
  assert.match(byMeaning.slipText, /ripping up the couch cushions/);
  assert.equal(asks.length, 1);
  assert.equal(asks[0].options.excludeConversationId, 'now');

  const byKeywords = await memory.contextWithMeaning({ question: 'how to stop my Shiba Inu Mochi chewing the sofa', excludeConversationId: 'now' });
  assert.deepEqual(byKeywords.historyIds, ['old']);
  assert.equal(asks.length, 1, 'the keywords were enough, so the vectors were not asked');

  answer = async () => { throw new Error('offline'); };
  assert.equal((await memory.contextWithMeaning({ question: 'translate this into French' })).slipText, '', 'a failure leaves the slip as the keywords made it');
  answer = async () => [];
  assert.equal((await memory.contextWithMeaning({ question: 'translate this into French' })).slipText, '');
});

test('the look by meaning is begun at the press of Send and used once, for the same question only', async () => {
  const data = new Map([['noureon.memoryNotes.v1.tester', JSON.stringify({ version: 1, rows: [] })]]);
  const memory = createNotesMemory({ storage: { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } }, logger: { warn() {} } });
  memory.beginContext({ question: 'puppy destroys furniture when alone' });
  await memory.attach({ username: 'tester' });
  const history = createPageHistory({ getConversations: () => [OLD] });
  memory.setHistorySearch((question, options) => history.search(question, options));
  const asks = [];
  const nearest = { conversationId: 'old', at: '2026-03-01T00:00:00.000Z', role: 'user', text: 'my dog keeps ripping up the couch cushions', meaning: true };
  let answer = async () => [nearest];
  memory.setHistoryMeaning((question) => { asks.push(question); return answer(); });

  const question = { question: 'puppy destroys furniture when alone', excludeConversationId: 'now' };
  memory.beginContext(question);
  assert.equal(asks.length, 1);
  assert.deepEqual((await memory.contextWithMeaning(question)).historyIds, ['old']);
  assert.equal(asks.length, 1, 'asked once');
  await memory.contextWithMeaning(question);
  assert.equal(asks.length, 2, 'what was begun counts for one reply');

  memory.beginContext(question);
  await memory.contextWithMeaning({ question: 'translate this into French' });
  assert.equal(asks.length, 4, 'another question is asked for itself');

  memory.beginContext({ question: 'how to stop my Shiba Inu Mochi chewing the sofa', excludeConversationId: 'now' });
  assert.equal(asks.length, 4, 'the keywords are enough');

  // One that never answers holds the reply no longer than it was told, and a failure is no failure of the reply.
  answer = () => new Promise(() => {});
  memory.beginContext(question);
  assert.equal((await memory.contextWithMeaning(question, { waitMs: 5 })).slipText, '');
  answer = async () => { throw new Error('offline'); };
  memory.beginContext(question);
  assert.equal((await memory.contextWithMeaning(question)).slipText, '');
});

test('the history waits for the vectors only as long as it was told, and marks what they found', async () => {
  const history = createPageHistory({ getConversations: () => [OLD] });
  assert.deepEqual(await history.meaning('anything'), [], 'no vectors set');
  let abortedWith = null;
  const slow = { available: () => true, search: (query, options) => new Promise((resolve) => { options.signal.addEventListener('abort', () => { abortedWith = 'aborted'; resolve([]); }); }), fuse: () => [] };
  history.setVectors(slow);
  const started = Date.now();
  assert.deepEqual(await history.meaning('anything', { waitMs: 30 }), []);
  assert.ok(Date.now() - started < 500);
  assert.equal(abortedWith, 'aborted', 'the request is given up with the wait');
  history.setVectors({ available: () => true, search: async (query, options) => { assert.equal(options.minCosine, 0.6); assert.equal(options.limit, 2); return [{ conversationId: 'old', at: 'x', role: 'user', text: 'near', cosine: 0.8 }]; }, fuse: () => [] });
  assert.deepEqual(await history.meaning('anything'), [{ conversationId: 'old', at: 'x', role: 'user', text: 'near', meaning: true }]);
});
