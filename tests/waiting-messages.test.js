import assert from 'node:assert/strict';
import test from 'node:test';

import { createWaitingMessages, drawWaitingMessages } from '../src/app/runtime/messages/waiting-messages.js';

/** A list of messages (200 high each once drawn) in a chat that shows 500 of it, and a clock that is moved by hand. */
function page(count, { height = 500, cost = 0 } = {}) {
  let time = 0;
  let timers = [];
  const listeners = {};
  const win = {
    performance: { now: () => time },
    setTimeout: (run, ms) => { const one = { run, at: time + ms }; timers.push(one); return one; },
    clearTimeout: (one) => { timers = timers.filter((other) => other !== one); },
    addEventListener: (name, run) => { listeners[name] = run; }
  };
  const elements = Array.from({ length: count }, (_, index) => ({ index, hidden: false, drawn: false }));
  const list = { ownerDocument: { defaultView: win }, get offsetHeight() { return elements.filter((one) => one.drawn && !one.hidden).length * 200; } };
  const chat = { clientHeight: height, scrollTop: 0, addEventListener: () => {}, get scrollHeight() { return list.offsetHeight + 50; } };
  const order = [];
  let done = 0;
  const waiting = createWaitingMessages({ list, chat, draw: (one) => { one.drawn = true; time += cost; order.push(one.index); }, onDrawn: () => { done += 1; } });
  const run = (ms) => {
    const until = time + ms;
    for (;;) {
      const next = timers.filter((one) => one.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      timers = timers.filter((one) => one !== next);
      time = Math.max(time, next.at);
      next.run();
    }
    time = Math.max(time, until);
  };
  const toEnd = () => { chat.scrollTop = chat.scrollHeight - chat.clientHeight; };
  return { waiting, elements, chat, order, run, toEnd, press: () => listeners.pointerdown(), get left() { return elements.filter((one) => !one.drawn).length; }, get done() { return done; }, get idle() { return timers.length === 0; } };
}

test('what is seen is drawn with the chat, from its end, and the rest afterwards from the newest to the oldest without moving it', () => {
  const t = page(20, { cost: 5 });
  t.waiting.show(t.elements);
  assert.deepEqual(t.order, [19, 18, 17, 16], 'a screen and a half');
  assert.ok(t.elements.slice(0, 16).every((one) => one.hidden), 'the others are not shown yet');
  t.toEnd();
  const fromEnd = t.chat.scrollHeight - t.chat.scrollTop;
  t.run(100);
  assert.equal(t.left, 16, 'the chat comes in first');
  t.run(220);
  assert.ok(t.left < 16 && t.left > 10, `a few at a time: ${t.left}`);
  assert.equal(t.chat.scrollHeight - t.chat.scrollTop, fromEnd);
  t.run(2000);
  assert.deepEqual(t.order, Array.from({ length: 20 }, (_, index) => 19 - index));
  assert.ok(t.elements.every((one) => !one.hidden));
  assert.equal(t.chat.scrollHeight - t.chat.scrollTop, fromEnd, 'the end stays where it was');
  assert.deepEqual([t.done, t.idle], [1, true]);
});

test('a short chat, and one that is not laid out, are drawn whole', () => {
  const short = page(3);
  short.waiting.show(short.elements);
  assert.deepEqual([short.left, short.idle], [0, true]);
  const nowhere = page(12, { height: 0 });
  nowhere.waiting.show(nowhere.elements);
  assert.equal(nowhere.left, 0);
});

test('it waits for a hand that presses or types, and for a reader who scrolls unless they come to the top', () => {
  const t = page(40);
  t.waiting.show(t.elements);
  t.toEnd();
  t.run(200);
  t.press();
  t.run(500);
  assert.equal(t.left, 36, 'not while something was just pressed');
  t.run(300);
  assert.ok(t.left < 36);

  const read = page(40);
  read.waiting.show(read.elements);
  read.toEnd();
  read.chat.clientHeight = 100;
  read.chat.__readerGuard = { holding: true, holdStamp: Date.now(), lastScroll: 0, expected: null };
  read.run(1000);
  assert.equal(read.left, 36, 'not under a finger');
  read.chat.scrollTop = 40;
  read.run(200);
  assert.ok(read.left < 36, 'but before the top is reached');
});

test('whoever looks for a message has all of them at once, and another chat leaves none of the old ones waiting', () => {
  const t = page(30);
  t.waiting.show(t.elements);
  t.toEnd();
  drawWaitingMessages();
  assert.deepEqual([t.left, t.done, t.idle], [0, 1, true]);
  drawWaitingMessages();
  assert.equal(t.done, 1);

  const other = page(30);
  other.waiting.show(other.elements);
  other.waiting.drop();
  other.run(3000);
  assert.deepEqual([other.left, other.done], [26, 0]);
});
