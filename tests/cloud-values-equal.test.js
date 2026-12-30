import assert from 'node:assert/strict';
import test from 'node:test';

import { cloudValuesEqual } from '../src/app/sync/cloud-sync-versioning.js';

// As it was written before: both sides with their fields in order, as text.
const inOrder = (value) => (Array.isArray(value) ? value.map(inOrder) : !value || typeof value !== 'object' ? value : Object.fromEntries(Object.keys(value).sort().map((key) => [key, inOrder(value[key])])));
const asText = (left, right) => JSON.stringify(inOrder(left)) === JSON.stringify(inOrder(right));

let seed = 7;
const random = (below) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % below; };
const leaves = [null, undefined, 0, -0, 1, 1.5, NaN, Infinity, '', 'a', '1', 'null', true, false, () => 1, Symbol.for('s'), new Date(0)];
const make = (depth) => {
  const kind = random(depth > 0 ? 6 : 4);
  if (kind < 4) return leaves[random(leaves.length)];
  if (kind === 4) return Array.from({ length: random(4) }, () => make(depth - 1));
  return Object.fromEntries(Array.from({ length: random(5) }, () => ['abcdef'[random(6)], make(depth - 1)]));
};
/** The same with its fields in another order, and now and then one thing changed. */
const vary = (value) => {
  if (random(25) === 0) return make(1);
  if (Array.isArray(value)) return value.map(vary);
  if (!value || typeof value !== 'object' || value instanceof Date) return value;
  const fields = Object.entries(value).map(([key, one]) => [key, vary(one)]);
  if (random(12) === 0) fields.push(['g', undefined]);
  return Object.fromEntries(fields.reverse());
};

test('two values are equal exactly when they would be stored as the same text, whatever the order of their fields', () => {
  let equal = 0;
  for (let turn = 0; turn < 20_000; turn += 1) {
    const left = make(3);
    const right = random(5) ? vary(left) : make(3);
    const expected = asText(left, right);
    if (expected) equal += 1;
    assert.equal(cloudValuesEqual(left, right), expected, `turn ${turn}`);
  }
  assert.ok(equal > 5000 && equal < 19_000, `both answers were tried: ${equal}`);
});
