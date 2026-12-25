import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';

import { DEEP, createKeyboardSwipe } from '../src/app/runtime/features/keyboard-swipe.js';

// A phone of 850 px whose keyboard begins at 510: the message box ends just above it, the chat stands above the box (Allen's drawing of 2026-12-25: red is the chat, green the edge of the keyboard,
// blue the box and all below it).
const phone = ({ up = true } = {}) => {
  const window = new Window({ url: 'https://example.test/' });
  const { document } = window;
  window.visualViewport = { pageTop: 0, height: 510 };
  document.body.innerHTML = '<p id="text"></p><div id="input-bar-container"><div class="input-wrapper"><div id="message-input" contenteditable="true"></div></div></div>';
  document.documentElement.getBoundingClientRect = () => ({ top: 0 });
  const editor = document.getElementById('message-input');
  document.querySelector('.input-wrapper').getBoundingClientRect = () => ({ top: 405, bottom: 500 });
  const swipe = createKeyboardSwipe(window, document, { isUp: () => up && document.activeElement === editor });
  editor.focus();
  const seen = [];
  editor.addEventListener('blur', () => seen.push('goes'));
  editor.addEventListener('focus', () => seen.push('comes'));
  let time = 0;
  /** A finger that starts on `from` and goes through `places`, `ms` between two of them. */
  const pull = (from, places, ms = 16) => {
    const event = (type, y) => ({ type, target: document.getElementById(from), timeStamp: time, touches: type === 'touchend' ? [] : [{ clientY: y }] });
    swipe.start(event('touchstart', places[0]));
    for (const y of places.slice(1)) {
      time += ms;
      swipe.move(event('touchmove', y));
    }
    const during = [...seen];
    time += ms;
    swipe.end(event('touchend'));
    return { during, seen: [...seen] };
  };
  return { document, editor, pull };
};

test('a finger that comes down from the chat takes the keyboard as it reaches its edge, not before', () => {
  assert.deepEqual(phone().pull('text', [200, 260, 330, 400, 480]).seen, [], 'over the message box, but not at the keyboard');
  assert.deepEqual(phone().pull('text', [200, 300, 400, 495, 530, 560]).during, ['goes'], 'at once, with the finger still down');
});

test('a slow finger has a little way to turn back, and takes the keyboard when it is let go there or goes deeper', () => {
  const slow = [480, 490, 502, 510, 514];
  assert.deepEqual(phone().pull('text', [300, ...slow, 505, 490, 460], 60).seen, [], 'it went up again');
  const let_go = phone().pull('text', [300, 380, 440, ...slow], 60);
  assert.deepEqual([let_go.during, let_go.seen], [[], ['goes']]);
  assert.deepEqual(phone().pull('text', [300, 380, 440, ...slow, 524, 500 + DEEP], 60).during, ['goes']);
});

test('one that turns back after the keyboard began to go gets it again as it is let go', () => {
  const { document, editor, pull } = phone();
  assert.deepEqual(pull('text', [300, 420, 540, 600, 500, 380]).seen, ['goes', 'comes']);
  assert.equal(document.activeElement, editor);
});

test('a finger that starts on the message box or below does nothing, nor does one with no keyboard', () => {
  assert.deepEqual(phone().pull('message-input', [450, 560, 700]).seen, []);
  assert.deepEqual(phone().pull('text', [420, 560, 700]).seen, [], 'beside the box');
  assert.deepEqual(phone({ up: false }).pull('text', [200, 400, 700]).seen, []);
});
