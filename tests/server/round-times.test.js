import assert from 'node:assert/strict';
import test from 'node:test';

import { timedStream } from '../../server/round-times.js';

test('each turn says how long the tools before it, the first sign of the model and the whole answer took; what is passed on is as before', async () => {
  let clock = 1_000;
  const times = [];
  const seen = [];
  const inner = async (parts, onChunk, signal, retry, options) => {
    seen.push({ parts, retry, names: Object.keys(options) });
    clock += 700; options.onReasoning('hm', 'raw');
    clock += 300; onChunk('word');
    clock += 1_000;
    return 'whole';
  };
  const stream = timedStream(inner, { onTime: (time) => times.push(time), now: () => clock });
  const chunks = [];
  const thoughts = [];
  const options = { tools: [], onReasoning: (...args) => thoughts.push(args) };
  assert.equal(await stream(['q'], (chunk) => chunks.push(chunk), null, false, options), 'whole');
  clock += 4_500;
  await stream(['q'], (chunk) => chunks.push(chunk), null, false, options);
  assert.deepEqual(times, [{ gap: 0, first: 700, ms: 2_000 }, { gap: 4_500, first: 700, ms: 2_000 }]);
  assert.deepEqual(chunks, ['word', 'word']);
  assert.deepEqual(thoughts[0], ['hm', 'raw']);
  assert.deepEqual(seen[0], { parts: ['q'], retry: false, names: ['tools', 'onReasoning'] }, 'no callback is added that the caller did not give');
});

test('a turn that failed, or gave nothing before it ended, is timed too', async () => {
  let clock = 0;
  const times = [];
  const stream = timedStream(async () => { clock += 50; throw new Error('no'); }, { onTime: (time) => times.push(time), now: () => clock });
  await assert.rejects(stream(['q'], () => {}, null, false, undefined), /no/);
  assert.deepEqual(times, [{ gap: 0, ms: 50 }]);
});
