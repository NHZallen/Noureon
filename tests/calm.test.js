import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';

import { createCalm } from '../src/app/ui/motion/calm-queue.js';
import { whenCalm } from '../src/app/ui/motion/calm.js';

const phone = () => {
  const window = new Window({ url: 'https://example.test/' });
  window.document.body.innerHTML = '<div id="box" contenteditable="plaintext-only" tabindex="0"></div><p>words</p>';
  let now = 0;
  const timers = [];
  const win = { performance: { now: () => now }, setTimeout: (fn, ms) => { timers.push([now + ms, fn]); return timers.length; }, console: { warn: () => {} } };
  const pass = (ms) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a[0] - b[0]);
      if (!timers.length || timers[0][0] > end) break;
      const [at, fn] = timers.shift();
      now = at;
      fn();
    }
    now = end;
  };
  const touch = () => window.document.body.dispatchEvent(new window.Event('touchstart', { bubbles: true }));
  return { window, document: window.document, calm: createCalm(win, window.document), pass, touch, waiting: () => timers.length };
};

test('work done ahead waits until the hand has rested, and one piece is done at a time', () => {
  const t = phone();
  const done = [];
  t.calm(() => done.push('settings'));
  t.calm(() => { done.push('broken'); throw new Error('offline'); }, { quietMs: 900 });
  t.calm(() => done.push('pieces'), { quietMs: 900 });
  t.pass(700);
  t.touch();
  t.pass(700);
  assert.deepEqual(done, [], 'touched 0.7 s ago');
  t.pass(400);
  assert.deepEqual(done, ['broken']);
  t.pass(250);
  assert.deepEqual(done, ['broken', 'pieces'], 'one that fails keeps nothing back');
  t.pass(2000);
  assert.deepEqual(done, ['broken', 'pieces', 'settings']);
  assert.equal(t.waiting(), 0, 'nothing looks on when nothing waits');
});

test('while a field is typed in only small pieces are done, and only while the hand rests', () => {
  const t = phone();
  const done = [];
  t.document.getElementById('box').focus();
  t.calm(() => done.push('settings'));
  t.calm(() => done.push('small'), { quietMs: 900, typing: true });
  t.pass(10_000);
  assert.deepEqual(done, ['small']);
  t.document.getElementById('box').blur();
  t.pass(1000);
  assert.deepEqual(done, ['small'], 'the keyboard has only just gone');
  t.pass(3000);
  assert.deepEqual(done, ['small', 'settings']);
});

test('without a page it is done at once', () => {
  let ran = 0;
  whenCalm(() => { ran += 1; });
  assert.equal(ran, 1);
});
