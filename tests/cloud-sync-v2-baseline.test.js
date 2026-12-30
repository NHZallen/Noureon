import assert from 'node:assert/strict';
import test from 'node:test';

const moduleUrl = new URL('../src/app/sync/cloud-sync-v2-baseline.js', import.meta.url);
const baselineModule = await import(moduleUrl).catch(() => null);

function subject() {
  assert.ok(baselineModule, 'cloud-sync-v2-baseline module must exist');
  return baselineModule;
}

const userId = '11111111-1111-4111-8111-111111111111';

test('remote baselines are versioned owner scoped and bigint safe', () => {
  const {
    CLOUD_SYNC_BASELINE_VERSION,
    createRemoteBaseline,
    validateRemoteBaseline
  } = subject();
  const baseline = createRemoteBaseline({
    userId,
    watermark: 42,
    rows: { folders: [], conversations: [], messages: [], astras: [], tombstones: [] }
  });

  assert.equal(baseline.version, CLOUD_SYNC_BASELINE_VERSION);
  assert.equal(baseline.userId, userId);
  assert.equal(baseline.watermark, '42');
  assert.deepEqual(validateRemoteBaseline(JSON.stringify(baseline), { userId }), baseline);
  assert.equal(validateRemoteBaseline(baseline, { userId: 'another-user' }), null);
  assert.equal(validateRemoteBaseline({ ...baseline, version: 999 }, { userId }), null);
  assert.equal(validateRemoteBaseline({ ...baseline, watermark: Number.MAX_SAFE_INTEGER + 1 }, { userId }), null);
});

test('snapshot baselines deduplicate rows deterministically without mutating input', () => {
  const { createRemoteBaseline } = subject();
  const rows = {
    folders: [
      { id: 'folder-b', sync_seq: 2, name: 'B' },
      { id: 'folder-a', sync_seq: 1, name: 'old A' },
      { id: 'folder-a', sync_seq: 3, name: 'new A' }
    ],
    conversations: [],
    messages: [],
    astras: [],
    tombstones: []
  };
  const original = structuredClone(rows);

  const baseline = createRemoteBaseline({ userId, watermark: '3', rows });

  assert.deepEqual(baseline.rows.folders.map(row => [row.id, row.name]), [
    ['folder-b', 'B'],
    ['folder-a', 'new A']
  ]);
  assert.deepEqual(rows, original);
});

test('baseline rows normalize bigint sequences into JSON-safe strings', () => {
  const { createRemoteBaseline } = subject();
  const baseline = createRemoteBaseline({
    userId,
    watermark: 42n,
    rows: {
      folders: [{ id: 'folder-1', user_id: userId, sync_seq: 42n }],
      conversations: [],
      messages: [],
      astras: [],
      tombstones: []
    }
  });

  assert.equal(baseline.rows.folders[0].sync_seq, '42');
  assert.doesNotThrow(() => JSON.stringify(baseline));
});
