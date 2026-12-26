// Where the screen is touched, work that is done ahead waits for the hand to rest, and one piece is done at a time (calm.js says why, and loads this).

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
/** The one queue of this page. */
export function waitForCalm(run, options) {
  calm ||= createCalm(globalThis.window, globalThis.document);
  calm(run, options);
}
