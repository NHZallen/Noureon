import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';

import { MAX_NOTE_CHARS, createReplyTimeline, narrationOf, unsaid, withSay, withoutNote } from '../src/shared/run-record/narration.js';
import { runSkillsReply } from '../src/app/runtime/reply/skills-reply.js';
import { formatSandboxRunBlock, liftSandboxRunBlock } from '../src/shared/run-record/sandbox-run-block.js';
import { runWebResearchReply } from '../src/app/runtime/features/web-research-reply.js';
import { runSandboxReply } from '../src/app/runtime/sandbox/sandbox-reply.js';
import { createStreamingTextFrameQueue } from '../src/app/runtime/reply/streaming-text-frame-queue.js';
import { createStreamingMarkdownRenderState } from '../src/app/runtime/reply/streaming-markdown-render-state.js';
import { createSandboxLedger } from '../src/app/ui/sandbox/sandbox-ledger.js';
import { createSandboxRunElement } from '../src/app/ui/sandbox/sandbox-run-view.js';
import { SANDBOX_TEXT_LANGUAGES, sandboxText } from '../src/app/runtime/sandbox/sandbox-texts.js';

const call = (name) => ({ id: '1', name, args: {} });

test('the words before a call become a line between steps; long ones, and the ones before writing the memory only, stay in the answer', () => {
  assert.deepEqual(narrationOf({ words: '\n\n I will look. ', chars: 16, calls: [call('web_search')] }), { type: 'note', text: 'I will look.', chars: 16 });
  assert.equal(narrationOf({ words: '  ', chars: 2, calls: [call('web_search')] }), null);
  assert.equal(narrationOf({ words: 'Done.', chars: 5, calls: [] }), null);
  assert.equal(narrationOf({ words: 'x'.repeat(MAX_NOTE_CHARS + 1), chars: MAX_NOTE_CHARS + 1, calls: [call('web_search')] }), null);
  assert.equal(narrationOf({ words: 'Noted.', chars: 6, calls: [call('memory_write')] }), null);
  assert.ok(narrationOf({ words: 'Noted.', chars: 6, calls: [call('memory_write'), call('web_search')] }));
  assert.equal(withoutNote('Hello. I will look.', 13), 'Hello.');
  assert.equal(withoutNote('ab', 9), '');
});

test('a model that writes nothing next to a call says it in the call: the field is asked for, and its words are a line with nothing taken from the answer', () => {
  const tool = withSay({ name: 'web_search', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } });
  assert.deepEqual([Object.keys(tool.parameters.properties), tool.parameters.required], [['say', 'query'], ['say', 'query']]);
  const saying = (say) => ({ id: '1', name: 'web_search', args: { say, query: 'a' } });
  assert.deepEqual(narrationOf({ words: '', chars: 0, calls: [saying(''), saying(' I will look. ')] }), { type: 'note', text: 'I will look.', chars: 0 });
  assert.deepEqual(narrationOf({ words: 'In words.', chars: 9, calls: [saying('In the field.')] }), { type: 'note', text: 'In words.', chars: 9 }, 'what was written comes first');
  assert.equal(narrationOf({ words: '', chars: 0, calls: [saying('')] }), null);
});

test('the timeline keeps one letter for each row in the order they came, and a note taken back leaves it', () => {
  const timeline = createReplyTimeline();
  timeline.event({ type: 'searching', kind: 'search', doneLabel: 'Searched: a' });
  assert.equal(timeline.record(), null, 'nothing for a reply the model said nothing in between');
  timeline.event({ type: 'note', text: 'First.' });
  timeline.thought();
  timeline.event({ type: 'skill', name: 'writing' });
  timeline.event({ type: 'skill', name: 'writing' });
  timeline.event({ type: 'connector', event: 'call', connector: 'GitHub' });
  timeline.event({ type: 'connector', event: 'call', connector: 'GitHub' });
  timeline.event({ type: 'step', n: 1 });
  assert.deepEqual(timeline.record(), { notes: ['First.'], timeline: 'wntocs' });
  timeline.event({ type: 'note', text: 'Second.' });
  timeline.event({ type: 'note-back' });
  assert.deepEqual(timeline.record(), { notes: ['First.'], timeline: 'wntocs' });
  const again = createReplyTimeline(timeline.state());
  again.event({ type: 'image', event: 'start' });
  assert.deepEqual(again.record(), { notes: ['First.'], timeline: 'wntocsp' });
  again.clear();
  assert.equal(again.record(), null);
});

test('the run record keeps the notes with their timeline, and nothing of them without one', () => {
  const run = { status: 'done', steps: [], elapsedMs: 4000, web: [{ kind: 'search', target: 'a' }], notes: ['I will look.'], timeline: 'nw' };
  const lifted = liftSandboxRunBlock(`${formatSandboxRunBlock(run)}The answer.`);
  assert.deepEqual([lifted.run.notes, lifted.run.timeline, lifted.text], [['I will look.'], 'nw', 'The answer.']);
  const broken = liftSandboxRunBlock(`${formatSandboxRunBlock({ ...run, timeline: '<x>' })}The answer.`);
  assert.equal(broken.run.notes, undefined);
});

// A model that says something, asks for the given calls, and so on round by round.
function scriptedModel(rounds) {
  let at = 0;
  const requests = [];
  const streamApiCall = async (parts, onChunk, signal, forced, options) => {
    requests.push(options);
    const round = rounds[at++] || { text: 'Done.' };
    if (round.text) onChunk(round.text);
    options.onResponseComplete({ text: round.text || '', toolCalls: round.calls || [] });
    return round.text || '';
  };
  return { streamApiCall, requests };
}
const search = (id, query) => ({ id, name: 'web_search', args: { query } });
const research = async (rounds, narrate) => {
  const model = scriptedModel(rounds);
  const events = [];
  const chunks = [];
  const result = await runWebResearchReply({
    streamApiCall: model.streamApiCall,
    requestParts: [{ text: 'question' }],
    onChunk: (chunk) => chunks.push(chunk),
    requestOptions: {},
    searchWeb: async () => ({ results: [{ title: 'A', url: 'https://a.example/', content: 'x' }] }),
    openPage: async () => ({ pages: [], failed: [] }),
    language: 'en',
    today: '2026-12-28',
    narrate,
    onEvent: (event) => events.push(event)
  });
  return { ...result, events, chunks, requests: model.requests };
};

test('a reply that narrates keeps the words between calls out of the answer and tells them as notes', async () => {
  const result = await research([{ text: 'I will look.', calls: [search('1', 'a')] }, { text: 'Now the price.', calls: [search('2', 'b')] }, { text: 'It costs 20.' }], true);
  assert.equal(result.text, 'It costs 20.');
  assert.deepEqual(result.events.filter((event) => event.type === 'note').map((event) => [event.text, event.chars]), [['I will look.', 12], ['Now the price.', 14]]);
  assert.match(result.requests[0].additionalSystemInstruction, /between the steps/);
  const quiet = await research([{ text: 'I will look.', calls: [search('1', 'a')] }, { text: 'It costs 20.' }], false);
  assert.equal(quiet.events.some((event) => event.type === 'note'), false);
  assert.match(quiet.text, /^I will look\.\n\nIt costs 20\.$/);
});

test('a reply with Python takes back exactly what it sent for a note, the new paragraph before it too', async () => {
  const code = (id) => ({ id, name: 'run_python', arguments: JSON.stringify({ code: 'print(1)' }), args: { code: 'print(1)' } });
  const rounds = [{ text: 'I will count.', calls: [code('1')] }, { text: 'Once more.', calls: [code('2')] }, { text: 'It is 1.' }];
  let at = 0;
  let shown = '';
  const events = [];
  const result = await runSandboxReply({
    streamApiCall: async (parts, onChunk, signal, forced, options) => {
      const round = rounds[at++];
      onChunk(round.text);
      options.onResponseComplete({ text: round.text, toolCalls: round.calls || [], parts: [], reasoningDetails: [] });
    },
    requestParts: [{ text: 'count' }],
    onChunk: (chunk) => { shown += chunk; },
    requestOptions: {},
    getSandbox: () => ({ prepare: async () => ({}), clear: async () => ({}), mount: async () => ({}), run: async () => ({ stdout: '1', stderr: '', files: [], elapsedMs: 1 }) }),
    language: 'en',
    narrate: true,
    onEvent: (event) => {
      events.push(event);
      if (event.type === 'note') shown = withoutNote(shown, event.chars);
    }
  });
  assert.deepEqual(events.filter((event) => event.type === 'note').map((event) => event.text), ['I will count.', 'Once more.']);
  assert.equal(result.text, 'It is 1.');
  assert.equal(shown, 'It is 1.');
});

test('what is said in a call shows between the steps, and never becomes the answer', async () => {
  const saying = (id, query, say) => ({ id, name: 'web_search', args: { say, query } });
  const result = await research([{ calls: [saying('1', 'a', 'I will look.')] }, { calls: [saying('2', 'b', '')] }, { text: '' }], true);
  assert.deepEqual(result.events.filter((event) => /^note/.test(event.type)).map((event) => [event.type, event.text, event.chars]), [['note', 'I will look.', 0]]);
  assert.equal(result.text, '');
  const offered = result.requests[0].tools.find((tool) => tool.name === 'web_search');
  assert.deepEqual(offered.parameters.required, ['say', 'query']);
  const quiet = await research([{ text: 'It costs 20.' }], false);
  assert.equal(quiet.requests[0].tools.find((tool) => tool.name === 'web_search').parameters.properties.say, undefined, 'an older page has the tools as before');
});

test('when nothing comes after the last note it is the answer after all', async () => {
  const result = await research([{ text: 'It costs 20.', calls: [search('1', 'a')] }, { text: '' }], true);
  assert.equal(result.text, 'It costs 20.');
  assert.deepEqual(result.events.filter((event) => /^note/.test(event.type)).map((event) => event.type), ['note', 'note-back']);
  assert.equal(result.chunks.at(-1), 'It costs 20.');
});

test('words taken back leave what is still waiting to be drawn, then what was drawn', () => {
  let drawn = '';
  const queued = [];
  const queue = createStreamingTextFrameQueue({ drainText: (chunk) => { drawn += chunk; }, scheduleFrame: (callback) => queued.push(callback) });
  queue.enqueue('Answer. I will');
  queued.shift()();
  queue.enqueue(' look.');
  assert.equal(queue.cut(12), 6, 'six letters were still waiting; six more are to be taken from the page');
  assert.equal(queue.getSnapshot().queuedText, '');
  const state = createStreamingMarkdownRenderState();
  state.appendText('One line.\nI will');
  state.flushPending();
  assert.equal(state.cut(6), true);
  assert.deepEqual([state.getText(), state.getFinalizedText(), state.getPendingText()], ['One line.\n', 'One line.\n', '']);
  assert.equal(state.cut(0), false);
  assert.equal(drawn, 'Answer. I will');
});

const live = () => {
  const window = new Window();
  const { document } = window;
  const host = document.createElement('div');
  document.body.append(host);
  const ledger = createSandboxLedger({ document, host, language: 'en', summary: true });
  return { window, host, ledger };
};
const found = (host) => ({ type: 'sources', sources: [{ url: `https://${host}/`, title: host }] });
const searched = (query) => ({ type: 'searching', kind: 'search', target: query, label: `Searching: ${query}`, doneLabel: `Searched: ${query}` });
const textOf = (node) => node.textContent.trim();

test('the live list groups the steps between two lines of words, and shows only the step under way of the last ones', () => {
  const { host, ledger, window } = live();
  ledger.event({ type: 'note', text: 'I will look.' });
  ledger.event(searched('a'));
  ledger.event(found('a.example'));
  ledger.event(searched('b'));
  assert.equal(host.querySelectorAll('.step-group-live > .ledger-row.is-earlier').length, 1, 'the finished search is not shown under the words');
  ledger.event(found('b.example'));
  ledger.event({ type: 'note', text: 'Now the price.' });
  const group = host.querySelector('.step-group');
  assert.equal(textOf(group.querySelector(':scope > summary .ledger-label')), sandboxText('en', 'sourcesSearched', { n: 2 }));
  assert.equal(group.querySelectorAll('.step-group-rows > .ledger-row').length, 2);
  assert.deepEqual([...host.querySelectorAll('.step-note')].map(textOf), ['I will look.', 'Now the price.']);
  // The outer line says only that the work goes on: the step is under the words.
  assert.equal(textOf(host.querySelector('.ledger-row.is-grouped > .ledger-row-head .ledger-label')), sandboxText('en', 'processWorking'));
  ledger.event(searched('c'));
  ledger.event(found('c.example'));
  ledger.event({ type: 'answering', more: true });
  assert.equal(host.querySelector('.ledger-row.is-grouped > .ledger-row-head').getAttribute('aria-expanded'), 'true', 'words that may be a note do not fold the list');
  ledger.event({ type: 'answered' });
  assert.equal(host.querySelector('.ledger-row.is-grouped > .ledger-row-head').getAttribute('aria-expanded'), 'false');
  assert.equal(host.querySelector('.step-group-live'), null);
  ledger.remove();
  window.close();
});

test('the thought of the round that spoke goes with what it goes on to do', () => {
  const { host, ledger, window } = live();
  ledger.event(searched('a'));
  ledger.event(found('a.example'));
  ledger.event({ type: 'round', label: 'Thinking', doneLabel: 'Thought' });
  ledger.event({ type: 'thinking', text: 'The price is needed.' });
  ledger.event({ type: 'note', text: 'Now the price.' });
  const after = host.querySelector('.step-group-live');
  assert.equal(after.querySelector('.ledger-row').dataset.kind, 'thought');
  ledger.remove();
  window.close();
});

test('a saved reply draws the words and the groups in the order of its timeline', () => {
  const window = new Window();
  const run = {
    status: 'done',
    steps: [],
    elapsedMs: 9000,
    sources: [{ n: 1, url: 'https://a.example/', title: 'A' }, { n: 2, url: 'https://b.example/', title: 'B' }, { n: 3, url: 'https://c.example/', title: 'C' }],
    web: [{ kind: 'search', target: 'a', ns: [1] }, { kind: 'search', target: 'b', ns: [2] }, { kind: 'search', target: 'c', ns: [3] }],
    notes: ['I will look.', 'One more.'],
    timeline: 'nwwnw'
  };
  const view = createSandboxRunElement(window.document, run, { language: 'en' });
  const list = view.querySelector('.sandbox-run-details.is-talked > .sandbox-run-steps');
  assert.deepEqual([...list.children].map((node) => (node.classList.contains('step-note') ? 'note' : node.classList.contains('step-group') ? 'group' : 'row')), ['note', 'group', 'note', 'row']);
  assert.equal(list.querySelectorAll('.step-group-rows > .ledger-row').length, 2);
  assert.match(textOf(view.querySelector('.sandbox-run-summary')), /^Processed for 9s/);
  const plain = createSandboxRunElement(window.document, { ...run, notes: undefined, timeline: undefined }, { language: 'en' });
  assert.match(textOf(plain.querySelector('.sandbox-run-summary')), /^Thought for 9s/);
  assert.equal(plain.querySelector('.step-group'), null);
  window.close();
});

test('what was thought before it spoke stands with what it goes on to do, live and saved alike', () => {
  const { host, ledger, window } = live();
  ledger.event({ type: 'stretch', text: 'Where to look.', label: 'Thinking' });
  ledger.event({ type: 'note', text: 'I will look.' });
  ledger.event(searched('a'));
  ledger.event(found('a.example'));
  ledger.event({ type: 'stretch', text: 'Now the price.', label: 'Thinking' });
  ledger.event({ type: 'note', text: 'Now the price.' });
  const list = host.querySelector('.ledger-row.is-grouped .ledger-list');
  assert.equal(list.firstElementChild.classList.contains('step-note'), true, 'nothing stands above the first words');
  const group = list.querySelector('.step-group');
  assert.equal(textOf(group.querySelector(':scope > summary .ledger-label')), sandboxText('en', 'sourcesSearched', { n: 1 }), 'the thinking is not named in the line');
  const run = {
    status: 'done', steps: [], elapsedMs: 9000, web: [{ kind: 'search', target: 'a', ns: [1] }], sources: [{ n: 1, url: 'https://a.example/' }],
    thoughts: [{ text: 'Where to look.', ms: 1000 }, { text: 'Now the price.', ms: 1000 }], order: 'twt', notes: ['I will look.', 'Now the price.'], timeline: 'tnwtn'
  };
  const saved = createSandboxRunElement(window.document, run, { language: 'en' }).querySelector('.sandbox-run-steps');
  const shape = (node) => [...node.children].map((child) => (child.classList.contains('step-note') ? 'note' : child.classList.contains('step-group') ? 'group' : child.classList.contains('ledger-row') ? 'row' : '')).filter(Boolean);
  assert.deepEqual(shape(saved), ['note', 'group', 'note', 'row']);
  assert.deepEqual(shape(saved), shape(list).concat(shape(list.querySelector('.step-group-live'))));
  ledger.remove();
  window.close();
});

test('the two texts of a group are there in every language', () => {
  for (const language of SANDBOX_TEXT_LANGUAGES) {
    assert.ok(sandboxText(language, 'listJoin'));
    assert.match(sandboxText(language, 'groupSteps', { n: 4 }), /4/);
  }
});

test('once words are written as text the list folds into its line; words that were a line between steps after all open it again, and it then stays open', () => {
  const { host, ledger, window } = live();
  const head = () => host.querySelector('.ledger-row.is-grouped > .ledger-row-head');
  ledger.event({ type: 'note', text: 'I will look.', chars: 0 });
  ledger.event(searched('a'));
  ledger.event(found('a.example'));
  ledger.event({ type: 'answer-words' });
  assert.equal(head().getAttribute('aria-expanded'), 'false');
  // (The model wrote a line between steps as text after all: its letters are taken out of the answer.)
  ledger.event({ type: 'note', text: 'And the price.', chars: 14 });
  assert.equal(head().getAttribute('aria-expanded'), 'true');
  ledger.event(searched('b'));
  ledger.event({ type: 'answer-words' });
  assert.equal(head().getAttribute('aria-expanded'), 'true', 'it does not open and shut at every step');
  ledger.event({ type: 'answered' });
  assert.equal(head().getAttribute('aria-expanded'), 'false');
  ledger.remove();
  window.close();
});

test('the field for what is said is not given on to a tool, one that has a say of its own keeps it, and tools of skills and connectors get it too', async () => {
  const own = { name: 'speak', parameters: { type: 'object', properties: { say: { type: 'string' } } } };
  const plain = { name: 'lookup', parameters: { type: 'object', properties: { q: { type: 'string' } } } };
  assert.deepEqual(unsaid({ id: '1', name: 'lookup', args: { say: 'I will look.', q: 'a' } }, [plain, own]).args, { q: 'a' });
  assert.deepEqual(unsaid({ id: '2', name: 'speak', args: { say: 'Hello' } }, [plain, own]).args, { say: 'Hello' });
  const given = [];
  const offered = [];
  const rounds = [{ calls: [{ id: 'c1', name: 'lookup', args: { say: 'I will look.', q: 'a' } }] }, { text: 'Done.' }];
  const model = scriptedModel(rounds);
  const loader = { tools: [plain], handles: (name) => name === 'lookup', stepEvent: () => ({ type: 'skill', name: 'lookup', label: 'Looking up' }), run: async (call) => { given.push(call.args); return 'ok'; } };
  const notes = [];
  await runSkillsReply({
    streamApiCall: (parts, onChunk, signal, forced, options) => { offered.push(Object.keys(options.tools[0].parameters.properties)); return model.streamApiCall(parts, onChunk, signal, forced, options); },
    requestParts: [{ text: 'q' }], loader, narrate: true, onEvent: (event) => notes.push(event)
  });
  assert.deepEqual(offered[0], ['say', 'q']);
  assert.deepEqual(given, [{ q: 'a' }]);
  assert.deepEqual(notes.filter((event) => event.type === 'note').map((event) => event.text), ['I will look.']);
});

test('the calls to the browser agent take no time: nothing is said with them that would be gone a moment later', () => {
  const tell = { name: 'browser_tell', parameters: { type: 'object', properties: { message: {} }, required: ['message'] } };
  assert.equal(withSay(tell), tell);
  assert.equal(narrationOf({ words: 'I will pass it on.', chars: 18, calls: [{ name: 'browser_tell', args: {} }] }), null, 'the words stay the answer');
  assert.equal(narrationOf({ words: '', chars: 0, calls: [{ name: 'browser_start', args: {} }, { name: 'web_search', args: { say: 'I look for news.' } }] }), null);
});
