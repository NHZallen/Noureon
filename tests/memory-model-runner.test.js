import assert from 'node:assert/strict';
import test from 'node:test';

import { MODEL_REASONING_CONFIGS } from '../src/app/runtime/shell/model-registry.js';
import { createMemoryModelRunner } from '../src/app/runtime/shell/memory-model-runner.js';

test('a request of the memory is quick, with room for a model that cannot stop thinking; the tidying of the notes may think', async () => {
  const asked = [];
  const run = createMemoryModelRunner({ models: [{ id: 'm', name: 'M' }], streamApiCall: async (_parts, onChunk, _signal, _search, options) => { asked.push(options); onChunk('{}'); } });
  await run({ modelId: 'm', prompt: 'x' });
  await run({ modelId: 'm', prompt: 'x', think: true });
  assert.deepEqual(asked.map((options) => options.leastReasoning), [true, false]);
  assert.ok(asked.every((options) => options.genConfig.maxTokens >= 4000 && options.conversation.genConfig === options.genConfig));
});

test('the depths of every model go from the least to the most: the first is the one the small requests take', () => {
  const order = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
  for (const [id, { options }] of Object.entries(MODEL_REASONING_CONFIGS)) {
    const places = options.map((option) => order.indexOf(option));
    assert.ok(places.every((place, i) => place >= 0 && (!i || place > places[i - 1])), `${id}: ${options}`);
  }
});
