// The browser stays with the person when the reply is over (src/app/ui/sandbox/browser-keep.js, NOU-290).
import assert from 'node:assert/strict';
import test, { after, beforeEach } from 'node:test';
import { Window } from 'happy-dom';

const page = new Window();
globalThis.document = page.document;
globalThis.MutationObserver = page.MutationObserver;
const { registerRunWatcher, registerServerRequest } = await import('../src/app/runtime/cli/cli-server-bridge.js');
const { browserTagElement } = await import('../src/app/ui/sandbox/browser-tag.js');
const { createSandboxLedger } = await import('../src/app/ui/sandbox/sandbox-ledger.js');
const { letGoOfKept } = await import('../src/app/ui/sandbox/browser-keep.js');
const { normalizeBrowserRecord } = await import('../src/shared/run-record/sandbox-run-block.js');
const { browserWorkShown } = await import('../src/app/runtime/browser-agent/browser-running.js');
after(() => {
  letGoOfKept();
  delete globalThis.document;
  delete globalThis.MutationObserver;
  page.happyDOM.abort();
});

const wait = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
const markNow = (tail = 'abcdef012345') => `${Date.now().toString(36)}-${tail}`;
const STEP = { action: 'lend', domain: '', label: 'Handed the browser to you' };
let status = { open: false };
let asked = [];
beforeEach(() => {
  letGoOfKept();
  page.document.body.replaceChildren();
  asked = [];
  status = { open: false };
  registerServerRequest(async (method, path, options) => {
    asked.push([method, path, options?.body || '']);
    return path === '/v1/browser/status' ? { ok: true, data: status } : { ok: true, data: { ok: true } };
  });
});

const message = (record) => {
  const drawing = new Window().document;
  const holder = drawing.createElement('div');
  holder.append(browserTagElement(drawing, record, { language: 'en' }));
  const html = holder.innerHTML;
  const element = page.document.createElement('div');
  page.document.body.append(element);
  const draw = () => { element.innerHTML = html; };
  draw();
  return { element, draw };
};

const reply = async () => {
  const host = page.document.createElement('div');
  page.document.body.append(host);
  const stops = [];
  const connected = [];
  const ledger = createSandboxLedger({ document: page.document, host, language: 'en', summary: true, onBrowserLive: (card, sessionId) => { connected.push(card); return { sessionId, stop: async () => { stops.push(sessionId); } }; } });
  ledger.event({ type: 'browser', event: 'call', ...STEP });
  ledger.event({ type: 'browser', event: 'live', sessionId: 'b12345678' });
  ledger.event({ type: 'browser', event: 'lend' });
  await wait();
  return { ledger, host, stops, card: () => connected[0] };
};

test('the record keeps the mark of a browser that stayed; a mark that is not one is an ordinary end', () => {
  const mark = markNow();
  assert.deepEqual(normalizeBrowserRecord({ end: 'lent', lent: mark, steps: [STEP] }), { end: 'lent', lent: mark, steps: [STEP] });
  assert.deepEqual(normalizeBrowserRecord({ end: 'lent', lent: '"><b>', steps: [STEP] }), { end: 'done', steps: [STEP] });
  assert.deepEqual(normalizeBrowserRecord({ end: 'done', lent: mark, steps: [STEP] }), { end: 'done', steps: [STEP] });
});

test('the reply is over: the same card, still in the person\'s hands, goes into the saved message and stays there when it is drawn again; giving it back folds it into the tag', async () => {
  const { ledger, stops, card } = await reply();
  assert.equal(card().control, 'user');
  assert.equal(page.document.querySelector('.bcard-capsule .bcard-text').textContent, 'You are in control');
  ledger.event({ type: 'answering' });
  await wait(10);
  assert.equal(card().phase, 'run', 'the words of the answer do not fold it');
  const mark = markNow();
  status = { open: true, lent: mark, sessionId: 'b12345678', conversationId: 'c1', taskMsLeft: 7_000_000 };
  ledger.remove();
  const saved = message({ end: 'lent', lent: mark, steps: [STEP] });
  await wait();
  assert.equal(saved.element.querySelector('.bcard'), card().element, 'the very card of the live screen');
  assert.equal(stops.length, 0, 'the screen was never let go');
  assert.equal(page.document.querySelectorAll('.bcard').length, 1);
  saved.draw();
  await wait();
  assert.equal(saved.element.querySelector('.bcard'), card().element);
  saved.element.querySelector('.bcard-give').click();
  assert.equal(card().phase, 'done');
  assert.equal(card().view, 'pill');
  // The message is drawn once more: the browser is not theirs any more, it is the plain tag.
  status = { open: true, conversationId: 'c1', idleMsLeft: 1_700_000 };
  saved.draw();
  await wait();
  assert.equal(saved.element.querySelector('.bcard-pill .bcard-text').textContent, 'Done');
});

test('a reply that is over while the model has the browser lets its screen go, as before', async () => {
  const { ledger, stops, card } = await reply();
  card().liveState({ control: 'model' });
  ledger.remove();
  await wait();
  assert.deepEqual(stops, ['b12345678']);
  assert.equal(page.document.querySelectorAll('.bcard').length, 0);
});

test('the page was loaded again: the browser is found by its mark and its screen is asked for; the cross closes it on the server', async () => {
  const mark = markNow();
  status = { open: true, lent: mark, sessionId: 'b12345678', conversationId: 'c1', taskMsLeft: 7_000_000 };
  const saved = message({ end: 'lent', lent: mark, steps: [STEP] });
  await wait(150);
  assert.equal(saved.element.querySelector('.bcard').dataset.view, 'front');
  assert.equal(saved.element.querySelector('.bcard-capsule .bcard-text').textContent, 'You are in control');
  assert.ok(asked.some(([method, path]) => method === 'POST' && path === '/v1/browser/b12345678/viewer'));
  saved.element.querySelectorAll('.bcard-buttons .bcard-round')[1].click();
  assert.match(page.document.querySelector('.bcard-dialog-body').textContent, /stay logged in/);
  page.document.querySelector('.bcard-dialog-button.is-danger').click();
  await wait();
  assert.ok(asked.some(([method, path]) => method === 'POST' && path === '/v1/browser/b12345678/close'));
  assert.equal(saved.element.querySelector('.bcard-pill .bcard-text').textContent, 'Done');
});

test('an old message, another browser, or a server that does not answer: the plain tag, and an old mark asks nothing', async () => {
  const old = `${(Date.now() - 5 * 3_600_000).toString(36)}-abcdef012345`;
  const first = message({ end: 'lent', lent: old, steps: [STEP] });
  await wait();
  assert.equal(asked.length, 0);
  assert.equal(first.element.querySelector('.bcard-pill .bcard-text').textContent, 'Done');
  status = { open: true, lent: markNow('ffffffffffff'), sessionId: 'b12345678' };
  const other = message({ end: 'lent', lent: markNow(), steps: [STEP] });
  await wait();
  assert.equal(other.element.querySelector('.bcard-pill .bcard-text').textContent, 'Done');
  assert.ok(!asked.some(([, path]) => path.endsWith('/viewer')));
});

test('a later reply takes the browser back: the card of the message is the tag, and the new one has the screen', async () => {
  const { ledger, card } = await reply();
  const mark = markNow();
  status = { open: true, lent: mark, sessionId: 'b12345678', taskMsLeft: 7_000_000 };
  ledger.remove();
  const saved = message({ end: 'lent', lent: mark, steps: [STEP] });
  await wait();
  const next = await reply();
  assert.equal(card().phase, 'done');
  assert.equal(saved.element.querySelector('.bcard-pill .bcard-text').textContent, 'Done');
  assert.equal(next.card().phase, 'run');
  next.ledger.remove();
  await wait(10);
  letGoOfKept();
});

// ---- The browser agent beside the talk (NOU-291): the card follows the run of the work, not the reply ----
const RUN = '00000001-0000-4000-8000-000000000000';
const run = () => {
  const watchers = [];
  let past = [];
  registerRunWatcher((runId, { onEvent, signal }) => new Promise((resolve) => {
    const watcher = { runId, onEvent, resolve };
    watchers.push(watcher);
    // (A channel that was let go tells nothing more, as the real one.)
    signal?.addEventListener('abort', () => { watcher.onEvent = () => null; resolve(false); });
    onEvent({ r: { answer: '', events: past.map((event) => ({ ...event })) } });
  }));
  return {
    watchers,
    event: (event) => { past.push(event); watchers.forEach((watcher) => watcher.onEvent({ ev: event })); },
    end: (record, messageId) => { watchers.forEach((watcher) => { watcher.onEvent({ ev: { type: 'browser', event: 'over', record, messageId } }); if (watcher.onEvent({ done: 'complete' }) === 'done') watcher.resolve(true); }); },
    forget: () => { past = []; }
  };
};
const works = { end: 'running', run: RUN, steps: [], plan: [{ text: 'Open the news', status: 'todo' }] };
const NEWS = { type: 'browser', event: 'call', action: 'open', domain: 'news.example', label: 'Browsing: news.example' };
const talk = async (onBrowserLive = () => null) => {
  const host = page.document.createElement('div');
  page.document.body.append(host);
  const ledger = createSandboxLedger({ document: page.document, host, language: 'en', summary: true, onBrowserLive });
  ledger.event({ type: 'browser', event: 'apart', run: RUN, tasks: [{ text: 'Open the news' }] });
  await wait();
  return ledger;
};
const label = (root) => root.querySelector('.bcard-capsule .bcard-text').textContent;

test('the work goes on beside the talk: the card outlives the reply, shows what the work does, asks and is answered there, and folds when the work is over', async () => {
  const work = run();
  const ledger = await talk();
  ledger.event({ type: 'answering' });
  ledger.remove();
  const saved = message(works);
  await wait();
  const card = saved.element.querySelector('.bcard');
  assert.ok(card, 'the card is in the message');
  assert.equal(work.watchers.length, 1, 'followed once');
  work.event(NEWS);
  assert.equal(label(card), 'Browsing: news.example');
  assert.deepEqual([...card.querySelectorAll('.bcard-step')].map((step) => step.textContent), ['Open the news']);
  saved.draw();
  await wait();
  assert.equal(saved.element.querySelector('.bcard'), card, 'the same card when the message is drawn again');
  // A question of the work is answered to the work.
  work.event({ type: 'browser', event: 'ask', id: 'q1', kind: 'confirm', action: 'delete', domain: 'news.example', summary: 'x', waitMs: 600000 });
  const yes = [...card.querySelectorAll('.bcard-panel button')].find((button) => /confirm/i.test(button.textContent));
  yes.click();
  await wait(10);
  assert.ok(asked.some(([method, path, body]) => method === 'POST' && path === `/v1/runs/${RUN}/browser` && /"askId":"q1"/.test(body)));
  work.event({ type: 'browser', event: 'answer', id: 'q1', kind: 'confirm' });
  work.event({ type: 'browser', event: 'reporting' });
  assert.equal(label(card), 'Writing up the result');
  const record = { ...works, end: 'done', steps: [{ action: 'open', domain: 'news.example', label: 'Browsing: news.example' }], plan: [{ text: 'Open the news', status: 'done' }] };
  work.end(record, 'm9');
  await wait();
  assert.equal(card.dataset.phase, 'done');
  // Drawn again before the cloud has the end of it: the page knows.
  saved.draw();
  await wait();
  assert.equal(saved.element.querySelector('.bcard-pill .bcard-text').textContent, 'Done');
  assert.equal(work.watchers.length, 1);
});

test('the page was loaded again while the browser works: the card follows it from where it is; the cross ends the work and nothing else', async () => {
  const work = run();
  const OTHER = RUN.replace('1-', '2-');
  work.event(NEWS);
  work.event({ type: 'browser', event: 'ask', id: 'old', kind: 'confirm', action: 'delete', domain: 'news.example', summary: 'x', waitMs: 600000 });
  work.event({ type: 'browser', event: 'answer', id: 'old', kind: 'confirm' });
  const saved = message({ ...works, run: OTHER });
  await wait(100);
  const card = saved.element.querySelector('.bcard');
  assert.equal(card.dataset.view, 'front');
  assert.equal(label(card), 'Browsing: news.example');
  assert.equal(card.querySelector('.bcard-panel').hidden, true, 'a question that was answered is not asked again');
  card.querySelectorAll('.bcard-buttons .bcard-round')[1].click();
  assert.match(page.document.querySelector('.bcard-dialog-body').textContent, /You can go on chatting/);
  page.document.querySelector('.bcard-dialog-button.is-danger').click();
  await wait(10);
  assert.deepEqual(asked.filter(([method]) => method === 'POST'), [['POST', `/v1/runs/${OTHER}/browser`, '{"end":true}']]);
  assert.equal(card.dataset.phase, 'cancelled');
});

test('another conversation is opened: the card goes and the work is not followed any more, and it is again when one comes back', async () => {
  const work = run();
  const THIRD = RUN.replace('1-', '3-');
  const saved = message({ ...works, run: THIRD });
  await wait(100);
  assert.equal(work.watchers.length, 1);
  saved.element.replaceChildren();
  await wait(4300);
  saved.draw();
  await wait(100);
  assert.equal(work.watchers.length, 2);
  assert.ok(saved.element.querySelector('.bcard'));
  work.end({ ...works, run: THIRD, end: 'failed' });
  await wait();
  assert.equal(saved.element.querySelector('.bcard').dataset.phase, 'failed');
});

test('a message that says the work goes on, long after it was over: the plain tag', async () => {
  registerRunWatcher(async () => true);
  const saved = message({ ...works, run: RUN.replace('1-', '4-'), steps: [STEP] });
  await wait(100);
  assert.equal(saved.element.querySelector('.bcard-pill .bcard-text').textContent, 'Done');
});

test('a browser that got ready after the work was given away is joined by the work alone; when it failed and goes on, its screen is joined again', async () => {
  const work = run();
  let joined = 0;
  const ledger = await talk(() => { joined += 1; return { stop: async () => {} }; });
  const screens = () => asked.filter(([method, path]) => method === 'POST' && path === '/v1/browser/b12345678/viewer').length;
  ledger.event({ type: 'browser', event: 'warm', sessionId: 'b12345678' });
  work.event({ type: 'browser', event: 'warm', sessionId: 'b12345678' });
  await wait();
  assert.deepEqual([joined, screens()], [0, 1], 'one connection for the card: the end of the reply took the picture away with the second');
  work.event({ type: 'browser', event: 'live', sessionId: 'b12345678' });
  await wait();
  assert.equal(screens(), 1, 'the same screen told again');
  work.event({ type: 'browser', event: 'failed', label: 'x' });
  work.event({ type: 'browser', event: 'live', sessionId: 'b12345678' });
  work.event(NEWS);
  await wait(100);
  assert.equal(screens(), 2);
  assert.equal(label(page.document), 'Browsing: news.example');
  ledger.remove();
  work.end({ ...works, end: 'done' }, '');
  await wait();
});

test('the result is being told when the message is drawn again as its tag: the words keep coming and the stop stays', async () => {
  const work = run();
  const FIFTH = RUN.replace('1-', '5-');
  const saved = message({ ...works, run: FIFTH });
  await wait(100);
  const drafts = [];
  const onDraft = (event) => drafts.push(event.detail.text);
  page.addEventListener('astra:result-draft', onDraft);
  work.event({ type: 'browser', event: 'reporting', conversationId: 'c1' });
  // The record reaches the page: the message is the plain tag now, and the card is gone for good.
  saved.element.replaceChildren();
  await wait(4300);
  work.event({ type: 'browser', event: 'draft', conversationId: 'c1', messageId: 'm9', text: 'Rain' });
  assert.deepEqual(drafts, ['Rain']);
  assert.equal(browserWorkShown('c1')?.runId, FIFTH);
  assert.equal(browserWorkShown('c2'), null, 'not in another conversation');
  browserWorkShown('c1').stop();
  await wait(10);
  assert.deepEqual(asked.filter(([method]) => method === 'POST'), [['POST', `/v1/runs/${FIFTH}/browser`, '{"end":true}']]);
  work.end({ ...works, run: FIFTH, end: 'done' }, 'm9');
  await wait();
  assert.equal(browserWorkShown('c1'), null);
  page.removeEventListener('astra:result-draft', onDraft);
});

test('the reply that gave the work ends: its chat has the stop at once, while the card is on its way into the message', async () => {
  const work = run();
  const SIXTH = RUN.replace('1-', '6-');
  const host = page.document.createElement('div');
  page.document.body.append(host);
  const ledger = createSandboxLedger({ document: page.document, host, language: 'en', summary: true, onBrowserLive: () => null });
  ledger.event({ type: 'browser', event: 'apart', run: SIXTH, tasks: [{ text: 'Open the news' }], conversationId: 'c1' });
  await wait();
  ledger.remove();
  // (This is the moment the composer looks: the reply is over.)
  assert.equal(browserWorkShown('c1')?.runId, SIXTH);
  assert.equal(browserWorkShown('c2'), null, 'not in another chat');
  work.end({ ...works, run: SIXTH, end: 'done' }, '');
  await wait();
  assert.equal(browserWorkShown('c1'), null);
});
