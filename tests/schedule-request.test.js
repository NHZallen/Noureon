import assert from 'node:assert/strict';
import test from 'node:test';

import { collectTaskRequest, modelForTask, taskSearches } from '../src/app/runtime/schedule/schedule-request.js';
import { SERVICES, provideService } from '../src/app/runtime/services.js';
import { SCHEDULE_IDEAS } from '../src/app/ui/schedule/schedule-ideas.js';

// The request a task made on the page runs with (src/app/runtime/schedule/schedule-request.js): which model, whether it has the web at hand, and what is said when there is no account or no key.

const gemini = { provider: 'gemini' };

test('with Gemini a task about the mail or the calendar keeps the tools, the others have its search', () => {
  for (const [language, ideas] of Object.entries(SCHEDULE_IDEAS)) {
    assert.equal(taskSearches({ prompt: ideas.newsPrompt, modelInfo: gemini }), true, `${language} news`);
    assert.equal(taskSearches({ prompt: ideas.mailPrompt, modelInfo: gemini }), false, `${language} mail`);
    assert.equal(taskSearches({ prompt: ideas.weekPrompt, modelInfo: gemini }), false, `${language} calendar`);
  }
  assert.equal(taskSearches({ prompt: '看行事曆今天有什麼會議', modelInfo: gemini }), false);
  assert.equal(taskSearches({ prompt: '查台股收盤價', modelInfo: gemini }), true);
});

test('a model that is given the search as a tool always has it; for the others the words decide', () => {
  assert.equal(taskSearches({ prompt: '看我的信箱', modelInfo: { provider: 'openrouter' }, byTool: true }), true);
  assert.equal(taskSearches({ prompt: '整理今天的新聞', modelInfo: { provider: 'nvidia' } }), true);
  assert.equal(taskSearches({ prompt: '提醒我吃藥', modelInfo: { provider: 'nvidia' } }), false);
});

test('the model is the one asked for, the one of the chat, the one of the settings, or the first with a key; never one that draws', () => {
  const all = () => true;
  const first = modelForTask({ config: {}, hasKey: all });
  assert.ok(first && first.category !== 'image_generation');
  const other = modelForTask({ config: {}, hasKey: (provider) => provider !== first.provider });
  assert.notEqual(other.provider, first.provider);
  assert.equal(modelForTask({ wanted: other.id, active: first.id, config: {}, hasKey: all }).id, other.id);
  assert.equal(modelForTask({ wanted: 'gone', active: other.id, config: { defaultModel: first.id }, hasKey: all }).id, other.id);
  assert.equal(modelForTask({ config: { defaultModel: other.id }, hasKey: all }).id, other.id);
  assert.equal(modelForTask({ wanted: other.id, config: {}, hasKey: () => false }), null);
});

test('without an account or without a key it says which of the two is missing', async () => {
  provideService(SERVICES.replyParts, null);
  assert.deepEqual(await collectTaskRequest({ prompt: 'x' }), { ok: false, reason: 'unavailable' });
  const parts = (serverReply, key = '') => ({ getConfig: () => ({}), getApiKeyForProvider: () => key, webResearch: null, serverReply });
  provideService(SERVICES.replyParts, parts({ hasAccount: () => false, untilSynced: async () => false }));
  assert.equal((await collectTaskRequest({ prompt: 'x' })).reason, 'unavailable');
  // (The sync that is still starting is waited for.)
  provideService(SERVICES.replyParts, parts({ hasAccount: () => false, untilSynced: async () => true }));
  assert.equal((await collectTaskRequest({ prompt: 'x' })).reason, 'no-key');
  provideService(SERVICES.localKeys, { isLocked: () => true });
  assert.equal((await collectTaskRequest({ prompt: 'x' })).reason, 'locked');
  provideService(SERVICES.localKeys, null);
  provideService(SERVICES.replyParts, null);
});
