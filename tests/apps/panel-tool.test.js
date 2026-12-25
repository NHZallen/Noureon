import assert from 'node:assert/strict';
import test from 'node:test';

import { combineLoaders } from '../../src/data/combine-loaders.js';
import { loaderInstruction } from '../../src/data/skill-tool.js';
import { loaderStepEvent } from '../../src/app/runtime/sandbox/sandbox-texts.js';
import { runSkillsReply } from '../../src/app/runtime/reply/skills-reply.js';
import { getVisualReplyGuidance } from '../../src/shared/apps/app-guidance.js';
import { PANEL_GUIDE_TOOL, createPanelLoader } from '../../src/shared/apps/panel-tool.js';
import { executeReply } from '../../server/executor.js';
import { PROTOCOL_VERSION } from '../../server/protocol.js';
import { validateRunSpec } from '../../server/run-spec.js';

test('a model with tools is told of the panels in a few lines, and is given the guide once, when it asks', async () => {
  const today = new Date('2026-12-25T00:00:00Z');
  const loader = createPanelLoader({ mode: 'default', pictures: true, today });
  const guide = getVisualReplyGuidance({ mode: 'default', pictures: true, today });
  assert.ok(loader.instruction.length < 1500 && guide.length > 8000, 'the few lines are a small part of the guide');
  assert.match(loader.instruction, /`panel_guide`/);
  assert.doesNotMatch(loader.instruction, /useState|<Card>/, 'how a panel is written is not in them');
  assert.deepEqual(loader.tools, [PANEL_GUIDE_TOOL]);
  assert.equal(await loader.run({ name: 'panel_guide', args: {} }), guide);
  assert.deepEqual(loader.tools, [], 'the tool is gone once the guide is there');
  assert.ok((await loader.run({ name: 'panel_guide', args: {} })).length < 100);
  assert.equal(loader.handles('panel_guide'), true);
  assert.equal(loader.handles('load_skill'), false);
  // Some services refuse a tool that takes nothing at all.
  assert.ok(Object.keys(PANEL_GUIDE_TOOL.parameters.properties).length > 0);
  assert.equal(PANEL_GUIDE_TOOL.parameters.required, undefined);
});

test('the setting and the search key change what it is told', () => {
  const plain = createPanelLoader({ mode: 'concise', pictures: false }).instruction;
  assert.match(plain, /The person has chosen plain, direct answers/);
  assert.match(plain, /The person has chosen short answers/);
  assert.doesNotMatch(plain, /photos/);
  assert.match(createPanelLoader({ mode: 'default', pictures: true }).instruction, /photos from the web/);
  assert.doesNotMatch(createPanelLoader({}).instruction, /plain, direct answers/);
});

test('beside other loaders it keeps its own words, and its call is no row in the step list', () => {
  const loader = combineLoaders(createPanelLoader({}), { list: [], instruction: 'Others.', tools: [], used: 0, handles: () => false, noteFor: () => null, run: async () => '' });
  assert.match(loaderInstruction(loader), /# Interactive panels[\s\S]*Others\./);
  assert.equal(loaderStepEvent(loader, { name: 'panel_guide', args: {} }, 'zh-TW'), null);
});

test('a reply: the guide comes as the answer of the call, and what is written after it is the answer', async () => {
  const seen = [];
  const events = [];
  const streamApiCall = async (_parts, onChunk, _signal, _forced, options) => {
    seen.push({ tools: options.tools.map((tool) => tool.name), turns: options.toolTurns.length });
    if (seen.length === 1) { options.onResponseComplete({ toolCalls: [{ id: 'c1', name: 'panel_guide', args: { idea: 'a quiz' } }] }); return; }
    assert.match(options.toolTurns[0].results[0].content, /# Small apps in your answer/);
    onChunk('Here it is.');
    options.onResponseComplete({ toolCalls: [] });
  };
  const result = await runSkillsReply({ streamApiCall, requestParts: [{ text: 'quiz me' }], loader: createPanelLoader({}), onEvent: (event) => events.push(event) });
  assert.equal(result.text, 'Here it is.');
  assert.deepEqual(seen, [{ tools: ['panel_guide'], turns: 0 }, { tools: [], turns: 1 }]);
  assert.deepEqual(events, []);
});

const spec = (tools = {}) => ({
  protocol: PROTOCOL_VERSION,
  clientVersion: '20.4.1',
  conversationId: '123e4567-e89b-12d3-a456-426614174000',
  assistantMessageId: '223e4567-e89b-12d3-a456-426614174001',
  sequence: 4,
  model: { provider: 'openrouter', id: 'test/model', info: { name: 'Test', provider: 'openrouter', id: 'openrouter-test', apiId: 'test/model' } },
  request: { history: [], currentMessage: { parts: [{ text: 'quiz me on the planets' }] }, systemInstruction: 'Be brief.', language: 'en' },
  tools: { webSearch: 'off', searchProvider: 'tavily', advanced: false, ...tools },
  secrets: { providerKey: 'sk-provider-secret-value' }
});

test('the request says that panels may be offered, with the setting and whether there are photos, and nothing else', () => {
  assert.deepEqual(validateRunSpec(spec({ panels: { mode: 'concise', pictures: true, note: 'x' } })).spec.tools.panels, { mode: 'concise', pictures: true });
  assert.deepEqual(validateRunSpec(spec({ panels: { mode: 'default' } })).spec.tools.panels, { mode: 'default', pictures: false });
  assert.equal('panels' in validateRunSpec(spec()).spec.tools, false);
  for (const bad of [true, 'default', {}, { mode: 'loud' }, { mode: 'default', pictures: 'yes' }, null]) {
    assert.equal(validateRunSpec(spec({ panels: bad })).ok, false, JSON.stringify(bad));
  }
});

test('a reply on the server: the model asks for the guide and gets it; one that was offered nothing gets no tool', async () => {
  const frames = (...objects) => new Response(`${objects.map((object) => `data: ${JSON.stringify(object)}\n\n`).join('')}data: [DONE]\n\n`, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  const run = async (tools) => {
    const requests = [];
    const result = await executeReply({
      spec: validateRunSpec(spec(tools)).spec,
      secrets: { providerKey: 'sk-provider-secret-value' },
      fetchImpl: async (url, options) => {
        requests.push(JSON.parse(options.body));
        if (tools.panels && requests.length === 1) return frames({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'panel_guide', arguments: '{}' } }] }, finish_reason: 'tool_calls' }] });
        return frames({ choices: [{ delta: { content: 'Here it is.' } }] });
      }
    });
    return { result, requests };
  };
  const { result, requests } = await run({ panels: { mode: 'default', pictures: true } });
  assert.deepEqual([result.status, result.parts.at(-1).text], ['done', 'Here it is.']);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0].tools.map((tool) => tool.function.name), ['panel_guide']);
  assert.match(JSON.stringify(requests[0].messages), /# Interactive panels/);
  assert.doesNotMatch(JSON.stringify(requests[0].messages), /# Small apps in your answer/, 'the guide is not sent before it is asked for');
  assert.match(JSON.stringify(requests[1].messages), /# Small apps in your answer/);
  const without = await run({});
  assert.equal(without.requests[0].tools, undefined);
  assert.doesNotMatch(JSON.stringify(without.requests[0].messages), /panel_guide/);
});
