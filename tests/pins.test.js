import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { provideService, SERVICES } from '../src/app/runtime/services.js';
import { drawPins, keepPinnedNouras, pinNouraItem, registerPins } from '../src/app/ui/pins/pins.js';
import { PIN_KINDS, normalizePins, orderPins } from '../src/shared/pins/pin-order.js';

// Everything pinned stands together at the top of the left menu, by kind; the kinds and what is in them are in the order the person made, and a thing that was pinned since comes first.

test('the order: what the person made, new things first; what is no order is dropped', () => {
  const items = [{ id: 'new' }, { id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(orderPins(items, ['c', 'a', 'gone', 'b']).map((item) => item.id), ['new', 'c', 'a', 'b']);
  assert.deepEqual(orderPins(items).map((item) => item.id), ['new', 'a', 'b', 'c'], 'without one, the order of their own list');
  assert.deepEqual(normalizePins(null), { kinds: [...PIN_KINDS], order: {} });
  assert.deepEqual(normalizePins({ kinds: ['space', 'space', 'nonsense'], order: { chat: ['x', 5], other: ['y'] } }), { kinds: ['space', 'noura', 'project', 'chat'], order: { chat: ['x', '5'] } });
  assert.deepEqual(normalizePins(normalizePins({ kinds: ['chat'] })), normalizePins({ kinds: ['chat'] }), 'settling it twice changes nothing');
});

const page = () => {
  const window = new Window({ url: 'https://noureon.test/' });
  const { document } = window;
  document.body.innerHTML = '<div class="scroll-area"><div class="sidebar-section" data-section="astras"><header class="sidebar-section-header"><div class="title-group"><svg class="section-toggle-arrow"></svg></div></header></div></div>';
  const row = (item) => { const node = document.createElement('div'); node.textContent = item.name; return node; };
  return { window, document, row, rows: () => [...document.querySelectorAll('.pins-group')].map((group) => [group.dataset.kind, group.querySelector('.pins-kind').textContent, ...[...group.querySelectorAll('.pins-item')].map((item) => item.dataset.id)]) };
};

test('it is drawn above the Nouras, each kind under its name, and is not there when nothing is pinned', async () => {
  const { window, document, row, rows } = page();
  const pinned = { chat: [{ id: 'c1', name: 'One' }, { id: 'c2', name: 'Two' }], space: [{ id: 's1', name: '<b>Sky</b>' }] };
  let config = { sidebarPins: { kinds: ['space', 'chat'], order: { chat: ['c2', 'c1'] } } };
  provideService(SERVICES.settingsAccess, { getConfig: () => config, update: (patch) => { config = { ...config, ...patch }; }, save: async () => {} });
  for (const kind of PIN_KINDS) registerPins(kind, { items: () => pinned[kind] || [], row });
  drawPins(document, { getLanguage: () => 'en' });
  assert.deepEqual(rows(), [['space', 'Spaces', 's1'], ['chat', 'Chats', 'c2', 'c1']]);
  assert.equal(document.querySelector('#pins-list b'), null, 'a name is text');
  assert.equal(document.getElementById('pins-section').nextElementSibling.dataset.section, 'astras');
  document.querySelector('#pins-section header').click();
  assert.equal(document.getElementById('pins-section').dataset.open, 'false');
  drawPins(document);
  assert.equal(document.querySelectorAll('#pins-section').length, 1);
  assert.equal(document.getElementById('pins-section').dataset.open, 'false', 'drawn again it stays folded');
  pinned.chat = [];
  pinned.space = [];
  drawPins(document);
  assert.equal(document.getElementById('pins-section'), null);
  provideService(SERVICES.settingsAccess, null);
  await window.happyDOM.abort();
});

test('a Noura is pinned and let go of from its menu, and the page keeps it', async () => {
  const { window, document } = page();
  const nouras = [{ id: 'n1', name: 'Guide' }];
  let saves = 0;
  let draws = 0;
  keepPinnedNouras({ document, getAstras: () => nouras, saveAppData: async () => { saves += 1; }, render: () => { draws += 1; } });
  const press = () => { const item = pinNouraItem(document, { pin: 'Pin', unpin: 'Unpin' }, nouras[0], () => {}); const words = item.textContent; item.click(); return words; };
  assert.equal(press(), 'Pin');
  assert.equal(nouras[0].pinned, true);
  assert.equal(press(), 'Unpin');
  assert.equal('pinned' in nouras[0], false);
  assert.deepEqual([saves, draws], [2, 2]);
  await window.happyDOM.abort();
});
