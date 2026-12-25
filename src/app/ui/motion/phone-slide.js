/**
 * Whether the keyboard of this device lies over the page and the device slides the page for it by itself: an iPhone or an iPad (which says it is a Mac). Elsewhere (Android) the page gets
 * lower. What it means for the page is in runtime/features/viewport-lock.js.
 */
export const slidesForKeyboard = (win) => {
  const agent = win.navigator?.userAgent || '';
  return /iP(?:hone|ad|od)/.test(agent) || (/Macintosh/.test(agent) && Number(win.navigator?.maxTouchPoints) > 1);
};

// Where things stand while the page is slid. Chrome on an iPhone tells it in two ways (measured on Allen's, 2026-12-25): mostly the page is scrolled by the slide (scrollY 316, offsetTop 0) and is
// as low as what is seen (innerHeight 339, like the height that is seen); at times what is seen is moved over a page that stays (offsetTop 316 too, innerHeight 522). So how far the page is
// scrolled in the measures of getBoundingClientRect is taken from the page itself, and never from scrollY or offsetTop.

/** Where the seen part starts, on the page. */
export const seenPageTop = (win) => Math.max(0, Number(win.scrollY) || 0, Number(win.visualViewport?.pageTop) || 0);
/** What to add to a `getBoundingClientRect` to have the place on the page. */
export const scrolledBy = (win) => -win.document.documentElement.getBoundingClientRect().top || 0;
/** Where the seen part starts, in the measures of getBoundingClientRect. */
export const seenTop = (win) => seenPageTop(win) - scrolledBy(win);

// A sheet that is asked for while something is typed in: the keyboard goes first and the phone slides the page back with it, and only then does the sheet rise. One that rose at once was carried
// along by the slide: it stood in the middle of the screen with its foot cut off (Allen's recording, 2026-12-25).
/** How long the keyboard of an iPhone takes to go. */
const GOING_MS = 260;
const MOST_MS = 700;
let leftAt = -Infinity;

/** The screen is touched: what is typed in has a keyboard on the screen. */
export const isTouched = (win) => Boolean(win.matchMedia?.('(pointer: coarse)')?.matches);

/** Leaves what is typed in, and with it the keyboard. Returns whether something was typed in. */
export const dropKeyboard = (win) => {
  const box = win.document.activeElement;
  if (!box || !(box.isContentEditable || box.matches?.('textarea, [contenteditable="true"], input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=submit], [type=file], [type=color])'))) return false;
  box.blur?.();
  if (isTouched(win)) leftAt = win.performance.now();
  return true;
};

/** `then()` once the keyboard that was dropped has gone and the page is back in its place; at once where none was. */
export const whenKeyboardGone = (win, then) => {
  const began = win.performance.now();
  const wait = leftAt + GOING_MS - began;
  if (!(wait > 0)) {
    then();
    return;
  }
  const look = () => {
    if (seenPageTop(win) > 1 && win.performance.now() - began < MOST_MS) win.setTimeout(look, 40);
    else then();
  };
  win.setTimeout(look, wait);
};
