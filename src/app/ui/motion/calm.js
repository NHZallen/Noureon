// Work that is done ahead (parts of the page that are built or loaded before anyone asks for them) waits until nobody does anything. A computer has `requestIdleCallback` for that; an iPhone has not,
// and there such work began on the dot, four seconds after the start: 0.8 s in which the page answered nothing, just as the keyboard was taken away for the first time, and the message box hung in
// the middle of the screen (Allen's recording of 12:05, 2026-12-26). So where the screen is touched it waits for the hand to rest, and one piece is done at a time.

/**
 * Runs `run` when it is in nobody's way. It is not promised to run soon: whoever needs what it makes ahead makes it when it is asked for. `timeout` counts where the browser tells of its idle time;
 * `quietMs`, `typing`: calm-queue.js.
 */
export function whenCalm(run, { timeout = 8000, ...rest } = {}) {
  const win = globalThis.window;
  if (!win?.setTimeout || !globalThis.document?.addEventListener) run();
  else if (!win.matchMedia?.('(pointer: coarse)')?.matches && typeof win.requestIdleCallback === 'function') win.requestIdleCallback(run, { timeout });
  else import('./calm-queue.js').then(({ waitForCalm }) => waitForCalm(run, rest), run);
}
