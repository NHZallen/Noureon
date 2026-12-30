// What the worker does (room-worker.js wires it to the page): opens a room for each app, passes the presses on, and keeps their clocks. No worker or page names in here, so
// the tests run it as it is.
//
// In:  { type: 'open', key, text, language, kept, checked } · { type: 'press', key, id, to, args } · { type: 'seen', key } (the last picture is on the page) · { type: 'pace', key, slow } ·
//      { type: 'close', key } · { type: 'keep', key } (gives what the person has set) · { type: 'draft', key, text, language } (a block that is still being written)
// Out: { type: 'opened', key, tree, live, makes, finds } · { type: 'failed', key, step, message, empty, needs, makes } · { type: 'drawn', key, id, tree, wishes, live } · { type: 'broke', key, id, tree, message } ·
//      { type: 'drafted', key, tree, name } · { type: 'kept', key, kept } · { type: 'gone', key } (there is no such room) · { type: 'heard' } and { type: 'done' } around every message, whatever it was ({ type: 'ping' } does nothing else):
//      so the page knows a worker that is at work from one that is gone.

import { compileApp } from './app-compiler.js';
import { brokenWord, eachElement, tryApp } from './app-check.js';
import { mendApp } from './app-mend.js';
import { outerNames, writtenTexts } from './room-names.js';

/** An app that is not on the screen is knocked at once a second: a kitchen timer still rings, a game does not eat the battery. */
const SLOW_MS = 1000;
/** A block that is being written is drawn again and again from its beginning: what it leaves to chance has to come out the same each time. */
const SAME_CHANCE = 'let $seed = 7; Math.random = () => { $seed = ($seed * 16807) % 2147483647; return $seed / 2147483647; };';
/** Whether there is something to see in a picture yet: not only a card with nothing in it. */
function showsSomething(tree) {
  let found = tree.some((node) => typeof node === 'string' && node.trim());
  eachElement(tree, ({ t, p, c }) => { found ||= (c || []).some((one) => typeof one === 'string' && one.trim()) || (HOLDERS.has(t) ? Boolean(p?.label || p?.value) : Object.keys(p || {}).length > 0); });
  return Boolean(found);
}
const HOLDERS = new Set(['Card', 'Stack', 'Row', 'Columns', 'Box', 'Grid', 'List', 'Fold']);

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
      // The step is taken back and the app goes on. A clock that breaks at every knock is stopped.
      one.breaks += 1;
      if (one.breaks > 5) stopClocks(one); else try { keepClocks(one); } catch { stopClocks(one); }
      let tree = null;
      try { tree = one.room.restore(); } catch { /* the picture before stays */ }
      if (tree) one.unseen += 1;
      post({ type: 'broke', key: one.key, id, tree, message: String(error?.message || error) });
    }
  }

  async function open({ key, text, language, kept = null, checked = null }) {
    let app;
    try { app = compileApp(text); } catch (error) { post({ type: 'failed', key, step: 'compile', message: error.message, empty: false, needs: [], makes: [] }); return; }
    const failed = (step, message, empty = false) => post({ type: 'failed', key, step, message, empty, needs: app.unknown, makes: [...outerNames(app.tree)] });
    // Only the beginning of an app, or what was left of a first try: nothing of it is ever shown.
    if (!app.draws) { failed('draw', 'the app draws nothing', true); return; }
    if (app.unknown.length) { failed('names', `${app.unknown.join(', ')} is not defined`); return; }
    let openRoom;
    try { engine ||= loadEngine(); openRoom = await engine; } catch (error) {
      engine = null; // the engine itself did not load: the next app tries again
      failed('load', String(error?.message || error));
      return;
    }
    try {
      // One that passed before is not tried again (ui/apps/app-checked.js); what it asks to have photographed was found then.
      const { finds } = checked || tryApp(() => openRoom(app, { language }), { written: writtenTexts(app.tree), now });
      // With what was set the last time. When that does not fit any more the app begins as it was written.
      let room = openRoom(app, { language, kept });
      let first = null;
      if (kept) try { first = room.draw(); if (brokenWord(first, writtenTexts(app.tree))) throw new Error('it does not fit'); } catch { room.end(); room = openRoom(app, { language }); first = null; }
      const one = { key, room, clocks: [], slow: false, live: false, unseen: 1, breaks: 0 };
      rooms.get(key)?.room.end();
      rooms.set(key, one);
      const tree = first || one.room.draw();
      one.room.wishes();
      keepClocks(one, true);
      post({ type: 'opened', key, tree, live: one.live, makes: [...outerNames(app.tree)], finds });
    } catch (error) {
      if (!error.step) engine = null; // whatever this was, the next app begins with a new engine
      close(key);
      failed(error.step || 'run', error.message, /draws nothing/.test(error.message));
    }
  }
  /** How far a block is that is still being written: its first picture, or none yet, and the element the model is at. Nothing of it is tried and nothing is kept. */
  async function draft({ key, text, language }) {
    const { text: program, view, name, drawing } = mendApp(text);
    let tree = null;
    if (view) {
      try {
        const app = compileApp(program);
        engine ||= loadEngine();
        const openRoom = await engine.catch((error) => { engine = null; throw error; });
        const room = openRoom({ ...app, program: `${SAME_CHANCE}\n${app.program}` }, { language });
        try { tree = room.draw(); } finally { room.end(); }
        if (!showsSomething(tree) || brokenWord(tree, writtenTexts(app.tree))) tree = null;
        // The drawing the model is at is not shown half: only its place.
        let last = null;
        if (drawing) eachElement(tree, (node) => { if (node.t === 'Draw') last = node; });
        if (last) { last.p.awaited = true; last.c = []; }
      } catch { tree = null; }
    }
    post({ type: 'drafted', key, tree, name });
  }
  function close(key) {
    const one = rooms.get(key);
    if (!one) return;
    stopClocks(one);
    rooms.delete(key);
    one.room.end();
  }

  async function work(message) {
    if (message.type === 'open') { await open(message); return; }
    if (message.type === 'draft') { await draft(message); return; }
    const one = rooms.get(message.key);
    if (message.type === 'close') { close(message.key); return; }
    if (!one) { if (message.type === 'press') post({ type: 'gone', key: message.key }); return; }
    if (message.type === 'press') use(one, message.id, () => one.room.call(message.to.call, message.to.turn, message.args || []));
    else if (message.type === 'seen') one.unseen = 0;
    else if (message.type === 'keep') { let kept = null; try { kept = one.room.keep(); } catch { /* nothing of it then */ } post({ type: 'kept', key: message.key, kept }); }
    else if (message.type === 'pace' && one.slow !== Boolean(message.slow)) { one.slow = Boolean(message.slow); keepClocks(one, true); }
  }

  return {
    async take(message) {
      post({ type: 'heard' });
      try { await work(message); } finally { post({ type: 'done' }); }
    },
    /** Closes every room. */
    end: () => { for (const key of [...rooms.keys()]) close(key); },
    get open() { return rooms.size; }
  };
}
