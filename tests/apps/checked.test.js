import assert from 'node:assert/strict';
import test from 'node:test';

import { createCheckedPanels } from '../../src/app/ui/apps/app-checked.js';
import { createRoomService } from '../../src/app/ui/apps/room/room-service.js';
import { loadEngine } from './helpers.js';

const memory = () => { const items = new Map(); return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) }; };

test('a panel that passed is remembered with what it looks for, until the app is updated', () => {
  const storage = memory();
  const before = createCheckedPanels({ storage: () => storage, version: '1' });
  assert.equal(before.get('<Card/>', 'en'), null);
  before.add('<Card/>', 'en', [{ words: 'a cat' }]);
  const later = createCheckedPanels({ storage: () => storage, version: '1' });
  assert.deepEqual(later.get('<Card/>', 'en'), { finds: [{ words: 'a cat' }] });
  assert.equal(later.get('<Card />', 'en'), null, 'another program is tried');
  assert.equal(later.get('<Card/>', 'fr'), null, 'and in another language');
  assert.equal(createCheckedPanels({ storage: () => storage, version: '2' }).get('<Card/>', 'en'), null);
});

test('only so many are remembered, and a device that keeps nothing still works', () => {
  const storage = memory();
  const kept = createCheckedPanels({ storage: () => storage, version: '1' });
  for (let index = 0; index < 201; index += 1) kept.add(`program ${index}`, 'en', []);
  assert.equal(kept.get('program 0', 'en'), null);
  assert.ok(kept.get('program 200', 'en'));
  const none = createCheckedPanels({ storage: () => { throw new Error('no storage'); }, version: '1' });
  none.add('program', 'en', []);
  assert.ok(none.get('program', 'en'), 'for this visit');
});

test('the worker opens a panel that passed before without trying it, and hands on what it looks for', async () => {
  const openRoom = await loadEngine();
  let opened = 0;
  const posted = [];
  const service = createRoomService({ loadEngine: async () => (...args) => { opened += 1; return openRoom(...args); }, post: (message) => posted.push(message), setTimer: () => 0, clearTimer: () => {} });
  const text = 'export default function App() { return <Card><Text>hi</Text></Card>; }';
  await service.take({ type: 'open', key: 'a', text, language: 'en' });
  assert.equal(opened, 2, 'tried, then opened');
  await service.take({ type: 'open', key: 'b', text, language: 'en', checked: { finds: [{ words: 'kept' }] } });
  assert.equal(opened, 3);
  assert.deepEqual(posted.find((message) => message.type === 'opened' && message.key === 'b').finds, [{ words: 'kept' }]);
  service.end();
});

test('the page hands the worker what a panel passed with, the next time it is opened', async () => {
  const { createDom } = await import('../behaviours/helpers/create-dom.js');
  const { createAppHost } = await import('../../src/app/ui/apps/app-host.js');
  const dom = createDom('<div id="list"><div data-message-index="0"><div id="answer"></div></div></div>');
  const storage = memory();
  const opened = [];
  const client = { draft: async () => null, open: async (code, { checked }) => { opened.push(checked); return { ok: true, tree: [], finds: [{ words: 'a cat' }], makes: [], room: { pace() {}, close() {}, keep: async () => null } }; } };
  const open = async () => {
    const place = dom.document.createElement('div');
    place.className = 'answer-app';
    place.dataset.code = encodeURIComponent('<Card/>');
    dom.document.getElementById('answer').replaceChildren(place);
    // (A host of its own each time, as after the page was loaded again.)
    createAppHost({ client, checkedPanels: createCheckedPanels({ storage: () => storage, version: '1' }), getLanguage: () => 'en', logger: {} }).hydrate(dom.document);
    await new Promise((resolve) => setTimeout(resolve, 20));
  };
  try {
    await open();
    await open();
    assert.deepEqual(opened, [null, { finds: [{ words: 'a cat' }] }]);
  } finally {
    dom.cleanup();
  }
});
