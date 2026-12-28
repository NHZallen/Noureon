import assert from 'node:assert/strict';
import test from 'node:test';

import { PROTOCOL_VERSION } from '../../server/protocol.js';
import { executeReply } from '../../server/executor.js';
import { validateRunSpec } from '../../server/run-spec.js';
import { createMemoryRecords } from '../../server/memory-records.js';
import { liftSandboxRunBlock } from '../../src/shared/run-record/sandbox-run-block.js';
import { createNote } from '../../src/app/runtime/memory-notes/notes.js';
import { createFakeTable } from '../helpers/fake-memory-supabase.js';

const USER = '22222222-2222-4222-8222-222222222222';
const ID_A = '123e4567-e89b-12d3-a456-426614174000';
const ID_B = '223e4567-e89b-12d3-a456-426614174001';
const sse = (...objects) => `${objects.map((object) => `data: ${JSON.stringify(object)}\n\n`).join('')}data: [DONE]\n\n`;
const content = (text) => ({ choices: [{ delta: { content: text } }] });
const toolCall = (id, name, args) => ({ choices: [{ delta: { tool_calls: [{ index: 0, id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: 'tool_calls' }] });

const spec = (tools = {}) => ({
  protocol: PROTOCOL_VERSION,
  clientVersion: '20.8.0',
  conversationId: ID_A,
  assistantMessageId: ID_B,
  sequence: 2,
  model: { provider: 'openrouter', id: 'test/model', info: { name: 'Test', provider: 'openrouter', id: 'openrouter-test', apiId: 'test/model' } },
  request: { history: [], currentMessage: { parts: [{ text: 'What do you know about me?' }] }, systemInstruction: 'Be brief.', language: 'en' },
  tools: { webSearch: 'off', advanced: false, memory: { canWrite: false, messages: [{ id: 'm1', text: 'What do you know about me?', at: '2026-12-28T09:00:00.000Z' }] }, ...tools },
  secrets: { providerKey: 'sk-provider-secret-value' }
});

const reply = async (tools) => {
  const live = [];
  const asked = [];
  let round = 0;
  const checked = validateRunSpec(spec(tools));
  const table = createFakeTable();
  table.write({ user_id: USER, record_key: 'note:n1', payload: createNote({ id: 'n1', text: 'The user prefers jasmine tea', keywords: ['tea'], kind: 'preference' }) });
  assert.equal(checked.ok, true, JSON.stringify(checked.errors));
  const result = await executeReply({
    spec: checked.spec,
    secrets: checked.spec.secrets,
    userId: USER,
    memory: createMemoryRecords({ db: table.service }),
    onLive: (event) => live.push(event),
    fetchImpl: async (url, options) => {
      asked.push(JSON.parse(options.body));
      round += 1;
      return new Response(round === 1 ? sse(content('Let me check my notes.'), toolCall('call_1', 'search_memory', { query: 'me' })) : sse(content('Nothing yet.')), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }
  });
  const text = result.parts.map((part) => part.text || '').join('');
  return { result, live, asked, ...liftSandboxRunBlock(text) };
};

test('a page that asks for narration gets the words between calls as a note, out of the answer and in the record', async () => {
  const { text, run, live, asked } = await reply({ narration: true });
  assert.equal(text, 'Nothing yet.');
  assert.deepEqual(run.notes, ['Let me check my notes.']);
  assert.match(run.timeline, /^no$/);
  const kinds = live.filter((event) => event.a !== undefined || event.ev).map((event) => (event.ev ? event.ev.type : 'words'));
  assert.ok(kinds.indexOf('words') < kinds.indexOf('note') && kinds.indexOf('note') < kinds.indexOf('memory'), 'the words come, are taken back, then the call runs');
  assert.match(JSON.stringify(asked[0].messages), /between the steps of your work/);
});

test('an older page, which does not ask, gets the reply as before', async () => {
  const { text, run, live, asked } = await reply({});
  assert.match(text, /^Let me check my notes\.\n\nNothing yet\.$/);
  assert.equal(run?.notes, undefined);
  assert.equal(live.some((event) => event.ev?.type === 'note'), false);
  assert.doesNotMatch(JSON.stringify(asked[0].messages), /between the steps of your work/);
  assert.equal(validateRunSpec(spec({ narration: 'yes' })).ok, false);
});
