import assert from 'node:assert/strict';
import test from 'node:test';

import { createComputerStore } from '../../server/computers/store.js';

// The computers connected with the browser extension (docs/superpowers/specs/2027-01-02-browser-extension-design.md §4).

const device = (at) => `223e4567-e89b-12d3-a456-4266141740${String(at).padStart(2, '0')}`;

function world() {
  const clock = { t: Date.UTC(2027, 0, 2, 12) };
  const rows = [];
  let writes = 0;
  const holds = (row, filters) => Object.entries(filters).every(([column, condition]) => (condition === 'is.null' ? row[column] == null : `eq.${row[column]}` === condition));
  const db = {
    async select(_table, { filters, limit }) { return rows.filter((row) => holds(row, filters)).sort((a, b) => b.last_used_at.localeCompare(a.last_used_at)).slice(0, limit).map((row) => ({ ...row })); },
    async upsert(_table, values) {
      writes += 1;
      const row = rows.find((one) => one.user_id === values.user_id && one.device === values.device);
      if (row) Object.assign(row, values); else rows.push({ name: '', disconnected_at: null, last_used_at: new Date(clock.t).toISOString(), ...values });
    },
    async remove(_table, filters) { const at = rows.findIndex((row) => holds(row, filters)); if (at >= 0) rows.splice(at, 1); }
  };
  return { clock, rows, store: createComputerStore({ db, now: () => clock.t }), writes: () => writes };
}

test('a computer works only after the person connected it, and again only after they connected it once more', async () => {
  const { store, clock, writes } = world();
  assert.equal(await store.admit('ann', device(1), { name: 'Chrome · Windows' }), false);
  assert.deepEqual(await store.list('ann'), [], 'asking alone writes nothing');
  assert.equal(await store.admit('ann', device(1), { name: 'Chrome · Windows', connect: true }), true);
  assert.equal(await store.admit('ann', device(1), { name: 'Chrome · Windows' }), true);
  assert.equal(writes(), 1, 'the time of the last use is not written at every look');
  clock.t += 20 * 60 * 1000;
  await store.admit('ann', device(1), { name: 'Edge · Windows' });
  assert.deepEqual(await store.list('ann'), [{ device: device(1), name: 'Edge · Windows', lastUsedAt: new Date(clock.t).toISOString() }]);
  assert.deepEqual(await store.list('bob'), []);
  assert.equal(await store.admit('bob', device(1)), false, 'the same computer with another account is asked about too');
  await store.disconnect('ann', device(1));
  assert.deepEqual(await store.list('ann'), []);
  assert.equal(await store.admit('ann', device(1)), false);
  assert.equal(await store.admit('ann', device(1), { connect: true }), true);
});

test('the computers that were not used for longest go when there are too many', async () => {
  const { store, clock, rows } = world();
  for (let at = 0; at < 23; at += 1) { clock.t += 1000; await store.admit('ann', device(at), { connect: true }); }
  assert.equal(rows.length, 20);
  assert.equal(rows.some((row) => row.device === device(0)), false);
});
