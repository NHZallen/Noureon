import assert from 'node:assert/strict';
import test from 'node:test';

import { createComputerRoutes } from '../../server/computers/routes.js';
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

const [here, later] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];

test('a computer works only after the person signed in on it, as long as the website stays signed in the way it was', async () => {
  const { store, clock, writes } = world();
  assert.equal(await store.admit('ann', device(1), { name: 'Chrome · Windows', session: here }), false);
  assert.deepEqual(await store.list('ann'), [], 'asking alone writes nothing');
  await store.connect('ann', device(1), { name: 'Chrome · Windows', session: here });
  assert.equal(await store.admit('ann', device(1), { name: 'Chrome · Windows', session: here }), true);
  assert.equal(writes(), 1, 'the time of the last use is not written at every look');
  clock.t += 20 * 60 * 1000;
  await store.admit('ann', device(1), { name: 'Edge · Windows', session: here });
  assert.deepEqual(await store.list('ann'), [{ device: device(1), name: 'Edge · Windows', lastUsedAt: new Date(clock.t).toISOString() }]);
  assert.deepEqual(await store.list('bob'), []);
  assert.equal(await store.admit('bob', device(1), { session: here }), false, 'the same computer with another account is asked about too');
  assert.equal(await store.admit('ann', device(1), { session: later }), false, 'the website was signed out and in again');
  assert.equal(await store.admit('ann', device(1)), false, 'a token that does not say its session');
  await store.disconnect('ann', device(1));
  assert.deepEqual(await store.list('ann'), []);
  assert.equal(await store.admit('ann', device(1), { session: here }), false);
  await store.connect('ann', device(1), { session: later });
  assert.equal(await store.admit('ann', device(1), { session: later }), true);
});

test('the computers that were not used for longest go when there are too many', async () => {
  const { store, clock, rows } = world();
  for (let at = 0; at < 23; at += 1) { clock.t += 1000; await store.connect('ann', device(at), { session: here }); }
  assert.equal(rows.length, 20);
  assert.equal(rows.some((row) => row.device === device(0)), false);
});

test('only a sign-in made just now connects a computer, for the session of the website it names', async () => {
  const { store, clock } = world();
  const handle = createComputerRoutes({ browser: { computers: { admit: () => ({ ticket: 'T' }), drop() {} }, computerStore: store }, now: () => clock.t });
  const tokenOf = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s-long-enough-for-a-token`;
  const ask = async (what, token, body) => {
    let answer = null;
    try {
      await handle({ method: 'POST', headers: { authorization: `Bearer ${token}` } }, { url: new URL(`http://x/v1/computer/${what}`), authenticate: async () => ({ id: 'ann' }), readJson: async () => body, send: (_code, value) => { answer = value; }, fail: (code) => { throw new Error(code); } });
      return answer;
    } catch (error) { return error.message; }
  };
  const signedIn = (method, minutesAgo, session) => tokenOf({ session_id: session, amr: [{ method, timestamp: clock.t / 1000 - minutesAgo * 60 }] });
  const about = { device: device(1), name: 'Chrome' };
  const site = signedIn('password', 60 * 24, here);
  assert.deepEqual(await ask('ticket', site, about), { connect: true });
  assert.deepEqual(await ask('ticket', site, { ...about, connect: true }), { connect: true }, 'a press of a button is not enough');
  assert.equal(await ask('connect', site, about), 'unauthorized', 'that the website is signed in is not enough');
  assert.equal(await ask('connect', signedIn('token_refresh', 0, here), about), 'unauthorized');
  assert.equal(await ask('connect', 'not-a-token-of-ours-at-all', about), 'unauthorized');
  assert.deepEqual(await ask('connect', signedIn('oauth', 1, later), { ...about, session: here }), { ok: true });
  assert.deepEqual(await ask('ticket', site, about), { ticket: 'T' });
  assert.deepEqual(await ask('ticket', signedIn('password', 0, later), about), { connect: true }, 'signed out of the website and in again');
});
