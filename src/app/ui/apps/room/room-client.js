// The page's side of the worker with the closed rooms: one worker for all apps of the page, made with the first one. A press is answered in a few milliseconds; while one is on its
// way the next waits, and of a finger that moves only its last place is sent.

/** A room that does not answer for this long has taken the worker with it: the worker is stopped, and a new one is made for the next app. */
const SILENCE_MS = 12_000;
/** The first app waits for the engine to be downloaded (about 330 KB). */
const OPEN_MS = 45_000;

const makeWorker = () => new Worker(new URL('./room-worker.js', import.meta.url), { type: 'module', name: 'answer-apps' });

export function createRoomClient({ createWorker = makeWorker, setTimer = setTimeout, clearTimer = clearTimeout, now = () => performance.now(), logger = console } = {}) {
  const rooms = new Map();
  let worker = null;
  let count = 0;

  const lose = () => {
    worker?.terminate();
    worker = null;
    for (const room of [...rooms.values()]) room.lost();
  };
  const post = (message) => {
    if (!worker) {
      worker = createWorker();
      worker.onmessage = ({ data }) => rooms.get(data.key)?.take(data);
      worker.onerror = (event) => { event.preventDefault?.(); lose(); };
    }
    worker.postMessage(message);
  };

  /**
   * Opens a room for the text of a `ui` block. Resolves with `{ ok: true, tree, live, makes, room }` or `{ ok: false, step, message, empty, needs, makes }`; never rejects.
   * `onDraw(tree)`, `onWish(wish)`, `onBreak()` and `onWell()` are called while it is used.
   */
  function open(text, { language, kept = null, onDraw = () => {}, onWish = () => {}, onBreak = () => {}, onWell = () => {} } = {}) {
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
        done.forEach((tell) => tell());
        next();
      };
      const send = (to, args, last) => new Promise((tell) => {
        if (!to || to.call === undefined || !rooms.has(key)) { tell(); return; }
        const waiting = queue.at(-1);
        if (last && waiting?.last && waiting.to.call === to.call) { Object.assign(waiting, { to, args }); waiting.done.push(tell); return; }
        presses += 1;
        queue.push({ id: presses, to, args, last, done: [tell] });
        next();
      });
      const room = {
        /** Tells the program that something was pressed: `to` is a callback of the picture. Resolves when its answer is on the page. */
        press: (to, ...args) => send(to, args, false),
        /** The same for something that keeps changing (a finger on a slider): only the newest value counts. */
        follow: (to, ...args) => send(to, args, true),
        /** What the person has set by now, or null when it cannot be had. */
        keep: () => new Promise((tell) => { if (!rooms.has(key)) { tell(null); return; } keeping.push(tell); if (keeping.length === 1) post({ type: 'keep', key }); }),
        pace: (slow) => { if (rooms.has(key)) post({ type: 'pace', key, slow }); },
        close: () => { tellKept(null); if (rooms.delete(key)) { clearTimer(timer); if (worker) post({ type: 'close', key }); } }
      };

      rooms.set(key, {
        take(message) {
          if (message.type === 'opened') { clearTimer(timer); opened = true; resolve({ ok: true, tree: message.tree, live: message.live, makes: message.makes, room }); post({ type: 'seen', key }); return; }
          if (message.type === 'kept') { tellKept(message.kept); return; }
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
          [sent, ...queue.splice(0)].forEach((one) => one?.done.forEach((tell) => tell()));
          sent = null;
        }
      });
      watch(OPEN_MS);
      try { post({ type: 'open', key, text, language, kept }); } catch { lose(); }
    });
  }

  /** How far a block is that is still being written: `{ tree, name }` (room-service.js), or null when the worker was lost. */
  function draft(text, { language } = {}) {
    count += 1;
    const key = `draft-${count}`;
    return new Promise((resolve) => {
      const end = (answer) => { rooms.delete(key); resolve(answer); };
      rooms.set(key, { take: ({ tree, name }) => end({ tree, name }), lost: () => end(null) });
      try { post({ type: 'draft', key, text, language }); } catch { end(null); }
    });
  }

  return { open, draft, stop: lose, get size() { return rooms.size; } };
}
