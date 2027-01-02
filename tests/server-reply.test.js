import assert from 'node:assert/strict';
import test from 'node:test';

import { formatSandboxRunBlock } from '../src/shared/run-record/sandbox-run-block.js';
import { createServerReply, LOCAL_REASONS, localizeServerError, planServerReply, ServerReplyError } from '../src/app/runtime/server-reply/server-reply.js';
import { setBrowserOn } from '../src/app/runtime/server-reply/browser-switch.js';
import { SERVER_REPLY_TEXTS, serverReplyText } from '../src/app/runtime/server-reply/server-reply-texts.js';

const KEY = 'sk-provider-key-value';
const MESSAGE_ID = '223e4567-e89b-12d3-a456-426614174001';
const CONVERSATION = { id: '323e4567-e89b-12d3-a456-426614174002', messages: [{ role: 'user', parts: [{ text: 'earlier' }], createdAt: 'x' }, { role: 'model', parts: [{ text: 'answer' }], metadata: { a: 1 } }, { role: 'user', parts: [{ text: 'now' }] }], genConfig: null };
const MODEL = { provider: 'openrouter', id: 'm-local', name: 'M' };

test('the plan: the server is used unless the person chose this device, or the reply needs the browser', () => {
  assert.deepEqual(planServerReply({ config: {} }), { ok: true, webSearch: 'off' });
  assert.deepEqual(planServerReply({ config: { replyRunLocation: 'server' } }), { ok: true, webSearch: 'off' });
  assert.equal(planServerReply({ config: { replyRunLocation: 'local' } }).reason, LOCAL_REASONS.setting);
  assert.equal(planServerReply({ config: {}, hasAccount: false }).reason, LOCAL_REASONS.noAccount);
  // Python runs on the server too, with the model's own web search; a search packet cannot go with Python (those models call no tools), so it is made here.
  assert.deepEqual(planServerReply({ config: {}, advanced: true }), { ok: true, webSearch: 'off', advanced: true });
  assert.deepEqual(planServerReply({ config: {}, advanced: true, webSearchEnabled: true, researchByModel: true }), { ok: true, webSearch: 'research', advanced: true });
  assert.deepEqual(planServerReply({ config: {}, advanced: true, webSearchEnabled: true, provider: 'gemini' }), { ok: true, webSearch: 'briefing', advanced: true });
  assert.equal(planServerReply({ config: {}, advanced: true, webSearchEnabled: true, provider: 'openrouter' }).reason, LOCAL_REASONS.packetSearch);
  assert.equal(planServerReply({ config: { replyRunLocation: 'local' }, advanced: true }).reason, LOCAL_REASONS.setting);
  assert.equal(planServerReply({ config: {}, conversation: { isTemporary: true } }).reason, LOCAL_REASONS.notSynced);
  assert.equal(planServerReply({ config: {}, conversation: { retentionMode: 'ephemeral' } }).reason, LOCAL_REASONS.notSynced);
  assert.deepEqual(planServerReply({ config: {}, webSearchEnabled: true, researchByModel: true }), { ok: true, webSearch: 'research' });
  assert.deepEqual(planServerReply({ config: {}, webSearchEnabled: true, provider: 'gemini' }), { ok: true, webSearch: 'grounding' });
  assert.deepEqual(planServerReply({ config: {}, webSearchEnabled: true, provider: 'openrouter' }), { ok: true, webSearch: 'packet' }, 'the server searches first and puts the packet in front of the request');
  assert.equal(planServerReply({ config: { replyRunLocation: 'local' }, webSearchEnabled: true, provider: 'openrouter' }).reason, LOCAL_REASONS.setting);
});

function harness(overrides = {}) {
  const calls = [];
  const flushed = [];
  const reply = createServerReply({
    getAccessToken: async () => 'token-123',
    getApiKeyForProvider: (name) => ({ openrouter: KEY, tavily: 'tvly-key' }[name] || ''),
    getModelApiId: (model) => model.id,
    getDefaultGenConfig: () => ({ temperature: 0.7 }),
    describeRequest: async () => ({ systemInstructionText: 'be kind' }),
    flushSync: async () => { flushed.push(calls.length); },
    readMessage: async () => null,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response(JSON.stringify({ runId: 'run-1' }), { status: 202 });
    },
    clientVersion: '17.5.0',
    wait: async () => {},
    ...overrides
  });
  return { reply, calls, flushed };
}
const startArgs = (extra = {}) => ({ conversation: CONVERSATION, modelInfo: MODEL, requestParts: [{ text: 'now' }], webSearch: 'off', assistantMessageId: MESSAGE_ID, sequence: 3, uiLanguage: 'en', config: {}, ...extra });

test('a reply is handed over with everything it needs, after the conversation was saved, and only the keys it uses', async () => {
  const { reply, calls, flushed } = harness();
  const result = await reply.start(startArgs());
  assert.equal(result.ok, true);
  assert.equal(result.run.runId, 'run-1');
  assert.deepEqual(flushed, [0], 'saved before the request went out');
  assert.equal(calls[0].url, 'https://api.noureon.com/v1/runs');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer token-123');
  const spec = JSON.parse(calls[0].options.body);
  assert.equal(spec.protocol, 4);
  assert.equal(spec.clientVersion, '17.5.0');
  assert.equal(spec.conversationId, CONVERSATION.id);
  assert.equal(spec.assistantMessageId, MESSAGE_ID);
  assert.equal(spec.sequence, 3);
  assert.deepEqual(spec.model, { provider: 'openrouter', id: 'm-local', info: MODEL });
  assert.deepEqual(spec.request.history, [{ role: 'user', parts: [{ text: 'earlier' }] }, { role: 'model', parts: [{ text: 'answer' }] }], 'the current message is not in the history, and only role and parts are sent');
  assert.deepEqual(spec.request.currentMessage, { parts: [{ text: 'now' }] });
  assert.equal(spec.request.systemInstruction, 'be kind');
  assert.deepEqual(spec.request.generation, { temperature: 0.7 });
  assert.equal(spec.request.language, 'en');
  assert.deepEqual(spec.tools, { webSearch: 'off', narration: true, advanced: false }, 'the page shows what the model says between its calls');
  assert.deepEqual(spec.secrets, { providerKey: KEY });
});

test('a conversation the page is naming right now is also asked to be named by the server, with the title it has now, and only then', async () => {
  const naming = (extra = {}) => ({ ...CONVERSATION, title: 'New chat', isNaming: true, messages: [{ role: 'user', parts: [{ text: 'Where do cats sleep?' }] }], ...extra });
  const { reply, calls } = harness();
  assert.equal((await reply.start(startArgs({ conversation: naming(), config: { uiLanguage: 'en' } }))).ok, true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  const asked = calls.find((call) => call.url.endsWith('/v1/runs/run-1/naming'));
  assert.ok(asked, 'the server is asked once the reply is taken');
  const body = JSON.parse(asked.options.body);
  assert.equal(body.placeholder, 'New chat');
  assert.match(body.prompt, /Where do cats sleep\?/);
  assert.equal(calls[0].url.endsWith('/v1/runs'), true, 'after the reply was handed over, not before');

  for (const extra of [{ isNaming: false }, { title: '' }]) {
    const other = harness();
    await other.reply.start(startArgs({ conversation: naming(extra), config: {} }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(other.calls.some((call) => call.url.endsWith('/naming')), false);
  }
  const off = harness();
  await off.reply.start(startArgs({ conversation: naming(), config: { autoNaming: false } }));
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(off.calls.some((call) => call.url.endsWith('/naming')), false, 'not when automatic naming is off');
});

test('an older server that does not know the request is not a reason to fail the reply', async () => {
  const { reply } = harness({ fetchImpl: async (url) => (url.endsWith('/naming') ? new Response('{}', { status: 404 }) : new Response(JSON.stringify({ runId: 'run-1' }), { status: 202 })) });
  const result = await reply.start(startArgs({ conversation: { ...CONVERSATION, title: 'New chat', isNaming: true, messages: [{ role: 'user', parts: [{ text: 'hi' }] }] }, config: {} }));
  assert.equal(result.ok, true);
});

test('a search by the model sends the key of the search source in use, or the other one, or does not go', async () => {
  const { reply, calls } = harness();
  await reply.start(startArgs({ webSearch: 'research', config: { searchProvider: 'tavily' } }));
  const spec = JSON.parse(calls[0].options.body);
  assert.deepEqual(spec.tools, { webSearch: 'research', narration: true, searchProvider: 'tavily', searchDepth: 'basic', advanced: false });
  assert.deepEqual(spec.secrets, { providerKey: KEY, searchKey: 'tvly-key' });
  const other = harness();
  await other.reply.start(startArgs({ webSearch: 'research', config: { searchProvider: 'tinyfish' } }));
  assert.equal(JSON.parse(other.calls[0].options.body).tools.searchProvider, 'tavily', 'the one there is a key for');
  // Both keys: the chosen source's goes first, the other's is the backup; the depth of Settings goes with them.
  const both = harness({ getApiKeyForProvider: (name) => ({ openrouter: KEY, tavily: 'tvly-key', tinyfish: 'tf-key' }[name] || '') });
  await both.reply.start(startArgs({ webSearch: 'packet', config: { searchProvider: 'tinyfish', tavilySearchDepth: 'advanced' } }));
  const both1 = JSON.parse(both.calls[0].options.body);
  assert.deepEqual(both1.tools, { webSearch: 'packet', narration: true, searchProvider: 'tinyfish', searchDepth: 'advanced', advanced: false });
  assert.deepEqual(both1.secrets, { providerKey: KEY, searchKey: 'tf-key', searchKeyAlt: 'tvly-key' });
  const none = harness({ getApiKeyForProvider: (name) => (name === 'openrouter' ? KEY : '') });
  assert.equal((await none.reply.start(startArgs({ webSearch: 'packet' }))).reason, LOCAL_REASONS.packetSearch, 'no search key: made here, where the missing key is told');
  const result = await none.reply.start(startArgs({ webSearch: 'research' }));
  assert.equal(result.ok, false);
  assert.equal(none.calls.length, 0);
  const metadata = harness();
  await metadata.reply.start(startArgs({ getHistorySourceIds: () => ['c1'] }));
  assert.deepEqual(JSON.parse(metadata.calls[0].options.body).request.messageMetadata, { historySourceConversationIds: ['c1'] });
});

test('when the server does not take the reply it says why, and what the person is told is only for what they would want to know', async () => {
  const answer = (status, code) => harness({ fetchImpl: async () => new Response(JSON.stringify({ error: { code } }), { status }) });
  assert.deepEqual(await answer(429, 'too_many_runs').reply.start(startArgs()), { ok: false, reason: 'too_many_runs', notify: 'busy' });
  assert.deepEqual(await answer(503, 'runs_unavailable').reply.start(startArgs()), { ok: false, reason: 'runs_unavailable', notify: false });
  assert.deepEqual(await answer(422, 'unsupported_mode').reply.start(startArgs()), { ok: false, reason: 'unsupported_mode', notify: false });
  // A reply with Python refused that way: the server's sandbox is down, and the person is told (closing the page ends the reply made here).
  assert.deepEqual(await answer(422, 'unsupported_mode').reply.start(startArgs({ advanced: true })), { ok: false, reason: 'unsupported_mode', notify: 'sandbox' });
  assert.equal((await answer(404, 'conversation_not_found').reply.start(startArgs())).notify, false);
  assert.equal((await answer(401, 'unauthorized').reply.start(startArgs())).notify, 'unreachable');
  const offline = harness({ fetchImpl: async () => { throw new TypeError('Failed to fetch'); } });
  assert.deepEqual(await offline.reply.start(startArgs()), { ok: false, reason: 'unreachable', notify: 'unreachable' });
  const signedOut = harness({ getAccessToken: async () => '' });
  assert.equal((await signedOut.reply.start(startArgs())).ok, false);
  assert.equal(signedOut.calls.length, 0);
  const noKey = harness({ getApiKeyForProvider: () => '' });
  assert.equal((await noKey.reply.start(startArgs())).reason, 'no-key');
  const huge = harness();
  const tooLarge = await huge.reply.start(startArgs({ requestParts: [{ text: 'x'.repeat(21 * 1024 * 1024) }] }));
  assert.deepEqual(tooLarge, { ok: false, reason: LOCAL_REASONS.tooLarge, notify: false });
  const broken = harness({ describeRequest: async () => { throw new Error('boom'); } });
  assert.equal((await broken.reply.start(startArgs())).ok, false);
});

const row = (text, status = 'streaming', extra = {}) => ({ parts: [{ text }], status, metadata: null, ...extra });

test('following a reply: the answer arrives as it grows and the finished text comes back with its run record', async () => {
  const rows = [null, row('Hel'), row('Hello'), row(`${formatSandboxRunBlock({ status: 'done', steps: [], sources: [{ url: 'https://a.example', title: 'A', n: 1 }] })}Hello world`, 'complete')];
  let index = 0;
  const { reply } = harness({ readMessage: async () => rows[Math.min(index++, rows.length - 1)] });
  const { run } = await reply.start(startArgs());
  const seen = [];
  const result = await run.follow({ onText: (delta) => seen.push(delta) });
  assert.deepEqual(seen, ['Hel', 'lo', ' world']);
  assert.equal(result.text, 'Hello world');
  assert.equal(result.run.sources[0].url, 'https://a.example');
  assert.equal(result.rewritten, false);
});

test('a finished text that changed what was already shown is marked as rewritten', async () => {
  const rows = [row('Gemini says 1.'), row('Gemini says 1.[1]', 'complete')];
  let index = 0;
  const { reply } = harness({ readMessage: async () => rows[Math.min(index++, rows.length - 1)] });
  const { run } = await reply.start(startArgs());
  const result = await run.follow({});
  assert.equal(result.text, 'Gemini says 1.[1]');
  assert.equal(result.rewritten, false, 'more at the end is not a rewrite');
  const changed = [row('Hello wrld'), row('Hello world', 'complete')];
  let at = 0;
  const second = harness({ readMessage: async () => changed[Math.min(at++, changed.length - 1)] });
  const again = await (await second.reply.start(startArgs())).run.follow({});
  assert.equal(again.rewritten, true);
});

test('a reply the server could not finish is an error with the server\'s reason, carrying that it was the server\'s', async () => {
  const { reply } = harness({ readMessage: async () => row('', 'error', { metadata: { serverError: { code: 'provider_error', message: 'The provider said no' } } }) });
  const { run } = await reply.start(startArgs());
  await assert.rejects(() => run.follow({}), (error) => error instanceof ServerReplyError && error.code === 'provider_error' && error.message === 'The provider said no' && error.serverRun === true);
});

test('stopping tells the server once, then waits for the text it had written', async () => {
  const controller = new AbortController();
  const rows = [row('part'), row('partial text', 'complete')];
  let index = 0;
  const { reply, calls } = harness({ readMessage: async () => { const next = rows[Math.min(index++, rows.length - 1)]; if (index === 1) controller.abort(); return next; } });
  const { run } = await reply.start(startArgs());
  const result = await run.follow({ signal: controller.signal });
  assert.equal(result.text, 'partial text');
  assert.equal(calls.filter((call) => call.url.endsWith('/stop')).length, 1);
  assert.equal(calls.find((call) => call.url.endsWith('/stop')).options.method, 'POST');
});

test('when the run ends without the message being finished, the person is not left waiting for ever', async () => {
  const fetchImpl = async (url) => (url.includes('/v1/runs/run-1') && !url.endsWith('/stop') && !url.endsWith('/v1/runs')
    ? new Response(JSON.stringify({ run: { status: 'failed', error_code: 'internal_error' } }), { status: 200 })
    : new Response(JSON.stringify({ runId: 'run-1' }), { status: 202 }));
  const { reply } = harness({ fetchImpl, readMessage: async () => null });
  const { run } = await reply.start(startArgs());
  await assert.rejects(() => run.follow({}), (error) => error.code === 'internal_error');
});

test('every text exists in all five languages', () => {
  const languages = ['zh-TW', 'en', 'fr', 'ru', 'es'];
  const keys = Object.keys(SERVER_REPLY_TEXTS.en);
  for (const language of languages) {
    assert.deepEqual(Object.keys(SERVER_REPLY_TEXTS[language]).sort(), [...keys].sort(), language);
    for (const key of keys) assert.ok(serverReplyText(language, key).length > 0, `${language}.${key}`);
  }
  assert.equal(serverReplyText('xx', 'runTitle'), 'Where replies run');
});

test('the server\'s own reasons are told in the language of the page, the provider\'s words are left alone', () => {
  const timeLimit = localizeServerError(new ServerReplyError('The reply took too long.', 'time_limit'), 'fr');
  assert.equal(timeLimit.message, serverReplyText('fr', 'timeLimit'));
  assert.equal(timeLimit.serverRun, true);
  const provider = new ServerReplyError('Rate limit exceeded', 'provider_error');
  assert.equal(localizeServerError(provider, 'fr'), provider);
});

test('a reply the server is still making is found for the conversation and followed from where it is', async () => {
  const rows = [row('Hel'), row('Hello', 'streaming'), row('Hello world', 'complete')];
  let index = 0;
  const queried = [];
  const { reply } = harness({
    findLiveRun: async (conversationId) => { queried.push(conversationId); return { id: 'run-7', message_id: MESSAGE_ID }; },
    readMessage: async () => rows[Math.min(index++, rows.length - 1)]
  });
  const run = await reply.find('conv-1');
  assert.deepEqual(queried, ['conv-1']);
  assert.equal(run.runId, 'run-7');
  assert.equal(run.assistantMessageId, MESSAGE_ID);
  const seen = [];
  const result = await run.follow({ onText: (delta) => seen.push(delta) });
  assert.deepEqual(seen, ['Hel', 'lo', ' world']);
  assert.equal(result.text, 'Hello world');
  const none = harness({ findLiveRun: async () => null });
  assert.equal(await none.reply.find('conv-2'), null, 'nothing is shown for a reply that is over');
});

test('with pacing the words the server wrote are handed over in small pieces until the next look, and all of them arrive', async () => {
  const rows = [row('Hello wonderful world'), row('Hello wonderful world, and more', 'complete')];
  let index = 0;
  const waits = [];
  const { reply } = harness({ paceMs: 50, wait: async (ms) => { waits.push(ms); }, readMessage: async () => rows[Math.min(index++, rows.length - 1)] });
  const { run } = await reply.start(startArgs());
  const pieces = [];
  const result = await run.follow({ onText: (delta) => pieces.push(delta) });
  assert.equal(pieces.join(''), 'Hello wonderful world, and more');
  assert.ok(pieces.length > 4, 'in small pieces, not one block');
  assert.equal(result.text, 'Hello wonderful world, and more');
  assert.ok(waits.every((ms) => ms === 50 || ms === 350));
});

// ----- the live channel

const sseBody = (events, { end = true } = {}) => {
  const encoder = new TextEncoder();
  let controllerRef;
  const body = new ReadableStream({ start(controller) { controllerRef = controller; for (const event of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); if (end) controller.close(); } });
  return { body, push: (event) => controllerRef.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)), close: () => controllerRef.close() };
};
const liveHarness = ({ events, rows = [], extra = {} }) => {
  const calls = [];
  let index = 0;
  const live = sseBody(events, extra.sseOptions);
  const { reply } = harness({
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      if (String(url).endsWith('/stream')) return new Response(live.body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      return new Response(JSON.stringify({ runId: 'run-1' }), { status: 202 });
    },
    readMessage: async () => rows[Math.min(index++, rows.length - 1)] || null,
    paceMs: 50,
    ...extra
  });
  return { reply, calls, live };
};

test('a reply watched live is given to the page piece by piece as the server makes it, with nothing waiting for a database', async () => {
  const waits = [];
  const { reply, calls } = liveHarness({
    events: [{ r: { answer: '', thought: { text: '', kind: 'model' }, sources: [] } }, { th: 'Let me think', k: 'summary' }, { a: 'Hel' }, { a: 'lo' }, { src: [{ url: 'https://a.example', n: 1 }] }, { a: ' world' }, { done: 'complete' }],
    rows: [row('Hello world', 'complete')],
    extra: { wait: async (ms) => { waits.push(ms); } }
  });
  const { run } = await reply.start(startArgs());
  const texts = [];
  const thoughts = [];
  const runs = [];
  const result = await run.follow({ onText: (delta) => texts.push(delta), onThought: (text, kind) => thoughts.push([text, kind]), onRun: (value) => runs.push(value) });
  assert.deepEqual(texts, ['Hel', 'lo', ' world'], 'each piece as it came');
  assert.deepEqual(thoughts, [['Let me think', 'summary']]);
  assert.equal(runs[0].sources[0].url, 'https://a.example');
  assert.equal(result.text, 'Hello world');
  assert.equal(result.rewritten, false);
  assert.equal(waits.length, 0, 'no poll was waited for');
  const streamCall = calls.find((call) => call.url.endsWith('/v1/runs/run-1/stream'));
  assert.equal(streamCall.options.headers.Authorization, 'Bearer token-123');
});

test('a page that joins again after a cut it did not hear of does not draw the next message into its own: it reads its own and goes on from the cut', async () => {
  const note = { next: 'next-message', sequence: 6, users: [{ id: 'user-1', text: 'and a dark mode', sequence: 5 }] };
  const { reply } = liveHarness({
    events: [{ r: { m: 'next-message', answer: 'words of the next message', thought: { text: 'thinking of it', kind: 'model' }, sources: [], events: [{ type: 'searching', label: 'x' }] } }, { done: 'complete' }],
    rows: [row('the first words', 'complete', { metadata: { segment: note } })]
  });
  const { run } = await reply.start(startArgs());
  const seen = [];
  const result = await run.follow({ onText: (text) => seen.push(text), onThought: (text) => seen.push(text), onEvent: (event) => seen.push(event.type) });
  assert.deepEqual(result.segment, note);
  assert.equal(result.text, 'the first words');
  assert.equal(seen.join(''), 'the first words', 'nothing of the next message');
});

test('a reply the server cut ends there: the page is told, reads the finished message, learns the messages of the person and where the reply goes on, and follows that', async () => {
  const note = { next: 'next-message', sequence: 7, users: [{ id: 'user-1', text: 'make it a table', sequence: 5 }, { id: 'user-2', text: 'in French', sequence: 6 }, { nothing: true }] };
  const { reply } = liveHarness({
    events: [{ r: { answer: '', thought: { text: '', kind: 'model' }, sources: [] } }, { a: 'So far' }, { seg: note }],
    rows: [row(`${formatSandboxRunBlock({ status: 'done', steps: [], segment: true, elapsedMs: 5000 })}`, 'complete', { metadata: { segment: note } })]
  });
  const { run } = await reply.start(startArgs());
  const result = await run.follow({});
  assert.deepEqual(result.segment, { next: 'next-message', sequence: 7, users: [{ id: 'user-1', text: 'make it a table', sequence: 5 }, { id: 'user-2', text: 'in French', sequence: 6 }] });
  assert.equal(result.run.segment, true);
  const next = run.inMessage('next-message');
  assert.equal(next.assistantMessageId, 'next-message');
  assert.equal(next.runId, run.runId, 'the same run');
  assert.equal(typeof next.steer, 'function');
  const plain = liveHarness({ events: [{ a: 'Hi' }, { done: 'complete' }], rows: [row('Hi', 'complete')] });
  assert.equal((await (await plain.reply.start(startArgs())).run.follow({})).segment, null, 'a reply that was not cut says nothing');
});

test('a message to add to a reply is sent to the run with the id it will have', async () => {
  const { reply, calls } = liveHarness({ events: [{ done: 'complete' }], rows: [row('x', 'complete')] });
  const { run } = await reply.start(startArgs());
  await run.steer('make it a table', 'abc');
  const call = calls.find((entry) => entry.url.endsWith(`/v1/runs/${run.runId}/steer`));
  assert.equal(call.options.method, 'POST');
  assert.deepEqual(JSON.parse(call.options.body), { instruction: 'make it a table', id: 'abc' });
});

test('a search the server makes first is told to the page as it begins, and also to a page that joins while it goes on', async () => {
  const { reply } = liveHarness({
    events: [{ r: { answer: '', thought: { text: '', kind: 'model' }, sources: [], ss: 'tinyfish' } }, { ss: '' }, { a: 'Done' }, { done: 'complete' }],
    rows: [row('Done', 'complete')],
    extra: { wait: async () => {} }
  });
  const { run } = await reply.start(startArgs());
  const searching = [];
  await run.follow({ onSearching: (source) => searching.push(source), onText: () => {} });
  assert.deepEqual(searching, ['tinyfish', ''], 'the source it searches with, then the end of the search');
});

test('the live channel is joined again when it breaks while the reply goes on, the steps are drawn afresh, and a reply that began again goes on in the steps only', async () => {
  const streams = [
    sseBody([{ r: { answer: 'Old words', thought: { text: '', kind: 'model' }, sources: [], events: [{ type: 'step', n: 1 }] } }, { ev: { type: 'step-end', n: 1 } }]).body,
    sseBody([{ r: { answer: '', thought: { text: '', kind: 'model' }, sources: [], events: [{ type: 'step', n: 1 }] } }, { a: 'New words' }, { ev: { type: 'step-end', n: 1 } }, { done: 'complete' }]).body
  ];
  let opened = 0;
  const { reply } = harness({
    fetchImpl: async (url) => {
      if (String(url).endsWith('/stream')) return new Response(streams[Math.min(opened++, streams.length - 1)], { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      if (/\/v1\/runs\/run-1$/.test(String(url))) return new Response(JSON.stringify({ run: { status: 'running' } }), { status: 200 });
      return new Response(JSON.stringify({ runId: 'run-1' }), { status: 202 });
    },
    readMessage: async () => row('Old wordsNew words'.slice(9), 'complete'),
    paceMs: 0
  });
  const { run } = await reply.start(startArgs());
  const texts = [];
  const events = [];
  const result = await run.follow({ onText: (delta) => texts.push(delta), onEvent: (event) => events.push(event.type) });
  assert.equal(opened, 2, 'joined again');
  assert.deepEqual(events, ['step', 'step-end', 'reset', 'step', 'step-end'], 'the list is cleared and drawn again from the new start');
  assert.deepEqual(texts, ['Old words'], 'the words of the reply that began again are not added to the old ones');
  assert.equal(result.rewritten, true, 'the finished text replaces what was shown');
});

test('a page that comes in late is given what there is so far at once, then goes on with the rest', async () => {
  const { reply } = liveHarness({
    events: [{ r: { answer: 'Apple pie is', thought: { text: 'thinking', kind: 'model' }, sources: [] } }, { a: ' good' }, { done: 'complete' }],
    rows: [row('Apple pie is good', 'complete')]
  });
  const { run } = await reply.start(startArgs());
  const texts = [];
  const thoughts = [];
  const result = await run.follow({ onText: (delta) => texts.push(delta), onThought: (text) => thoughts.push(text) });
  assert.deepEqual(texts, ['Apple pie is', ' good']);
  assert.deepEqual(thoughts, ['thinking']);
  assert.equal(result.text, 'Apple pie is good');
});

test('a page that comes in late is told where the pictures a text model drew stand before it is given the words', async () => {
  const drawn = { type: 'image', event: 'done', pictures: [{ generatedImage: { id: 'a' } }], textAt: 8 };
  const { reply } = liveHarness({
    events: [{ r: { answer: 'I draw. Here it is.', thought: { text: '', kind: 'model' }, sources: [], events: [{ type: 'step', n: 1 }, drawn] } }, { done: 'complete' }],
    rows: [row('I draw. Here it is.', 'complete')]
  });
  const { run } = await reply.start(startArgs());
  const order = [];
  await run.follow({ onText: () => order.push('text'), onEvent: (event) => order.push(event.type === 'image' ? 'picture' : event.type) });
  assert.deepEqual(order, ['step', 'picture', 'text'], 'the places of the pictures first, then the words');
  // Without a picture the order is as it always was.
  const plain = liveHarness({
    events: [{ r: { answer: 'Words', thought: { text: '', kind: 'model' }, sources: [], events: [{ type: 'step', n: 1 }] } }, { done: 'complete' }],
    rows: [row('Words', 'complete')]
  });
  const started = await plain.reply.start(startArgs());
  const plainOrder = [];
  await started.run.follow({ onText: () => plainOrder.push('text'), onEvent: (event) => plainOrder.push(event.type) });
  assert.deepEqual(plainOrder, ['text', 'step']);
});

test('after a stop nothing more is drawn, and the server is told how much of the answer was on the screen', async () => {
  const controller = new AbortController();
  const { reply, calls, live } = liveHarness({
    events: [{ r: { answer: '', thought: { text: '', kind: 'model' }, sources: [] } }, { a: 'Partial' }],
    rows: [row('Partial', 'complete')],
    extra: { sseOptions: { end: false } }
  });
  const { run } = await reply.start(startArgs());
  const seen = [];
  const following = run.follow({ onText: (delta) => seen.push(delta), onThought: () => seen.push('thought'), onEvent: () => seen.push('event'), signal: controller.signal });
  await new Promise((resolve) => setTimeout(resolve, 20));
  controller.abort();
  live.push({ a: ' text that was on its way' });
  live.push({ th: 'hm' });
  live.push({ ev: { type: 'round', label: 'x' } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(JSON.parse(calls.find((call) => call.url.endsWith('/stop')).options.body), { shown: 7 });
  live.push({ done: 'complete' });
  live.close();
  assert.equal((await following).text, 'Partial');
  assert.deepEqual(seen, ['Partial']);
});

test('a reply stopped before the server has it is not sent; one on its way is let go as soon as the server took it, and is not picked up again', async () => {
  const early = new AbortController();
  const first = harness({ describeRequest: async () => { early.abort(); return { systemInstructionText: '' }; } });
  assert.deepEqual(await first.reply.start(startArgs({ signal: early.signal })), { ok: false, reason: 'stopped', notify: false });
  assert.deepEqual([first.calls.length, first.flushed.length], [0, 0]);

  const late = new AbortController();
  const calls = [];
  const second = harness({
    findLiveRun: async () => ({ id: 'run-1', message_id: MESSAGE_ID }),
    fetchImpl: async (url, options) => { calls.push({ url, body: options.body }); if (url.endsWith('/v1/runs')) late.abort(); return new Response(JSON.stringify({ runId: 'run-1' }), { status: 202 }); }
  });
  assert.equal((await second.reply.start(startArgs({ signal: late.signal }))).reason, 'stopped');
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(calls.map((call) => call.url.split('/v1/')[1]), ['runs', 'runs/run-1/stop']);
  assert.deepEqual(JSON.parse(calls[1].body), { shown: 0 });
  assert.equal(await second.reply.find(CONVERSATION.id), null, 'it is ending');
});

test('when the live channel breaks the message is read instead and nothing is shown twice', async () => {
  const { reply } = liveHarness({
    events: [{ r: { answer: '', thought: { text: '', kind: 'model' }, sources: [] } }, { a: 'Hello' }],
    rows: [row('Hello wor', 'streaming'), row('Hello world', 'complete')]
  });
  const { run } = await reply.start(startArgs());
  const texts = [];
  const result = await run.follow({ onText: (delta) => texts.push(delta) });
  assert.equal(texts.join(''), 'Hello world');
  assert.equal(result.text, 'Hello world');
});

test('a stop is sent at once while the page is following live, and the words written so far are kept', async () => {
  const controller = new AbortController();
  const { reply, calls, live } = liveHarness({
    events: [{ r: { answer: '', thought: { text: '', kind: 'model' }, sources: [] } }, { a: 'Partial' }],
    rows: [row('Partial text', 'complete')],
    extra: { sseOptions: { end: false } }
  });
  const { run } = await reply.start(startArgs());
  const texts = [];
  const following = run.follow({ onText: (delta) => texts.push(delta), signal: controller.signal });
  await new Promise((resolve) => setTimeout(resolve, 20));
  controller.abort();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(calls.filter((call) => call.url.endsWith('/stop')).length, 1, 'the server was told straight away');
  live.push({ done: 'complete' });
  live.close();
  const result = await following;
  assert.equal(texts.join(''), 'Partial text');
  assert.equal(result.text, 'Partial text');
});

test('a clock set back by the server (time spent waiting for the person) is given to the page like the other times', async () => {
  const { reply } = liveHarness({ events: [{ r: { answer: '', thought: { text: '', kind: 'model', ms: 0, ended: false }, sources: [], elapsedMs: 0 } }, { tm: 1500 }, { done: 'complete' }], rows: [row('', 'complete')] });
  const { run } = await reply.start(startArgs());
  const timings = [];
  await run.follow({ onText() {}, onTiming: (ms) => timings.push(ms) });
  assert.deepEqual(timings, [0, 1500]);
});

test('the times are the server\'s: how long the reply has gone on and how long it thought are given to the page, so every page shows the same seconds', async () => {
  const { reply } = liveHarness({
    events: [{ r: { answer: 'Hi', thought: { text: 'thinking', kind: 'model', ms: 4200, ended: false }, sources: [], elapsedMs: 9100 } }, { th: ' more', k: 'model' }, { te: 6500 }, { a: ' there' }, { done: 'complete' }],
    rows: [row('Hi there', 'complete')]
  });
  const { run } = await reply.start(startArgs());
  const timings = [];
  const thoughts = [];
  const ends = [];
  await run.follow({ onText() {}, onTiming: (ms) => timings.push(ms), onThought: (text, kind, ms) => thoughts.push([text, ms]), onThoughtEnd: (ms) => ends.push(ms) });
  assert.deepEqual(timings, [9100]);
  assert.deepEqual(thoughts, [['thinking', 4200], [' more', undefined]]);
  assert.deepEqual(ends, [6500]);
  const late = liveHarness({ events: [{ r: { answer: 'Hi', thought: { text: 'done thinking', kind: 'model', ms: 8800, ended: true }, sources: [], elapsedMs: 15_000 } }, { done: 'complete' }], rows: [row('Hi', 'complete')] });
  const lateRun = (await late.reply.start(startArgs())).run;
  const lateEnds = [];
  await lateRun.follow({ onText() {}, onThoughtEnd: (ms) => lateEnds.push(ms) });
  assert.deepEqual(lateEnds, [8800], 'a page that comes in after it stopped thinking is told how long it thought');
});

test('a page that joins late is given the steps first and the thinking after them: the thinking is a row under the line the first step makes', async () => {
  const { reply } = liveHarness({
    events: [{ r: { answer: '', thought: { text: 'weighing flights', kind: 'model', ms: 3000, ended: false }, sources: [], elapsedMs: 9000, events: [{ type: 'browser', event: 'call', action: 'open', domain: 'a.example', label: 'Browsing: a.example' }] } }, { done: 'complete' }],
    rows: [row('', 'complete')]
  });
  const { run } = await reply.start(startArgs());
  const order = [];
  await run.follow({ onText() {}, onEvent: (step) => order.push(`event:${step.type}`), onThought: (text) => order.push(`thought:${text}`) });
  assert.deepEqual(order, ['event:browser', 'thought:weighing flights']);
});

test('a reply with Python is handed over with the Design menu\'s choices and the files of the message, and only then', async () => {
  const { reply, calls } = harness();
  const files = [{ name: 'a.csv', mimeType: 'text/csv', data: 'YSxi' }];
  await reply.start(startArgs({ advanced: true, designs: { deck: 'Slate', document: 'auto' }, inputs: files }));
  assert.deepEqual(JSON.parse(calls[0].options.body).tools, { webSearch: 'off', narration: true, advanced: true, designs: { deck: 'Slate', document: 'auto' }, inputs: files, net: { mode: 'new', rules: {} } });
  await reply.start(startArgs({ advanced: true, config: { sandboxNetwork: 'off' } }));
  assert.deepEqual(JSON.parse(calls[1].options.body).tools.net, { mode: 'new', rules: {}, enabled: false }, 'the switch for no network goes with the reply');
  await reply.start(startArgs({ advanced: false, designs: { deck: 'Slate' }, inputs: files }));
  assert.deepEqual(JSON.parse(calls[2].options.body).tools, { webSearch: 'off', narration: true, advanced: false }, 'a reply without Python carries neither');
});

test('words that turn out to be said between two steps stand among the steps before they are taken out of the answer', async () => {
  const line = 'I will look.';
  const { reply } = liveHarness({ events: [{ a: line }, { ev: { type: 'note', text: line, chars: line.length } }, { a: 'Done.' }, { done: 'complete' }], rows: [{ parts: [{ text: 'Done.' }], status: 'complete', metadata: null }] });
  const { run } = await reply.start(startArgs({ advanced: false }));
  const order = [];
  await run.follow({ onText: (text) => order.push(text), onEvent: (event) => order.push(event.type), onCut: (chars) => order.push(`cut ${chars}`) });
  // (The other way round the chat is shorter for a moment, falls down and is brought up again.)
  assert.deepEqual(order.slice(0, 3), [line, 'note', `cut ${line.length}`]);
});

test('the steps of a reply with Python reach the page as they happen, a page that joins late is given the ones so far, and the files come back as parts', async () => {
  const marker = { __astraCloudAsset: { path: 'u/abc', mimeType: 'image/png', encoding: 'base64' } };
  const finished = { parts: [{ text: 'Done.' }, { sandboxFile: { id: 'f1', name: 'chart.png', mimeType: 'image/png', size: 3, data: marker } }], status: 'complete', metadata: null };
  const hydrated = [];
  const { reply } = liveHarness({
    events: [
      { r: { answer: '', thought: { text: '', kind: 'model' }, sources: [], events: [{ type: 'step', n: 1, title: 'Plot', code: 'plot()' }] } },
      { ev: { type: 'output', n: 1, stream: 'stdout', text: 'ok' } },
      { ev: { type: 'step-end', n: 1, ok: true, files: [{ name: 'chart.png', size: 3, data: Buffer.from([1, 2, 3]).toString('base64') }, { name: 'notes.txt', size: 5 }], elapsedMs: 4 } },
      { a: 'Done.' },
      { done: 'complete' }
    ],
    rows: [finished],
    extra: { hydrateParts: async (parts) => { hydrated.push(parts); return parts.map((part) => ({ sandboxFile: { ...part.sandboxFile, data: 'AQID' } })); } }
  });
  const { run } = await reply.start(startArgs({ advanced: true }));
  const events = [];
  const result = await run.follow({ onEvent: (event) => events.push(event) });
  assert.deepEqual(events.map((event) => event.type), ['step', 'output', 'step-end']);
  const end = events[2];
  assert.deepEqual([...end.files[0].bytes], [1, 2, 3], 'a picture in the event is given as bytes');
  assert.equal('data' in end.files[0], false);
  assert.deepEqual(end.files[1], { name: 'notes.txt', size: 5 });
  assert.equal(result.text, 'Done.');
  assert.deepEqual(hydrated[0], [finished.parts[1]], 'the file parts were handed to be brought here');
  assert.equal(result.extraParts[0].sandboxFile.data, 'AQID');
  assert.equal(result.extraParts[0].sandboxFile.name, 'chart.png');
});

test('a file that cannot be brought here is still listed, as the server wrote it', async () => {
  const finished = { parts: [{ text: 'Done.' }, { sandboxFile: { id: 'f1', name: 'a.txt', size: 1, data: { __astraCloudAsset: { path: 'u/x' } } } }], status: 'complete', metadata: null };
  const { reply } = liveHarness({ events: [{ r: { answer: '', thought: { text: '', kind: 'model' }, sources: [] } }, { a: 'Done.' }, { done: 'complete' }], rows: [finished], extra: { hydrateParts: async () => { throw new Error('storage down'); } } });
  const { run } = await reply.start(startArgs({ advanced: true }));
  const result = await run.follow({});
  assert.equal(result.extraParts.length, 1);
  assert.equal(result.extraParts[0].sandboxFile.name, 'a.txt');
});

test('the files earlier replies made are kept in the cloud first, and the request names where they are instead of carrying them', async () => {
  const withFiles = { ...CONVERSATION, messages: [
    { role: 'user', parts: [{ text: 'make a file' }] },
    { role: 'model', parts: [{ text: 'here' }, { sandboxFile: { id: 'f1', name: 'a.xlsx', mimeType: 'application/octet-stream', size: 3, data: 'AQID' } }, { sandboxFile: { id: 'f2', name: 'b.txt', mimeType: 'text/plain', size: 1, data: 'YQ==' } }] },
    { role: 'user', parts: [{ text: 'now change it' }] }
  ] };
  const kept = [];
  const { reply, calls } = harness({
    externalizeParts: async (parts) => {
      kept.push(parts[0].sandboxFile.name);
      if (parts[0].sandboxFile.name === 'b.txt') throw new Error('storage down');
      return [{ sandboxFile: { ...parts[0].sandboxFile, data: { __astraCloudAsset: { path: 'u/hash', mimeType: 'application/octet-stream', encoding: 'base64' } } } }];
    }
  });
  await reply.start(startArgs({ conversation: withFiles }));
  const history = JSON.parse(calls[0].options.body).request.history;
  assert.deepEqual(kept, ['a.xlsx', 'b.txt']);
  assert.deepEqual(history[1].parts[1].sandboxFile.data, { __astraCloudAsset: { path: 'u/hash', mimeType: 'application/octet-stream', encoding: 'base64' } }, 'named by its place in the cloud');
  assert.equal(history[1].parts[2].sandboxFile.data, 'YQ==', 'a file that could not be kept there goes with the request');
  assert.deepEqual(history[0], { role: 'user', parts: [{ text: 'make a file' }] });
});

test('with the picture tool on, a picture drawn earlier is named by its place in the cloud again (the page drops it once the picture is brought here)', async () => {
  const drawn = (id) => ({ generatedImage: { id, storageKey: `generatedImage:supabase:u:${id}`, mediaType: 'image/png' } });
  const withPicture = { ...CONVERSATION, messages: [
    { role: 'user', parts: [{ text: 'draw' }] },
    { role: 'model', parts: [{ text: 'here' }, drawn('p1'), { generatedImage: { ...drawn('p2').generatedImage, cloudAsset: { __astraCloudAsset: { path: 'u/known' } } } }] },
    { role: 'user', parts: [{ text: 'change it' }] }
  ] };
  const externalized = [];
  const externalizeParts = async (parts) => {
    externalized.push(parts[0].generatedImage.id);
    return [{ generatedImage: { ...parts[0].generatedImage, cloudAsset: { __astraCloudAsset: { path: 'u/hash', mimeType: 'image/png', encoding: 'blob' } } } }];
  };
  const on = harness({ externalizeParts });
  await on.reply.start(startArgs({ conversation: withPicture, config: { toolModels: { image: { provider: 'openrouter', id: 'img' } } } }));
  const history = JSON.parse(on.calls[0].options.body).request.history;
  assert.deepEqual(externalized, ['p1'], 'only the one without a place');
  assert.equal(history[1].parts[1].generatedImage.cloudAsset.__astraCloudAsset.path, 'u/hash');
  assert.equal(history[1].parts[2].generatedImage.cloudAsset.__astraCloudAsset.path, 'u/known');
  const off = harness({ externalizeParts });
  await off.reply.start(startArgs({ conversation: withPicture }));
  assert.deepEqual(externalized, ['p1'], 'nothing is kept in the cloud for the picture tool when it is off');
});

test('a reply whose Python the server lost is told apart, in the language of the page', () => {
  const error = new ServerReplyError('The Python sandbox is not available.', 'sandbox_unavailable');
  assert.equal(localizeServerError(error, 'zh-TW').message, SERVER_REPLY_TEXTS['zh-TW'].sandboxUnavailable);
  assert.equal(localizeServerError(error, 'en').code, 'sandbox_unavailable');
});

test('a reply asks for the check of its presentations, is told whether the server makes it, and learns the id of the check when the reply is over', async () => {
  const requests = [];
  const { reply } = liveHarness({
    events: [{ r: { answer: '', thought: { text: '', kind: 'model' }, sources: [] } }, { a: 'Here.' }, { done: 'complete', vision: 'run-check' }],
    rows: [row('Here.', 'complete')],
    extra: { fetchSpy: requests }
  });
  const { run } = await reply.start(startArgs({ visionCheck: { deckDesign: 'Slate', advanced: true } }));
  assert.equal(run.kind, 'reply');
  const result = await run.follow({});
  assert.equal(result.visionRunId, 'run-check');
});

test('the server\'s answer says whether it makes the check, and what is asked is only what the page decided', async () => {
  const bodies = [];
  const make = (vision) => harness({ fetchImpl: async (url, options) => { bodies.push(JSON.parse(options.body)); return new Response(JSON.stringify({ runId: 'run-1', vision }), { status: 202 }); } });
  const yes = await make(true).reply.start(startArgs({ visionCheck: { deckDesign: 'auto', advanced: false } }));
  assert.equal(yes.run.vision, true);
  assert.deepEqual(bodies[0].tools.visionCheck, { deckDesign: 'auto', advanced: false });
  const no = await make(false).reply.start(startArgs());
  assert.equal(no.run.vision, false);
  assert.equal('visionCheck' in bodies[1].tools, false, 'not asked: not sent');
});

test('a run found for the chat says what kind it is: a reply, or the check of a presentation', async () => {
  const { reply } = harness({ findLiveRun: async () => ({ id: 'run-9', message_id: 'm-9', kind: 'vision', vision: false }) });
  const found = await reply.find('conv-1');
  assert.deepEqual([found.runId, found.kind], ['run-9', 'vision']);
  const plain = await harness({ findLiveRun: async () => ({ id: 'run-8', message_id: 'm-8', kind: null, vision: 'true' }) }).reply.find('conv-1');
  assert.deepEqual([plain.kind, plain.vision], ['reply', true]);
});

test('a run that makes no message is watched through the live channel: what the server tells, until it says it is over', async () => {
  const seen = [];
  const { reply } = liveHarness({ events: [{ r: { vc: [{ m: 'begin', a: [{}] }] } }, { vc: { m: 'set', a: ['rendering'] } }, { done: 'complete' }] });
  const finished = await reply.watchRun('run-1', { onEvent: (event) => seen.push(event) });
  assert.equal(finished, true);
  assert.deepEqual(seen.map((event) => Object.keys(event)[0]), ['r', 'vc', 'done']);
});

test('when the channel cannot be had, the run itself says whether it is over', async () => {
  const requests = [];
  const { reply } = harness({
    fetchImpl: async (url) => {
      requests.push(String(url));
      if (String(url).endsWith('/stream')) return new Response('nope', { status: 503 });
      return new Response(JSON.stringify({ run: { status: 'done' } }), { status: 200 });
    }
  });
  assert.equal(await reply.watchRun('run-1', {}), true);
  assert.ok(requests.some((url) => url.endsWith('/v1/runs/run-1')));
});

test('the browser\'s wiring: a reply whose check the server makes has it followed and no check of the page; any other reply is the page\'s own', async () => {
  const { createBrowserServerReply } = await import('../src/app/runtime/server-reply/server-reply-runtime.js');
  const wiring = createBrowserServerReply({ getApiKeyForProvider: () => '', getModelApiId: () => '', getDefaultGenConfig: () => ({}), describeRequest: async () => ({}), getSync: () => ({}), getClient: async () => null, document: null });
  const local = [];
  const schedule = wiring.visionSchedule((args) => local.push(args.message.id));
  schedule({ message: { id: 'plain' } });
  assert.deepEqual(local, ['plain']);
  wiring.noteVision('plain-2', {});
  schedule({ message: { id: 'plain-2' } });
  assert.deepEqual(local, ['plain', 'plain-2'], 'nothing was said of it: the page checks');
  wiring.noteVision('server', { vision: true, visionRunId: null });
  const outcome = schedule({ message: { id: 'server', parts: [{ text: 'Just words.' }] }, conversation: { id: 'c' } });
  assert.ok(outcome && typeof outcome.then === 'function', 'handed to the module that follows the check');
  await outcome;
  assert.deepEqual(local, ['plain', 'plain-2'], 'the page made no check of its own');
});

test('the notice that the model searches the web by itself is said in the language of the page, as information', async () => {
  const { createBrowserServerReply } = await import('../src/app/runtime/server-reply/server-reply-runtime.js');
  const shown = [];
  const wiring = createBrowserServerReply({ getApiKeyForProvider: () => '', getModelApiId: () => '', getDefaultGenConfig: () => ({}), describeRequest: async () => ({}), getSync: () => ({}), getClient: async () => null, document: null, showNotification: (message, kind) => shown.push([message, kind]) });
  wiring.notify('model-searches', 'en');
  wiring.notify('model-searches', 'zh-TW');
  assert.deepEqual(shown, [['The model is searching the web by itself.', 'info'], ['模型正在自己搜尋網路。', 'info']]);
});

test('a deep research is handed over at its own address with its topic, always searching with tools and never with Python', async () => {
  const { reply, calls, flushed } = harness();
  const result = await reply.startResearch(startArgs({ research: { topic: 'solid-state batteries' }, advanced: true, webSearch: 'off', visionCheck: { deckDesign: 'auto' } }));
  assert.equal(result.ok, true);
  assert.equal(result.run.kind, 'research');
  assert.deepEqual(flushed, [0], 'the conversation is saved first, as for a reply');
  assert.equal(calls[0].url, 'https://api.noureon.com/v1/research');
  const spec = JSON.parse(calls[0].options.body);
  assert.equal(spec.kind, 'research');
  assert.deepEqual(spec.research, { topic: 'solid-state batteries' });
  assert.equal(spec.tools.webSearch, 'research');
  assert.equal(spec.tools.advanced, false);
  assert.equal(spec.tools.visionCheck, undefined);
  assert.equal(spec.tools.searchProvider, 'tavily');
  assert.deepEqual(spec.secrets, { providerKey: KEY, searchKey: 'tvly-key' });
});

test('a deep research without a search key does not go, and a run found for the chat may be a research', async () => {
  const noKey = harness({ getApiKeyForProvider: (name) => (name === 'openrouter' ? KEY : '') });
  const refused = await noKey.reply.startResearch(startArgs({ research: { topic: 't' } }));
  assert.equal(refused.ok, false);
  assert.equal(noKey.calls.length, 0);
  const { reply } = harness({ findLiveRun: async () => ({ id: 'run-7', message_id: 'm-7', kind: 'research', vision: null }) });
  const found = await reply.find('conv-1');
  assert.deepEqual([found.runId, found.kind, found.assistantMessageId], ['run-7', 'research', 'm-7']);
});

test('the address of the server is the real one unless the build says another https address (the test site)', async () => {
  const { resolveServerApiUrl, DEFAULT_SERVER_API_URL } = await import('../src/app/runtime/server-reply/server-reply.js');
  assert.equal(DEFAULT_SERVER_API_URL, 'https://api.noureon.com', 'no setting: the real server');
  assert.equal(resolveServerApiUrl(''), 'https://api.noureon.com');
  assert.equal(resolveServerApiUrl(undefined), 'https://api.noureon.com');
  assert.equal(resolveServerApiUrl('https://api-staging.noureon.com'), 'https://api-staging.noureon.com');
  assert.equal(resolveServerApiUrl(' https://api-staging.noureon.com/ '), 'https://api-staging.noureon.com');
  // Anything that is not a plain https origin is refused (a path, http, a script address): the real server.
  for (const bad of ['http://api-staging.noureon.com', 'https://api-staging.noureon.com/v1', 'javascript:alert(1)', 'api-staging.noureon.com', 'https://a b.com']) assert.equal(resolveServerApiUrl(bad), 'https://api.noureon.com', bad);
});

// ----- the message's files and addresses, prepared by the server (docs/superpowers/specs/2026-10-20-server-document-prep-design.md)

test('the plan says the server prepares the message\'s files when the message has some and a translator is set, and only then', () => {
  assert.deepEqual(planServerReply({ config: {}, documentsToPrepare: true, hasTranslator: true }), { ok: true, webSearch: 'off', documents: true });
  assert.deepEqual(planServerReply({ config: {}, documentsToPrepare: true, hasTranslator: false }), { ok: true, webSearch: 'off' }, 'no translator: the page prepares them, as it always did');
  assert.deepEqual(planServerReply({ config: {}, documentsToPrepare: false, hasTranslator: true }), { ok: true, webSearch: 'off' });
  assert.equal(planServerReply({ config: { replyRunLocation: 'local' }, documentsToPrepare: true, hasTranslator: true }).documents, undefined, 'a reply made here prepares nothing on the server');
  assert.deepEqual(planServerReply({ config: {}, documentsToPrepare: true, hasTranslator: true, webSearchEnabled: true, provider: 'openrouter' }), { ok: true, webSearch: 'packet', documents: true });
  // NOU-68: a Word or PowerPoint file for a model that reads it better as a PDF is prepared by the server (only it makes the PDF), translator or not.
  assert.deepEqual(planServerReply({ config: {}, documentsToPrepare: true, hasTranslator: false, officeViaPdf: true }), { ok: true, webSearch: 'off', documents: true });
  assert.equal(planServerReply({ config: { replyRunLocation: 'local' }, documentsToPrepare: true, officeViaPdf: true }).documents, undefined);
});

const TRANSLATOR = { provider: 'gemini', id: 'gemini-x', apiId: 'gemini-x-api', name: 'T' };

test('a reply whose files the server prepares carries the message as sent, the translator and its own key, and the key to read addresses with', async () => {
  const { reply, calls } = harness({ getApiKeyForProvider: (name) => ({ openrouter: KEY, gemini: 'gem-key', tavily: 'tvly-key' }[name] || ''), getModelApiId: (model) => model.apiId || model.id });
  const result = await reply.start(startArgs({ documents: { linkedPages: true, translator: TRANSLATOR } }));
  assert.equal(result.ok, true);
  const spec = JSON.parse(calls[0].options.body);
  assert.deepEqual(spec.documents, { linkedPages: true, translator: { provider: 'gemini', id: 'gemini-x-api', info: TRANSLATOR } });
  assert.equal(spec.secrets.translatorKey, 'gem-key');
  assert.equal(spec.secrets.providerKey, KEY);
  assert.equal(spec.secrets.searchKey, 'tvly-key');
  assert.equal(spec.tools.webSearch, 'off');
  assert.equal('documents' in spec.tools, false, 'a field the server would drop silently is not put in tools');
});

test('a translator of the reply\'s own provider needs no key of its own, and a message without addresses needs no search key', async () => {
  const { reply, calls } = harness({ getApiKeyForProvider: (name) => ({ openrouter: KEY }[name] || '') });
  const result = await reply.start(startArgs({ documents: { linkedPages: false, translator: { provider: 'openrouter', id: 'tr', name: 'T' } } }));
  assert.equal(result.ok, true);
  const spec = JSON.parse(calls[0].options.body);
  assert.equal(spec.documents.linkedPages, false);
  assert.deepEqual(Object.keys(spec.secrets), ['providerKey']);
});

test('the server does not prepare the files when a key it would need is missing: the page does it, with no notice', async () => {
  const noTranslatorKey = harness({ getApiKeyForProvider: (name) => ({ openrouter: KEY }[name] || '') });
  const first = await noTranslatorKey.reply.start(startArgs({ documents: { linkedPages: false, translator: TRANSLATOR } }));
  assert.equal(first.ok, false);
  assert.equal(first.notify, false);
  assert.equal(noTranslatorKey.calls.length, 0, 'nothing was sent');
  const noSearchKey = harness({ getApiKeyForProvider: (name) => ({ openrouter: KEY, gemini: 'g' }[name] || '') });
  const second = await noSearchKey.reply.start(startArgs({ documents: { linkedPages: true, translator: TRANSLATOR } }));
  assert.equal(second.ok, false);
  assert.equal(second.notify, false);
  assert.equal(noSearchKey.calls.length, 0);
});

test('a reply without `documents` is handed over as before', async () => {
  const { reply, calls } = harness();
  await reply.start(startArgs());
  const spec = JSON.parse(calls[0].options.body);
  assert.equal('documents' in spec, false);
  assert.equal('translatorKey' in spec.secrets, false);
});

test('the step the server prepares the message at is told to the page as it changes, and to a page that joins while it goes on', async () => {
  const { reply } = liveHarness({
    events: [{ r: { answer: '', thought: { text: '', kind: 'model' }, sources: [], dp: 'translating' } }, { dp: 'links' }, { dp: '' }, { a: 'Done' }, { done: 'complete' }],
    rows: [row('Done', 'complete')],
    extra: { wait: async () => {} }
  });
  const { run } = await reply.start(startArgs());
  const phases = [];
  await run.follow({ onDocumentPhase: (phase) => phases.push(phase), onText: () => {} });
  assert.deepEqual(phases, ['translating', 'links', '']);
});

test('the browser\'s wiring: the translator set in Settings decides whether the server prepares the files, and goes with the request', async () => {
  const { createBrowserServerReply } = await import('../src/app/runtime/server-reply/server-reply-runtime.js');
  const sent = [];
  const make = (translator) => createBrowserServerReply({
    getApiKeyForProvider: (name) => ({ openrouter: KEY, gemini: 'gem-key' }[name] || ''),
    getModelApiId: (model) => model.id,
    getDefaultGenConfig: () => ({}),
    describeRequest: async () => ({}),
    getSingleDocumentTranslatorModel: () => translator,
    getSync: () => ({ getStatus: () => ({ enabled: true }), flush: async () => {} }),
    getClient: async () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } }),
    fetchImpl: async (url, options) => { sent.push(JSON.parse(options.body)); return new Response(JSON.stringify({ runId: 'r' }), { status: 202 }); },
    document: null
  });
  assert.equal(make(null).plan({ conversation: { id: 'c' }, documentsToPrepare: true }).documents, undefined, 'no translator: the page prepares the files');
  const wiring = make({ provider: 'gemini', id: 'tr', name: 'T' });
  assert.equal(wiring.plan({ conversation: { id: 'c' }, documentsToPrepare: true }).documents, true);
  const started = await wiring.start(startArgs({ documents: { linkedPages: false } }));
  assert.equal(started.ok, true);
  assert.equal(sent[0].documents.translator.id, 'tr');
  assert.equal(sent[0].secrets.translatorKey, 'gem-key');
});

test('the message begins its way to the cloud at the press of Send, and the reply does not send it a second time', async () => {
  const { createBrowserServerReply } = await import('../src/app/runtime/server-reply/server-reply-runtime.js');
  const log = [];
  let fail = false;
  const reply = createBrowserServerReply({
    getApiKeyForProvider: (name) => ({ openrouter: KEY }[name] || ''),
    getModelApiId: (model) => model.id,
    getDefaultGenConfig: () => ({}),
    describeRequest: async () => ({}),
    saveAppData: async () => { log.push('save'); },
    getSync: () => ({ getStatus: () => ({ enabled: true }), flush: async () => { log.push('whole'); }, flushSent: async () => { log.push('sent'); if (fail) throw new Error('offline'); } }),
    getClient: async () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } }),
    fetchImpl: async () => { log.push('post'); return new Response(JSON.stringify({ runId: 'r' }), { status: 202 }); },
    document: null
  });
  reply.presend(CONVERSATION);
  assert.equal((await reply.start(startArgs())).ok, true);
  assert.deepEqual(log, ['save', 'sent', 'post'], 'once, and not read back first');

  // A conversation that changed in between is saved again; so is one whose early save failed, and one that was never begun.
  log.length = 0;
  reply.presend({ ...CONVERSATION, messages: CONVERSATION.messages.slice(0, -1) });
  await reply.start(startArgs());
  assert.equal(log.filter((entry) => entry === 'sent').length, 2);
  log.length = 0;
  fail = true;
  reply.presend(CONVERSATION);
  await new Promise((resolve) => setTimeout(resolve, 0));
  fail = false;
  await reply.start(startArgs());
  assert.deepEqual(log, ['save', 'sent', 'save', 'sent', 'post']);
  log.length = 0;
  await reply.start(startArgs());
  assert.deepEqual(log, ['save', 'sent', 'post'], 'what was begun counts for one reply only');
});

test('the key for a search by meaning goes among the secrets of the request, once, and not in the memory part', async () => {
  const { reply, calls } = harness();
  await reply.start(startArgs({ memory: { canWrite: true, history: true, vector: { provider: 'gemini' }, embeddingKey: 'g-embed-key', messages: [] } }));
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.secrets.embeddingKey, 'g-embed-key');
  assert.deepEqual(body.tools.memory, { canWrite: true, history: true, vector: { provider: 'gemini' }, messages: [] });
  assert.equal(body.protocol, 4);
  const none = harness();
  await none.reply.start(startArgs({ memory: { canWrite: true, messages: [] } }));
  const plain = JSON.parse(none.calls[0].options.body);
  assert.equal('embeddingKey' in plain.secrets, false);
  const without = harness();
  await without.reply.start(startArgs());
  assert.equal('memory' in JSON.parse(without.calls[0].options.body).tools, false, 'no memory part when there is none');
});

test('a reply stopped from another device ends here within a few seconds even when the live channel stays open and says nothing', async () => {
  const ticks = [];
  const live = sseBody([{ r: { answer: '', thought: { text: '', kind: 'model' }, sources: [] } }, { a: 'Half' }], { end: false });
  let status = 'running';
  const { reply } = harness({
    fetchImpl: async (url, options) => {
      // (A real fetch ends the body when its signal is aborted; this fake body has to be told.)
      if (String(url).endsWith('/stream')) { options?.signal?.addEventListener('abort', () => { try { live.close(); } catch { /* already closed */ } }); return new Response(live.body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }); }
      if (/\/v1\/runs\/run-1$/.test(String(url))) return new Response(JSON.stringify({ run: { status } }), { status: 200 });
      return new Response(JSON.stringify({ runId: 'run-1' }), { status: 202 });
    },
    readMessage: async () => row('Half', 'complete'),
    setRepeating: (callback, ms) => { ticks.push({ callback, ms }); return ticks.length; },
    clearRepeating: () => {}
  });
  const { run } = await reply.start(startArgs());
  const pending = run.follow({});
  await new Promise((resolve) => setTimeout(resolve, 30));
  const check = ticks.find((tick) => tick.ms <= 3000);
  assert.ok(check, 'the run is looked at every few seconds while the channel is open');
  check.callback();
  await new Promise((resolve) => setTimeout(resolve, 30));
  status = 'stopped';
  check.callback();
  const result = await Promise.race([pending, new Promise((resolve) => setTimeout(() => resolve('still waiting'), 1500))]);
  assert.notEqual(result, 'still waiting');
  assert.equal(result.text, 'Half');
});

test('a task for the browser goes without Gemini\'s own search, which cannot stand beside a tool; other models keep the search at hand', () => {
  const conversation = { id: 'c1', messages: [], __astraPendingResponse: { browserFirst: true } };
  assert.deepEqual(planServerReply({ conversation, webSearchEnabled: true, provider: 'gemini' }), { ok: true, webSearch: 'off' });
  assert.deepEqual(planServerReply({ conversation, webSearchEnabled: true, provider: 'gemini', advanced: true }), { ok: true, webSearch: 'off', advanced: true });
  assert.deepEqual(planServerReply({ conversation, webSearchEnabled: true, researchByModel: true, provider: 'openrouter' }), { ok: true, webSearch: 'research' });
  assert.deepEqual(planServerReply({ conversation: { id: 'c1', messages: [] }, webSearchEnabled: true, provider: 'gemini' }), { ok: true, webSearch: 'grounding' });
});

test('with the browser on, the model the person chose for it goes along with its key; without a key for it, or without a choice, nothing of it does', async () => {
  const kept = globalThis.localStorage;
  const store = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => { store.set(key, String(value)); } } });
  try {
    setBrowserOn(CONVERSATION.id, true);
    const keys = { gemini: KEY, nvidia: 'nv-key' };
    const sent = async (config, have = keys) => {
      const { reply, calls } = harness({ getApiKeyForProvider: (name) => have[name] || '' });
      assert.equal((await reply.start(startArgs({ modelInfo: { provider: 'gemini', id: 'gemini-4-neon', name: 'G' }, config }))).ok, true);
      return JSON.parse(calls[0].options.body);
    };
    const chosen = await sent({ browserModel: 'nvidia/moonshotai/kimi-k3.1-pro' });
    assert.equal(chosen.tools.browserApart, true);
    assert.deepEqual([chosen.tools.browserModel.provider, chosen.tools.browserModel.id, chosen.secrets.browserKey, chosen.secrets.providerKey], ['nvidia', 'nvidia/moonshotai/kimi-k3.1-pro', 'nv-key', KEY]);
    for (const spec of [await sent({}), await sent({ browserModel: 'nvidia/moonshotai/kimi-k3.1-pro' }, { gemini: KEY })]) {
      assert.equal(spec.tools.browserApart, true);
      assert.ok(!('browserModel' in spec.tools) && !('browserKey' in spec.secrets));
    }
  } finally {
    if (kept === undefined) delete globalThis.localStorage; else globalThis.localStorage = kept;
  }
});
