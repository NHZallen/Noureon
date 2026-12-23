// The person's own side of the browser agent (server/browser-account-routes.js): where they stand, redeeming a code, the login state, and what only the people in charge may do.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserAccountRoutes } from '../server/browser-account-routes.js';
import { InviteError } from '../server/browser-invites.js';

const A = '11111111-1111-4111-8111-111111111111';
const ADMIN = '99999999-9999-4999-8999-999999999999';
const B = '22222222-2222-4222-8222-222222222222';
const OUT = '33333333-3333-4333-8333-333333333333';

function setup() {
  const calls = [];
  const access = new Set([A, ADMIN]);
  const browser = {
    mayUse: Object.assign(async (id) => access.has(id), { forget: (id) => calls.push(['forget', id]), named: async (id) => id === ADMIN }),
    emailOf: async (id) => ({ [A]: 'anna@example.com', [B]: 'bob@example.com' })[id] || '',
    isAdmin: async (id) => id === ADMIN,
    invites: {
      codesOf: async (id, o) => { calls.push(['codesOf', id, o]); return [{ code: 'NRN-AAAA-BBBB', used: false, usedById: null }, { code: 'NRN-EEEE-FFFF', used: true, usedById: B }]; },
      wasRevoked: async (id) => id === OUT,
      people: async () => [{ id: A, inviter: null, since: 's1', revoked: false }, { id: B, inviter: A, since: 's2', revoked: false }, { id: ADMIN, inviter: null, since: 's3', revoked: false }],
      revoke: async (id, o) => { calls.push(['revoke', id, o]); const lost = o.branch ? [id, B] : [id]; lost.forEach((x) => access.delete(x)); return lost; },
      restore: async (id) => { calls.push(['restore', id]); if (id === 'x') throw new InviteError('bad_user', 'That person never came in with a code.'); return { ok: true }; },
      redeem: async (id, code) => { calls.push(['redeem', id, code]); if (code === 'bad') throw new InviteError('invalid_code', 'That code cannot be used.'); if (code === 'have') throw new InviteError('already', 'You already have access.'); if (code === 'many') throw new InviteError('too_many', 'Too many wrong codes. Try again in an hour.'); access.add(id); return { ok: true }; },
      mintLoose: async (n) => { calls.push(['mint', n]); return ['NRN-CCCC-DDDD']; }
    },
    profiles: {
      row: async (id) => (id === A ? { size_bytes: 1234, updated_at: 'u', last_used_at: 'l', pending_clear: ['shop.example'] } : null),
      addPendingClear: async (id, sites) => { calls.push(['clear', id, sites]); return true; },
      keepDays: async (id) => (id === A ? 90 : 0),
      setKeepDays: async (id, days) => { calls.push(['keep', id, days]); },
      remove: async (id) => { calls.push(['remove', id]); }
    },
    sessions: { dropLogin: async (id) => { calls.push(['drop', id]); }, closeOf: async (id) => { calls.push(['closeOf', id]); return true; }, stopAll: async () => { calls.push(['stopAll']); return 3; }, status: async (id) => { calls.push(['status', id]); return { open: true, conversationId: 'c1', idleMsLeft: 600_000 }; } }
  };
  const handle = createBrowserAccountRoutes({ browser });
  const run = async (method, path, body, user = { id: A }) => {
    const out = {};
    const ctx = { url: new URL(path, 'http://l'), authenticate: async () => user, readJson: async () => body ?? {}, send: (status, payload) => { out.sent = { status, payload }; }, fail: (code, message, extra) => { const e = new Error(message); e.code = code; e.extra = extra; throw e; } };
    try { out.handled = await handle({ method }, ctx); } catch (error) { out.failed = error; }
    return out;
  };
  return { run, calls, access };
}

test('where a person stands: allowed with their codes, or not allowed with nothing', async () => {
  const t = setup();
  assert.deepEqual((await t.run('GET', '/v1/browser/access')).sent.payload, { allowed: true, admin: false, revoked: false, codes: [{ code: 'NRN-AAAA-BBBB', used: false }, { code: 'NRN-EEEE-FFFF', used: true, usedBy: 'b***@example.com' }] }, 'who used a code is only shown masked, and never by id');
  const stranger = await t.run('GET', '/v1/browser/access', null, { id: 'stranger-id' });
  assert.deepEqual(stranger.sent.payload, { allowed: false, admin: false, revoked: false, codes: [] });
  assert.deepEqual((await t.run('GET', '/v1/browser/access', null, { id: OUT })).sent.payload, { allowed: false, admin: false, revoked: true, codes: [] });
  assert.equal((await t.run('GET', '/v1/browser/access', null, { id: ADMIN })).sent.payload.admin, true);
});

test('redeeming a code lets the person in at once; a wrong code is a plain error', async () => {
  const t = setup();
  const done = await t.run('POST', '/v1/browser/redeem', { code: 'NRN-AAAA-BBBB' }, { id: 'newcomer' });
  assert.equal(done.sent.payload.ok, true);
  assert.deepEqual(t.calls.find((c) => c[0] === 'forget'), ['forget', 'newcomer']);
  assert.equal((await t.run('POST', '/v1/browser/redeem', { code: 'bad' }, { id: 'x' })).failed.code, 'bad_request');
  assert.equal((await t.run('POST', '/v1/browser/redeem', { code: 'have' }, { id: 'x' })).failed.code, 'wrong_phase');
  assert.equal((await t.run('POST', '/v1/browser/redeem', { code: 'many' }, { id: 'x' })).failed.code, 'rate_limited', 'too many wrong codes is a 429, not a plain error');
});

test('the login state: look, log out of one site (only an https site), delete it all', async () => {
  const t = setup();
  assert.deepEqual((await t.run('GET', '/v1/browser/profile')).sent.payload, { exists: true, sizeBytes: 1234, updatedAt: 'u', lastUsedAt: 'l', sites: ['shop.example'], keepDays: 90 });
  assert.deepEqual((await t.run('GET', '/v1/browser/profile', null, { id: ADMIN })).sent.payload, { exists: false, sites: [], keepDays: 0 });
  assert.equal((await t.run('POST', '/v1/browser/profile/keep', { days: 180 })).sent.payload.ok, true);
  assert.equal((await t.run('POST', '/v1/browser/profile/keep', { days: 0 })).sent.payload.ok, true);
  for (const days of [14, '30', null, undefined]) assert.equal((await t.run('POST', '/v1/browser/profile/keep', { days })).failed.code, 'bad_request', String(days));
  assert.deepEqual(t.calls.filter((c) => c[0] === 'keep'), [['keep', A, 180], ['keep', A, 0]]);
  assert.equal((await t.run('POST', '/v1/browser/profile/logout', { origin: 'https://shop.example/cart' })).sent.payload.ok, true);
  assert.deepEqual(t.calls.find((c) => c[0] === 'clear'), ['clear', A, ['shop.example']]);
  assert.equal((await t.run('POST', '/v1/browser/profile/logout', { origin: 'http://shop.example' })).failed.code, 'bad_request');
  assert.equal((await t.run('DELETE', '/v1/browser/profile')).sent.payload.ok, true);
  assert.deepEqual(t.calls.slice(-2), [['drop', A], ['remove', A]], 'an open browser stops keeping before what is stored is removed');
});

test('stopping every browser and making codes are for the people in charge; for anyone else there is nothing there', async () => {
  const t = setup();
  assert.equal((await t.run('POST', '/v1/browser/admin/stop-all')).failed.code, 'not_found');
  assert.equal((await t.run('POST', '/v1/browser/admin/codes', { count: 2 })).failed.code, 'not_found');
  assert.equal((await t.run('POST', '/v1/browser/admin/stop-all', null, { id: ADMIN })).sent.payload.stopped, 3);
  assert.deepEqual((await t.run('POST', '/v1/browser/admin/codes', { count: 2 }, { id: ADMIN })).sent.payload.codes, ['NRN-CCCC-DDDD']);
  assert.equal((await t.run('GET', '/v1/browser/other')).handled, false);
  assert.equal(await createBrowserAccountRoutes({ browser: null })({ method: 'GET' }, { url: new URL('/v1/browser/access', 'http://l') }), false);
});

test('the person asks where their own browser stands (for the countdown of the tag): only their own', async () => {
  const t = setup();
  const answer = await t.run('GET', '/v1/browser/status');
  assert.deepEqual(answer.sent.payload, { open: true, conversationId: 'c1', idleMsLeft: 600_000 });
  assert.deepEqual(t.calls.at(-1), ['status', A]);
});

test('people, taking access back and giving it again are for the people in charge; for anyone else there is nothing there', async () => {
  const t = setup();
  for (const [method, path] of [['GET', 'people'], ['POST', 'revoke'], ['POST', 'restore']]) assert.equal((await t.run(method, `/v1/browser/admin/${path}`, { userId: B })).failed.code, 'not_found', path);
  assert.ok(!t.calls.some((c) => ['revoke', 'restore'].includes(c[0])));
  const { people } = (await t.run('GET', '/v1/browser/admin/people', null, { id: ADMIN })).sent.payload;
  assert.deepEqual(people.map((p) => [p.email, p.inviterEmail, p.fixed]), [['anna@example.com', '', false], ['bob@example.com', 'anna@example.com', false], ['', '', true]]);
  assert.equal((await t.run('POST', '/v1/browser/admin/restore', { userId: 'x' }, { id: ADMIN })).failed.code, 'bad_request');
  assert.equal((await t.run('POST', '/v1/browser/admin/restore', { userId: B }, { id: ADMIN })).sent.payload.ok, true);
});

test('taking access back works at once: the kept answer is forgotten and the open browser of each person is closed', async () => {
  const t = setup();
  const answer = await t.run('POST', '/v1/browser/admin/revoke', { userId: A, branch: true }, { id: ADMIN });
  assert.deepEqual(answer.sent.payload, { revoked: 2 });
  assert.deepEqual(t.calls, [['revoke', A, { branch: true }], ['forget', A], ['forget', B], ['closeOf', A], ['closeOf', B]]);
  await t.run('POST', '/v1/browser/admin/revoke', { userId: A, branch: 'yes' }, { id: ADMIN });
  assert.deepEqual(t.calls.findLast((c) => c[0] === 'revoke')[2], { branch: false }, 'only a plain true takes the branch');
});
