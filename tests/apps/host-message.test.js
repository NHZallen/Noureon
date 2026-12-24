import assert from 'node:assert/strict';
import test from 'node:test';

import { createDom } from '../behaviours/helpers/create-dom.js';
import { withPanelState } from '../../src/shared/apps/app-state.js';

const tree = (text) => [{ t: 'Card', p: {}, c: [{ t: 'Text', p: {}, c: [text] }] }];
const wait = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

/** The chat with one answer in it that is still being written, a worker that runs whatever does not say "bad", and what the panels tell the page. */
async function chat({ box = '<form id="chat-form"><textarea id="message-input"></textarea></form>', repair = null, client: given = null } = {}) {
  const dom = createDom(`${box}<div id="list"><div data-message-index="1" id="message"><div class="message-content is-streaming-response" id="answer"></div></div></div>`);
  const { createAppHost } = await import('../../src/app/ui/apps/app-host.js');
  const opened = [];
  const client = {
    draft: async () => null,
    open: async (code, { kept } = {}) => {
      opened.push({ code, kept });
      if (code.includes('bad')) return { ok: false, step: 'names', message: 'x is not defined', makes: [] };
      return { ok: true, tree: tree(kept ? `kept ${kept.n}` : 'new'), makes: [], room: { press: async () => {}, follow: async () => {}, keep: async () => ({ n: 7 }), pace() {}, close() {} } };
    }
  };
  const told = { broken: [], kept: [], failed: [] };
  const { document } = dom;
  document.addEventListener('noureon:panel-broken', ({ detail }) => { told.broken.push(detail); if (repair) detail.mending = Promise.resolve(repair(detail)); });
  document.addEventListener('noureon:panel-kept', ({ detail }) => { told.kept.push(detail); detail.done = Boolean(detail.element.__astraRenderedMessage); });
  document.addEventListener('noureon:panel-failed', ({ detail }) => told.failed.push(detail));
  const host = createAppHost({ client: given || client, getLanguage: () => 'en', logger: {} });
  const message = document.getElementById('message');
  const put = (code) => {
    const place = document.createElement('div');
    place.className = 'answer-app';
    place.dataset.code = encodeURIComponent(code);
    document.getElementById('answer').replaceChildren(place);
    host.hydrate(document);
    return place;
  };
  /** The answer is written to its end: the mark goes first, a moment later it is a message. */
  const settle = (metadata) => {
    message.__astraRenderedMessage = { id: 'm', metadata };
    message.dispatchEvent(new CustomEvent('noureon:reply-settled', { bubbles: true }));
  };
  return { ...dom, told, opened, put, settle, message, unmark: () => document.getElementById('answer').classList.remove('is-streaming-response') };
}

test('a panel that does not work waits for its answer to be a message, and is then put right in the same place', async () => {
  let accepted = 0;
  const page = await chat({ repair: () => ({ code: 'good\n', accept: () => { accepted += 1; } }) });
  try {
    const place = page.put('bad\n');
    await wait();
    page.unmark();
    await wait();
    assert.equal(page.told.broken.length, 0, 'there is no message yet it could be written into');
    assert.doesNotMatch(place.textContent, /did not work/);
    page.settle();
    await wait();
    assert.equal(page.told.broken.length, 1);
    assert.match(page.told.broken[0].why, /x is not defined/);
    assert.equal(place.dataset.state, 'open');
    assert.match(place.textContent, /new/);
    assert.equal(accepted, 1);
    assert.equal(decodeURIComponent(place.dataset.code), 'good\n');
  } finally { page.cleanup(); }
});

test('one that stays broken says so, is not asked for again by itself, and has a button that asks again', async () => {
  const page = await chat({ repair: () => ({ code: 'bad again\n', accept: () => assert.fail('it does not work') }) });
  try {
    const place = page.put('bad\n');
    await wait();
    page.settle();
    await wait();
    assert.equal(page.told.failed.length, 1);
    assert.equal(page.told.failed[0].code, 'bad\n');
    assert.match(place.textContent, /did not work out/);
    place.querySelector('button').click();
    await wait();
    assert.deepEqual(page.told.broken.map((one) => one.asked), [false, true]);

    // Opened again later, with what the message says about it.
    page.settle({ uiState: withPanelState(null, { code: 'bad\n', kept: null, failed: true, codes: ['bad\n'] }, 1) });
    const later = page.put('bad\n');
    await wait();
    assert.equal(page.told.broken.length, 2);
    assert.ok(later.querySelector('button'));
  } finally { page.cleanup(); }
});

test('a panel opens as it was left; on a page without a box to write in a broken one only says so', async () => {
  const page = await chat({ box: '' });
  try {
    page.settle({ uiState: withPanelState(null, { code: 'good\n', kept: { n: 7 }, words: 'n: 7', codes: ['good\n'] }, 1) });
    const place = page.put('good\n');
    await wait();
    assert.deepEqual(page.opened.at(-1).kept, { n: 7 });
    assert.match(place.textContent, /kept 7/);
    const broken = page.put('bad\n');
    await wait();
    assert.match(broken.textContent, /did not work out/);
    assert.ok(!broken.querySelector('button'));
  } finally { page.cleanup(); }
});

test('a press in a panel whose room is gone opens a new one with what was set, and is pressed there: nothing is lost and nothing is asked of the model', async () => {
  const picture = (n, turn) => [{ t: 'Card', p: {}, c: [{ t: 'Text', p: {}, c: [`n ${n}`] }, { t: 'Button', p: { onClick: { call: 0, turn } }, c: ['+'] }] }];
  const rooms = [];
  const client = {
    draft: async () => null,
    open: async (_code, { kept, onDraw }) => {
      const room = { n: kept?.n ?? 4, turn: 1, gone: false, pressed: [] };
      rooms.push(room);
      return { ok: true, tree: picture(room.n, 1), makes: [], room: {
        press: async (to) => { room.pressed.push(to); if (room.gone) return false; room.n += 1; room.turn += 1; onDraw(picture(room.n, room.turn)); return true; },
        follow: async () => true, keep: async () => ({ n: room.n }), pace() {}, close() {}
      } };
    }
  };
  const page = await chat({ client });
  try {
    page.unmark();
    page.settle({ uiState: withPanelState(null, { code: 'good\n', kept: { n: 6 }, words: 'n 6', codes: ['good\n'] }, 1) });
    const place = page.put('good\n');
    await wait();
    assert.match(place.textContent, /n 6/);
    rooms[0].gone = true;
    place.querySelector('button').click();
    await wait();
    assert.equal(rooms.length, 2);
    assert.deepEqual(rooms[1].pressed, [{ call: 0, turn: 1 }]);
    assert.match(place.textContent, /n 7/);
    assert.equal(page.told.broken.length, 0);
    await wait(450);
    assert.deepEqual(page.told.kept.at(-1).kept, { n: 7 }, 'and it is kept with the message as ever');
  } finally { page.cleanup(); }
});

test('an engine that cannot be loaded is not the fault of the program: it is tried again, said, and the model is not asked', async () => {
  let opens = 0;
  let there = false;
  const client = { draft: async () => null, open: async () => { opens += 1; return there ? { ok: true, tree: tree('new'), makes: [], room: { press: async () => true, follow: async () => true, keep: async () => null, pace() {}, close() {} } } : { ok: false, step: 'load', message: 'the worker stopped', needs: [], makes: [] }; } };
  const page = await chat({ client, repair: () => assert.fail('nothing to put right') });
  try {
    page.unmark();
    page.settle();
    const place = page.put('good\n');
    await wait();
    assert.equal(opens, 3);
    assert.equal(page.told.broken.length, 0);
    assert.match(place.textContent, /did not work out/);
    there = true;
    place.querySelector('button').click();
    await wait();
    assert.equal(place.dataset.state, 'open');
    assert.match(place.textContent, /new/);
  } finally { page.cleanup(); }
});
