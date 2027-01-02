import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';

import { createCliMentions } from '../../src/app/runtime/cli/cli-mentions.js';
import { createCliMode } from '../../src/app/runtime/cli/cli-mode.js';
import { getCliSelection } from '../../src/app/runtime/cli/cli-bridge.js';
import { connectorIdsOfParts, withCliSegments } from '../../src/app/runtime/cli/cli-state.js';
import { cliText } from '../../src/app/runtime/cli/cli-texts.js';
import { registerServerRequest } from '../../src/app/runtime/cli/cli-server-bridge.js';
import { chosenConnectorsInstruction, connectorProblem } from '../../src/app/runtime/connector/connector-chosen.js';
import { chipCloseButton } from '../../src/app/runtime/features/composer-chip.js';
import { CONNECTORS } from '../../src/data/connector-catalog.js';
import { chipIconMarkup, watchToolIcons } from '../../src/app/ui/cli/cli-icons.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const MENU = [['web-search-popover-btn', '搜尋'], ['model-council-menu-btn', '模型理事會'], ['research-mode-menu-btn', '深度研究'], ['browser-agent-menu-btn', '瀏覽器'], ['learning-mode-btn', '學習']];

function page({ connectors = [], tools = ['ffmpeg'], locked = false, account = true, hidden = [], on = [] } = {}) {
  const window = new Window({ url: 'https://example.test/' });
  const { document } = window;
  document.body.innerHTML = `<div>${MENU.map(([id, label]) => `<button id="${id}" class="${on.includes(id) ? 'is-active' : ''}" style="display: ${hidden.includes(id) ? 'none' : 'flex'}"><span class="composer-menu-copy"><span class="composer-menu-label">${label}</span></span></button>`).join('')}</div><div><div class="input-wrapper"><div id="editor" contenteditable="true"></div></div></div>`;
  const editor = document.getElementById('editor');
  const log = { picked: [], pressed: [], asked: 0, refreshed: 0 };
  for (const [id] of MENU) document.getElementById(id).addEventListener('click', () => log.pressed.push(id));
  let time = 0;
  const state = { connectors, ok: true };
  const mentions = createCliMentions({
    document, messageInput: editor, isLocked: () => locked, getConfig: () => ({ cliEnabledIds: tools }), getAccountReady: () => account, t: (key) => cliText('zh-TW', key),
    pick: (entry) => log.picked.push(entry), openStore: () => {}, refreshMenu: () => { log.refreshed += 1; }, now: () => time,
    readConnectors: async () => { log.asked += 1; return state.ok ? { ok: true, connectors: state.connectors } : { ok: false }; }
  });
  const type = (text) => {
    editor.textContent = text;
    const range = document.createRange();
    range.setStart(editor.firstChild, text.length);
    range.collapse(true);
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    editor.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  const rows = () => [...document.querySelectorAll('.cli-menu:not([hidden]) .cli-menu-item')].map((row) => `${row.querySelector('.cli-menu-name').textContent}|${row.querySelector('.cli-menu-kind').textContent}`);
  const enter = () => editor.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  return { window, document, editor, log, state, mentions, type, rows, enter, pass: (ms) => { time += ms; } };
}

test('"@" lists the add-ons first, then the connectors the person is logged in to, then the CLI tools, each with its kind', async () => {
  const t = page({ connectors: [{ id: 'canva', status: 'connected' }, { id: 'linear', status: 'none' }, { id: 'notion', status: 'needs_login' }, { id: 'github', status: 'connected' }, { id: 'gone', status: 'connected' }] });
  await t.mentions.warm();
  t.type('@');
  assert.deepEqual(t.rows(), ['搜尋|附加功能', '模型理事會|附加功能', '深度研究|附加功能', '瀏覽器|附加功能', '學習|附加功能', 'Canva|連接器', 'GitHub|連接器', 'FFmpeg|命令工具']);
  assert.equal(t.document.querySelector('.cli-menu-header').textContent, '輸入以搜尋功能、連接器和命令工具');
  assert.equal(t.document.querySelector('.is-active .cli-menu-name').textContent, '搜尋');
  assert.equal(t.log.refreshed, 1, 'the buttons of the "+" menu were brought up to date as it opened');
  t.type('@ca');
  assert.deepEqual(t.rows(), ['Canva|連接器'], 'one search over all of them');
  t.type('@學');
  assert.deepEqual(t.rows(), ['學習|附加功能']);
  assert.equal(t.log.refreshed, 1, 'not again for each letter');
});

test('an add-on that cannot be used is not listed; one that is on carries a tick and choosing it leaves it on', async () => {
  const t = page({ tools: [], hidden: ['browser-agent-menu-btn'], on: ['learning-mode-btn', 'model-council-menu-btn'] });
  t.type('hello @');
  assert.deepEqual(t.rows(), ['搜尋|附加功能', '模型理事會✓|附加功能', '深度研究|附加功能', '學習✓|附加功能']);
  t.enter();
  assert.deepEqual(t.log.pressed, ['web-search-popover-btn'], 'one that is off is pressed');
  assert.equal(t.editor.textContent, 'hello ');
  assert.equal(t.document.getElementById('cli-mention-menu').hidden, true);
  t.type('@學');
  t.enter();
  assert.deepEqual(t.log.pressed, ['web-search-popover-btn'], 'one that is on is not: it would be turned off');
  assert.equal(t.editor.textContent, '', 'the "@" goes all the same');
  t.type('@理事');
  t.enter();
  assert.deepEqual(t.log.pressed, ['web-search-popover-btn', 'model-council-menu-btn'], 'the council opens its list of members');
});

test('the list comes back when the box is typed in again with the sign still before the caret, or the caret goes back after it', async () => {
  const t = page({ tools: ['ffmpeg'] });
  const list = () => t.document.getElementById('cli-mention-menu');
  // (happy-dom keeps the focus itself: the two events are what the list hears.)
  const send = (name) => t.editor.dispatchEvent(new t.window.Event(name));
  t.type('see @');
  send('blur');
  send('focus');
  await tick();
  assert.equal(list().hidden, false, 'a blur that is taken back at once closes nothing');
  send('blur');
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(list().hidden, true);
  send('focus');
  await tick();
  assert.equal(list().hidden, false, 'typed in again');
  t.mentions.close();
  t.editor.focus();
  t.document.dispatchEvent(new t.window.Event('selectionchange'));
  assert.equal(list().hidden, false, 'the caret is told after the focus');
});

test('connectors that arrive while the list is open are put in, and the row that was marked stays marked', async () => {
  const t = page({ connectors: [{ id: 'canva', status: 'connected' }] });
  t.type('@');
  assert.ok(!t.rows().includes('Canva|連接器'));
  t.editor.dispatchEvent(new t.window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
  assert.equal(t.document.querySelector('.is-active .cli-menu-name').textContent, 'FFmpeg');
  await tick();
  assert.ok(t.rows().includes('Canva|連接器'));
  assert.equal(t.document.querySelector('.is-active .cli-menu-name').textContent, 'FFmpeg');
});

test('the server is asked once a minute at most, again after the page of the extensions was opened, and a failure keeps what is known', async () => {
  const t = page({ connectors: [{ id: 'canva', status: 'connected' }] });
  await t.mentions.warm();
  await t.mentions.warm();
  assert.equal(t.log.asked, 1);
  t.mentions.forget();
  t.state.ok = false;
  await t.mentions.warm();
  assert.equal(t.log.asked, 2);
  t.type('@canva');
  assert.deepEqual(t.rows(), ['Canva|連接器']);
  t.state.ok = true;
  t.state.connectors = [];
  t.pass(61_000);
  await t.mentions.warm();
  assert.deepEqual(t.rows(), [], 'and one that was disconnected goes');
  const none = page({ account: false, connectors: [{ id: 'canva', status: 'connected' }] });
  await none.mentions.warm();
  assert.equal(none.log.asked, 0, 'without an account there is nothing to ask');
});

test('a temporary chat has the add-ons only', async () => {
  const t = page({ locked: true, hidden: ['model-council-menu-btn', 'research-mode-menu-btn'], connectors: [{ id: 'canva', status: 'connected' }] });
  await t.mentions.warm();
  t.type('@');
  assert.deepEqual(t.rows(), ['搜尋|附加功能', '瀏覽器|附加功能', '學習|附加功能']);
});

test('a connector that is chosen is a chip of the message, goes with it, and can be taken out again', async () => {
  registerServerRequest(async () => ({ ok: true, data: { connectors: [{ id: 'canva', status: 'connected' }] } }));
  const window = new Window({ url: 'https://example.test/' });
  const { document } = window;
  document.body.innerHTML = '<div><div class="input-wrapper"><div id="editor" contenteditable="true"></div></div></div>';
  const editor = document.getElementById('editor');
  let locked = false;
  const mode = createCliMode({ document, messageInput: editor, isLocked: () => locked, getConfig: () => ({ cliEnabledIds: [] }), getUiLanguage: () => 'en', refresh: () => {}, getAccountReady: () => true });
  await (await mode.loadMentions()).warm();
  editor.textContent = 'see @canva';
  const range = document.createRange();
  range.setStart(editor.firstChild, editor.textContent.length);
  document.getSelection().addRange(range);
  editor.dispatchEvent(new window.Event('input', { bubbles: true }));
  document.querySelector('[data-mention="connector:canva"]').click();
  assert.equal(editor.textContent, 'see ');
  assert.deepEqual(getCliSelection(), [{ id: 'canva', kind: 'connector', indicatorId: 'connector-indicator-canva', label: 'Canva' }]);
  mode.sync();
  assert.equal(getCliSelection().length, 1, 'it is not a tool of the settings: it is kept');

  const part = withCliSegments({ text: 'my designs' }, getCliSelection());
  assert.deepEqual(connectorIdsOfParts([part]), ['canva']);
  assert.match(chipIconMarkup('connector-indicator-canva', 16, 'x'), /github\.com\/canva\.png/);
  assert.match(chipIconMarkup('connector-indicator-unknown', 16, 'x'), /^<svg/, 'one that is no more has the plug');
  assert.equal(chipIconMarkup('search-indicator', 16, 'x'), '');

  const chips = new Map();
  mode.indicators(chips, chipCloseButton);
  const chip = Object.assign(document.createElement('div'), { innerHTML: chips.get('connector-indicator-canva').html });
  chips.get('connector-indicator-canva').eventListener(chip);
  chip.querySelector('button').click();
  assert.deepEqual(getCliSelection(), []);
  locked = true;
  mode.sync();
  assert.deepEqual(getCliSelection(), []);
});

test('a logo of a connector that cannot be loaded gives way to the plug, that of a tool to the terminal', () => {
  const { document, Event } = new Window();
  document.body.innerHTML = `<p>${chipIconMarkup('connector-indicator-canva', 16, 'x')}</p><p>${chipIconMarkup('cli-indicator-ffmpeg', 16, 'x')}</p>`;
  watchToolIcons(document);
  const pictures = [...document.querySelectorAll('img')];
  for (const picture of pictures) picture.dispatchEvent(new Event('error'));
  const [plug, terminal] = [...document.querySelectorAll('svg')].map((svg) => svg.innerHTML);
  assert.ok(pictures.length === 2 && plug && terminal && plug !== terminal);
});

test('every connector has a picture of its own, and the model is told which ones were chosen', async () => {
  for (const connector of CONNECTORS) assert.match(connector.icon || '', /^(https:\/\/|\/connectors\/)/, connector.id);
  const chip = (id) => ({ type: 'mode', indicatorId: `connector-indicator-${id}`, label: id });
  assert.equal(await chosenConnectorsInstruction([{ text: 'hi' }]), '');
  assert.equal(await chosenConnectorsInstruction([{ text: 'hi', displaySegments: [chip('no-such-one')] }]), '');
  const said = await chosenConnectorsInstruction([{ text: 'hi', displaySegments: [chip('canva'), chip('github')] }]);
  assert.match(said, /Canva \(connector id: canva\), GitHub \(connector id: github\)/);
  assert.match(said, /connector_tools/);
});

test('when a chosen connector cannot be used the person is told why, in the five languages', () => {
  const parts = [{ text: 'hi', displaySegments: [{ type: 'mode', indicatorId: 'connector-indicator-canva', label: 'Canva' }] }];
  const fine = { canCallTools: true, ownSearchReply: false, onServer: true };
  assert.equal(connectorProblem(parts, fine), '');
  assert.equal(connectorProblem([{ text: 'hi' }], { ...fine, canCallTools: false }), '');
  const kinds = [connectorProblem(parts, { ...fine, canCallTools: false }), connectorProblem(parts, { ...fine, ownSearchReply: true }), connectorProblem(parts, { ...fine, onServer: false })];
  assert.deepEqual(kinds, ['connectorNeedToolModel', 'connectorOwnSearch', 'connectorNotOnServer']);
  for (const kind of kinds) for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) assert.ok(cliText(language, kind).length > 20, `${kind} ${language}`);
});
