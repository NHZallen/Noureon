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
    addEventListener: (name, fn) => { listeners[name] = fn; },
    removeEventListener: (name) => { delete listeners[name]; }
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

// What Allen's iPhone did (2026-12-25): with the keyboard up the page itself was scrolled by 14, and a fixed app was not taken along, so the caret stood under the words.
test('the app ends where the seen area ends in the page, and what the phone scrolled the page by is taken back once it rests', async () => {
  const t = page();
  const asked = [];
  t.window.scrollTo = (x, y) => { asked.push([x, y]); t.window.scrollY = y; t.viewport.pageTop = y; };
  const dispose = installViewportLock(t.window, t.document);
  t.document.getElementById('editor').focus();
  const slide = () => { t.viewport.height = 450; t.viewport.offsetTop = 0; t.viewport.pageTop = 14; t.window.scrollY = 14; t.listeners.scroll(); };
  slide();
  assert.equal(value(t, '--vv-bottom'), '450px', 'on the screen');
  assert.equal(value(t, '--vv-page-bottom'), '464px', 'and in the page, which is 14 further');
  assert.deepEqual(asked, [], 'not while it still moves');
  const rest = () => new Promise((resolve) => setTimeout(resolve, 260));
  await rest();
  assert.deepEqual(asked, [[0, 0]]);
  assert.equal(value(t, '--vv-page-bottom'), '450px');

  // A phone that insists is let be after the second time; a box typed in anew is another matter.
  for (let i = 0; i < 3; i += 1) { slide(); await rest(); }
  assert.equal(asked.length, 2);
  t.document.getElementById('editor').blur();
  await rest();
  assert.equal(asked.length, 3, 'when the keyboard goes the page is put back in any case');
  t.document.getElementById('editor').focus();
  slide();
  await rest();
  assert.equal(asked.length, 4);
  dispose();
});

test('the page a visitor sees, a finger on the page and a zoomed page are not put back', async () => {
  const rest = () => new Promise((resolve) => setTimeout(resolve, 260));
  const start = () => { const t = page(); t.asked = 0; t.window.scrollTo = () => { t.asked += 1; t.window.scrollY = 0; }; t.dispose = installViewportLock(t.window, t.document); t.window.scrollY = 14; return t; };
  const visitor = start();
  visitor.document.body.insertAdjacentHTML('beforeend', '<div id="auth-container"></div>');
  visitor.listeners.scroll();
  const zoomed = start();
  zoomed.listeners.scroll();
  zoomed.viewport.scale = 2;
  const finger = start();
  const touch = (type, touches) => { const event = new finger.window.Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(event, 'touches', { value: touches }); finger.document.body.dispatchEvent(event); };
  touch('touchstart', [{ clientX: 1, clientY: 1 }]);
  finger.listeners.scroll();
  await rest();
  assert.deepEqual([visitor.asked, zoomed.asked, finger.asked], [0, 0, 0]);
  touch('touchend', []);
  await rest();
  assert.equal(finger.asked, 1, 'once the finger is gone');
  for (const t of [visitor, zoomed, finger]) t.dispose();
});

test('Chrome on iPhone keeps its own bar over the foot of the page while a box is typed in: that much is left free, and only then', () => {
  const chrome = page({ userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605 CriOS/130 Mobile Safari/604' });
  installViewportLock(chrome.window, chrome.document);
  chrome.viewport.height = 450;
  chrome.document.getElementById('editor').focus();
  chrome.listeners.resize();
  assert.equal(value(chrome, '--vv-bottom'), '402px');

  const safari = page();
  installViewportLock(safari.window, safari.document);
  safari.viewport.height = 450;
  safari.document.getElementById('editor').focus();
  safari.listeners.resize();
  assert.equal(value(safari, '--vv-bottom'), '450px', 'other browsers have no such bar');

  chrome.document.getElementById('editor').blur();
  chrome.viewport.height = 760;
  chrome.listeners.resize();
  assert.equal(value(chrome, '--vv-bottom'), '760px', 'a small change of height, or nothing typed in, is not a keyboard');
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
  assert.match(css, /#app-container \{ position: absolute; height: var\(--vv-page-bottom, 100%\); \}/, 'the app stands in the page: a fixed one is left behind when an iPhone scrolls the page');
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
  t.viewport.height = 331;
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
