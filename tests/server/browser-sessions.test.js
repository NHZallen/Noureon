import assert from 'node:assert/strict';
import test from 'node:test';

import { BrowserHostError } from '../../server/browser-host-client.js';
import { BrowserSessionError, createBrowserSessions } from '../../server/browser-sessions.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

function world({ stored = null, mayOpen } = {}) {
  const clock = { t: 1_000_000 };
  const calls = [];
  const states = new Map();
  const saved = [];
  const host = {
    create: async (spec) => { calls.push(['create', spec]); states.set(spec.sessionId, spec.hasProfile ? 'awaiting_profile' : 'starting'); return { state: states.get(spec.sessionId) }; },
    putProfile: async (id, archive) => { calls.push(['putProfile', id, archive.toString()]); states.set(id, 'starting'); },
    get: async (id) => { if (!states.has(id)) throw new BrowserHostError('gone', { status: 404, code: 'not_found' }); return { state: states.get(id) }; },
    action: async (id, action) => { calls.push(['action', id, action]); return { ok: true }; },
    save: async (id) => { calls.push(['save', id]); return Buffer.from(`archive@${clock.t}`); },
    collect: async (id) => { calls.push(['collect', id]); return Buffer.from('collected'); },
    stop: async (id, options = {}) => { calls.push(['stop', id, Boolean(options.save)]); states.set(id, 'stopped'); return options.save ? Buffer.from('final') : null; }
  };
  const profiles = {
    load: async () => stored,
    save: async (userId, archive) => { saved.push([userId, archive.toString()]); },
    sweepExpired: async () => { calls.push(['sweep']); return 0; }
  };
  let n = 0;
  const sessions = createBrowserSessions({ host, profiles, ...(mayOpen ? { mayOpen } : {}), now: () => clock.t, sleep: async () => { clock.t += 1500; }, makeId: () => `browser${String(++n).padStart(8, '0')}`, saveEveryMs: 300_000, sweepEveryMs: 3_600_000 });
  return { sessions, clock, calls, states, saved, host, profiles };
}

test('a browser starts empty without a stored login state, and with one it is handed over before the browser starts', async () => {
  const w = world();
  const first = await w.sessions.open(A, {});
  assert.equal(first.sessionId, 'browser00000001');
  assert.deepEqual(w.calls[0], ['create', { sessionId: 'browser00000001', userId: A, screen: { w: 1024, h: 768 }, hasProfile: false }]);
  assert.ok(!w.calls.some((call) => call[0] === 'putProfile'));
  const w2 = world({ stored: { archive: Buffer.from('plain-tar-gz'), pendingClear: [] } });
  await w2.sessions.open(B, {});
  assert.deepEqual(w2.calls.map((call) => call[0]), ['create', 'putProfile']);
  assert.equal(w2.calls[0][1].hasProfile, true);
  assert.equal(w2.calls[1][2], 'plain-tar-gz');
});

test('a person has one browser; keepLogin false neither loads nor keeps anything', async () => {
  const w = world({ stored: { archive: Buffer.from('x'), pendingClear: [] } });
  const first = await w.sessions.open(A, { keepLogin: false });
  assert.equal(w.calls[0][1].hasProfile, false);
  const again = await w.sessions.open(A, {});
  assert.equal(again.sessionId, first.sessionId);
  assert.equal(again.reused, true);
  assert.equal(w.calls.filter((call) => call[0] === 'create').length, 1);
  assert.equal(await w.sessions.close(first.sessionId, A), false);
  assert.deepEqual(w.calls.at(-1), ['stop', first.sessionId, false]);
  assert.equal(w.saved.length, 0);
});

test('closing stops the browser and then keeps what the host packed; another person cannot use or close it', async () => {
  const w = world();
  const { sessionId } = await w.sessions.open(A, {});
  await assert.rejects(w.sessions.action(sessionId, B, { type: 'text' }), (error) => error instanceof BrowserSessionError && error.code === 'not_found');
  await assert.rejects(w.sessions.close(sessionId, B), (error) => error.code === 'not_found');
  assert.equal((await w.sessions.action(sessionId, A, { type: 'text' })).ok, true);
  assert.equal(await w.sessions.close(sessionId, A), true);
  assert.deepEqual(w.saved, [[A, 'final']]);
  assert.equal(w.sessions.has(A), false);
  assert.equal(w.sessions.count(), 0);
});

test('a login state that was deleted does not come back from a browser that is open: not at the next save, not at the close; the next browser keeps again', async () => {
  const w = world();
  const first = await w.sessions.open(A, {});
  const other = await w.sessions.open(B, {});
  await w.sessions.dropLogin(A);
  assert.equal(await w.sessions.saveNow(first.sessionId, A), false);
  assert.equal(await w.sessions.close(first.sessionId, A), false);
  assert.deepEqual(w.saved, []);
  assert.equal(await w.sessions.close(other.sessionId, B), true, 'another person keeps theirs');
  w.clock.t += 1000;
  const next = await w.sessions.open(A, {});
  assert.equal(await w.sessions.close(next.sessionId, A), true);
  assert.deepEqual(w.saved.map((entry) => entry[0]), [B, A]);
});

test('deleting waits for a save that is on its way, and stops one the host is still packing (also of a browser that is closing)', async () => {
  const w = world();
  const { sessionId } = await w.sessions.open(A, {});
  let stored; w.profiles.save = () => new Promise((resolve) => { stored = resolve; });
  const save = w.sessions.saveNow(sessionId, A);
  await new Promise(setImmediate);
  let dropped = false;
  const drop = w.sessions.dropLogin(A).then(() => { dropped = true; });
  await new Promise(setImmediate);
  assert.equal(dropped, false, 'the removal comes after the save');
  stored(); await save; await drop;

  const late = world();
  const opened = await late.sessions.open(A, {});
  let packed; late.host.stop = () => new Promise((resolve) => { packed = resolve; });
  const closing = late.sessions.close(opened.sessionId, A);
  await late.sessions.dropLogin(A);
  packed(Buffer.from('final'));
  assert.equal(await closing, false);
  assert.deepEqual(late.saved, []);
});

test('a failed start is cleaned up: the order is withdrawn and the person can try again', async () => {
  const w = world({ stored: { archive: Buffer.from('x'), pendingClear: [] } });
  w.host.putProfile = async () => { throw new BrowserHostError('too large', { status: 413, code: 'too_large' }); };
  await assert.rejects(w.sessions.open(A, {}), (error) => error.code === 'too_large');
  assert.deepEqual(w.calls.at(-1)[0], 'stop');
  assert.equal(w.sessions.has(A), false);
  w.host.create = async () => { throw new BrowserHostError('busy', { status: 429, code: 'busy' }); };
  await assert.rejects(w.sessions.open(A, {}), (error) => error.code === 'busy');
  assert.equal(w.sessions.count(), 0);
});

test('a stored login state that cannot be opened does not stop the browser from starting', async () => {
  const w = world();
  w.profiles.load = async () => { throw Object.assign(new Error('cannot'), { code: 'unreadable' }); };
  const { sessionId } = await w.sessions.open(A, {});
  assert.ok(sessionId);
  assert.equal(w.calls[0][1].hasProfile, false);
});

test('waitReady polls until ready; a browser that failed, or never gets ready, is an error', async () => {
  const w = world();
  const { sessionId } = await w.sessions.open(A, {});
  let polls = 0;
  w.host.get = async () => ({ state: (polls += 1) < 3 ? 'queued' : 'ready' });
  assert.equal((await w.sessions.waitReady(sessionId, A)).state, 'ready');
  assert.equal(polls, 3);
  const w2 = world();
  const second = await w2.sessions.open(A, {});
  await assert.rejects(w2.sessions.waitReady(second.sessionId, A, { timeoutMs: 5000 }), (error) => error.code === 'timeout');
  const w3 = world();
  const third = await w3.sessions.open(A, {});
  w3.states.set(third.sessionId, 'failed');
  await assert.rejects(w3.sessions.waitReady(third.sessionId, A), (error) => error.code === 'failed');
  assert.equal(w3.sessions.has(A), false);
});

test('a browser started early and never used is let go without keeping anything; one that had sites logged out in it is closed the ordinary way', async () => {
  const w = world();
  const first = await w.sessions.open(A, {});
  w.states.set(first.sessionId, 'ready');
  await w.sessions.waitReady(first.sessionId, A);
  assert.equal(await w.sessions.discard(first.sessionId, A), false);
  assert.deepEqual(w.calls.filter((call) => call[0] === 'stop'), [['stop', first.sessionId, false]], 'stopped, nothing packed');
  assert.equal(w.sessions.has(A), false, 'forgotten');
  assert.equal(w.saved.length, 0);
  const cleared = world({ stored: { archive: Buffer.from('x'), pendingClear: ['shop.example'] } });
  cleared.profiles.clearPending = async () => {};
  const second = await cleared.sessions.open(A, {});
  cleared.states.set(second.sessionId, 'ready');
  await cleared.sessions.waitReady(second.sessionId, A);
  await cleared.sessions.discard(second.sessionId, A);
  assert.deepEqual(cleared.calls.filter((call) => call[0] === 'stop'), [['stop', second.sessionId, true]], 'the logout is kept: closed with a save');
});

test('the upkeep keeps the login state every five minutes while the browser is ready, and not before', async () => {
  const w = world();
  const { sessionId } = await w.sessions.open(A, {});
  w.states.set(sessionId, 'ready');
  await w.sessions.tick();
  assert.equal(w.saved.length, 0);
  w.clock.t += 301_000;
  await w.sessions.tick();
  assert.equal(w.saved.length, 1);
  await w.sessions.tick();
  assert.equal(w.saved.length, 1, 'not again right away');
  w.host.save = async () => { throw new BrowserHostError('x', { status: 500, code: 'failed' }); };
  w.clock.t += 301_000;
  await w.sessions.tick();
  assert.equal(w.saved.length, 1, 'a failed save keeps the older state and does not stop the browser');
  assert.equal(w.sessions.has(A), true);
});

test('a browser the host stopped by itself has its login state collected, and is forgotten; one the host does not know is forgotten', async () => {
  const w = world();
  const { sessionId } = await w.sessions.open(A, {});
  w.states.set(sessionId, 'stopped');
  await w.sessions.tick();
  assert.deepEqual(w.saved, [[A, 'collected']]);
  assert.equal(w.sessions.has(A), false);
  const w2 = world();
  const lost = await w2.sessions.open(B, {});
  w2.states.delete(lost.sessionId);
  await w2.sessions.tick();
  assert.equal(w2.sessions.has(B), false);
  assert.equal(w2.saved.length, 0);
});

test('expired login states are swept about once an hour', async () => {
  const w = world();
  await w.sessions.tick();
  assert.equal(w.calls.filter((call) => call[0] === 'sweep').length, 0);
  w.clock.t += 3_600_001;
  await w.sessions.tick();
  await w.sessions.tick();
  assert.equal(w.calls.filter((call) => call[0] === 'sweep').length, 1);
});

test('a browser closed without a login state coming back is told in the log, and nothing is kept', async () => {
  const w = world();
  const lines = [];
  w.host.stop = async () => null;
  const sessions = createBrowserSessions({ host: w.host, profiles: w.profiles, log: (event) => lines.push(event), now: () => w.clock.t, sleep: async () => {}, makeId: () => 'browser00000009' });
  const { sessionId } = await sessions.open(A, {});
  assert.equal(await sessions.close(sessionId, A), false);
  assert.deepEqual(lines, ['browser_close_no_login_state']);
  assert.equal(w.saved.length, 0);
});

test('the live screen calls reach the host only for the owner of the browser', async () => {
  const w = world();
  const seen = [];
  w.host.createViewer = async (id) => { seen.push(['viewer', id]); return { viewerId: 'v-1' }; };
  w.host.closeViewer = async (id, viewer) => { seen.push(['close', id, viewer]); return { ok: true }; };
  w.host.control = async (id, request) => { seen.push(['control', id, request]); return { control: request.mode }; };
  w.host.setScreen = async (id, ratio) => { seen.push(['screen', id, ratio]); return { ratio }; };
  const { sessionId } = await w.sessions.open(A, {});
  assert.equal((await w.sessions.viewer(sessionId, A)).viewerId, 'v-1');
  await w.sessions.closeViewer(sessionId, A, 'v-1');
  await w.sessions.control(sessionId, A, { mode: 'user', viewerId: 'v-1' });
  await w.sessions.screen(sessionId, A, '16:9');
  assert.deepEqual(seen.map((s) => s[0]), ['viewer', 'close', 'control', 'screen']);
  seen.length = 0;
  for (const call of [() => w.sessions.viewer(sessionId, B), () => w.sessions.closeViewer(sessionId, B, 'v-1'), () => w.sessions.control(sessionId, B, { mode: 'model' }), () => w.sessions.screen(sessionId, B, '4:3')]) {
    await assert.rejects(call, (error) => error instanceof BrowserSessionError && error.code === 'not_found');
  }
  assert.deepEqual(seen, []);
});

test('a browser the host closed by itself (idle, time of the task) is remembered as such for a day; opening a new one forgets it', async () => {
  const w = world();
  await w.sessions.open(A, {});
  assert.equal(w.sessions.closedReason(A), '');
  w.host.get = async () => ({ state: 'stopped', stoppedReason: 'idle' });
  await w.sessions.tick();
  assert.equal(w.sessions.current(A), null);
  assert.equal(w.sessions.closedReason(A), 'idle');
  assert.equal(w.sessions.closedReason(B), '');
  w.clock.t += 25 * 3_600_000;
  assert.equal(w.sessions.closedReason(A), '', 'after a day it is not said any more');
  w.host.get = async () => ({ state: 'stopped', stoppedReason: 'task_max' });
  const again = world();
  await again.sessions.open(A, {});
  again.host.get = async () => ({ state: 'stopped', stoppedReason: 'task_max' });
  await again.sessions.tick();
  assert.equal(again.sessions.closedReason(A), 'task_max');
  again.host.get = async () => ({ state: 'ready' });
  await again.sessions.open(A, {});
  assert.equal(again.sessions.closedReason(A), '', 'a new browser forgets why the last one closed');
});

test('the status of a person\'s browser: not open, open with the time left, or closed by the host and why', async () => {
  const w = world();
  assert.deepEqual(await w.sessions.status(A), { open: false });
  await w.sessions.open(A, { conversationId: 'c1' });
  w.host.get = async () => ({ state: 'ready', idleMsLeft: 1_200_000.4, taskMsLeft: 7_000_000 });
  assert.deepEqual(await w.sessions.status(A), { open: true, conversationId: 'c1', state: 'ready', idleMsLeft: 1_200_000, taskMsLeft: 7_000_000 });
  assert.deepEqual(await w.sessions.status(B), { open: false }, 'not another person\'s');
  w.host.get = async () => ({ state: 'stopped', stoppedReason: 'idle' });
  await w.sessions.tick();
  assert.deepEqual(await w.sessions.status(A), { open: false, closedReason: 'idle' });
});

test('the person takes the browser over from the screen: it is held until they give it back or the viewer that held it leaves; only the owner is told', async () => {
  const w = world();
  w.host.control = async (id, request) => { w.calls.push(['control', id, request.mode]); return { control: request.mode }; };
  w.host.closeViewer = async () => ({});
  const { sessionId } = await w.sessions.open(A, {});
  assert.equal(w.sessions.heldByUser(A), false);
  await w.sessions.control(sessionId, A, { mode: 'user', viewerId: 'v1' });
  assert.equal(w.sessions.heldByUser(A), true);
  assert.equal(w.sessions.heldByUser(B), false, 'another person is not held');
  await w.sessions.control(sessionId, A, { mode: 'model' });
  assert.equal(w.sessions.heldByUser(A), false, 'given back');
  await w.sessions.control(sessionId, A, { mode: 'user', viewerId: 'v1' });
  await w.sessions.closeViewer(sessionId, A, 'v2');
  assert.equal(w.sessions.heldByUser(A), true, 'another viewer leaving changes nothing');
  await w.sessions.closeViewer(sessionId, A, 'v1');
  assert.equal(w.sessions.heldByUser(A), false, 'the one that held it left');
});

test('the eye shows what is typed only while the person holds the browser, and the dots come back when they give it back or leave', async () => {
  const w = world();
  w.host.control = async (id, request) => ({ control: request.mode });
  w.host.closeViewer = async () => ({});
  const { sessionId } = await w.sessions.open(A, {});
  const reveals = () => w.calls.filter((call) => call[0] === 'action' && call[2].type === 'reveal').map((call) => call[2].on);
  assert.deepEqual(await w.sessions.reveal(sessionId, A, true), { ok: true, on: false }, 'the model holds it: nothing is shown');
  await w.sessions.control(sessionId, A, { mode: 'user', viewerId: 'v1' });
  assert.deepEqual(await w.sessions.reveal(sessionId, A, true), { ok: true, on: true });
  await w.sessions.control(sessionId, A, { mode: 'model' });
  await w.sessions.control(sessionId, A, { mode: 'user', viewerId: 'v1' });
  await w.sessions.closeViewer(sessionId, A, 'v2');
  const before = reveals().length;
  await w.sessions.closeViewer(sessionId, A, 'v1');
  assert.equal(reveals().length, before + 1, 'the viewer that held it left: dots again');
  assert.equal(reveals().at(-1), false);
  assert.deepEqual(reveals().slice(0, 3), [false, true, false], 'asked, shown, given back');
  await assert.rejects(() => w.sessions.reveal(sessionId, B, true), (error) => error instanceof BrowserSessionError);
});

test('while the person holds the browser the model looks at nothing (a look would close the eye), and everything else goes through; given back, looks work again', async () => {
  const w = world();
  w.host.control = async (id, request) => ({ control: request.mode });
  const { sessionId } = await w.sessions.open(A, {});
  const sent = () => w.calls.filter((call) => call[0] === 'action').map((call) => call[2].type);
  await w.sessions.action(sessionId, A, { type: 'snapshot' });
  await w.sessions.control(sessionId, A, { mode: 'user', viewerId: 'v1' });
  for (const type of ['snapshot', 'screenshot']) await assert.rejects(() => w.sessions.action(sessionId, A, { type }), (error) => error instanceof BrowserSessionError && error.code === 'held');
  assert.ok(!sent().slice(sent().indexOf('snapshot') + 1).includes('snapshot'), 'no look reached the host');
  await w.sessions.action(sessionId, A, { type: 'text', maxChars: 10 });
  assert.ok(sent().includes('text'), 'other actions are not blocked');
  await w.sessions.control(sessionId, A, { mode: 'model' });
  await w.sessions.action(sessionId, A, { type: 'screenshot' });
  assert.equal(sent().at(-1), 'screenshot');
});

test('the stream was lost while the person holds the browser: the viewer that goes with ?reconnect keeps the hold for a minute, the new viewer takes it over, and a hold that nobody takes over ends; leaving for good still gives the browser back at once', async () => {
  const w = world();
  w.host.control = async (id, request) => ({ control: request.mode });
  w.host.closeViewer = async () => ({});
  const { sessionId } = await w.sessions.open(A, {});
  await w.sessions.control(sessionId, A, { mode: 'user', viewerId: 'v1' });
  await w.sessions.closeViewer(sessionId, A, 'v1', { reconnecting: true });
  assert.equal(w.sessions.heldByUser(A), true, 'the model does not go on in between');
  await w.sessions.control(sessionId, A, { mode: 'user', viewerId: 'v2' });
  w.clock.t += 120_000;
  assert.equal(w.sessions.heldByUser(A), true, 'the new viewer holds it, nothing runs out');
  // A hold kept for a viewer that never comes ends after its minute.
  await w.sessions.closeViewer(sessionId, A, 'v2', { reconnecting: true });
  assert.equal(w.sessions.heldByUser(A), true);
  w.clock.t += 61_000;
  assert.equal(w.sessions.heldByUser(A), false);
  // Leaving for good (no reconnect): the browser goes back to the model at once.
  await w.sessions.control(sessionId, A, { mode: 'user', viewerId: 'v3' });
  await w.sessions.closeViewer(sessionId, A, 'v3');
  assert.equal(w.sessions.heldByUser(A), false);
});

test('a person whose access was taken back in the middle of a reply: their browser is closed with the login state kept, and no new one opens', async () => {
  let allowed = true;
  const w = world({ mayOpen: async () => allowed });
  await w.sessions.open(A, {});
  await w.sessions.open(B, {});
  allowed = false;
  assert.equal(await w.sessions.closeOf(A), true);
  assert.equal(w.sessions.has(A), false);
  assert.equal(w.sessions.has(B), true, 'nobody else is touched');
  assert.deepEqual(w.saved.at(-1), [A, 'final']);
  await assert.rejects(w.sessions.open(A, {}), (e) => e instanceof BrowserSessionError && e.code === 'not_allowed');
  assert.equal(await w.sessions.closeOf(A), false);
});

test('sites to log out of go to the host fifty at a time, before anything is done in the browser', async () => {
  const sites = Array.from({ length: 120 }, (_, i) => `site${i}.example`);
  const w = world({ stored: { archive: Buffer.from('x'), pendingClear: sites } });
  w.profiles.clearPending = async (id) => { w.calls.push(['clearPending', id]); };
  const { sessionId } = await w.sessions.open(A, {});
  w.states.set(sessionId, 'ready');
  await w.sessions.waitReady(sessionId, A);
  const sent = w.calls.filter((call) => call[0] === 'action').map((call) => call[2]);
  assert.deepEqual(sent.map((action) => [action.type, action.sites.length]), [['clear-site', 50], ['clear-site', 50], ['clear-site', 20]]);
  assert.deepEqual(sent.flatMap((action) => action.sites), sites);
  assert.deepEqual(w.calls.at(-1), ['clearPending', A]);
});

test('the browser of a conversation goes over to another one only when nobody uses it: no reply is at work and the person does not hold it; nothing is stopped or started', async () => {
  const w = world();
  w.host.control = async () => ({ ok: true });
  const { sessionId } = await w.sessions.open(A, { conversationId: 'first' });
  const work = {};
  assert.equal(w.sessions.inUse(A), false);
  w.sessions.atWork(sessionId, B, {});
  assert.equal(w.sessions.inUse(A), false, 'another person cannot mark it');
  w.sessions.atWork(sessionId, A, work);
  assert.equal(w.sessions.inUse(A), true);
  assert.equal(w.sessions.takeOver(A, 'second'), null);
  w.sessions.workDone(work);
  await w.sessions.control(sessionId, A, { mode: 'user', viewerId: 'v1' });
  assert.equal(w.sessions.takeOver(A, 'second'), null, 'the person holds it');
  await w.sessions.control(sessionId, A, { mode: 'model' });
  assert.equal(w.sessions.takeOver(A, 'second', { keepLogin: false }), null, 'it keeps the login state, and this conversation wants none kept');
  assert.equal(w.sessions.takeOver(B, 'second'), null);
  assert.deepEqual(w.sessions.takeOver(A, 'second'), { sessionId });
  assert.deepEqual(w.sessions.current(A), { sessionId, conversationId: 'second' });
  assert.equal(w.calls.filter((call) => call[0] === 'create').length, 1);
  assert.equal(w.calls.some((call) => call[0] === 'stop'), false);
  // A browser that was closed is not in use, whatever a reply still says.
  w.sessions.atWork(sessionId, A, work);
  await w.sessions.close(sessionId, A);
  assert.equal(w.sessions.inUse(A), false);
});

test('a browser may be closed without being waited for: a new one of the same person starts only after it is gone and its login state is kept', async () => {
  const w = world();
  const { sessionId } = await w.sessions.open(A, {});
  let letGo;
  const stop = w.host.stop;
  w.host.stop = async (...args) => { await new Promise((resolve) => { letGo = resolve; }); return stop(...args); };
  assert.equal(w.sessions.closeSoon(sessionId, A), true, 'answered at once: its login state will be kept');
  assert.equal(w.sessions.current(A), null);
  const opening = w.sessions.open(A, {});
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(w.calls.filter((call) => call[0] === 'create').length, 1, 'waits');
  letGo();
  assert.equal((await opening).sessionId, 'browser00000002');
  assert.equal(w.saved.length, 1);
  assert.equal(w.saved[0][1], 'final');
});

test('the server does not stop while a browser is on its way out', async () => {
  const w = world();
  const { sessionId } = await w.sessions.open(A, {});
  let letGo;
  const stop = w.host.stop;
  w.host.stop = async (...args) => { await new Promise((resolve) => { letGo = resolve; }); return stop(...args); };
  w.sessions.closeSoon(sessionId, A);
  let over = false;
  const all = w.sessions.closeAll().then(() => { over = true; });
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(over, false);
  letGo();
  await all;
  assert.equal(w.saved.length, 1);
});

test('a browser given to the person stays theirs with no screen connected, until it is given back, taken back or closed; the model looks at nothing in it (NOU-290)', async () => {
  const w = world();
  w.host.control = async (id, request) => ({ control: request.mode });
  w.host.closeViewer = async () => ({});
  const { sessionId } = await w.sessions.open(A, { conversationId: 'c1' });
  assert.equal(w.sessions.lentTo(A), '');
  assert.throws(() => w.sessions.lend(sessionId, B), (error) => error.code === 'not_found');
  const mark = w.sessions.lend(sessionId, A);
  assert.match(mark, /^[a-z0-9]{1,12}-[a-f0-9]{12}$/);
  assert.equal(w.sessions.lend(sessionId, A), mark, 'lent already: the same mark');
  await w.sessions.control(sessionId, A, { mode: 'user', viewerId: 'v1' });
  await w.sessions.closeViewer(sessionId, A, 'v1');
  assert.equal(w.sessions.heldByUser(A), false);
  assert.equal(w.sessions.lentTo(A), mark, 'the page was closed: it is still theirs');
  assert.equal(w.sessions.inUse(A), true, 'another conversation asks first');
  assert.equal(w.sessions.takeOver(A, 'c2'), null);
  await assert.rejects(w.sessions.action(sessionId, A, { type: 'screenshot' }), (error) => error.code === 'held');
  w.host.get = async () => ({ state: 'ready', taskMsLeft: 60_000 });
  assert.deepEqual(await w.sessions.status(A), { open: true, conversationId: 'c1', state: 'ready', lent: mark, sessionId, taskMsLeft: 60_000 });
  await w.sessions.takeBack(sessionId, A);
  assert.equal(w.sessions.lentTo(A), '');
  assert.equal(w.sessions.inUse(A), false);
  const second = w.sessions.lend(sessionId, A);
  assert.notEqual(second, mark, 'the next time has a mark of its own');
  await w.sessions.control(sessionId, A, { mode: 'model' });
  assert.equal(w.sessions.lentTo(A), '', 'given back on the screen');
});

// A host that can put browsers aside: it remembers whose it has and wakes that one.
function parkingWorld({ stored = { archive: Buffer.from('tar'), pendingClear: [] }, awake = 'ready' } = {}) {
  const w = world({ stored });
  const aside = new Map();
  const create = w.host.create;
  w.host.create = async (spec) => {
    const had = aside.get(spec.userId);
    if (!had || spec.fresh) return create(spec);
    aside.delete(spec.userId);
    w.calls.push(['resume', had]);
    w.states.set(had, awake);
    return { sessionId: had, state: 'starting', resumed: true };
  };
  w.host.park = async (id, options) => { w.calls.push(['park', id, options]); aside.set(w.calls.find((call) => call[0] === 'create')[1].userId, id); w.states.set(id, 'parked'); return options.save ? Buffer.from('parked') : null; };
  w.host.forgetUser = async (userId) => { w.calls.push(['forget', userId]); aside.delete(userId); };
  w.host.putProfile = async (id, archive) => { w.calls.push(['putProfile', id, archive.toString()]); w.states.set(id, 'ready'); };
  return { ...w, aside };
}
const names = (w) => w.calls.map((call) => call[0]).filter((name) => ['create', 'putProfile', 'park', 'resume', 'stop', 'forget'].includes(name));

test('closing puts the browser aside and keeps its login state; the next one of the person is that same browser, under its own name', async () => {
  const w = parkingWorld();
  const first = await w.sessions.open(A, {});
  await w.sessions.waitReady(first.sessionId, A);
  assert.equal(await w.sessions.close(first.sessionId, A), true);
  assert.deepEqual(w.saved.at(-1), [A, 'parked']);
  const again = await w.sessions.open(A, {});
  assert.equal(again.sessionId, first.sessionId);
  await w.sessions.waitReady(again.sessionId, A);
  assert.deepEqual(names(w), ['create', 'putProfile', 'park', 'resume'], 'no login state is sent to one that was only frozen');
  assert.equal(w.sessions.current(A).sessionId, first.sessionId);
});

test('one that cannot be woken gets the login state; one woken ahead of a wish that did not come goes back without a save', async () => {
  const w = parkingWorld({ awake: 'awaiting_profile' });
  const first = await w.sessions.open(A, {});
  await w.sessions.waitReady(first.sessionId, A);
  await w.sessions.close(first.sessionId, A);
  const again = await w.sessions.open(A, {});
  await w.sessions.waitReady(again.sessionId, A);
  assert.deepEqual(names(w).slice(-2), ['resume', 'putProfile']);
  const saved = w.saved.length;
  await w.sessions.discard(again.sessionId, A);
  assert.deepEqual(w.calls.at(-1), ['park', first.sessionId, { save: false, unused: true }]);
  assert.equal(w.saved.length, saved);
});

test('deleting the login state, taking access back and browsers that keep no logins leave nothing aside; a host that cannot park is stopped as before', async () => {
  const w = parkingWorld();
  const first = await w.sessions.open(A, {});
  await w.sessions.close(first.sessionId, A);
  await w.sessions.dropLogin(A);
  assert.equal(w.aside.size, 0);
  const second = await w.sessions.open(A, {});
  await w.sessions.closeOf(A);
  assert.deepEqual(w.calls.slice(-2).map((call) => call[0]), ['stop', 'forget']);
  assert.ok(second.sessionId);
  const third = await w.sessions.open(B, { keepLogin: false });
  assert.equal(w.calls.filter((call) => call[0] === 'create').at(-1)[1].fresh, true);
  await w.sessions.close(third.sessionId, B);
  assert.equal(w.calls.at(-1)[0], 'stop');
  const old = world({ stored: null });
  old.host.park = async () => { throw new BrowserHostError('not_found', { status: 404, code: 'not_found' }); };
  const one = await old.sessions.open(A, {});
  assert.equal(await old.sessions.close(one.sessionId, A), true);
  assert.deepEqual(old.calls.at(-1), ['stop', one.sessionId, true]);
});
