// What the worker does (room-worker.js wires it to the page): opens a room for each app, passes the presses on, and keeps their clocks. No worker or page names in here, so
// the tests run it as it is.
//
// In:  { type: 'open', key, text, language } · { type: 'press', key, id, to, args } · { type: 'seen', key } (the last picture is on the page) · { type: 'pace', key, slow } ·
//      { type: 'close', key }
// Out: { type: 'opened', key, tree, live } · { type: 'failed', key, step, message, empty, needs, makes } · { type: 'drawn', key, id, tree, wishes, live } · { type: 'broke', key, id, tree, message }

import { compileApp } from './app-compiler.js';
import { tryApp } from './app-check.js';
import { outerNames, writtenTexts } from './room-names.js';

/** An app that is not on the screen is knocked at once a second: a kitchen timer still rings, a game does not eat the battery. */
const SLOW_MS = 1000;

export function createRoomService({ loadEngine, post, setTimer = setTimeout, clearTimer = clearTimeout, now = () => performance.now() }) {
  const rooms = new Map();
  let engine = null;

  // ---- the clocks: one for each time a program wants to be knocked at ----
  const stopClocks = (one) => { one.clocks.forEach((clock) => clearTimer(clock?.timer)); one.clocks = []; };
  const setClock = (one, index, ms, last) => {
    const clock = { ms, last };
    const every = one.slow ? Math.max(SLOW_MS, ms) : ms;
    clock.timer = setTimer(() => knock(one, index), Math.max(0, last + every - now()));
    one.clocks[index] = clock;
  };
  const keepClocks = (one, start = false) => {
    const wanted = one.room.ticks();
    while (one.clocks.length > wanted.length) clearTimer(one.clocks.pop()?.timer);
    wanted.forEach((ms, index) => {
      const clock = one.clocks[index];
      if (!start && clock?.ms === ms && (ms === null || clock.timer)) return;
      clearTimer(clock?.timer);
      if (ms === null) one.clocks[index] = { ms };
      else setClock(one, index, ms, clock?.last !== undefined && clock.ms === ms ? clock.last : now());
    });
    one.live = wanted.some((ms) => ms !== null);
  };
  function knock(one, index) {
    const clock = one.clocks[index];
    if (!clock || !rooms.has(one.key)) return;
    clock.timer = null;
    const at = now();
    // The page is still drawing the picture before: the time adds up and is told with the next knock.
    if (one.unseen > 1) { clock.timer = setTimer(() => knock(one, index), Math.max(16, clock.ms)); return; }
    const passed = at - clock.last;
    clock.last = at;
    use(one, null, () => one.room.tick(index, passed));
  }

  // ---- one run of the program, and what comes of it ----
  function use(one, id, run) {
    try {
      const tree = run();
      const wishes = one.room.wishes();
      keepClocks(one);
      one.breaks = 0;
      if (tree) one.unseen += 1;
      if (tree || wishes.length || id !== null) post({ type: 'drawn', key: one.key, id, tree, wishes, live: one.live });
    } catch (error) {
      // The next press may well work again. A clock that breaks at every knock is stopped.
      one.breaks += 1;
      if (id === null || one.breaks > 5) stopClocks(one); else try { keepClocks(one); } catch { stopClocks(one); }
      // What was set before it broke counts, as it would in any page.
      let tree = null;
      try { tree = one.room.changed(); } catch { /* the picture before stays */ }
      if (tree) one.unseen += 1;
      post({ type: 'broke', key: one.key, id, tree, message: String(error?.message || error) });
    }
  }

  async function open({ key, text, language }) {
    let app;
    try { app = compileApp(text); } catch (error) { post({ type: 'failed', key, step: 'compile', message: error.message, empty: false, needs: [], makes: [] }); return; }
    const failed = (step, message, empty = false) => post({ type: 'failed', key, step, message, empty, needs: app.unknown, makes: [...outerNames(app.tree)] });
    // Only the beginning of an app, or what was left of a first try: nothing of it is ever shown.
    if (!app.draws) { failed('draw', 'the app draws nothing', true); return; }
    if (app.unknown.length) { failed('names', `${app.unknown.join(', ')} is not defined`); return; }
    try {
      engine ||= loadEngine();
      const openRoom = await engine;
      tryApp(() => openRoom(app, { language }), { written: writtenTexts(app.tree), now });
      const one = { key, room: openRoom(app, { language }), clocks: [], slow: false, live: false, unseen: 1, breaks: 0 };
      rooms.get(key)?.room.end();
      rooms.set(key, one);
      const tree = one.room.draw();
      one.room.wishes();
      keepClocks(one, true);
      post({ type: 'opened', key, tree, live: one.live, makes: [...outerNames(app.tree)] });
    } catch (error) {
      if (!error.step) engine = null; // the engine itself did not load: the next app tries again
      close(key);
      failed(error.step || 'load', error.message, /draws nothing/.test(error.message));
    }
  }
  function close(key) {
    const one = rooms.get(key);
    if (!one) return;
    stopClocks(one);
    rooms.delete(key);
    one.room.end();
  }

  return {
    async take(message) {
      if (message.type === 'open') { await open(message); return; }
      const one = rooms.get(message.key);
      if (message.type === 'close') { close(message.key); return; }
      if (!one) { if (message.type === 'press') post({ type: 'broke', key: message.key, id: message.id, tree: null, message: 'the room is closed' }); return; }
      if (message.type === 'press') use(one, message.id, () => one.room.call(message.to.call, message.to.turn, message.args || []));
      else if (message.type === 'seen') one.unseen = 0;
      else if (message.type === 'pace' && one.slow !== Boolean(message.slow)) { one.slow = Boolean(message.slow); keepClocks(one, true); }
    },
    get open() { return rooms.size; }
  };
}
