// Which browsers run, who waits, and when one is taken away. Pure logic: Docker comes in as an `adapter`, time as `now`, so everything here is tested without either.
// Design doc §4.2 and §2.3: at most `maxSessions` at once on the machine, one per user, the rest queue; a browser nobody touched for `idleMs` or that has run for
// `taskMaxMs` is stopped. States: queued -> awaiting_profile (only when a login state is coming) -> starting -> ready -> stopping -> stopped, or failed.
// A browser whose work is done can instead be put aside (`park`: ready -> parking -> parked): frozen, not one of the running ones, and woken as it was when its person asks for a browser again
// (the same session id). It stays in memory `parkRamMs`, then its memory goes to disk; after `parkMaxMs`, or when there are more than `maxParked`, it is removed (dropping). Only the host knows
// what is parked: the main server forgets it when it restarts.
//
// adapter: createVolume(s) loadProfile(s, buffer) restoreTabs(s) rememberTabs(s) tidyCards(s) pause(s) unpause(s) moveToDisk(s) -> bool readBack(s) startContainer(s) waitReady(s, ms) exportProfile(s) -> Buffer stopContainer(s) removeContainer(s) removeVolume(s)
//          action(s, action) -> result   listOrphans() -> { containers: [sessionId], volumes: [sessionId] }      (s = { sessionId, screen, userPassword, adminPassword })
import crypto from 'node:crypto';
import { checkSessionId, checkScreen } from './docker-args.mjs';

export class HostError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}
const LIVE = new Set(['awaiting_profile', 'starting', 'ready', 'parking', 'stopping']); // these hold a place on the machine
const randomHex = (bytes) => crypto.randomBytes(bytes).toString('hex');

export function createSessionManager({ adapter, live = null, config = {}, now = Date.now, log = () => {}, makeSecret = () => randomHex(12) }) {
  const cfg = {
    enabled: true, maxSessions: 2, maxQueue: 10, idleMs: 1_800_000, taskMaxMs: 7_200_000, startTimeoutMs: 90_000, profileWaitMs: 60_000,
    collectMs: 600_000, forgetMs: 3_600_000, maxProfileBytes: 150 * 1024 * 1024, tabsMs: 6_000, maxParked: 4, parkRamMs: 30 * 60_000, parkMaxMs: 7 * 24 * 3_600_000, ...config
  };
  const sessions = new Map();
  const queue = []; // session ids, oldest first
  const removing = new Set(); // volumes on their way out

  const running = () => [...sessions.values()].filter((s) => LIVE.has(s.state));
  const need = (id) => { const s = sessions.get(id); if (!s) throw new HostError(404, 'not_found', 'no such session'); return s; };
  const view = (s) => ({
    sessionId: s.sessionId, state: s.state, position: s.state === 'queued' ? queue.indexOf(s.sessionId) + 1 : undefined,
    createdAt: s.createdAt, startedAt: s.startedAt, lastActionAt: s.lastActionAt, stoppedReason: s.stoppedReason,
    idleMsLeft: s.state === 'ready' ? Math.max(0, cfg.idleMs - (now() - s.lastActionAt)) : undefined,
    taskMsLeft: s.state === 'ready' ? Math.max(0, cfg.taskMaxMs - (now() - s.startedAt)) : undefined,
    profileAvailable: s.state === 'stopped' && s.volumeKept === true, error: s.error
  });

  async function quietly(promise, what, s) { try { await promise; } catch (error) { log({ ev: 'cleanup_failed', what, sessionId: s.sessionId, why: String(error?.message || error).slice(0, 120) }); } }
  async function cleanup(s, { keepVolume = false } = {}) {
    live?.release(s);
    await quietly(adapter.stopContainer(s), 'stop', s);
    await quietly(adapter.removeContainer(s), 'remove', s);
    if (!keepVolume) await quietly(adapter.removeVolume(s), 'volume', s);
  }

  /** The open pages are written down or opened again: never for long, and never a reason for a browser not to start or not to stop. */
  async function tabsTask(s, work, what) {
    let timer = null;
    try {
      await Promise.race([work(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('it took too long')), cfg.tabsMs); })]);
    } catch (error) {
      log({ ev: 'tabs_failed', sessionId: s.sessionId, what, why: String(error?.message || error).slice(0, 120) });
    } finally {
      clearTimeout(timer);
    }
  }

  // ---- Browsers that are put aside ----
  const parked = () => [...sessions.values()].filter((s) => s.state === 'parked').sort((a, b) => a.parkedAt - b.parkedAt);
  const inMemory = () => parked().filter((s) => !s.onDisk);

  /** Removes a browser that is put aside (frozen as it is; its login state was kept when it was put aside). */
  async function drop(s, reason) {
    s.state = 'dropping';
    live?.release(s);
    await quietly(adapter.removeContainer(s), 'remove', s);
    await quietly(adapter.removeVolume(s), 'volume', s);
    s.state = 'stopped'; s.stoppedReason = reason; s.endedAt = now(); s.volumeKept = false;
    log({ ev: 'dropped', sessionId: s.sessionId, reason });
  }

  async function toDisk(s) {
    let moved = false;
    try { moved = Boolean(await adapter.moveToDisk?.(s)); } catch (error) { log({ ev: 'disk_failed', sessionId: s.sessionId, why: String(error?.message || error).slice(0, 120) }); }
    if (moved && s.state === 'parked') s.onDisk = true;
    return moved;
  }

  /** The browsers that hold memory, running and put aside, are never more than may run: the oldest put aside goes to disk, or is removed when it cannot. */
  async function makeRoom() {
    for (let s = inMemory()[0]; s && running().length + inMemory().length > cfg.maxSessions; s = inMemory()[0]) {
      if (!(await toDisk(s)) && s.state === 'parked') await drop(s, 'no_room');
    }
  }

  async function wake(s) {
    s.state = 'starting';
    try {
      await makeRoom();
      await adapter.unpause(s);
      // Its memory is asked back while it wakes, not before: measured on the host (2027-01-01, 690 MB on disk) the page answered after 6 to 7 s this way, 10 to 23 s when all of it was read first.
      if (s.onDisk) void (async () => adapter.readBack?.(s))().catch((error) => log({ ev: 'read_back_failed', sessionId: s.sessionId, why: String(error?.message || error).slice(0, 120) }));
      await adapter.waitReady(s, cfg.startTimeoutMs);
      adapter.prepareActions?.(s);
      await live?.resume(s);
      if (s.state !== 'starting') throw new Error('stopped while starting');
      s.state = 'ready'; s.onDisk = false; s.startedAt = now(); s.lastActionAt = s.startedAt;
      log({ ev: 'woken', sessionId: s.sessionId });
    } catch (error) {
      if (s.state !== 'starting') return;
      log({ ev: 'wake_failed', sessionId: s.sessionId, why: String(error?.message || error).slice(0, 160) });
      await drop(s, 'wake_failed');
      // One that cannot be woken is started again from the login state, which the main server still holds and sends when it sees this.
      s.stoppedReason = undefined; s.onDisk = false;
      if (s.hasProfile) { s.state = 'awaiting_profile'; s.profileDeadline = now() + cfg.profileWaitMs; } else void run(s);
    }
  }

  function promote() {
    while (queue.length && running().length < cfg.maxSessions) {
      const s = sessions.get(queue.shift());
      if (s && s.state === 'queued') begin(s);
    }
  }

  function begin(s) {
    if (s.wake) { s.wake = false; void wake(s); return; }
    if (s.hasProfile) {
      s.state = 'awaiting_profile';
      s.profileDeadline = now() + cfg.profileWaitMs;
    } else {
      void run(s);
    }
  }

  async function run(s) {
    s.state = 'starting';
    try {
      await adapter.createVolume(s);
      const kept = Boolean(s.profile);
      if (s.profile) { const archive = s.profile; s.profile = null; await adapter.loadProfile(s, archive); }
      if (s.state !== 'starting') throw new Error('stopped while starting');
      await makeRoom(); // (the browsers put aside give way to one that starts)
      live?.allocate(s); // a port for the live screen (none free: the browser does not start)
      await adapter.startContainer(s);
      await adapter.waitReady(s, cfg.startTimeoutMs);
      adapter.prepareActions?.(s); // the sidecar for the actions starts while the live screen is made ready
      if (kept) await tabsTask(s, () => adapter.restoreTabs?.(s), 'restoring');
      if (s.state !== 'starting') throw new Error('stopped while starting');
      await live?.ready(s);
      s.state = 'ready'; s.startedAt = now(); s.lastActionAt = s.startedAt;
      log({ ev: 'ready', sessionId: s.sessionId });
    } catch (error) {
      if (s.state === 'stopping' || s.state === 'stopped') return;
      s.state = 'failed'; s.error = String(error?.message || error).slice(0, 160); s.endedAt = now(); s.profile = null;
      log({ ev: 'start_failed', sessionId: s.sessionId, why: s.error });
      await cleanup(s);
      promote();
    }
  }

  /** `fresh`: nothing of before is wanted (a browser that keeps no logins). A person with a browser put aside gets that one back: the answer names its session and says `resumed`. */
  function create({ sessionId, userId, screen, hasProfile = false, fresh = false }) {
    if (!cfg.enabled) throw new HostError(503, 'disabled', 'browsers are switched off');
    try { checkSessionId(sessionId); } catch { throw new HostError(400, 'bad_request', 'bad session id'); }
    if (typeof userId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(userId)) throw new HostError(400, 'bad_request', 'bad user id');
    let size;
    try { size = checkScreen(screen); } catch { throw new HostError(400, 'bad_request', 'bad screen size'); }
    const existing = sessions.get(sessionId);
    if (existing && (LIVE.has(existing.state) || existing.state === 'queued')) throw new HostError(409, 'exists', 'that session already exists');
    for (const other of sessions.values()) {
      if (other.userId === userId && (LIVE.has(other.state) || other.state === 'queued')) throw new HostError(409, 'user_has_session', 'this user already has a browser');
    }
    const mine = parked().find((other) => other.userId === userId);
    if (mine && fresh) void drop(mine, 'fresh');
    else if (mine) {
      mine.hasProfile = Boolean(hasProfile);
      if (running().length >= cfg.maxSessions) {
        if (queue.length >= cfg.maxQueue) throw new HostError(429, 'queue_full', 'too many waiting');
        mine.state = 'queued'; mine.wake = true; queue.push(mine.sessionId);
      } else { mine.wake = true; begin(mine); }
      return { ...view(mine), resumed: true };
    }
    const s = {
      sessionId, userId, screen: size, hasProfile: Boolean(hasProfile), state: 'queued', createdAt: now(), startedAt: undefined, lastActionAt: undefined,
      userPassword: makeSecret(), adminPassword: makeSecret(), profile: null, volumeKept: false
    };
    if (running().length >= cfg.maxSessions) {
      if (queue.length >= cfg.maxQueue) throw new HostError(429, 'queue_full', 'too many waiting');
      sessions.set(sessionId, s); queue.push(sessionId);
      return view(s);
    }
    sessions.set(sessionId, s);
    begin(s);
    return view(s);
  }

  function putProfile(sessionId, buffer) {
    const s = need(sessionId);
    if (s.state !== 'awaiting_profile') throw new HostError(409, 'not_waiting', 'this session is not waiting for a profile');
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw new HostError(400, 'bad_request', 'empty profile');
    if (buffer.length > cfg.maxProfileBytes) throw new HostError(413, 'too_large', 'the profile is too large');
    s.profile = buffer;
    void run(s);
    return view(s);
  }

  const get = (sessionId) => view(need(sessionId));

  async function action(sessionId, request) {
    const s = need(sessionId);
    if (s.state !== 'ready') throw new HostError(409, 'not_ready', `the browser is ${s.state}`);
    s.lastActionAt = now();
    return adapter.action(s, request);
  }

  async function save(sessionId) {
    const s = need(sessionId);
    if (s.state !== 'ready') throw new HostError(409, 'not_ready', `the browser is ${s.state}`);
    s.lastActionAt = now();
    await tabsTask(s, () => adapter.rememberTabs?.(s), 'keeping');
    return adapter.exportProfile(s);
  }

  /** Stops one browser. With `save` the login state is packed and returned in the same call and the volume is removed; otherwise it is removed too.
   *  An automatic stop (idle, time) keeps the volume for `collectMs` so the main server can fetch the login state with collectProfile(). */
  async function stop(sessionId, { save: wantSave = false, reason = 'requested', keepVolume = false } = {}) {
    const s = need(sessionId);
    if (s.state === 'parked' || (s.state === 'queued' && s.wake)) {
      if (s.state === 'queued') queue.splice(queue.indexOf(sessionId), 1);
      s.wake = false;
      await drop(s, reason);
      return { profile: null };
    }
    if (s.state === 'dropping') return { profile: null };
    if (s.state === 'queued') { queue.splice(queue.indexOf(sessionId), 1); s.state = 'stopped'; s.stoppedReason = reason; s.endedAt = now(); return { profile: null }; }
    if (s.state === 'stopped' || s.state === 'failed') return { profile: null };
    if (s.state === 'stopping') throw new HostError(409, 'stopping', 'already stopping');
    const wasReady = s.state === 'ready';
    s.state = 'stopping'; s.stoppedReason = reason; s.profile = null;
    live?.release(s);                                          // the viewers and the port go first; nobody can connect to a browser that is closing
    if (wasReady && (wantSave || keepVolume)) await tabsTask(s, () => adapter.rememberTabs?.(s), 'keeping'); // while the browser still runs
    await quietly(adapter.stopContainer(s), 'stop', s);        // a clean stop first: Chromium closes its files before they are packed
    await quietly(adapter.removeContainer(s), 'remove', s);
    let profile = null;
    if (wasReady && wantSave) profile = await adapter.exportProfile(s).catch((error) => { log({ ev: 'save_failed', sessionId, why: String(error?.message || error).slice(0, 120) }); return null; });
    const kept = wasReady && keepVolume && !wantSave;
    // The login state goes back to the main server now; that the memory it was in is given back is not waited for (shutdown does).
    if (!kept) { const removal = quietly(adapter.removeVolume(s), 'volume', s).finally(() => removing.delete(removal)); removing.add(removal); }
    s.volumeKept = kept; s.state = 'stopped'; s.endedAt = now();
    log({ ev: 'stopped', sessionId, reason, kept });
    promote();
    return { profile };
  }

  /** Puts a browser aside instead of closing it: its login state is packed and returned as by `stop`, pages that take a card are closed, and it is frozen. Closed the ordinary way when it cannot be.
   *  `unused`: it was woken and nothing was done in it (started ahead of a wish that did not come): its week goes on from when it was last used. */
  async function park(sessionId, { save: wantSave = false, unused = false } = {}) {
    const s = need(sessionId);
    if (s.state !== 'ready' || !adapter.pause || cfg.maxParked < 1) return stop(sessionId, { save: wantSave });
    s.state = 'parking';
    await tabsTask(s, () => adapter.tidyCards?.(s), 'tidying');
    await tabsTask(s, () => adapter.rememberTabs?.(s), 'keeping');
    const profile = wantSave ? await adapter.exportProfile(s).catch((error) => { log({ ev: 'save_failed', sessionId, why: String(error?.message || error).slice(0, 120) }); return null; }) : null;
    try {
      await live?.park(s);
      await adapter.pause(s);
    } catch (error) {
      log({ ev: 'park_failed', sessionId, why: String(error?.message || error).slice(0, 120) });
      s.state = 'ready';
      const stopped = await stop(sessionId, { save: wantSave });
      return { profile: stopped.profile || profile };
    }
    s.state = 'parked'; s.parkedAt = now(); s.onDisk = false;
    if (!unused || !s.usedAt) s.usedAt = s.parkedAt;
    log({ ev: 'parked', sessionId });
    for (const old of parked().slice(0, Math.max(0, parked().length - cfg.maxParked))) await drop(old, 'too_many');
    await makeRoom();
    promote();
    return { profile };
  }

  /** The browser a person has put aside is removed (they deleted their login state, or may not use browsers any more). */
  async function forgetUser(userId) {
    let count = 0;
    for (const s of [...sessions.values()]) {
      if (s.userId === userId && (s.state === 'parked' || (s.state === 'queued' && s.wake))) { await stop(s.sessionId, { reason: 'forgotten' }); count += 1; }
    }
    return count;
  }

  /** The login state of a browser that was stopped by the clock, fetched once; the volume goes away afterwards. */
  async function collectProfile(sessionId) {
    const s = need(sessionId);
    if (s.state !== 'stopped' || !s.volumeKept) throw new HostError(404, 'no_profile', 'nothing to collect');
    const profile = await adapter.exportProfile(s);
    await quietly(adapter.removeVolume(s), 'volume', s);
    s.volumeKept = false;
    return profile;
  }

  /** Called every few seconds. */
  async function tick() {
    const at = now();
    if (live) await live.tick([...sessions.values()].filter((s) => s.state === 'ready'));
    for (const s of [...sessions.values()]) {
      if (s.state === 'ready') {
        if (at - s.startedAt >= cfg.taskMaxMs) await stop(s.sessionId, { reason: 'task_max', keepVolume: true });
        else if (at - s.lastActionAt >= cfg.idleMs) await stop(s.sessionId, { reason: 'idle', keepVolume: true });
      } else if (s.state === 'parked') {
        if (at - s.usedAt >= cfg.parkMaxMs) await drop(s, 'park_max');
        else if (!s.onDisk && at - s.parkedAt >= cfg.parkRamMs && !(await toDisk(s)) && s.state === 'parked') await drop(s, 'idle');
      } else if (s.state === 'awaiting_profile' && at >= s.profileDeadline) {
        s.state = 'failed'; s.error = 'the login state did not arrive in time'; s.endedAt = at;
        await cleanup(s); promote();
      } else if (s.state === 'stopped' && s.volumeKept && at - s.endedAt >= cfg.collectMs) {
        s.volumeKept = false; await quietly(adapter.removeVolume(s), 'volume', s);
      } else if ((s.state === 'stopped' || s.state === 'failed') && !s.volumeKept && at - s.endedAt >= cfg.forgetMs) {
        sessions.delete(s.sessionId);
      }
    }
  }

  /** When the service starts: anything of ours that is still on the machine has no owner any more and is removed. */
  async function recover() {
    const { containers, volumes } = await adapter.listOrphans();
    for (const id of new Set([...containers, ...volumes])) {
      const s = { sessionId: id, screen: { w: 1024, h: 768 } };
      await cleanup(s);
      log({ ev: 'orphan_removed', sessionId: id });
    }
    return containers.length + volumes.length;
  }

  async function shutdown() { for (const s of running()) await stop(s.sessionId, { reason: 'shutdown' }).catch(() => {}); await Promise.allSettled([...removing]); }

  const summary = () => ({ sessions: running().length, queued: queue.length, maxSessions: cfg.maxSessions, parked: parked().length });
  /** The session itself (for the live screen); only when it is ready. */
  function ready(sessionId) {
    const s = need(sessionId);
    if (s.state !== 'ready') throw new HostError(409, 'not_ready', `the browser is ${s.state}`);
    return s;
  }

  return { create, putProfile, get, action, save, stop, park, forgetUser, collectProfile, tick, recover, shutdown, summary, ready, config: cfg };
}
