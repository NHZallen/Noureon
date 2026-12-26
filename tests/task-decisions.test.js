import assert from 'node:assert/strict';
import test from 'node:test';

import { DECISION_PROVIDERS } from '../src/app/runtime/decisions/decision-model-list.js';
import { buildTaskDecisionRequest, parseTaskDecisionResponse } from '../src/app/runtime/decisions/task-decisions.js';
import { collectTaskRequest, taskSearches } from '../src/app/runtime/schedule/schedule-request.js';
import { SERVICES, provideService } from '../src/app/runtime/services.js';

// What the decision model is asked about a task made on the page (src/app/runtime/decisions/task-decisions.js), and what is done with its answer (Allen, 2026-12-26: 「那乾脆用判斷模型判斷」).

test('one question with the words of the task, as OpenRouter and as Google take it', () => {
  const request = buildTaskDecisionRequest({ prompt: '整理美股\n收盤重點', model: 'm' });
  assert.equal(request.model, 'm');
  assert.deepEqual(Object.keys(request.questions), ['search']);
  assert.equal(request.questions.search.type, 'noul');
  assert.match(request.state[0], /The task: 整理美股 收盤重點$/);
  assert.deepEqual(DECISION_PROVIDERS.gemini.body(request).input, [{ type: 'text', text: request.state[0] }]);
  assert.deepEqual(Object.keys(buildTaskDecisionRequest({ prompt: 'x', question: 'own' }).questions), ['own']);
  assert.ok(buildTaskDecisionRequest({ prompt: 'x'.repeat(20_000) }).state[0].length < 1700);
  assert.equal(buildTaskDecisionRequest({ prompt: '  ' }), null);
  assert.equal(buildTaskDecisionRequest({ prompt: 'x', question: 'other' }), null);
});

test('its answer is a probability; anything else is none', () => {
  assert.deepEqual(parseTaskDecisionResponse({ answers: { search: { noul: 0.9 } } }), { search: 0.9 });
  assert.deepEqual(parseTaskDecisionResponse({ answers: { own: { noul: 0 } } }), { own: 0 });
  for (const body of [null, {}, { answers: {} }, { answers: { search: { noul: 'yes' } } }, { answers: { search: { noul: 7 } } }]) assert.equal(parseTaskDecisionResponse(body), null);
});

test('its answer goes before the word lists, which decide when there is none', () => {
  const other = { provider: 'openrouter' };
  const gemini = { provider: 'gemini' };
  // (Ways of saying it that the word lists miss, and one they take wrongly.)
  assert.equal(taskSearches({ prompt: '整理美股收盤重點', modelInfo: other }), false);
  assert.equal(taskSearches({ prompt: '整理美股收盤重點', modelInfo: other, judged: { search: 0.95 } }), true);
  assert.equal(taskSearches({ prompt: '整理今天的新聞', modelInfo: other, judged: { search: 0.1 } }), false);
  assert.equal(taskSearches({ prompt: '整理今天的新聞', modelInfo: other, judged: null }), true);
  assert.equal(taskSearches({ prompt: '列出我今天要開的會', modelInfo: gemini }), true);
  assert.equal(taskSearches({ prompt: '列出我今天要開的會', modelInfo: gemini, judged: { own: 0.9 } }), false, 'the tools are kept');
  assert.equal(taskSearches({ prompt: 'news about Gmail', modelInfo: gemini, judged: { own: 0.05 } }), true);
  assert.equal(taskSearches({ prompt: 'x', modelInfo: other, byTool: true, judged: { search: 0 } }), true, 'a model with the search as a tool decides itself');
});

test('it is asked with the key of the person, and not at all when the model has the search as a tool or there is no key', async () => {
  const calls = [];
  const before = globalThis.fetch;
  globalThis.fetch = async (url, options) => { calls.push({ url: String(url), body: JSON.parse(options.body), key: options.headers.Authorization }); return { ok: true, json: async () => ({ answers: { search: { noul: 0.9 } } }) }; };
  const make = async ({ providers, canUse = false }) => {
    calls.length = 0;
    provideService(SERVICES.replyParts, { getConfig: () => ({}), getApiKeyForProvider: (provider) => (providers.includes(provider) ? `key-of-${provider}` : ''), webResearch: { canUse: () => canUse }, serverReply: { hasAccount: () => true } });
    // (What a reply is prepared with is not here: only what is asked before it is looked at.)
    await collectTaskRequest({ prompt: '整理美股收盤重點' }).catch(() => {});
    return calls.length;
  };
  try {
    assert.equal(await make({ providers: ['openrouter'] }), 1);
    assert.equal(calls[0].url, DECISION_PROVIDERS.openrouter.url);
    assert.equal(calls[0].key, 'Bearer key-of-openrouter');
    assert.deepEqual(Object.keys(calls[0].body.questions), ['search']);
    assert.equal(await make({ providers: ['openrouter'], canUse: true }), 0);
    assert.equal(await make({ providers: ['nvidia'] }), 0);
    assert.equal(await make({ providers: ['openrouter', 'gemini'] }), 1);
    assert.deepEqual(Object.keys(calls[0].body.questions), ['own'], 'the first model is of Gemini here');
  } finally {
    globalThis.fetch = before;
    provideService(SERVICES.replyParts, null);
  }
});
