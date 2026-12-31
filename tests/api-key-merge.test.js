import assert from 'node:assert/strict';
import test from 'node:test';

import { createSensitiveConfigStore } from '../src/app/runtime/security/sensitive-config-store.js';
import { holdsKeys, keysWereCleared, mergeKeyConfigs } from '../src/app/sync/api-key-merge.js';

test('keys saved before there were moments: one is better than none, and of two the side the caller prefers', () => {
  const merged = (prefer) => mergeKeyConfigs({ apiKeys: { gemini: 'a', nvidia: '' } }, { gemini: 'b', openrouter: 'c', nvidia: 'n' }, { prefer }).value.apiKeys;
  assert.deepEqual(merged('remote'), { gemini: 'b', nvidia: 'n', openrouter: 'c' });
  assert.deepEqual(merged('local'), { gemini: 'a', nvidia: 'n', openrouter: 'c' });
});

test('the later change wins, a deletion too, and both sides know whether they lack something', () => {
  const both = mergeKeyConfigs({ apiKeys: { gemini: '' }, keyStamps: { gemini: 5 } }, { apiKeys: { gemini: 'x' }, keyStamps: { gemini: 4 } });
  assert.deepEqual(both, { value: { apiKeys: { gemini: '' }, keyStamps: { gemini: 5 } }, changesLocal: false, changesRemote: true });
  const same = { apiKeys: { gemini: 'x', nvidia: '' }, keyStamps: { gemini: 4 } };
  assert.deepEqual([mergeKeyConfigs(same, same).changesLocal, mergeKeyConfigs(same, same).changesRemote], [false, false]);
  assert.deepEqual(mergeKeyConfigs(null, same).value.apiKeys, same.apiKeys);
  assert.deepEqual([holdsKeys(null), holdsKeys({ apiKeys: { gemini: '' } }), holdsKeys(same), keysWereCleared({ apiKeys: { gemini: '' } }), keysWereCleared({ apiKeys: { gemini: '' }, keyStamps: { gemini: 1 } }), keysWereCleared(same)], [false, false, true, false, true, false]);
});

test('the store notes when a key is changed or deleted on this device, not when it is read or comes from the cloud', () => {
  let clock = 1000;
  const store = createSensitiveConfigStore({ now: () => clock });
  store.replaceApiKeys({ gemini: 'g' }, { gemini: 900 });
  store.setApiKey('gemini', 'g');
  assert.deepEqual(store.getKeyStamps(), { gemini: 900 }, 'the same key again is no change');
  store.setApiKey('openrouter', 'o');
  store.adoptApiKeys({ apiKeys: { gemini: 'g2' }, keyStamps: { gemini: 950 } });
  assert.deepEqual([store.getApiKey('gemini'), store.getKeyStamps()], ['g2', { gemini: 950, openrouter: 1000 }]);
  clock = 500;
  store.clearApiKeys();
  assert.deepEqual([store.getApiKeys().gemini, store.getKeyStamps()], ['', { gemini: 951, openrouter: 1001 }], 'a clock that is behind still makes a later change');
  store.adoptApiKeys({ tavily: 't' });
  assert.equal(store.getApiKey('tavily'), 't', 'keys in the old form');
});

test('keys that arrive from the cloud do not put an older key over one that was changed here since', () => {
  const store = createSensitiveConfigStore();
  store.adoptApiKeys({ apiKeys: { openrouter: 'typed just now' }, keyStamps: { openrouter: 20 } });
  store.adoptApiKeys({ apiKeys: { openrouter: 'from before', gemini: 'theirs' }, keyStamps: { openrouter: 10, gemini: 15 } });
  assert.equal(store.getApiKeys().openrouter, 'typed just now');
  assert.equal(store.getApiKeys().gemini, 'theirs');
  assert.deepEqual(store.getKeyStamps(), { openrouter: 20, gemini: 15 });
});
