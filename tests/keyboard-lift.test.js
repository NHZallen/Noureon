import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';

import { installKeyboardLift, springAt, wayFrom } from '../src/app/runtime/features/keyboard-lift.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const phone = () => {
  const window = new Window({ url: 'https://example.test/', settings: { navigator: { userAgent: IPHONE } } });
  const listeners = {};
  window.visualViewport = { height: 700, offsetTop: 0, addEventListener: (name, fn) => { listeners[name] = fn; }, removeEventListener: () => {} };
  window.innerHeight = 700;
  const document = window.document;
  document.body.innerHTML = '<main id="chat-workspace"><div id="chat-container"><div id="message-list"><p></p><input id="field"></div></div><div id="input-bar-container"><div id="message-input" contenteditable="true" tabindex="0"></div></div></main><div id="project"></div>';
  const dispose = installKeyboardLift(window, document);
  const box = document.getElementById('message-input');
  const touch = (name, x, y) => {
    const event = new window.Event(name, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: name === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
    box.dispatchEvent(event);
    return event;
  };
  const bar = document.getElementById('input-bar-container');
  return { window, document, box, bar, touch, dispose, up: () => bar.style.top, looksAfter: () => document.documentElement.hasAttribute('data-kb-lift'), tell: (height) => { window.visualViewport.height = height; listeners.resize(); } };
};

test('the box goes up by a guess at once, by what the phone tells later, and back as the keyboard goes', async () => {
  const t = phone();
  assert.ok(t.looksAfter());
  t.box.focus();
  assert.equal(t.document.activeElement, t.box);
  assert.deepEqual([t.box.style.transform, t.box.style.opacity], ['translateY(-2000px)', '0'], 'away until the keyboard is up');
  assert.equal(t.up(), '-336px', 'the share of the page a keyboard is taken to cover');
  t.tell(400);
  await wait(5);
  assert.equal(t.up(), '-300px', 'what the phone tells');
  assert.deepEqual([t.box.style.transform, t.box.style.opacity], ['', ''], 'and it is back');
  // The button of Chrome hides the keyboard and leaves the box the one that is typed in: the height is all that tells of it.
  t.tell(780);
  assert.deepEqual([t.up(), t.bar.style.position], ['', ''], 'nothing is left on it');
  t.box.blur();
  t.tell(700);
  t.box.focus();
  assert.equal(t.up(), '-300px', 'what it was the last time');
  t.dispose();
  assert.equal(Object.hasOwn(t.box, 'focus'), false);
  assert.deepEqual([t.looksAfter(), t.up(), t.box.style.opacity], [false, '', '']);
});

test('a press on the box is left to the phone, and what was written stays in sight while the field cannot be seen', () => {
  const t = phone();
  t.box.textContent = 'a draft';
  t.touch('touchstart', 50, 600);
  assert.equal(t.box.style.opacity, '0', 'before the phone looks where it stands');
  assert.equal(t.bar.querySelectorAll('[aria-hidden="true"]').length, 1);
  assert.equal(t.document.getElementById('message-input'), t.box, 'the field is found first, not the copy');
  assert.equal(t.touch('touchend', 50, 600).defaultPrevented, false, 'the keyboard comes for a press of the phone only');
  // A finger that goes on is no press.
  t.touch('touchmove', 50, 640);
  assert.deepEqual([t.box.style.opacity, t.bar.querySelectorAll('[aria-hidden="true"]').length], ['', 0]);
  // Written before the keyboard was told of: it has to be seen.
  t.box.focus();
  assert.equal(t.box.style.opacity, '0');
  // (What the page puts in is shown by the copy, and the field stays away: tests/browser/phone-keyboard.e2e.js.)
  t.box.textContent = 'put in';
  t.box.dispatchEvent(new t.window.Event('input', { bubbles: true }));
  assert.deepEqual([t.box.style.opacity, [...t.bar.querySelectorAll('[aria-hidden="true"]')].map((one) => one.textContent)], ['0', ['put in']]);
  const typed = new t.window.Event('input', { bubbles: true });
  Object.defineProperty(typed, 'isTrusted', { value: true });
  t.box.dispatchEvent(typed);
  assert.deepEqual([t.box.style.opacity, t.bar.querySelectorAll('[aria-hidden="true"]').length], ['', 0]);
  t.dispose();
});

test('the window tells first that the keyboard goes; should it stay, the box goes back up', async () => {
  const t = phone();
  t.box.focus();
  t.tell(400);
  t.window.dispatchEvent(new t.window.Event('blur'));
  assert.equal(t.up(), '', 'before the height is told');
  t.tell(700);
  await wait(320);
  assert.equal(t.up(), '');
  t.box.blur();
  t.box.focus();
  t.tell(400);
  t.window.dispatchEvent(new t.window.Event('blur'));
  await wait(320);
  assert.equal(t.up(), '-300px');
  t.dispose();
});

test('no keyboard comes (one of its own is attached): the box goes back, and the next time it is not moved for nothing', async () => {
  const t = phone();
  t.box.focus();
  await wait(1200);
  assert.deepEqual([t.up(), t.box.style.opacity], ['', '']);
  t.box.blur();
  t.box.focus();
  assert.equal(t.up(), '');
  // One that comes after all is followed, and known from then on.
  t.tell(400);
  assert.equal(t.up(), '-300px');
  t.tell(700);
  t.box.blur();
  t.box.focus();
  assert.equal(t.up(), '-300px');
  t.dispose();
});

test('asked for with no finger on the screen (after a file): the box waits for the keyboard to be told of, and none coming is not remembered', async () => {
  const t = phone();
  const ask = () => {
    t.box.dataset.unpressed = '';
    t.box.focus();
    delete t.box.dataset.unpressed;
  };
  ask();
  assert.deepEqual([t.up(), t.box.style.opacity], ['', '0'], 'not moved for a keyboard that may not come');
  await wait(1200);
  assert.deepEqual([t.up(), t.box.style.opacity], ['', '']);
  t.box.blur();
  t.box.focus();
  assert.equal(t.up(), '-336px', 'the next press is lifted for as before');
  t.tell(400);
  t.tell(700);
  t.box.blur();
  // One that does come is followed.
  ask();
  assert.equal(t.up(), '');
  t.tell(400);
  assert.equal(t.up(), '-300px');
  t.dispose();
});

test('with the keyboard up for another field, and in another page the box was lent to, the slide of the phone does it all', () => {
  const t = phone();
  t.document.getElementById('field').focus();
  t.tell(400);
  t.box.focus();
  assert.deepEqual([t.looksAfter(), t.up(), t.box.style.opacity], [false, '', '']);
  t.tell(700);
  t.box.blur();
  assert.equal(t.looksAfter(), true, 'the next press is one of its own again');
  t.box.focus();
  t.tell(400);
  assert.equal(t.up(), '-300px');
  // Lent while it is typed in: nothing of its place in the chat goes along.
  t.document.getElementById('project').append(t.bar);
  t.box.blur();
  t.box.focus();
  assert.deepEqual([t.up(), t.bar.style.position, t.box.style.opacity], ['', '', '']);
  t.dispose();
});

test('the way is the spring of the keyboard, in even steps from place to place', () => {
  assert.equal(springAt(0), 0);
  // Measured picture by picture on Allen's iPhone: 189 of 342 points left after 63 ms, 46 after 147 ms.
  assert.ok(Math.abs((1 - springAt(63)) * 342 - 189) < 6);
  assert.ok(Math.abs((1 - springAt(147)) * 342 - 46) < 6);
  const way = wayFrom(316);
  assert.deepEqual([way[0].translate, way.at(-1).translate], ['0px 316px', '0px 0px']);
  assert.ok(way.every((place) => place.easing === 'linear'));
});
