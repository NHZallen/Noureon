import assert from 'node:assert/strict';
import test from 'node:test';

import { createHands, keyOf, strokesOf } from '../extension/src/hands.js';

test('a text is typed letter by letter; an emoji is one letter; a long one comes in pieces and loses nothing', () => {
  assert.deepEqual(strokesOf('Hi 王👨‍👩‍👧!'), ['H', 'i', ' ', '王', '👨‍👩‍👧', '!']);
  const long = 'abcdefg '.repeat(250);
  const pieces = strokesOf(long);
  assert.ok(pieces.length <= 90 && pieces.length > 60);
  assert.equal(pieces.join(''), long);
});

test('what stands on a key is typed with that key, the rest comes as from an input method', () => {
  assert.deepEqual(keyOf('a'), { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65 });
  assert.deepEqual(keyOf('A'), { key: 'A', code: 'KeyA', windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65, modifiers: 8 });
  assert.deepEqual(keyOf('@'), { key: '@', code: 'Digit2', windowsVirtualKeyCode: 50, nativeVirtualKeyCode: 50, modifiers: 8 });
  for (const one of ['王', '\n', 'é', 'ab']) assert.equal(keyOf(one), null, one);
});

test('the arrow goes to a thing on a way, and presses it a moment after it is there', async () => {
  const sent = [];
  const hands = createHands({ raw: async (_tab, method, params) => { sent.push(params); return {}; }, draw: async () => {}, isSeen: async () => true });
  await hands.mouse(1, { type: 'mouseMoved', x: 400, y: 300 });
  const way = sent.map(({ x }) => x);
  assert.ok(way.length > 5 && way.every((x, at) => !at || x >= way[at - 1]) && way.at(-1) < 400, String(way));
  const before = Date.now();
  await hands.mouse(1, { type: 'mousePressed', x: 400, y: 300 });
  assert.ok(Date.now() - before >= 85);
});
