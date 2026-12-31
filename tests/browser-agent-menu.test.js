// The "Browser agent" row of the "＋" menu: a switch for the open conversation, greyed for a model that cannot see, and a way to the settings for someone with no place yet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { createBrowserAgentMenu, startBrowserAgentMenu, BROWSER_MENU_BUTTON_ID } from '../src/app/ui/browser-agent/browser-agent-menu.js';
import { isBrowserOn, setBrowserOn } from '../src/app/runtime/server-reply/browser-switch.js';
import { SERVICES, getService, provideService } from '../src/app/runtime/services.js';
import browserAgentTexts from '../src/data/i18n/parts/browser-agent.js';

const en = browserAgentTexts.en;
const text = (key) => en[key] ?? key;

const setup = ({ conversation = { id: 'c1' }, vision = true, access = { ok: true, allowed: true, codes: [] } } = {}) => {
  const window = new Window({ url: 'https://noureon.test/' });
  globalThis.localStorage = window.localStorage; // the switch keeps its list here
  const { document } = window;
  document.body.innerHTML = '<button id="add-file-btn"></button><div id="file-options-popover"><button id="learning-mode-btn"></button></div>';
  const notes = [];
  const asked = [];
  let current = conversation;
  const menu = createBrowserAgentMenu({
    document,
    getActiveConversation: () => current,
    normalizeConversationModel: () => (vision ? { provider: 'gemini', id: 'gemini-4-neon', name: 'Gemini' } : { provider: 'opencode-go', id: 'opencode-go/deepseek-v4-pro', name: 'Text only' }),
    text,
    client: { getAccess: async () => { asked.push(1); return access; } },
    showNotification: (message, kind) => notes.push([message, kind])
  });
  return { window, document, menu, notes, asked, set: (value) => { current = value; } };
};

test('the row is in the menu before the learning button, with its words and its icon', () => {
  const t = setup();
  t.menu.sync();
  const button = t.document.getElementById(BROWSER_MENU_BUTTON_ID);
  assert.equal(button.nextElementSibling.id, 'learning-mode-btn');
  assert.equal(button.querySelector('.composer-menu-label').textContent, 'Browser agent');
  assert.ok(button.querySelector('svg'));
  assert.equal(button.style.display, 'flex');
  assert.equal(button.classList.contains('is-active'), false);
});

test('pressing it switches the conversation on after asking the server once, and off again without asking', async () => {
  const t = setup();
  const button = t.menu.sync();
  t.window.document.getElementById('file-options-popover').classList.add('popover', 'visible');
  button.click(); await new Promise((r) => setTimeout(r, 5));
  assert.equal(t.window.document.getElementById('file-options-popover').classList.contains('visible'), false, 'a press on the row closes the menu');
  assert.equal(isBrowserOn('c1'), true);
  assert.equal(button.classList.contains('is-active'), true);
  assert.deepEqual(t.notes, [], 'no line in the corner: the chip of the box says it is on');
  button.click(); await new Promise((r) => setTimeout(r, 5));
  assert.equal(isBrowserOn('c1'), false);
  assert.equal(button.classList.contains('is-active'), false);
  button.click(); await new Promise((r) => setTimeout(r, 5));
  assert.equal(t.asked.length, 1, 'the answer is kept for a minute');
});

test('a model that cannot see keeps the row greyed and says why; someone with no place is told to redeem a code; a server that cannot be reached says so', async () => {
  const blind = setup({ vision: false });
  const b1 = blind.menu.sync();
  assert.equal(b1.style.opacity, '0.5');
  b1.click(); await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(blind.notes.at(-1), [en.baMenuNoVision, 'warning']);
  assert.equal(isBrowserOn('c1'), false);

  const stranger = setup({ access: { ok: true, allowed: false, codes: [] } });
  const b2 = stranger.menu.sync();
  b2.click(); await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(stranger.notes.at(-1), [en.baMenuNeedInvite, 'warning']);
  assert.equal(isBrowserOn('c1'), false);

  const down = setup({ access: { ok: false } });
  const b3 = down.menu.sync();
  b3.click(); await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(down.notes.at(-1), [en.baMenuUnavailable, 'warning']);
});

test('a temporary chat has no row, a new chat that has no message yet has it, and it follows the conversation that is open', () => {
  const t = setup({ conversation: { id: 'c1', retentionMode: 'ephemeral' } });
  assert.equal(t.menu.sync().style.display, 'none');
  t.set({ id: 'c0', isTemporary: true });
  assert.equal(t.menu.sync().style.display, 'flex', 'a new chat with no message yet');
  t.set({ id: 'c2' });
  assert.equal(t.menu.sync().style.display, 'flex');
});

test('the row is brought up to date when the plus button is pressed, before the menu opens', () => {
  const t = setup();
  const menu = startBrowserAgentMenu({ document: t.document, configAccess: { getConfig: () => ({ uiLanguage: 'en' }) }, i18n: { en }, getActiveConversation: () => ({ id: 'c1' }), normalizeConversationModel: () => ({ provider: 'gemini', id: 'gemini-2.5-flash', name: 'Gemini' }), showNotification: () => {}, client: { getAccess: async () => ({ ok: true, allowed: true }) } });
  assert.ok(menu.toggle);
  t.document.getElementById(BROWSER_MENU_BUTTON_ID).remove();
  // The sheet of a phone stops the press at the container of the button: the row is still made ready first.
  const container = t.document.createElement('div');
  container.id = 'file-input-container';
  const opener = t.document.getElementById('add-file-btn');
  opener.replaceWith(container); container.append(opener);
  container.addEventListener('click', (event) => event.stopPropagation(), true);
  opener.click();
  assert.ok(t.document.getElementById(BROWSER_MENU_BUTTON_ID), 'made again when the plus is pressed');
});

test('the five languages have the words of the row', () => {
  for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) for (const key of ['baMenuLabel', 'baMenuDescription', 'baMenuNoVision', 'baMenuNeedInvite', 'baChipClose', 'baMenuUnavailable']) assert.ok(browserAgentTexts[language][key], `${language} ${key}`);
});

test('words that ask for a browser switch it on once for the conversation, with a place and a model that sees; otherwise the person is told why', async () => {
  const t = setup();
  assert.equal(await t.menu.autoEnable('just talking about browsers'), false);
  assert.equal(isBrowserOn('c1'), false);
  assert.equal(await t.menu.autoEnable('Open a browser and find flights'), true);
  assert.equal(isBrowserOn('c1'), true);
  assert.deepEqual(t.notes, [], 'no line in the corner when it is switched on by the words');
  const before = t.notes.length;
  assert.equal(await t.menu.autoEnable('Open a browser again'), false, 'already on: nothing more is said');
  assert.equal(t.notes.length, before);
  t.window.happyDOM.abort();

  const noPlace = setup({ conversation: { id: 'c2' }, access: { ok: true, allowed: false, codes: [] } });
  assert.equal(await noPlace.menu.autoEnable('幫我開瀏覽器'), false);
  assert.equal(isBrowserOn('c2'), false);
  assert.deepEqual(noPlace.notes.at(-1), [text('baMenuNeedInvite'), 'warning']);
  noPlace.window.happyDOM.abort();

  const blind = setup({ conversation: { id: 'c3' }, vision: false });
  assert.equal(await blind.menu.autoEnable('Open a browser'), false);
  assert.deepEqual(blind.notes.at(-1), [text('baMenuNoVision'), 'warning']);
  blind.window.happyDOM.abort();

  const temporary = setup({ conversation: { id: 'c4', retentionMode: 'ephemeral' } });
  assert.equal(await temporary.menu.autoEnable('Open a browser'), false);
  assert.equal(temporary.notes.length, 0);
  temporary.window.happyDOM.abort();
});

test('the Decisions model decides whether a message asks for a browser; the phrase list only when there is no judgement', async () => {
  const t = setup();
  // A judgement of no beats a phrase that would have matched; a judgement of yes needs no phrase.
  assert.equal(await t.menu.autoEnable('Open a browser tab for me in my editor', { id: 'c1' }, { browser: 0.1 }), false);
  assert.equal(isBrowserOn('c1'), false);
  assert.equal(await t.menu.autoEnable('go and see what the shop has', { id: 'c1' }, { browser: 0.9 }), true);
  assert.equal(isBrowserOn('c1'), true);
  t.window.happyDOM.abort();
  const none = setup({ conversation: { id: 'c5' } });
  assert.equal(await none.menu.autoEnable('Open a browser and find flights', { id: 'c5' }, { search: 0.9 }), true, 'no answer to the question: the phrase list');
  none.window.happyDOM.abort();
});

test('the chip of the box stands while the browser agent is on and the model can use it, a press on its cross turns it off, and the menu switching asks for it to be drawn again', async () => {
  const { Window } = await import('happy-dom');
  const { addBrowserIndicator, BROWSER_CHIP_ID, BROWSER_SWITCH_EVENT } = await import('../src/app/ui/browser-agent/browser-chip.js');
  const window = new Window({ url: 'https://noureon.test/' });
  const conv = { id: 'chip-1' };
  const draws = [];
  const closeButton = (id, label) => `<button id="${id}" aria-label="${label}"></button>`;
  const text = (key, fallback) => (key === 'baMenuLabel' ? 'Browser agent' : fallback);
  const make = (over = {}) => { const map = new Map(); addBrowserIndicator({ map, conv, canUse: true, text, iconHtml: '<svg></svg>', chipCloseButton: closeButton, rerender: () => draws.push('draw'), win: window, ...over }); return map; };
  setBrowserOn('chip-1', false);
  assert.equal(make().size, 0, 'off: no chip');
  setBrowserOn('chip-1', true);
  assert.equal(make({ canUse: false }).size, 0, 'a model that cannot see: no chip');
  assert.equal(make({ conv: { id: 'chip-1', retentionMode: 'ephemeral' } }).size, 0, 'a temporary chat: no chip');
  const map = make();
  const chip = map.get(BROWSER_CHIP_ID);
  assert.ok(chip && /input-indicator-content/.test(chip.html) && /close-browser-agent-btn-input/.test(chip.html));
  const element = window.document.createElement('div');
  element.innerHTML = chip.html;
  chip.eventListener(element);
  assert.equal(element.querySelector('.input-indicator-content > span:last-child').textContent, 'Browser agent');
  element.querySelector('#close-browser-agent-btn-input').click();
  assert.equal(isBrowserOn('chip-1'), false, 'the cross turns it off');
  assert.deepEqual(draws, ['draw']);
  window.dispatchEvent(new window.CustomEvent(BROWSER_SWITCH_EVENT));
  assert.deepEqual(draws, ['draw', 'draw'], 'a switch made in the menu draws the chips again');
  window.happyDOM.abort();
});

test('a chat model that sees no pictures: with a model for the browser that has its key the row works; without its key the person is told that; someone without a place is told about the place, not about models', async () => {
  const keys = {};
  provideService(SERVICES.replyParts, { getConfig: () => ({ browserModel: 'nvidia/moonshotai/kimi-k3.1-pro' }), getApiKeyForProvider: (provider) => keys[provider] || '' });
  try {
    const t = setup({ conversation: { id: 'c7' }, vision: false });
    const button = t.menu.sync();
    assert.equal(button.style.opacity, '0.5');
    await t.menu.toggle();
    assert.deepEqual(t.notes.at(-1), [en.baMenuNoKey, 'warning']);
    keys.nvidia = 'k';
    t.menu.sync();
    assert.equal(button.style.opacity, '');
    await t.menu.toggle();
    assert.equal(isBrowserOn('c7'), true);
    // The key goes away while it is on: nothing browses, the row can be switched on no more, and the person is told once.
    delete keys.nvidia;
    const before = t.notes.length;
    t.menu.tellIfUnable({ id: 'c7' });
    t.menu.tellIfUnable({ id: 'c7' });
    assert.deepEqual(t.notes.slice(before), [[en.baMenuNoKey, 'warning']]);
    assert.equal(t.menu.ready({ id: 'c7' }), false);
    t.window.happyDOM.abort();
    const stranger = setup({ conversation: { id: 'c8' }, vision: false, access: { ok: true, allowed: false, codes: [] } });
    await stranger.menu.toggle();
    assert.deepEqual(stranger.notes, [[en.baMenuNeedInvite, 'warning']]);
    stranger.window.happyDOM.abort();
  } finally { provideService(SERVICES.replyParts, null); }
  assert.equal(getService(SERVICES.replyParts), null);
});
