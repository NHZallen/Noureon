import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { Window } from 'happy-dom';

import { installViewportLock } from '../src/app/runtime/features/viewport-lock.js';

const page = ({ userAgent = 'Safari', innerHeight = 800 } = {}) => {
  const window = new Window({ url: 'https://example.test/', settings: { navigator: { userAgent } } });
  const listeners = {};
  const viewport = {
    height: 800, offsetTop: 0, scale: 1,
    // (As many as there are: the message box has one of its own, keyboard-lift.js.)
    addEventListener: (name, fn) => { const all = listeners[name]?.all || new Set(); all.add(fn); listeners[name] = Object.assign((event) => { for (const one of all) one(event); }, { all }); },
    removeEventListener: (name, fn) => { listeners[name]?.all.delete(fn); if (!listeners[name]?.all.size) delete listeners[name]; }
  };
  window.visualViewport = viewport;
  window.innerHeight = innerHeight;
  Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
  window.requestAnimationFrame = (fn) => { fn(); return 1; };
  window.document.body.innerHTML = '<div id="editor" contenteditable="true"></div><p id="text"></p>';
  return { window, document: window.document, viewport, listeners, root: window.document.documentElement };
};
const value = (t, name) => t.root.style.getPropertyValue(name);

test('the app is told where the seen area ends, and that stays the same whether or not the phone has slid the page', () => {
  const t = page();
  installViewportLock(t.window, t.document);
  assert.equal(value(t, '--vv-bottom'), '800px');

  t.viewport.height = 450;
  t.viewport.offsetTop = 0;
  t.listeners.resize();
  assert.equal(value(t, '--vv-bottom'), '450px');

  // The phone slides the page up by 120: the seen area starts lower, but the keyboard's top is where it was.
  t.viewport.height = 330;
  t.viewport.offsetTop = 120;
  t.listeners.scroll();
  assert.equal(value(t, '--vv-bottom'), '450px', 'so the app does not move with the slide');
});

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const CHAT = '<div id="app-container"><main id="chat-workspace"><header></header><div id="chat-container"><div id="message-list"><input id="field"><p id="before"></p></div></div><div id="input-bar-container"><div id="box" contenteditable="true"></div></div></main></div><div id="panel"><input id="other"></div>';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** An iPhone as measured in Allen's recordings: the page is 700 high, the keyboard takes 300 of it, the phone slides the page by itself, and a rect is where a thing stands on the screen. */
const phone = (userAgent = IPHONE) => {
  const t = page({ userAgent, innerHeight: 700 });
  t.viewport.height = 700;
  t.document.body.innerHTML = CHAT;
  t.asked = [];
  t.glides = [];
  t.above = 1000; // the height of what stands above the field in the chat
  t.root.getBoundingClientRect = () => ({ top: -t.window.scrollY, left: 0, width: 390, height: 700 });
  t.window.scrollTo = (x, y) => { t.asked.push(y); t.slide(y, false); };
  t.slide = (to, told = true) => { t.window.scrollY = to; t.viewport.pageTop = to; t.viewport.offsetTop = to; if (told) t.listeners.scroll(); };
  const at = (id) => t.document.getElementById(id);
  const chat = at('chat-container');
  let top = 800;
  Object.defineProperty(chat, 'scrollTop', { configurable: true, get: () => top, set: (value) => { top = Math.max(0, value); } });
  const end = () => Number.parseFloat(value(t, '--vv-page-bottom')) || 700;
  Object.defineProperty(chat, 'clientHeight', { configurable: true, get: () => end() - 150 });
  Object.defineProperty(chat, 'scrollHeight', { configurable: true, get: () => 5000 });
  const rect = (id, y) => { at(id).getBoundingClientRect = () => ({ top: y() - t.window.scrollY, left: 0, width: 390, height: 20 }); at(id).animate = (frames) => { t.glides.push([id, frames[0].transform]); return { cancel() {} }; }; };
  rect('input-bar-container', () => end() - 100);
  const room = () => Number.parseFloat(at('message-list').style.marginTop) || 0;
  rect('message-list', () => 50 + room() - top);
  rect('field', () => 50 + room() - top + t.above);
  rect('chat-container', () => 50);
  t.document.elementFromPoint = () => at('before');
  // The end of the messages: far down in a long chat; a test may make it short.
  t.end = 4000;
  at('before').getBoundingClientRect = () => ({ top: 60 + room() - top - t.window.scrollY, bottom: 50 + room() - top - t.window.scrollY + t.end, height: 20 });
  t.field = at('field');
  t.box = at('box');
  t.chat = chat;
  t.screen = (id) => at(id).getBoundingClientRect().top;
  t.room = () => at('message-list').style.marginTop;
  t.keyboard = (up) => { t.viewport.height = up ? 400 : 700; t.listeners.resize(); };
  t.typing = () => t.root.hasAttribute('data-typing');
  t.dispose = installViewportLock(t.window, t.document);
  return t;
};

test('a field in the chat: the phone slides the page for it and nothing else is changed, up or down', async () => {
  const t = phone();
  assert.equal(value(t, '--vv-page-bottom'), '700px');
  assert.equal(t.typing(), false, 'fixed to the screen as long as nothing is typed in');
  t.field.focus();
  assert.equal(t.typing(), true, 'at once: the phone looks at where the field stands right after');
  t.slide(60);
  t.slide(150);
  t.keyboard(true);
  const stood = t.screen('field');
  await wait(450);
  assert.deepEqual([value(t, '--vv-page-bottom'), t.asked.length, t.glides.length, t.screen('field')], ['700px', 0, 0, stood]);

  // It goes: the phone slides back, tells the height, and tells of the keyboard once more for a moment.
  t.slide(0);
  t.field.blur();
  t.keyboard(false);
  await wait(20);
  t.keyboard(true);
  assert.equal(value(t, '--vv-page-bottom'), '700px', 'nothing is typed in: that is the keyboard that has gone');
  assert.equal(value(t, '--vv-bottom'), '700px');
  await wait(100);
  t.keyboard(false);
  await wait(450);
  assert.deepEqual([value(t, '--vv-page-bottom'), t.glides.length, t.typing()], ['700px', 0, false]);
  t.dispose();
});

test('the text of the chat stays where it is when something above gets another height with the keyboard', async () => {
  const t = phone();
  t.field.focus();
  const stood = t.screen('field');
  t.above -= 93;
  t.keyboard(true);
  assert.equal(t.screen('field'), stood);
  assert.equal(t.chat.scrollTop, 707);
  t.field.blur();
  t.above += 93;
  t.keyboard(false);
  assert.equal(t.screen('field'), stood);
  // Scrolled by the person in between: that is theirs.
  await wait(450);
  t.chat.scrollTop = 300;
  t.above -= 93;
  t.keyboard(false);
  assert.equal(t.chat.scrollTop, 300, 'and nothing is held once the keyboard has gone');
  t.dispose();
});

test("the chat's own box: nothing is given another size or place either, however long the keyboard stays: the phone carries the box up and down (Allen's recording of 14:21)", async () => {
  const t = phone();
  t.box.focus();
  t.keyboard(true);
  t.slide(120);
  t.slide(300);
  await wait(450);
  const text = t.screen('message-list');
  const box = t.screen('input-bar-container');
  await wait(400);
  assert.deepEqual([value(t, '--vv-page-bottom'), t.asked, t.glides, t.screen('message-list'), t.screen('input-bar-container')], ['700px', [], [], text, box]);
  assert.equal(value(t, '--vv-bottom'), '700px', 'nothing is written on <html> for it: the whole page would look at its styles again');
  t.box.blur();
  t.slide(0);
  t.keyboard(false);
  t.keyboard(true);
  await wait(60);
  t.keyboard(false);
  await wait(450);
  assert.deepEqual([value(t, '--vv-page-bottom'), t.asked, t.glides, t.typing()], ['700px', [], [], false]);
  t.dispose();
});

test('the top of the chat, slid above the screen, can be scrolled into view while the keyboard is up; the text does not move for it, and the room is gone afterwards', async () => {
  const t = phone();
  const told = [];
  t.chat.addEventListener('chatroomchange', () => told.push(t.room()));
  t.box.focus();
  t.keyboard(true);
  t.slide(300);
  const text = t.screen('before');
  assert.equal(t.room(), '', 'not while it moves');
  await wait(450);
  assert.deepEqual([t.room(), t.chat.scrollTop, t.screen('before'), t.glides], ['300px', 1100, text, []]);
  assert.match(t.chat.style.scrollPaddingTop, /^300px$/, 'a message just sent stops below what is slid away');
  t.chat.scrollTop = 0;
  assert.equal(t.screen('before'), 60, 'the first message, below the top of the screen');
  t.chat.scrollTop = 1100;
  t.box.blur();
  await wait(20);
  assert.equal(t.room(), '300px', 'it waits until nothing moves');
  t.slide(0);
  t.keyboard(false);
  await wait(450);
  assert.deepEqual([t.room(), t.chat.style.scrollPaddingTop, t.chat.scrollTop, t.screen('before'), t.glides], ['', '', 800, text + 300, []]);
  assert.deepEqual(told, ['300px', '']);
  t.dispose();
});

test('a short chat goes up and comes down with the page like any other: it is not brought into view and taken back', async () => {
  const t = phone();
  t.end = 120;
  t.chat.scrollTop = 6;
  const text = t.screen('before');
  t.box.focus();
  t.keyboard(true);
  t.slide(300);
  const slid = t.screen('before');
  await wait(450);
  assert.equal(t.screen('before'), slid);
  t.box.blur();
  t.slide(0);
  t.keyboard(false);
  await wait(450);
  assert.deepEqual([t.screen('before'), t.chat.scrollTop, t.room(), t.glides], [text, 6, '', []]);
  t.dispose();
});

test('from the box to a field in the chat with the keyboard up: the page is left to the phone', async () => {
  const t = phone();
  t.box.focus();
  t.keyboard(true);
  t.slide(300);
  await wait(450);
  t.field.focus();
  t.slide(150);
  await wait(450);
  assert.deepEqual([t.asked, value(t, '--vv-page-bottom')], [[], '700px']);
  t.dispose();
});

test('a page left slid when the keyboard has gone is put back, twice at most; another height that lasts is no keyboard', async () => {
  const t = phone();
  t.box.focus();
  t.keyboard(true);
  t.slide(300);
  await wait(450);
  t.box.blur();
  t.keyboard(false);
  for (let i = 0; i < 4; i += 1) { t.slide(14); await wait(400); }
  assert.deepEqual(t.asked, [0, 0]);
  t.slide(0);
  await wait(400);
  assert.equal(t.typing(), false);
  // A window made lower (an iPad): believed after a moment.
  t.window.innerHeight = 400;
  t.keyboard(true);
  assert.equal(value(t, '--vv-page-bottom'), '700px');
  await wait(850);
  assert.equal(value(t, '--vv-page-bottom'), '400px');
  // The phone is turned: believed at once.
  t.window.innerWidth = 844;
  t.viewport.height = 250;
  t.window.innerHeight = 250;
  t.listeners.resize();
  assert.equal(value(t, '--vv-page-bottom'), '250px');
  t.dispose();
});

test('a keyboard hidden by the button of Chrome leaves the message box at once, not when the page has come to rest', async () => {
  const t = phone();
  t.box.focus();
  t.viewport.height = 400;
  t.listeners.resize();
  await wait(20);
  t.viewport.height = 700;
  t.listeners.resize();
  assert.equal(t.document.activeElement, t.box, 'not before it is sure');
  await wait(90);
  assert.notEqual(t.document.activeElement, t.box);
  // One that only seemed to go (another keyboard took its place) leaves it alone.
  t.viewport.height = 700;
  await wait(1200);
  t.box.focus();
  t.viewport.height = 400;
  t.listeners.resize();
  t.viewport.height = 700;
  t.listeners.resize();
  t.viewport.height = 380;
  t.listeners.resize();
  await wait(90);
  assert.equal(t.document.activeElement, t.box);
  t.dispose();
});

test('Android makes the page lower for its keyboard: the app follows at once and stays fixed', async () => {
  const t = phone('Mozilla/5.0 (Linux; Android 16) Chrome/143 Mobile Safari/537.36');
  t.box.focus();
  t.window.innerHeight = 400;
  t.keyboard(true);
  assert.deepEqual([value(t, '--vv-page-bottom'), t.typing()], ['400px', false]);
  t.window.innerHeight = 700;
  t.keyboard(false);
  assert.equal(value(t, '--vv-page-bottom'), '700px');
  assert.deepEqual(t.glides, []);
  t.dispose();
});

test('the page a visitor sees, a finger on the page and a zoomed page are not put back', async () => {
  const start = () => { const t = phone(); t.slide(14); return t; };
  const visitor = start();
  visitor.document.body.insertAdjacentHTML('beforeend', '<div id="auth-container"></div>');
  const zoomed = start();
  zoomed.viewport.scale = 2;
  const finger = start();
  const touch = (type, touches) => { const event = new finger.window.Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(event, 'touches', { value: touches }); finger.document.body.dispatchEvent(event); };
  touch('touchstart', [{ clientX: 1, clientY: 1 }]);
  await wait(450);
  assert.deepEqual([visitor.asked.length, zoomed.asked.length, finger.asked.length], [0, 0, 0]);
  touch('touchend', []);
  await wait(450);
  assert.equal(finger.asked.length, 1, 'once the finger is gone');
  for (const t of [visitor, zoomed, finger]) t.dispose();
});

test('an iPhone writes nothing on <html> while something is typed in, and the height it tells while the page still slides back is not taken for more', () => {
  const chrome = page({ userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605 CriOS/130 Mobile Safari/604' });
  const dispose = installViewportLock(chrome.window, chrome.document);
  chrome.viewport.height = 450;
  chrome.document.getElementById('editor').focus();
  chrome.listeners.resize();
  assert.deepEqual([value(chrome, '--vv-bottom'), value(chrome, '--vv-top')], ['800px', '0px']);
  chrome.document.getElementById('editor').blur();
  chrome.viewport.height = 800;
  chrome.viewport.offsetTop = 146;
  chrome.listeners.resize();
  assert.equal(value(chrome, '--vv-bottom'), '800px', 'the search was 146 px too high for a moment');
  chrome.viewport.offsetTop = 0;
  chrome.viewport.height = 760;
  chrome.listeners.resize();
  assert.equal(value(chrome, '--vv-bottom'), '760px', 'a small change of height, or nothing typed in, is not a keyboard');
  dispose();

  const other = page();
  const end = installViewportLock(other.window, other.document);
  other.viewport.height = 450;
  other.document.getElementById('editor').focus();
  other.listeners.resize();
  assert.equal(value(other, '--vv-bottom'), '450px', 'elsewhere what is laid over the app ends where the seen area ends');
  end();
});

test('a page the person has zoomed is left as it is, and the lock lets go when it is taken off', () => {
  const t = page();
  const dispose = installViewportLock(t.window, t.document);
  t.viewport.scale = 2;
  t.listeners.resize();
  assert.equal(value(t, '--vv-bottom'), '');
  t.viewport.scale = 1;
  t.listeners.resize();
  assert.equal(value(t, '--vv-bottom'), '800px');
  dispose();
  assert.equal(value(t, '--vv-bottom'), '');
  assert.deepEqual(t.listeners, {});
});

test('the app and the start-up screen lie over what is seen on a phone, and the page does not bounce', () => {
  const css = readFileSync(new URL('../src/styles/layout.css', import.meta.url), 'utf8');
  assert.match(css, /html, body \{ overscroll-behavior: none; \}/);
  assert.match(css, /@media \(pointer: coarse\) \{\s*#app-container, html \[data-startup-skeleton\] \{\s*bottom: auto;\s*height: var\(--vv-bottom, 100%\);/);
  assert.match(css, /#app-container \{ height: var\(--vv-page-bottom, 100%\); \}\s*html\[data-typing\] #app-container \{ position: absolute; \}/, 'the app stands in the page only while something is typed in');
  assert.doesNotMatch(css, /--vv-top/, 'the app is not moved with the seen area');
  assert.match(css, /\[data-startup-skeleton\] \{ touch-action: none; overscroll-behavior: none; \}/);
});

test('a chat with nothing in it does not scroll, and one with messages keeps its few pixels of range', () => {
  const css = readFileSync(new URL('../src/styles/chat-edge-fade.css', import.meta.url), 'utf8');
  assert.match(css, /#message-list \{\s*min-height: calc\(100% \+ 6px\);\s*\}/);
  assert.match(css, /#message-list:has\(> \.chat-greeting-message:only-child\) \{\s*min-height: 0;\s*\}/);
});

// A finger moving on the page: the start, then one move, as a phone sends them.
const drag = (t, target, { fromY = 300, toY = 200, fromX = 100, toX = 100, fingers = 1 } = {}) => {
  const send = (type, x, y) => {
    const event = new t.window.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: Array.from({ length: fingers }, () => ({ clientX: x, clientY: y })) });
    target.dispatchEvent(event);
    return event;
  };
  send('touchstart', fromX, fromY);
  return send('touchmove', toX, toY).defaultPrevented;
};
// With the keyboard up the page is taller than what is seen (measured on an iPhone: 685 against 331).
const keyboardUp = (t) => {
  Object.defineProperty(t.root, 'scrollHeight', { configurable: true, value: 685 });
  t.document.getElementById('editor').focus();
  t.viewport.height = 331;
  t.listeners.resize();
};

test('with the keyboard up, a finger on something that does not scroll does not drag the whole page (the composer jumped with it)', () => {
  const t = page();
  installViewportLock(t.window, t.document);
  const text = t.document.getElementById('text');
  Object.defineProperty(t.root, 'scrollHeight', { configurable: true, value: 800 });
  assert.equal(drag(t, text), false, 'no keyboard: the page cannot be dragged anyway, nothing is held');
  keyboardUp(t);
  assert.equal(drag(t, text), true, 'up');
  assert.equal(drag(t, text, { fromY: 200, toY: 300 }), true, 'and down');
  assert.equal(drag(t, text, { fromX: 100, toX: 200, fromY: 300, toY: 290 }), false, 'a sideways move is left alone');
  assert.equal(drag(t, text, { fingers: 2 }), false, 'two fingers still zoom');
  t.viewport.scale = 2;
  assert.equal(drag(t, text), false, 'a zoomed page can still be moved around');
});

test('a listener that may stop a finger is there only while something is typed in: with one there a phone asks the page before it scrolls any list, and waits while the page is busy (NOU-283)', async () => {
  const t = page();
  const holding = new Set();
  const { addEventListener, removeEventListener } = t.document;
  t.document.addEventListener = function (type, run, options) { if (/^touch(start|move)$/.test(type) && options?.passive !== true) holding.add(run); return addEventListener.call(this, type, run, options); };
  t.document.removeEventListener = function (type, run, options) { holding.delete(run); return removeEventListener.call(this, type, run, options); };
  const dispose = installViewportLock(t.window, t.document);
  assert.equal(holding.size, 0, 'nothing typed in');
  const editor = t.document.getElementById('editor');
  editor.focus();
  assert.equal(holding.size, 1, 'before the keyboard is up');
  t.viewport.height = 331;
  t.listeners.resize();
  editor.blur();
  await wait(20);
  assert.equal(holding.size, 1, 'the keyboard is still going');
  t.viewport.height = 800;
  t.listeners.resize();
  assert.equal(holding.size, 0, 'gone');
  editor.focus();
  dispose();
  assert.equal(holding.size, 0, 'and nothing is left behind');
});

test('with the keyboard up, a box that can still scroll the way the finger goes still scrolls', () => {
  const t = page();
  installViewportLock(t.window, t.document);
  keyboardUp(t);
  t.document.body.insertAdjacentHTML('beforeend', '<div id="list" style="overflow-y: auto"><p id="row">row</p></div>');
  const list = t.document.getElementById('list');
  const row = t.document.getElementById('row');
  Object.defineProperty(list, 'scrollHeight', { configurable: true, value: 500 });
  Object.defineProperty(list, 'clientHeight', { configurable: true, value: 200 });
  list.scrollTop = 0;
  assert.equal(drag(t, row), false, 'at its top, the finger moving up scrolls the box on');
  assert.equal(drag(t, row, { fromY: 200, toY: 300 }), true, 'but moving down there is nothing left to scroll: the page would be dragged');
  list.scrollTop = 150;
  assert.equal(drag(t, row, { fromY: 200, toY: 300 }), false, 'off its top, both ways scroll the box');
});

test('the sign-in page (the home page) is a long page the person scrolls by touch: nothing is held there, and the lock returns once it is hidden', () => {
  const t = page();
  installViewportLock(t.window, t.document);
  t.document.body.insertAdjacentHTML('beforeend', '<div id="auth-container"></div>');
  const text = t.document.getElementById('text');
  keyboardUp(t);
  Object.defineProperty(t.root, 'scrollHeight', { configurable: true, value: 15000 });
  assert.equal(drag(t, text), false, 'the home page scrolls');
  t.document.getElementById('auth-container').style.display = 'none';
  assert.equal(drag(t, text), true, 'in the app the page is held again');
});

test('the panels over the app start where the seen area starts while a box is typed in with the keyboard up, and at the top otherwise', () => {
  const t = page();
  installViewportLock(t.window, t.document);
  assert.equal(value(t, '--vv-top'), '0px');
  t.document.getElementById('editor').focus();
  t.viewport.height = 330;
  t.viewport.offsetTop = 120;
  t.listeners.scroll();
  assert.equal(value(t, '--vv-top'), '120px');
  t.document.getElementById('editor').blur();
  t.listeners.resize();
  assert.equal(value(t, '--vv-top'), '0px', 'nothing typed in: the panels are at the top');
});

test('the message box opens to two rows as it is typed in: a chat that stood at its end stays there, one that was scrolled up is left where it is', async () => {
  const t = phone();
  // (The row the box took: the chat ends 44 px short of its end.)
  t.chat.scrollTop = 5000 - 550 - 44;
  t.box.focus();
  assert.equal(t.chat.scrollTop, 5000);
  t.box.blur();
  await wait(450);
  t.chat.scrollTop = 800;
  t.box.focus();
  assert.equal(t.chat.scrollTop, 800);
  t.dispose();
});
