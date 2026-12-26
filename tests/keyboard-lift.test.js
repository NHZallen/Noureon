import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';

import { installKeyboardLift, springAt, wayBetween } from '../src/app/runtime/features/keyboard-lift.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const phone = () => {
  const window = new Window({ url: 'https://example.test/', settings: { navigator: { userAgent: IPHONE } } });
  const listeners = {};
  window.visualViewport = { height: 700, offsetTop: 0, addEventListener: (name, fn) => { listeners[name] = fn; }, removeEventListener: () => {} };
  window.innerHeight = 700;
  window.requestAnimationFrame = (fn) => { fn(); return 1; };
  const document = window.document;
  document.body.innerHTML = '<div id="chat-container"><div id="message-list"><p></p></div></div><div id="input-bar-container"><div id="message-input" contenteditable="true" tabindex="0"></div></div>';
  const focus = window.HTMLElement.prototype.focus;
  const dispose = installKeyboardLift(window, document);
  const box = document.getElementById('message-input');
  const touch = (name, x, y) => {
    const event = new window.Event(name, { bubbles: true, cancelable: true });
    const list = [{ clientX: x, clientY: y }];
    Object.defineProperty(event, 'touches', { value: name === 'touchend' ? [] : list });
    box.dispatchEvent(event);
    return event;
  };
  return { window, document, box, touch, focus, dispose, bar: document.getElementById('input-bar-container'), tell: (height) => { window.visualViewport.height = height; listeners.resize(); } };
};

test('the trial moves the box itself: by a guess at once, by what the phone tells later, and back as the keyboard goes', async () => {
  const t = phone();
  assert.ok(t.document.documentElement.hasAttribute('data-kb-lift'));
  t.box.focus();
  assert.equal(t.document.activeElement, t.box);
  assert.deepEqual([t.box.style.transform, t.box.style.opacity], ['translateY(-2000px)', '0'], 'away until the keyboard is up');
  assert.equal(t.bar.style.translate, '0px -336px', 'the share of the page a keyboard is taken to cover');
  t.tell(400);
  await wait(5);
  assert.equal(t.bar.style.translate, '0px -300px', 'what the phone tells');
  assert.deepEqual([t.box.style.transform, t.box.style.opacity], ['', ''], 'and it is back');
  // The button of Chrome hides the keyboard and leaves the box the one that is typed in: the height is all that tells of it.
  t.tell(780);
  assert.equal(t.bar.style.translate, '');
  t.box.blur();
  t.tell(700);
  t.box.focus();
  assert.equal(t.bar.style.translate, '0px -300px', 'what it was the last time');
  t.dispose();
  assert.equal(t.window.HTMLElement.prototype.focus, t.focus);
  assert.equal(t.document.documentElement.hasAttribute('data-kb-lift'), false);
});

test('a press on the box is left to the phone, and what was written stays in sight while the field cannot be seen', async () => {
  const t = phone();
  t.box.textContent = 'a draft';
  t.touch('touchstart', 50, 600);
  assert.equal(t.box.style.opacity, '0', 'before the phone looks where it stands');
  assert.equal(t.bar.querySelectorAll('[aria-hidden="true"]').length, 1);
  assert.equal(t.document.getElementById('message-input'), t.box, 'the field is found first, not the copy');
  assert.equal(t.touch('touchend', 50, 600).defaultPrevented, false, 'the keyboard comes for a press of the phone only');
  // A finger that goes on is no press.
  t.dispose();
  const u = phone();
  u.box.textContent = 'a draft';
  u.touch('touchstart', 50, 600);
  u.touch('touchmove', 50, 640);
  assert.equal(u.box.style.opacity, '');
  assert.equal(u.bar.querySelectorAll('[aria-hidden="true"]').length, 0);
  u.dispose();
});

test('the window tells first that the keyboard goes; should it stay, the box goes back up', async () => {
  const t = phone();
  t.box.focus();
  t.tell(400);
  t.window.dispatchEvent(new t.window.Event('blur'));
  assert.equal(t.bar.style.translate, '', 'before the height is told');
  t.tell(700);
  await wait(320);
  assert.equal(t.bar.style.translate, '');
  t.box.blur();
  t.box.focus();
  t.tell(400);
  t.window.dispatchEvent(new t.window.Event('blur'));
  await wait(320);
  assert.equal(t.bar.style.translate, '0px -300px');
  t.dispose();
});

test('no keyboard comes (one of its own is attached): the box goes back to its place', async () => {
  const t = phone();
  t.box.focus();
  await wait(1200);
  assert.deepEqual([t.bar.style.translate, t.box.style.opacity], ['', '']);
  t.dispose();
});

test('the way is the spring of the keyboard, in even steps from place to place', () => {
  assert.equal(springAt(0), 0);
  // Measured picture by picture on Allen's iPhone: 189 of 342 points left after 63 ms, 46 after 147 ms.
  assert.ok(Math.abs((1 - springAt(63)) * 342 - 189) < 6);
  assert.ok(Math.abs((1 - springAt(147)) * 342 - 46) < 6);
  const way = wayBetween(0, 316);
  assert.deepEqual([way[0].translate, way.at(-1).translate], ['0px 0px', '0px -316px']);
  assert.ok(way.every((place) => place.easing === 'linear'));
});
