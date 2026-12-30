import assert from 'node:assert/strict';
import test from 'node:test';

import { createWaitingMessages, drawWaitingMessages } from '../src/app/runtime/messages/waiting-messages.js';

const TALL = 200;

/** A list of messages (200 high each once drawn) in a chat that shows 500 of it, and a clock that is moved by hand. */
function page(count, { height = 500, cost = 0 } = {}) {
  let time = 10_000;
  let timers = [];
  const listeners = {};
  const listen = (where) => (name, run) => { (listeners[`${where} ${name}`] ||= []).push(run); };
  const tell = (what, event = {}) => { for (const run of listeners[what] || []) run(event); };
  const win = {
    performance: { now: () => time },
    setTimeout: (run, ms) => { const one = { run, at: time + ms }; timers.push(one); return one; },
    clearTimeout: (one) => { timers = timers.filter((other) => other !== one); },
    addEventListener: listen('window')
  };
  const shown = (one) => one.drawn && !one.hidden;
  let chat;
  const elements = Array.from({ length: count }, (_, index) => ({
    index, hidden: false, drawn: false, isConnected: true,
    getBoundingClientRect() {
      if (!shown(this)) return { top: 0, bottom: 0 };
      const top = elements.slice(0, index).filter(shown).length * TALL - chat.scrollTop;
      return { top, bottom: top + TALL };
    }
  }));
  const list = { ownerDocument: { defaultView: win }, get offsetHeight() { return elements.filter(shown).length * TALL; } };
  chat = {
    clientHeight: height, scrollTop: 0, __readerGuard: { holding: false, lastScroll: 0, expected: null }, addEventListener: listen('chat'), contains: () => true, getBoundingClientRect: () => ({ top: 0, bottom: chat.clientHeight }),
    get scrollHeight() { return list.offsetHeight + 50; }
  };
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
  /** Moves the chat, as the reader does or by itself. */
  const scrollTo = (top) => { chat.scrollTop = top; tell('chat scroll'); };
  /** Whether a finger is on the chat, or it still coasts. */
  const reading = (is) => { chat.__readerGuard = { holding: is, holdStamp: Date.now() + 60_000, lastScroll: 0, expected: null }; if (is) tell('chat touchmove'); };
  return {
    waiting, elements, chat, order, run, toEnd, tell, scrollTo, reading, press: () => tell('window pointerdown'),
    get left() { return elements.filter((one) => !one.drawn).length; }, get done() { return done; }, get idle() { return timers.length === 0; },
    get drawn() { return elements.filter(shown).map((one) => one.index); }, at: (index) => elements[index].getBoundingClientRect().top
  };
}
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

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

test('of a long chat ten screens are drawn above the reader, and more only as they come near the first of them', () => {
  const t = page(400, { cost: 2 });
  t.waiting.show(t.elements);
  t.toEnd();
  t.run(5000);
  assert.ok(t.chat.scrollTop >= 5000 && t.chat.scrollTop < 5400, `ten screens and no more: ${t.chat.scrollTop}`);
  assert.deepEqual([t.done, t.idle], [1, true], 'nothing goes on by itself');
  const few = t.left;

  t.scrollTo(3500);
  t.run(1000);
  assert.equal(t.left, few, 'seven screens are enough');
  t.scrollTo(2900);
  const seen = t.drawn[Math.floor(2900 / TALL)];
  const place = t.at(seen);
  t.run(3000);
  assert.ok(t.left < few);
  assert.ok(t.chat.scrollTop >= 5000 && t.chat.scrollTop < 5400);
  assert.equal(t.at(seen), place, 'what is read stays where it is');
  assert.equal(t.idle, true);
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
  read.reading(true);
  read.run(1000);
  assert.equal(read.left, 36, 'not under a finger');
  read.chat.scrollTop = 40;
  read.run(200);
  assert.ok(read.left < 36, 'but before the top is reached');
});

test('a chat that scrolls by itself (to its end, to a message that was sent) is left alone until it stands', () => {
  const t = page(400);
  t.waiting.show(t.elements);
  t.toEnd();
  t.run(3000);
  t.waiting.reach(3);
  t.run(3000);
  t.press();
  t.reading(true);
  t.tell('window pointerdown', { target: { nodeType: 1 } });
  t.chat.contains = () => false;
  t.tell('window pointerdown', { target: { nodeType: 1 } });
  const before = t.left;
  t.scrollTo(t.at(t.drawn.filter((index) => index < 200).at(-1)) + t.chat.scrollTop - 300);
  t.run(3000);
  assert.equal(t.left, before, 'on its way past what is not drawn');
  t.reading(false);
  t.run(500);
  assert.ok(t.left < before);
});

test('a jump draws the message and what is around it, and what lies between is drawn from both sides as the reader comes near', () => {
  const t = page(400);
  t.waiting.show(t.elements);
  t.toEnd();
  t.run(5000);
  const newest = t.drawn;
  const last = t.at(399);
  drawWaitingMessages(100);
  assert.deepEqual(t.drawn, [...range(96, 106), ...newest], 'a screen and a half above it, two and a half below');
  assert.equal(t.at(399), last, 'what is seen does not move');

  t.scrollTo(t.at(100) + t.chat.scrollTop);
  t.run(300);
  assert.equal(t.drawn[0], 96, 'not on the way');
  t.run(5000);
  assert.equal(t.at(100), 0, 'and the message stays at the top of the chat');
  const old = t.drawn.filter((index) => index < newest[0]);
  assert.ok(old[0] <= 75 && old[0] > 65 && old.at(-1) >= 125 && old.at(-1) < 135, `ten screens on both sides: ${old[0]} to ${old.at(-1)}`);
  assert.deepEqual(old, range(old[0], old.at(-1)));

  // Down to where the two parts meet: what was between them comes, and the reader's place is kept.
  for (let turn = 0; turn < 40 && t.drawn.length < 400 - old[0]; turn += 1) {
    t.scrollTo(t.chat.scrollTop + 2000);
    const seen = t.drawn[Math.floor(t.chat.scrollTop / TALL)];
    const place = t.at(seen);
    t.run(2000);
    assert.equal(t.at(seen), place);
  }
  assert.deepEqual(t.drawn, range(old[0], 399), 'one piece again');
  drawWaitingMessages(200);
  assert.equal(t.drawn[0], old[0], 'one that is there needs nothing');
});

test('a chat that is drawn again where it stood has what it had', () => {
  const t = page(400);
  t.waiting.show(t.elements);
  t.toEnd();
  t.run(5000);
  const had = t.drawn;
  const except = t.waiting.waiting();
  assert.equal(except.length, 400 - had.length);
  for (const one of t.elements) one.drawn = false;
  t.waiting.show(t.elements, { except });
  assert.deepEqual(t.drawn, had);
  t.run(3000);
  assert.deepEqual([t.drawn, t.idle], [had, true]);
});

test('the printer, the search of the browser and the key to the top find what they need', () => {
  const t = page(300);
  const open = () => { for (const one of t.elements) one.drawn = false; t.waiting.show(t.elements); t.toEnd(); t.run(3000); };
  open();
  t.tell('window beforeprint');
  assert.equal(t.left, 0);
  open();
  t.tell('window keydown', { key: 'f' });
  assert.ok(t.left > 200, 'only the letter');
  t.tell('window keydown', { key: 'f', metaKey: true });
  assert.equal(t.left, 0);
  open();
  t.tell('window keydown', { key: 'Home', target: { closest: () => ({}) } });
  assert.equal(t.elements[0].drawn, false, 'in the message box it is the key of the box');
  t.tell('window keydown', { key: 'Home', target: { closest: () => null } });
  assert.equal(t.elements[0].drawn, true);
  assert.ok(t.left > 200);
});

test('whoever needs all of them has them at once, and another chat leaves none of the old ones waiting', () => {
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
