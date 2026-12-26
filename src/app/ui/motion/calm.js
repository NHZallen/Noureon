// Work that is done ahead (parts of the page that are built or loaded before anyone asks for them) waits until nobody does anything. A computer has `requestIdleCallback` for that; an iPhone has not,
// and there such work began on the dot, four seconds after the start: 0.8 s in which the page answered nothing, just as the keyboard was taken away for the first time, and the message box hung in
// the middle of the screen (Allen's recording of 12:05, 2026-12-26). So where the screen is touched it waits for the hand to rest, and one piece is done at a time.

const SIGNS = ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'keydown', 'input', 'scroll', 'focusin', 'focusout'];
const LOOK_MS = 250;
const TYPED_IN = 'textarea, select, [contenteditable]:not([contenteditable="false"]), input:not([type=checkbox], [type=radio], [type=button])';

export function createCalm(win, doc) {
  const now = () => win.performance.now();
  const waiting = [];
  let last = now();
  let timer = 0;
  const sign = () => { last = now(); };
  for (const name of SIGNS) doc.addEventListener(name, sign, { capture: true, passive: true });
  // (A keyboard that comes or goes.)
  win.visualViewport?.addEventListener?.('resize', sign);
  const typedIn = () => Boolean(doc.activeElement?.matches?.(TYPED_IN));
  const look = () => {
    timer = 0;
    const next = doc.hidden ? -1 : waiting.findIndex((one) => now() - last >= one.quietMs && (one.typing || !typedIn()));
    if (next >= 0) {
      const [{ run }] = waiting.splice(next, 1);
      try { run(); } catch (error) { win.console?.warn?.('Something could not be done ahead.', error); }
    }
    if (waiting.length) timer = win.setTimeout(look, LOOK_MS);
  };
  /** `quietMs`: for how long nothing may have been touched, typed or scrolled. `typing`: a small piece, which may be done while a field is typed in (its keyboard is up) and the hand rests. */
  return (run, { quietMs = 2500, typing = false } = {}) => {
    waiting.push({ run, quietMs, typing });
    timer ||= win.setTimeout(look, LOOK_MS);
  };
}

let calm = null;
/** Runs `run` when it is in nobody's way. It is not promised to run soon: whoever needs what it makes ahead makes it when it is asked for. `timeout` counts where the browser tells of its idle time. */
export function whenCalm(run, { timeout = 8000, ...rest } = {}) {
  const win = globalThis.window;
  const doc = globalThis.document;
  if (!win?.setTimeout || !doc?.addEventListener) {
    run();
    return;
  }
  if (!win.matchMedia?.('(pointer: coarse)')?.matches && typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(run, { timeout });
    return;
  }
  calm ||= createCalm(win, doc);
  calm(run, rest);
}
