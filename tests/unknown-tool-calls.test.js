// A model that asks for a tool that does not exist (a letter missing in its name, a tool of another app): in every loop of a reply it is told so and goes on; the reply is neither lost nor empty.
import assert from 'node:assert/strict';
import test from 'node:test';

import { MAX_UNKNOWN_ROUNDS, createRoundCalls } from '../src/data/tool-result.js';
import { runWebResearchReply } from '../src/app/runtime/features/web-research-reply.js';
import { runSkillsReply } from '../src/app/runtime/reply/skills-reply.js';
import { runSandboxReply } from '../src/app/runtime/sandbox/sandbox-reply.js';

const call = (id, name, args = {}) => ({ id, name, args, arguments: JSON.stringify(args) });
/** A model that answers each request with the next of `rounds` ({ text, calls }), the last one again when they are used up. */
const modelOf = (rounds) => {
  const asked = [];
  const streamApiCall = async (parts, emit, signal, flag, options) => {
    const round = rounds[Math.min(asked.length, rounds.length - 1)];
    asked.push({ tools: options.tools.map((tool) => tool.name), turns: structuredClone(options.toolTurns) });
    // A model with no tools offered writes its answer.
    const calls = options.tools.length ? round.calls || [] : [];
    const text = calls.length ? round.text || '' : round.text || 'the answer';
    if (text) emit(text);
    options.onResponseComplete({ text, toolCalls: calls });
  };
  return { asked, streamApiCall };
};
const search = { searchWeb: async () => ({ results: [{ title: 'A', url: 'https://a.example/', content: 'x' }] }), openPage: async () => ({ pages: [], failed: [] }) };
const loader = { tools: [{ name: 'load_skill', description: '', parameters: {} }], handles: (name) => name === 'load_skill', run: async () => 'the skill', used: 0, skills: [], entries: [] };

const loops = {
  'the reply that searches': (streamApiCall) => runWebResearchReply({ streamApiCall, requestParts: [], ...search }),
  'the reply that loads skills': (streamApiCall) => runSkillsReply({ streamApiCall, requestParts: [], loader }),
  'the reply that runs Python': (streamApiCall) => runSandboxReply({ streamApiCall, requestParts: [], provider: 'openrouter', model: 'M', createSandbox: () => { throw new Error('not needed'); }, research: search })
};

for (const [name, run] of Object.entries(loops)) {
  test(`${name}: a call to a tool that does not exist is answered, and the model goes on to its answer`, async () => {
    const { asked, streamApiCall } = modelOf([{ calls: [call('1', 'web_serch', { query: 'x' })] }, { text: 'Done.' }]);
    const result = await run(streamApiCall);
    assert.equal(asked.length, 2);
    const [answered] = asked[1].turns[0].results;
    assert.equal(answered.id, '1');
    assert.match(answered.content, /no tool named "web_serch"/);
    assert.match(answered.content, new RegExp(asked[0].tools[0]));
    assert.equal(result.text, 'Done.');
  });

  test(`${name}: a model that never asks for a real tool is given none after ${MAX_UNKNOWN_ROUNDS} rounds, and writes its answer`, async () => {
    const { asked, streamApiCall } = modelOf([{ calls: [call('1', 'nothing')] }]);
    const result = await run(streamApiCall);
    assert.equal(asked.length, MAX_UNKNOWN_ROUNDS + 1);
    assert.deepEqual(asked.at(-1).tools, []);
    assert.equal(result.text, 'the answer');
  });
}

test('every call of a round is answered when only some are real, in their order (the service refuses a round with one left out)', async () => {
  const { asked, streamApiCall } = modelOf([{ calls: [call('1', 'search', {}), call('2', 'web_search', { query: 'x' })] }, { text: 'Done.' }]);
  await loops['the reply that searches'](streamApiCall);
  assert.deepEqual(asked[1].turns[0].results.map((result) => result.id), ['1', '2']);
  assert.match(asked[1].turns[0].results[1].content, /a\.example/);
});

test('words with nothing but an unknown call are the answer: it is not written a second time', () => {
  const calls = createRoundCalls();
  assert.deepEqual(calls.take([call('1', 'nothing')], { knows: () => false, wrote: true }), []);
  assert.deepEqual(calls.take(undefined, { knows: () => true }), []);
  assert.equal(calls.take([call('1', 'real')], { knows: () => true, wrote: true }).length, 1);
});
