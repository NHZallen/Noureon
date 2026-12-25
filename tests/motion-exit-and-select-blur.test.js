import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';

import { playExit } from '../src/app/ui/motion/exit-animation.js';
import { installTouchNow } from '../src/app/ui/motion/touch-now.js';
import { riseFromBelow } from '../src/app/ui/motion/page-rise.js';
import { installSelectBlur } from '../src/app/ui/forms/select-blur.js';

const page = ({ reduced = false, canAnimate = true } = {}) => {
  const window = new Window();
  window.matchMedia = (query) => ({ matches: reduced && /reduce/.test(query) });
  const element = window.document.createElement('div');
  window.document.body.append(element);
  const calls = [];
  if (canAnimate) element.animate = (...args) => { calls.push(args); return {}; };
  return { window, element, calls };
};

test('the way out is played unless less motion was asked for, the keyboard started the change, or the browser cannot animate', () => {
  const frames = [{ opacity: 1 }, { opacity: 0 }];
  const normal = page();
  assert.equal(playExit(normal.element, frames, { duration: 200 }), true);
  assert.deepEqual(normal.calls[0][1], { duration: 200, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'none' });
  // (It is seen while it goes: the state it is in already hides it.)
  assert.deepEqual(normal.calls[0][0], [{ visibility: 'visible', opacity: 1 }, { visibility: 'visible', opacity: 0 }]);
  const reduced = page({ reduced: true });
  assert.equal(playExit(reduced.element, frames), false);
  const instant = page();
  instant.window.document.documentElement.classList.add('is-instant');
  assert.equal(playExit(instant.element, frames), false);
  assert.equal(playExit(page({ canAnimate: false }).element, frames), false);
});

test('a page that comes from below is painted in its place first, unseen, and moves once', () => {
  const dialogOf = (options) => {
    const made = page(options);
    const dialog = made.window.document.createElement('div');
    made.window.document.body.append(dialog);
    dialog.append(made.element);
    return { ...made, dialog };
  };
  const rising = dialogOf();
  const frames = [];
  let cancelled = 0;
  rising.window.requestAnimationFrame = (callback) => frames.push(callback);
  rising.element.animate = (keyframes) => { rising.calls.push(keyframes); return { cancel: () => { cancelled += 1; } }; };
  riseFromBelow(rising.window, rising.dialog);
  assert.equal(rising.dialog.classList.contains('visible'), true, 'in the press itself');
  assert.deepEqual(rising.calls, [[{ opacity: 0.001 }, { opacity: 0.001 }]]);
  frames.shift()();
  assert.equal(rising.calls.length, 1, 'not before the first picture was shown');
  frames.shift()();
  assert.deepEqual([rising.calls[1][0].transform, cancelled, frames.length], ['translateY(100%)', 1, 0]);
  // One that was painted ahead moves at once.
  riseFromBelow(rising.window, rising.dialog, true);
  assert.deepEqual([rising.calls[2][0].transform, frames.length], ['translateY(100%)', 0]);
  const calm = dialogOf({ reduced: true });
  riseFromBelow(calm.window, calm.dialog);
  assert.deepEqual([calm.calls, calm.dialog.classList.contains('visible')], [[], true]);
});

test('a button that acts as it is touched does so once: the press that would follow the finger is not made', () => {
  const window = new Window();
  const { document } = window;
  document.body.innerHTML = '<div id="under"></div><button id="menu-toggle-btn"></button>';
  installTouchNow(document);
  const button = document.getElementById('menu-toggle-btn');
  let pressed = 0;
  button.addEventListener('click', () => { pressed += 1; });
  const touch = (fingers) => {
    const event = Object.assign(new window.Event('touchstart', { bubbles: true, cancelable: true }), { touches: Array.from({ length: fingers }, () => ({})) });
    button.dispatchEvent(event);
    return event.defaultPrevented;
  };
  assert.deepEqual([touch(1), pressed], [true, 1]);
  assert.deepEqual([touch(2), pressed], [false, 1], 'two fingers are not a press');
  button.disabled = true;
  assert.deepEqual([touch(1), pressed], [false, 1]);
});

test('choosing in a select takes the focus off it, and other fields are left alone', () => {
  const window = new Window();
  const { document } = window;
  document.body.innerHTML = '<select id="s"><option>a</option><option>b</option></select><input id="i">';
  installSelectBlur(document);
  const select = document.getElementById('s');
  const input = document.getElementById('i');
  select.focus();
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.notEqual(document.activeElement, select);
  input.focus();
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.equal(document.activeElement, input);
});

test('a select opened with a finger is marked until it loses the focus (no frame of focus), and one reached with the keyboard is not', () => {
  const window = new Window();
  const { document } = window;
  document.body.innerHTML = '<select id="s"><option>a</option></select>';
  installSelectBlur(document);
  const select = document.getElementById('s');
  select.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  assert.equal(select.dataset.pointer, '1');
  select.dispatchEvent(new window.Event('focusout', { bubbles: true }));
  assert.equal(select.dataset.pointer, undefined);
  select.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  select.dispatchEvent(new window.Event('keydown', { bubbles: true }));
  assert.equal(select.dataset.pointer, undefined, 'the keyboard brings the frame back');
});
