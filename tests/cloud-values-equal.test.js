import assert from 'node:assert/strict';
import test from 'node:test';

import { cloudValuesEqual } from '../src/app/sync/cloud-sync-versioning.js';
import { applyRemoteDeltaPage, createRemoteBaseline, validateRemoteBaseline } from '../src/app/sync/cloud-sync-v2-baseline.js';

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

const userId = '11111111-1111-4111-8111-111111111111';
const rows = () => ({
  folders: [{ id: 'f1', sync_seq: '1', name: 'F' }],
  conversations: [{ id: 'c1', sync_seq: '2', folder_id: 'f1' }, { id: 'c2', sync_seq: '3', folder_id: null }],
  messages: [{ id: 'm1', sync_seq: '4', conversation_id: 'c1', parts: [{ text: 'x' }] }, { id: 'm2', sync_seq: '5', conversation_id: 'c2', parts: [] }],
  astras: [],
  tombstones: []
});

test('a start at which nothing changed in the cloud leaves the stored rows as they are, without copying them', () => {
  const stored = validateRemoteBaseline(JSON.stringify(createRemoteBaseline({ userId, watermark: '5', rows: rows() })), { userId });
  const after = applyRemoteDeltaPage(stored, { changes: [], next_seq: '5', has_more: false });
  assert.ok(after === stored);
  assert.throws(() => applyRemoteDeltaPage(stored, { changes: [], next_seq: '6', has_more: false }), /next_seq/);
  assert.throws(() => applyRemoteDeltaPage({ ...stored, rows: { ...stored.rows, messages: [{ id: '' }] } }, { changes: [], next_seq: '5', has_more: false }), /invalid/);
});

test('a page of changes makes a new baseline and leaves the one before as it was', () => {
  const before = createRemoteBaseline({ userId, watermark: '5', rows: rows() });
  const kept = structuredClone(before);
  const after = applyRemoteDeltaPage(before, { changes: [
    { collection: 'messages', sync_seq: '6', row: { id: 'm1', conversation_id: 'c1', parts: [{ text: 'y' }] } },
    { collection: 'tombstones', sync_seq: '7', row: { entity_type: 'folder', entity_id: 'f1' } },
    { collection: 'tombstones', sync_seq: '8', row: { entity_type: 'conversation', entity_id: 'c2' } }
  ], next_seq: '8', has_more: false });
  assert.deepEqual(before, kept);
  assert.equal(after.watermark, '8');
  assert.deepEqual(after.rows.conversations, [{ id: 'c1', sync_seq: '2', folder_id: null }]);
  assert.deepEqual(after.rows.messages.map((row) => [row.id, row.parts[0].text, row.sync_seq]), [['m1', 'y', '6']]);
  assert.deepEqual(after.rows.folders, []);
  assert.deepEqual(after.rows.tombstones.map((row) => row.sync_seq), ['7', '8']);
});
