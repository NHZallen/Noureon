import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DECISION_MODEL, DECISION_PAUSE_MS, DECISION_THRESHOLD, DECISION_URL,
  buildDecisionRequest, createDecisionService, parseDecisionResponse, verdictOf
} from '../src/app/runtime/decisions/decision-client.js';
import { decisionsFor, forgetDecisions, rememberDecisions } from '../src/app/runtime/decisions/decision-store.js';

const ok = (answers) => ({ ok: true, status: 200, json: async () => ({ model: DECISION_MODEL, answers }) });
const answers = { search: { type: 'noul', noul: 0.9 }, file: { type: 'noul', noul: 0.1 }, chart: { type: 'noul', noul: 0.65 } };

test('the request puts four questions in one call, the tool question only when the model has tools of its own', () => {
  const tools = [{ name: 'OfficeCLI', description: 'Reads and edits Word, Excel and PowerPoint files.' }];
  const request = buildDecisionRequest({ message: '幫我把這份報告做成簡報', tools, hasAttachment: true });
  assert.equal(request.model, 'typesafe/jev-1.16');
  assert.deepEqual(Object.keys(request.questions), ['search', 'file', 'chart', 'svg', 'tool']);
  for (const question of Object.values(request.questions)) {
    assert.equal(question.type, 'noul');
    assert.ok(question.instructions.length > 40);
  }
  assert.ok(request.state.every((item) => typeof item === 'string'), 'the state is plain strings');
  assert.match(request.state[0], /^Latest message: 幫我把這份報告做成簡報$/);
  assert.ok(request.state.some((item) => /Files attached to the latest message: yes/.test(item)));
  assert.ok(request.state.some((item) => /Tools available:\n- OfficeCLI: Reads/.test(item)));
  assert.deepEqual(Object.keys(buildDecisionRequest({ message: 'hello' }).questions), ['search', 'file', 'chart', 'svg']);
  assert.equal(buildDecisionRequest({ message: '   ' }), null);
});

test('what is sent is short: the message, the last six earlier messages and no images', () => {
  const long = 'x'.repeat(5000);
  const history = ['a', 'b', 'c', 'd'].map((text, index) => ({ role: index % 2 ? 'model' : 'user', parts: [{ text: long }, { inlineData: { mimeType: 'image/png', data: 'AAAA' } }] }));
  const request = buildDecisionRequest({ message: long, history });
  assert.ok(request.state[0].length <= 'Latest message: '.length + 1501);
  const earlier = request.state[1];
  assert.equal((earlier.match(/(?:Person|Assistant): /g) || []).length, 4, 'the four there are, up to six');
  assert.ok(earlier.length < 1800);
  assert.doesNotMatch(JSON.stringify(request), /AAAA|inlineData|image_url/);
});

test('the judge reads six earlier messages, so a short "use the browser" is understood from what came before it', () => {
  const history = Array.from({ length: 8 }, (_, index) => ({ role: index % 2 ? 'model' : 'user', parts: [{ text: `message ${index + 1}` }] }));
  const request = buildDecisionRequest({ message: 'use the browser', history, browserCandidate: true });
  const earlier = request.state[1];
  assert.equal((earlier.match(/(?:Person|Assistant): /g) || []).length, 6);
  assert.match(earlier, /message 8/);
  assert.doesNotMatch(earlier, /message 2\b/);
});

test('the answers are probabilities, anything else is no answer', () => {
  assert.deepEqual(parseDecisionResponse({ answers }), { search: 0.9, file: 0.1, chart: 0.65, tool: null, url: null, exact: null, verbatim: null, svg: null, app: null, browser: null, space: null });
  assert.equal(parseDecisionResponse({ answers: { search: { type: 'noul', noul: 7 }, file: { noul: 'x' } } }), null);
  assert.equal(parseDecisionResponse({}), null);
  assert.equal(parseDecisionResponse(null), null);
});

test('a probability of 0.6 or more is a yes, a missing answer is neither', () => {
  const decisions = { search: 0.6, file: 0.59, chart: null };
  assert.equal(DECISION_THRESHOLD, 0.6);
  assert.equal(verdictOf(decisions, 'search'), true);
  assert.equal(verdictOf(decisions, 'file'), false);
  assert.equal(verdictOf(decisions, 'chart'), null);
  assert.equal(verdictOf(decisions, 'tool'), null);
  assert.equal(verdictOf(null, 'search'), null);
});

test('the service calls OpenRouter with the key and returns the decisions', async () => {
  const calls = [];
  const service = createDecisionService({
    getApiKey: () => 'sk-or-test',
    fetchImpl: async (url, init) => { calls.push({ url, init }); return ok(answers); }
  });
  const decisions = await service.decide({ message: '今天台北天氣' });
  assert.deepEqual(decisions, { search: 0.9, file: 0.1, chart: 0.65, tool: null, url: null, exact: null, verbatim: null, svg: null, app: null, browser: null, space: null });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, DECISION_URL);
  assert.equal(calls[0].url, 'https://openrouter.ai/api/alpha/decisions');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-or-test');
  assert.equal(JSON.parse(calls[0].init.body).model, DECISION_MODEL);
});

test('no key, no message or an aborted message make no call', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return ok(answers); };
  assert.equal(await createDecisionService({ getApiKey: () => '', fetchImpl }).decide({ message: 'hi' }), null);
  assert.equal(await createDecisionService({ getApiKey: () => 'k', fetchImpl }).decide({ message: '  ' }), null);
  const controller = new AbortController();
  controller.abort();
  assert.equal(await createDecisionService({ getApiKey: () => 'k', fetchImpl }).decide({ message: 'hi' }, { signal: controller.signal }), null);
  assert.equal(calls, 0);
});

test('a failed, odd or slow call gives null and never throws', async () => {
  const input = { message: 'hello' };
  const service = (fetchImpl, extra = {}) => createDecisionService({ getApiKey: () => 'k', fetchImpl, ...extra });
  assert.equal(await service(async () => ({ ok: false, status: 500, json: async () => ({}) })).decide(input), null);
  assert.equal(await service(async () => { throw new TypeError('Failed to fetch'); }).decide(input), null);
  assert.equal(await service(async () => ok({})).decide(input), null);
  assert.equal(await service(async () => ({ ok: true, json: async () => { throw new Error('bad json'); } })).decide(input), null);
  // A call that does not come back in time is aborted by the timer.
  let aborted = false;
  const slow = service((url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => { aborted = true; reject(new DOMException('aborted', 'AbortError')); })), {
    setTimer: (callback) => { queueMicrotask(callback); return 1; },
    clearTimer: () => {}
  });
  assert.equal(await slow.decide(input), null);
  assert.equal(aborted, true);
});

test('two failures in a row pause the judgements for ten minutes, a success starts the count again', async () => {
  let clock = 1_000;
  let calls = 0;
  let works = false;
  const service = createDecisionService({
    getApiKey: () => 'k',
    now: () => clock,
    fetchImpl: async () => { calls += 1; return works ? ok(answers) : { ok: false, status: 503, json: async () => ({}) }; }
  });
  await service.decide({ message: 'one' });
  works = true;
  assert.ok(await service.decide({ message: 'two' }), 'one failure and then a success');
  works = false;
  await service.decide({ message: 'three' });
  await service.decide({ message: 'four' });
  assert.equal(service.isPaused(), true);
  const before = calls;
  assert.equal(await service.decide({ message: 'five' }), null);
  assert.equal(calls, before, 'no call while paused');
  clock += DECISION_PAUSE_MS + 1;
  works = true;
  assert.ok(await service.decide({ message: 'six' }));
  assert.equal(service.isPaused(), false);
});

test('the store finds the decisions by the exact text of the last message, for a while', () => {
  forgetDecisions();
  assert.equal(decisionsFor('hello'), null);
  rememberDecisions('  hello  ', { search: 0.9 }, 1000);
  assert.deepEqual(decisionsFor('hello', 2000), { search: 0.9 });
  assert.equal(decisionsFor('hello there', 2000), null);
  assert.equal(decisionsFor('hello', 1000 + 10 * 60 * 1000 + 1), null);
  rememberDecisions('hello', null);
  assert.equal(decisionsFor('hello'), null);
  forgetDecisions();
});

test('the request made when a message is sent offers only the command tools the model may use by itself, and nothing is asked without a key', async () => {
  const { createRequestDecisions } = await import('../src/app/runtime/decisions/decision-request.js');
  const seen = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    seen.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization });
    return { ok: true, json: async () => ({ answers: { search: { type: 'noul', noul: 0.9 }, file: { type: 'noul', noul: 0.1 }, chart: { type: 'noul', noul: 0.1 }, tool: { type: 'noul', noul: 0.8 } } }) };
  };
  try {
    const config = { cliEnabledIds: ['officecli', 'ffmpeg'], cliModelUseIds: ['ffmpeg'] };
    let key = 'sk-or-test';
    const request = createRequestDecisions({ getApiKeyForProvider: (provider) => (provider === 'openrouter' ? key : ''), getConfig: () => config, logger: { warn() {} } });
    const decisions = await request({ conversation: { messages: [] }, userMessage: 'convert this video', uploadedFiles: [] });
    assert.equal(decisions.search, 0.9);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].auth, 'Bearer sk-or-test');
    assert.ok(seen[0].body.questions.tool, 'the tool question is asked');
    const stateText = JSON.stringify(seen[0].body.state).toLowerCase();
    assert.ok(stateText.includes('ffmpeg'), 'the tool the model may use by itself is listed');
    assert.equal(stateText.includes('officecli'), false, 'a tool that only "@" can bring in is not put to the question');

    key = '';
    assert.equal(await request({ conversation: { messages: [] }, userMessage: 'hello', uploadedFiles: [] }), null, 'no key, no call');
    assert.equal(seen.length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('the address question is asked only when the message has an address, the two about earlier conversations only when the recall is on', () => {
  const names = (input) => Object.keys(buildDecisionRequest(input).questions);
  assert.deepEqual(names({ message: 'explain recursion' }), ['search', 'file', 'chart', 'svg']);
  assert.deepEqual(names({ message: 'summarise https://example.com/post for me' }), ['search', 'file', 'chart', 'svg', 'url']);
  assert.deepEqual(names({ message: 'give me the recipe again', historyRecall: true }), ['search', 'file', 'chart', 'svg', 'exact', 'verbatim']);
  const all = parseDecisionResponse({ answers: { url: { noul: 0.9 }, exact: { noul: 0.2 }, verbatim: { noul: 0.1 } } });
  assert.deepEqual(all, { search: null, file: null, chart: null, tool: null, url: 0.9, exact: 0.2, verbatim: 0.1, svg: null, app: null, browser: null, space: null });
});

test('the decision model chosen in the settings is the one asked, with the key of its provider; a choice that is not offered is the default one', async () => {
  const { DEFAULT_DECISION_MODEL, DECISION_MODEL_IDS, normalizeDecisionModel } = await import('../src/app/runtime/decisions/decision-models.js');
  const { DECISION_MODELS, decisionModelOf } = await import('../src/app/runtime/decisions/decision-model-list.js');
  assert.deepEqual(DECISION_MODEL_IDS, DECISION_MODELS.map((model) => model.id), 'the ids and the table are the same list');
  assert.deepEqual(DECISION_MODELS.map((model) => model.id), ['typesafe/jev-1.16', 'google/gemini-decision-2', 'gemini-decision-2']);
  // A choice saved with a model that was replaced goes to the new one, not back to the default.
  for (const [old, now] of [['typesafe/jev-1.14', 'typesafe/jev-1.16'], ['google/gemini-decision-1', 'google/gemini-decision-2'], ['gemini-decision-1', 'gemini-decision-2']]) assert.equal(normalizeDecisionModel(old), now, old);
  assert.equal(normalizeDecisionModel('gemini-decision-2'), 'gemini-decision-2');
  assert.equal(normalizeDecisionModel('google/gemini-decision-2'), 'google/gemini-decision-2');
  assert.equal(normalizeDecisionModel('something/else'), DEFAULT_DECISION_MODEL);
  assert.equal(normalizeDecisionModel(undefined), DEFAULT_DECISION_MODEL);
  assert.equal(decisionModelOf('google/gemini-decision-2').provider, 'openrouter');
  assert.equal(decisionModelOf('gemini-decision-2').provider, 'gemini');
  assert.equal(new Set(DECISION_MODELS.map((model) => model.id)).size, DECISION_MODELS.length, 'no two models share an id, so the id alone says the provider');

  const sent = [];
  const keysAsked = [];
  let chosen = 'google/gemini-decision-2';
  const service = createDecisionService({
    fetchImpl: async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ answers: { search: { noul: 0.9 }, file: { noul: 0.1 } } }) }; },
    getApiKey: (provider) => { keysAsked.push(provider); return 'sk-or-test'; },
    getModel: () => chosen
  });
  assert.equal((await service.decide({ message: 'What is the news today?' })).search, 0.9);
  assert.equal(sent[0].model, 'google/gemini-decision-2');
  chosen = 'typesafe/jev-1.16';
  await service.decide({ message: 'What is the news today?' });
  assert.equal(sent[1].model, 'typesafe/jev-1.16');
  chosen = 'nothing/offered';
  await service.decide({ message: 'What is the news today?' });
  assert.equal(sent[2].model, 'typesafe/jev-1.16', 'the default one');
  assert.deepEqual([...new Set(keysAsked)], ['openrouter']);
  const image = await service.decideImage({ message: 'two pictures of grass', limits: { maxImages: 4 } });
  assert.ok(image === null || typeof image === 'object');
  assert.equal(sent[3].model, 'typesafe/jev-1.16');
});

test('a Gemini decision model goes straight to Google: its own address, its own key header, `input` made of text objects instead of `state`', async () => {
  const sent = [];
  const keysAsked = [];
  const service = createDecisionService({
    fetchImpl: async (url, init) => { sent.push({ url, headers: init.headers, body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({ answers: { search: { noul: 0.97, confidence: 0.97, type: 'noul' }, file: { noul: 0.01 } } }) }; },
    getApiKey: (provider) => { keysAsked.push(provider); return `key-of-${provider}`; },
    getModel: () => 'gemini-decision-2'
  });
  const decisions = await service.decide({ message: 'What is the news today?', history: [{ role: 'user', parts: [{ text: 'hello' }] }] });
  assert.equal(decisions.search, 0.97);
  assert.equal(sent[0].url, 'https://generativelanguage.googleapis.com/v1beta/decisions');
  assert.deepEqual(sent[0].headers, { 'x-goog-api-key': 'key-of-gemini', 'Content-Type': 'application/json' });
  assert.equal(sent[0].body.model, 'gemini-decision-2');
  assert.equal(sent[0].body.state, undefined);
  assert.ok(sent[0].body.input.length >= 2 && sent[0].body.input.every((part) => part.type === 'text' && typeof part.text === 'string'));
  assert.match(sent[0].body.input[0].text, /^Latest message: What is the news today\?/);
  assert.equal(sent[0].body.questions.search.type, 'noul');
  assert.deepEqual(keysAsked, ['gemini']);
  await service.decideImage({ message: 'two pictures of grass', limits: { maxImages: 4 } });
  assert.equal(sent[1].url, sent[0].url);
  assert.ok(Array.isArray(sent[1].body.input) && sent[1].body.input.every((part) => part.type === 'text'));
});

test('an OpenRouter decision model still goes to OpenRouter with the bearer key and `state`', async () => {
  const sent = [];
  const service = createDecisionService({
    fetchImpl: async (url, init) => { sent.push({ url, headers: init.headers, body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({ answers: { search: { noul: 0.5 } } }) }; },
    getApiKey: () => 'sk-or-test',
    getModel: () => 'google/gemini-decision-2'
  });
  await service.decide({ message: 'news today' });
  assert.equal(sent[0].url, 'https://openrouter.ai/api/alpha/decisions');
  assert.equal(sent[0].headers.Authorization, 'Bearer sk-or-test');
  assert.ok(Array.isArray(sent[0].body.state));
  assert.equal(sent[0].body.input, undefined);
});

test('the question about a browser is put only where the browser agent could still be switched on, and its answer is read', () => {
  assert.equal('browser' in buildDecisionRequest({ message: 'go and see what the shop has' }).questions, false);
  const request = buildDecisionRequest({ message: 'go and see what the shop has', browserCandidate: true });
  assert.equal(request.questions.browser.type, 'noul');
  assert.match(request.questions.browser.instructions, /live website/);
  assert.match(request.questions.browser.instructions, /whole conversation/, 'the judge is told to read what came before the short message');
  assert.match(request.questions.browser.instructions, /X or Twitter/, 'a feed of a social network is a browser task');
  assert.equal(parseDecisionResponse({ answers: { browser: { noul: 0.82 } } }).browser, 0.82);
  assert.equal(verdictOf(parseDecisionResponse({ answers: { browser: { noul: 0.82 } } }), 'browser'), true);
});

test('whether an app may be wanted is asked only for a person who has chosen text first', () => {
  const asked = (appCandidate) => Object.keys(buildDecisionRequest({ message: 'help me split a bill', appCandidate }).questions).includes('app');
  assert.equal(asked(true), true);
  assert.equal(asked(false), false);
  assert.equal(parseDecisionResponse({ answers: { app: { noul: 0.8 } } }).app, 0.8);
});

test('whether a space is wanted is asked only where one can be made, with the names of the ones the chat has', () => {
  assert.equal(buildDecisionRequest({ message: '創一個空間讓我看雲端還剩多少' }).questions.space, undefined);
  const asked = buildDecisionRequest({ message: '改成深色', spaceCandidate: true, spaces: ['Go 額度'] });
  assert.equal(asked.questions.space.type, 'noul');
  assert.match(asked.state.join('\n'), /Spaces made in this conversation: "Go 額度"/);
  assert.equal(parseDecisionResponse({ answers: { space: { noul: 0.7 } } }).space, 0.7);
});
