// The page's side of the worker with the closed rooms: one worker for all apps of the page, made with the first one. A press is answered in a few milliseconds; while one is on its
// way the next waits, and of a finger that moves only its last place is sent.
//
// A phone may stop a worker without a word to the page: the panel is still there, its buttons still give under the finger, and nothing comes of it. So the worker says of every message
// that it has heard it. One that has nothing to do and does not is gone, and from then on the rooms are opened in the page (room-in-page.js), where that cannot happen again. One that
// does not come back from its work is stopped by a program: that never comes into the page, it gets another worker.

import { createPageWorker } from './room-in-page.js';

/** A room that is at work for this long has taken the worker with it: the worker is stopped, and a new one is made for the next app. */
const SILENCE_MS = 12_000;
/** A worker with nothing to do hears a message within a few milliseconds; one with an app that moves by itself may be at that. */
const DEAF_MS = 1000;
const DEAF_WHILE_LIVE_MS = 3000;
/** This timer coming so much too late means that the page itself stood still: what the worker said may be waiting behind it. */
const STALL_MS = 300;
/** The first app waits for the engine to be downloaded (about 330 KB). */
const OPEN_MS = 45_000;
/** For its first word a worker has only its own program to load. */
const START_MS = 20_000;

const makeWorker = () => new Worker(new URL('./room-worker.js', import.meta.url), { type: 'module', name: 'answer-apps' });

export function createRoomClient({ createWorker = makeWorker, createInPage = createPageWorker, setTimer = setTimeout, clearTimer = clearTimeout, now = () => performance.now(), logger = console } = {}) {
  const rooms = new Map();
  let worker = null;
  let count = 0;
  let inPage = false;
  // What was said to this worker and what it has heard of it and is through with; `since`: its last word, or when it was first spoken to after that.
  let ear = { posted: 0, heard: 0, done: 0, spoken: false, since: 0, timer: 0 };

  /** `gone`: the phone took it, no program did. */
  const lose = (gone = false) => {
    clearTimer(ear.timer);
    worker?.terminate();
    worker = null;
    inPage ||= gone;
    for (const room of [...rooms.values()]) room.lost();
  };
  const listen = (long) => {
    const due = now() + long;
    ear.timer = setTimer(() => {
      ear.timer = 0;
      if (!worker || ear.heard >= ear.posted) return;
      if (now() - due > STALL_MS) { ear.since = now(); listen(DEAF_MS); return; }
      const limit = !ear.spoken ? START_MS : ear.heard > ear.done ? SILENCE_MS : [...rooms.values()].some((room) => room.live) ? DEAF_WHILE_LIVE_MS : DEAF_MS;
      const quiet = now() - ear.since;
      // (Looked at every second, not when the longest wait is over: what kept the worker busy may end at any moment, and then it has to hear at once.)
      if (quiet >= limit) lose(ear.heard <= ear.done); else listen(Math.min(DEAF_MS, limit - quiet));
    }, long);
  };
  const hear = (data) => {
    ear.since = now();
    ear.spoken = true;
    if (data.type === 'heard') ear.heard += 1;
    else if (data.type === 'done') ear.done += 1;
    else rooms.get(data.key)?.take(data);
  };
  const post = (message) => {
    if (!worker) {
      ear = { posted: 0, heard: 0, done: 0, spoken: false, since: 0, timer: 0 };
      const mine = inPage ? createInPage() : createWorker();
      worker = mine;
      mine.onmessage = ({ data }) => { if (worker === mine) hear(data); };
      mine.onerror = (event) => { event.preventDefault?.(); if (worker === mine) lose(true); };
    }
    if (ear.heard >= ear.posted) ear.since = now();
    ear.posted += 1;
    worker.postMessage(message);
    if (!ear.timer) listen(DEAF_MS);
  };

  /**
   * Opens a room for the text of a `ui` block. Resolves with `{ ok: true, tree, live, makes, finds, room }` or `{ ok: false, step, message, empty, needs, makes }`; never rejects.
   * `onDraw(tree)`, `onWish(wish)`, `onBreak()` and `onWell()` are called while it is used.
   */
  function open(text, { language, kept = null, checked = null, onDraw = () => {}, onWish = () => {}, onBreak = () => {}, onWell = () => {} } = {}) {
    count += 1;
    const key = `app-${count}`;
    return new Promise((resolve) => {
      const queue = [];
      const keeping = [];
      const tellKept = (kept) => keeping.splice(0).forEach((tell) => tell(kept));
      let sent = null;
      let presses = 0;
      let timer = 0;
      let opened = false;
      // A phone that was put away wakes up with this timer long overdue: the worker slept as well, so it gets its time once more.
      const watch = (long) => {
        clearTimer(timer);
        const due = now() + long;
        timer = setTimer(() => { if (now() - due > 3000) watch(long); else lose(); }, long);
      };

      const next = () => {
        if (sent || !queue.length) return;
        sent = queue.shift();
        watch(SILENCE_MS);
        post({ type: 'press', key, id: sent.id, to: sent.to, args: sent.args });
      };
      const answered = (id) => {
        if (!sent || sent.id !== id) return;
        clearTimer(timer);
        const { done } = sent;
        sent = null;
        done.forEach((tell) => tell(true));
        next();
      };
      const send = (to, args, last) => new Promise((tell) => {
        if (!to || to.call === undefined) { tell(true); return; }
        if (!rooms.has(key)) { tell(false); return; }
        const waiting = queue.at(-1);
        if (last && waiting?.last && waiting.to.call === to.call) { Object.assign(waiting, { to, args }); waiting.done.push(tell); return; }
        presses += 1;
        queue.push({ id: presses, to, args, last, done: [tell] });
        next();
      });
      const room = {
        /** Tells the program that something was pressed: `to` is a callback of the picture. Resolves when its answer is on the page: false when there was none, because the room is gone. */
        press: (to, ...args) => send(to, args, false),
        /** The same for something that keeps changing (a finger on a slider): only the newest value counts. */
        follow: (to, ...args) => send(to, args, true),
        /** What the person has set by now, or null when it cannot be had. */
        keep: () => new Promise((tell) => { if (!rooms.has(key)) { tell(null); return; } keeping.push(tell); if (keeping.length === 1) post({ type: 'keep', key }); }),
        pace: (slow) => { if (rooms.has(key)) post({ type: 'pace', key, slow }); },
        close: () => { tellKept(null); if (rooms.delete(key)) { clearTimer(timer); if (worker) post({ type: 'close', key }); } }
      };

      rooms.set(key, {
        live: false,
        take(message) {
          if (message.live !== undefined) this.live = Boolean(message.live);
          if (message.type === 'opened') { clearTimer(timer); opened = true; resolve({ ok: true, tree: message.tree, live: message.live, makes: message.makes, finds: message.finds, room }); post({ type: 'seen', key }); return; }
          if (message.type === 'kept') { tellKept(message.kept); return; }
          if (message.type === 'gone') { this.lost(); return; }
          if (message.type === 'failed') { clearTimer(timer); rooms.delete(key); resolve({ ok: false, step: message.step, message: message.message, empty: message.empty, needs: message.needs, makes: message.makes }); return; }
          if (message.tree) {
            // Whatever goes wrong while drawing, the press has its answer: or the app would stand still until the worker is taken for dead.
            try { onDraw(message.tree); } catch (error) { logger.error?.('Drawing an app failed.', error); }
            post({ type: 'seen', key });
          }
          if (message.type === 'drawn') {
            onWell();
            // Only a person speaks in their own name: nothing is asked or copied because time passed or a finger moved over something, and one press says one thing.
            const pressed = message.id !== null && sent?.id === message.id && !sent.last;
            let asked = false;
            for (const wish of message.wishes || []) {
              const speaks = wish.ask !== undefined || wish.copy !== undefined;
              if (speaks && (!pressed || (wish.ask !== undefined && asked))) continue;
              asked ||= wish.ask !== undefined;
              onWish(wish);
            }
          }
          if (message.type === 'broke') onBreak();
          if (message.id !== null) answered(message.id);
        },
        lost() {
          rooms.delete(key);
          clearTimer(timer);
          tellKept(null);
          if (!opened) resolve({ ok: false, step: 'load', message: 'the worker stopped', empty: false, needs: [], makes: [] });
          else onBreak(true);
          [sent, ...queue.splice(0)].forEach((one) => one?.done.forEach((tell) => tell(false)));
          sent = null;
        }
      });
      watch(OPEN_MS);
      try { post({ type: 'open', key, text, language, kept, checked }); } catch { lose(true); }
    });
  }

  /** How far a block is that is still being written: `{ tree, name }` (room-service.js), or null when the worker was lost. */
  function draft(text, { language } = {}) {
    count += 1;
    const key = `draft-${count}`;
    return new Promise((resolve) => {
      const end = (answer) => { rooms.delete(key); resolve(answer); };
      rooms.set(key, { take: ({ tree, name }) => end({ tree, name }), lost: () => end(null) });
      try { post({ type: 'draft', key, text, language }); } catch { lose(true); }
    });
  }

  /** Asks the worker whether it is still there (the page was away for a while): when it is not, the rooms are lost, and opened again, before anyone presses something. */
  const ping = () => { if (worker && rooms.size) try { post({ type: 'ping' }); } catch { lose(true); } };

  return { open, draft, ping, stop: () => lose(), get size() { return rooms.size; } };
}
