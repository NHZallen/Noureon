import assert from 'node:assert/strict';
import test from 'node:test';

import { askForRepair, withNewProgram } from '../src/app/runtime/messages/panel-repair.js';
import { startPanels } from '../src/app/runtime/messages/start-panels.js';
import { panelState } from '../src/shared/apps/app-state.js';
import { createDom } from './behaviours/helpers/create-dom.js';

const broken = 'const a = 1;\n<Card><Text>{b}</Text></Card>\n';
const whole = 'const a = 1;\n<Card><Text>{a}</Text></Card>\n';
const answer = (code) => `Here:\n\n\`\`\`ui\n${code}\`\`\`\n\nDone.`;

/** A chat with one panel in its last answer, and what the page was asked to do. */
function page({ reply = `\`\`\`ui\n${whole}\`\`\``, later = [], conversation: more = {} } = {}) {
  const dom = createDom('<div id="message"></div>');
  const timers = [];
  const calls = { saved: 0, asked: [] };
  const message = { id: 'm2', role: 'model', parts: [{ text: answer(broken) }] };
  const conversation = { id: 'c1', model: 'model-a', messages: [{ id: 'm1', role: 'user', parts: [{ text: 'Show me' }] }, message, ...later], ...more };
  const element = dom.document.getElementById('message');
  element.__astraRenderedMessage = message;
  const stop = startPanels({
    document: dom.document, dataStore: { getConversations: () => [conversation] }, getActiveConversation: () => conversation, saveAppData: async () => { calls.saved += 1; },
    normalizeConversationModel: ({ model }) => ({ id: model }),
    streamApiCall: async (parts, onChunk, _signal, _search, options) => { calls.asked.push({ parts, options }); if (reply instanceof Error) throw reply; onChunk(reply.slice(0, 9)); onChunk(reply.slice(9)); },
    setTimer: (run) => { timers.push(run); return timers.length; }, clearTimer: (id) => { if (id) timers[id - 1] = null; }, now: () => 500, logger: {}
  });
  const send = (name, detail) => { dom.document.dispatchEvent(new CustomEvent(`noureon:panel-${name}`, { detail })); return detail; };
  return { ...dom, element, message, conversation, calls, send, stop, rest: () => timers.splice(0).forEach((run) => run?.()) };
}

test('what is set in a panel goes into its message at once and is saved when the hand rests; the place of the conversation in the list does not change', () => {
  const chat = page();
  try {
    for (const n of [1, 2, 3]) assert.equal(chat.send('kept', { element: chat.element, code: broken, kept: { cells: { '': { 0: n } } }, words: `n: ${n}` }).done, true);
    assert.equal(panelState(chat.message.metadata.uiState, broken).words, 'n: 3');
    assert.equal(chat.calls.saved, 0);
    chat.rest();
    assert.equal(chat.calls.saved, 1);
    assert.equal(chat.conversation.lastUpdatedAt, undefined);
    chat.conversation.messages = [];
    assert.equal(chat.send('kept', { element: chat.element, code: broken, kept: {}, words: '' }).done, undefined, 'a message that is not there (yet): the panel keeps it');
  } finally { chat.stop(); chat.cleanup(); }
});

test('a panel that does not work goes back to the model of the conversation, without thinking, and is written into the message when it was seen to work', async () => {
  const chat = page();
  try {
    const made = await chat.send('broken', { element: chat.element, code: broken, why: 'b is not defined' }).mending;
    const [{ parts, options }] = chat.calls.asked;
    assert.match(parts[0].text, /b is not defined/);
    assert.equal(options.modelInfo.id, 'model-a');
    assert.equal(options.disableReasoning, true);
    assert.equal(options.historyForApi[0].parts[0].text, 'Show me');
    assert.match(options.historyForApi[1].parts[0].text, /\{b\}/);
    assert.match(options.systemInstructionText, /# Small apps in your answer/);
    assert.equal(made.code, whole);
    assert.match(chat.message.parts[0].text, /\{b\}/, 'not before it was tried');
    // A sync put another object in the place of the message while the model wrote.
    const now = { ...chat.message, parts: [{ text: answer(broken) }] };
    chat.conversation.messages[1] = now;
    made.accept();
    assert.equal(now.parts[0].text, answer(whole));
    chat.rest();
    assert.equal(chat.calls.saved, 1);
  } finally { chat.stop(); chat.cleanup(); }
});

test('by itself only for the newest answer, once; the person can ask again', async () => {
  const chat = page({ later: [{ id: 'm3', role: 'user', parts: [] }, { id: 'm4', role: 'model', parts: [{ text: 'x' }] }] });
  try {
    assert.equal(chat.send('broken', { element: chat.element, code: broken, why: 'x' }).mending, undefined);
    assert.equal((await chat.send('broken', { element: chat.element, code: broken, why: 'x', asked: true }).mending).code, whole);
    chat.send('failed', { element: chat.element, code: broken });
    assert.equal(panelState(chat.message.metadata.uiState, broken).failed, true);
  } finally { chat.stop(); chat.cleanup(); }
});

test('a model that answers without a program changes nothing, and it was asked; one that cannot be reached was not', async () => {
  for (const [reply, made] of [[new Error('offline'), null], ['I am sorry.', { code: '' }]]) {
    const chat = page({ reply });
    try {
      assert.deepEqual(await chat.send('broken', { element: chat.element, code: broken, why: 'x' }).mending, made);
      assert.equal(chat.message.parts[0].text, answer(broken));
    } finally { chat.stop(); chat.cleanup(); }
  }
});

test('the answer of a council goes back to the model that put it together', async () => {
  const chat = page({ conversation: { council: { synthesizerModelId: 'model-s' } } });
  try {
    chat.message.metadata = { councilTurn: { on: true } };
    await chat.send('broken', { element: chat.element, code: broken, why: 'x' }).mending;
    assert.equal(chat.calls.asked[0].options.modelInfo.id, 'model-s');
  } finally { chat.stop(); chat.cleanup(); }
});

test('the new program stands where the old one was, also when the model had split it over two blocks', async () => {
  assert.equal(withNewProgram('no panel', broken, whole), null);
  assert.equal(withNewProgram(`${answer(whole)}\n${answer(broken)}`, broken, 'x'), `${answer(whole)}\n${answer('x\n')}`);
  const [one, two] = ['const a = 1;\n', '<Card><Text>{b}</Text></Card>\n'];
  assert.equal(withNewProgram(`A\n\`\`\`ui\n${one}\`\`\`\nB\n\`\`\`ui\n${two}\`\`\`\nC`, `${one}\n${two}`, whole), `A\nB\n\`\`\`ui\n${whole}\`\`\`\nC`);
  const bare = await askForRepair({ streamApiCall: async (_parts, onChunk) => onChunk('```jsx\nconst a = 1;\n```'), modelInfo: {}, code: broken, why: 'x' });
  assert.equal(bare, 'const a = 1;\n', 'a block with another name is taken too');
});
