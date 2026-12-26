import assert from 'node:assert/strict';
import test from 'node:test';

import { firstModelWithKey, isTextModel, startingModel, takeFirstModel } from '../src/app/runtime/shell/first-model.js';
import { MODELS } from '../src/app/runtime/shell/model-registry.js';

// The model somebody starts with who has never chosen one (src/app/runtime/shell/first-model.js; Allen, 2026-12-26): the first their keys can use. Nobody who has chosen, or has talked, is moved.

const keys = (...providers) => (provider) => providers.includes(provider);
const USUAL = MODELS[0];
const talked = { id: 'c1', model: USUAL.id, messages: [{ role: 'user', parts: [{ text: 'hi' }] }] };
const empty = (extra = {}) => ({ id: 'new', model: USUAL.id, provider: USUAL.provider, messages: [], isTemporary: true, ...extra });

test('a new person starts with the first model their key can use, and with the usual one when its key is there', () => {
  const start = (...providers) => startingModel({ config: {}, hasKey: keys(...providers) });
  assert.equal(start('openrouter').provider, 'openrouter');
  assert.equal(start('openrouter'), MODELS.find((model) => model.provider === 'openrouter' && isTextModel(model)), 'the first of the list');
  assert.equal(start('nvidia').provider, 'nvidia');
  assert.equal(start('openrouter', USUAL.provider), USUAL);
  assert.equal(start(), USUAL, 'without any key it stays, and the box asks for one');
  assert.equal(startingModel({ config: {}, hasKey: null }), USUAL, 'while the keys may still arrive nothing is decided');
});

test('whoever has chosen a model, or has a conversation, is left as they are', () => {
  const hasKey = keys('openrouter');
  const nvidia = MODELS.find((model) => model.provider === 'nvidia');
  assert.equal(startingModel({ config: { lastUsedModel: nvidia.id }, hasKey }), nvidia);
  assert.equal(startingModel({ config: { defaultModel: nvidia.id }, hasKey }), nvidia);
  assert.equal(startingModel({ config: {}, followed: nvidia.id, hasKey }), nvidia);
  assert.equal(startingModel({ config: { lastUsedModel: USUAL.id, recentModelIds: [USUAL.id] }, hasKey }), USUAL, 'the first of the list can be chosen too');
  assert.equal(startingModel({ config: {}, conversations: [talked], hasKey }), USUAL);
  // The page fills the empty choice with the first of the list, an empty chat says nothing, and a shared conversation being read is somebody else's.
  assert.notEqual(startingModel({ config: { lastUsedModel: USUAL.id, defaultModel: USUAL.id }, conversations: [empty(), { ...talked, sharedView: { code: 'x' } }], hasKey }), USUAL);
});

test('a model that draws, or whose terms have to be accepted first, is not given by itself', () => {
  const list = [
    { id: 'draws', provider: 'a', category: 'image_generation' }, { id: 'draws-too', provider: 'a', outputModality: 'image' }, { id: 'hidden', provider: 'a', hiddenModel: true },
    { id: 'terms', provider: 'a', requiresStealthTermsAcknowledgement: true }, { id: 'other', provider: 'b' }, { id: 'writes', provider: 'a' }
  ];
  assert.equal(firstModelWithKey(keys('a'), list).id, 'writes');
  assert.equal(firstModelWithKey(keys('c'), list), null);
});

test('when the first key comes, the empty chat that is open goes to a model it can use; a chat with something in it, or on another model, does not', () => {
  const hasKey = keys('openrouter');
  const take = (conversation, extra = {}) => takeFirstModel(conversation, { config: {}, conversations: [conversation], hasKey, ...extra });
  const chat = empty({ reasoningEffort: 'high' });
  assert.equal(take(chat), true);
  assert.deepEqual([chat.provider, chat.model], ['openrouter', firstModelWithKey(hasKey).id]);
  assert.equal(take(chat), false, 'once');
  const shared = { ...talked, sharedView: { code: 'x' } };
  assert.equal(take(shared), true, 'a shared conversation is gone on with by the reader');
  const nvidia = MODELS.find((model) => model.provider === 'nvidia');
  for (const [other, extra] of [[{ ...talked }], [empty({ archived: true })], [empty({ council: { enabled: true } })], [empty({ model: nvidia.id, provider: 'nvidia' })], [empty(), { hasKey: null }], [empty(), { config: { recentModelIds: [USUAL.id] } }], [null]]) {
    const before = other?.model;
    assert.equal(take(other, extra), false, JSON.stringify(other));
    assert.equal(other?.model, before);
  }
});
