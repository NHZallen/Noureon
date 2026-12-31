import assert from 'node:assert/strict';
import test from 'node:test';

import { browserModelOf, browserReadiness } from '../src/app/runtime/browser-agent/browser-model.js';
import { isBrowserOn, setBrowserOn } from '../src/app/runtime/server-reply/browser-switch.js';

const storageWindow = (initial = null) => {
  const data = new Map(initial === null ? [] : [['noureon.browserAgentConversations', initial]]);
  return { localStorage: { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }, data };
};

test('the switch is kept for each conversation and can be turned off again', () => {
  const win = storageWindow();
  assert.equal(setBrowserOn('c1', true, win), true);
  assert.equal(setBrowserOn('c2', true, win), true);
  assert.equal(isBrowserOn('c1', win), true);
  assert.equal(setBrowserOn('c1', false, win), false);
  assert.equal(isBrowserOn('c1', win), false);
  assert.equal(isBrowserOn('c2', win), true);
  assert.equal(isBrowserOn('c3', win), false, 'off by default, one conversation does not switch on another');
  assert.equal(setBrowserOn('', true, win), false, 'no conversation, nothing kept');
});

test('what is kept stays small, and nonsense or storage that fails is "off"', () => {
  const win = storageWindow();
  for (let i = 0; i < 250; i += 1) setBrowserOn(`c${i}`, true, win);
  assert.equal(JSON.parse(win.data.get('noureon.browserAgentConversations')).length, 200);
  assert.equal(isBrowserOn('c0', win), false, 'the oldest go first');
  assert.equal(isBrowserOn('c249', win), true);
  assert.equal(isBrowserOn('c1', storageWindow('not json')), false);
  assert.equal(isBrowserOn('c1', storageWindow('{"a":1}')), false);
  const broken = { localStorage: { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } } };
  assert.equal(isBrowserOn('c1', broken), false);
  assert.equal(setBrowserOn('c1', true, broken), false);
});

// ---- The model the person chose for the browser (NOU-291) ----
const KIMI = 'nvidia/moonshotai/kimi-k3.1-pro';
test('the chosen model works the browser when its key is there and it can see and use tools; else the model of the chat does', () => {
  const chat = { id: 'gemini-4-neon', provider: 'gemini' };
  const pick = (browserModel, keys = { nvidia: 'k' }) => browserModelOf({ config: { browserModel }, chat, getApiKey: (provider) => keys[provider] || '' })?.id || null;
  assert.equal(pick(KIMI), KIMI);
  assert.equal(pick(''), null, 'nothing chosen');
  assert.equal(pick(KIMI, {}), null, 'no key');
  assert.equal(pick('gone/model'), null, 'a model that is not there any more');
  assert.equal(pick('gemini-4-neon', { gemini: 'k' }), null, 'the one of the chat');
  assert.equal(pick('opencode-go/deepseek-v4-pro', { 'opencode-go': 'k' }), null, 'one that sees no pictures');
  assert.equal(browserModelOf({ config: null, chat, getApiKey: () => 'k' }), null);
});

test('whether a conversation can have the browser: the model of the chat uses tools, and it or the chosen one sees pictures; else why not', () => {
  const sees = { id: 'gemini-4-neon', provider: 'gemini' };
  const words = { id: 'opencode-go/deepseek-v4-pro', provider: 'opencode-go' };
  const ask = (chat, browserModel, keys = { nvidia: 'k' }) => { const { ok, worker, why } = browserReadiness({ config: { browserModel }, chat, getApiKey: (provider) => keys[provider] || '' }); return [ok, worker?.id || null, why]; };
  assert.deepEqual(ask(sees, ''), [true, null, '']);
  assert.deepEqual(ask(sees, KIMI), [true, KIMI, '']);
  assert.deepEqual(ask(sees, KIMI, {}), [true, null, ''], 'the chosen one has no key: the one of the chat works it');
  assert.deepEqual(ask(words, KIMI), [true, KIMI, ''], 'the one of the chat only gives the work');
  assert.deepEqual(ask(words, ''), [false, null, 'sight'], 'the same as the chat, which sees nothing');
  assert.deepEqual(ask(words, words.id), [false, null, 'sight']);
  assert.deepEqual(ask(words, KIMI, {}), [false, null, 'key'], 'nobody can stand in');
  assert.deepEqual(ask({ id: 'some/text-only-model', provider: 'openrouter' }, KIMI), [false, null, 'tools']);
  assert.deepEqual(ask(null, KIMI), [false, null, 'tools']);
});
