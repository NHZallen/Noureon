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

/** Whether a keyboard lies over the page, by how much of the screen is seen; null where the phone does not tell. (A bar of the browser takes less than half of the screen, a keyboard more.) */
export const keyboardIsUp = (win) => {
  const seen = Number(win.visualViewport?.height);
  const { width, height } = win.screen || {};
  if (!seen || !width || !height || !isTouched(win)) return null;
  // (The screen of an iPhone is told as it stands upright, also when it lies on its side.)
  return seen < 0.55 * (win.innerWidth > width * 1.2 ? 0.8 * width : height);
};

// A sheet that is asked for while something is typed in: the keyboard goes first and the phone slides the page back with it, and only then does the sheet rise. One that rose at once was carried
// along by the slide: it stood in the middle of the screen with its foot cut off (Allen's recording, 2026-12-25).
/** How long the keyboard of an iPhone takes to go. */
const GOING_MS = 260;
const MOST_MS = 900;
/** The message box is as good as back at the foot after so long. */
const BOX_MS = 200;
let leftAt = -Infinity;
/** How much of the page was seen over the keyboard that was dropped; 0 where that is not known. */
let seenOver = 0;

/** The screen is touched: what is typed in has a keyboard on the screen. */
export const isTouched = (win) => Boolean(win.matchMedia?.('(pointer: coarse)')?.matches);

/** Leaves what is typed in, and with it the keyboard. Returns whether something was typed in. */
export const dropKeyboard = (win) => {
  const box = win.document.activeElement;
  if (!box || !(box.isContentEditable || box.matches?.('textarea, [contenteditable="true"], input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=submit], [type=file], [type=color])'))) return false;
  const up = keyboardIsUp(win);
  box.blur?.();
  // (Typed in with no keyboard on the screen: nothing has to go.)
  if (isTouched(win) && up !== false) {
    leftAt = win.performance.now();
    seenOver = up ? win.visualViewport.height : 0;
  }
  return true;
};

/**
 * `then()` as soon as the keyboard that was dropped goes; at once where none was. The phone tells of the height it gives back shortly after the keyboard began to go, and shows nothing of the page
 * before: a sheet that did not wait for that had risen before it was seen, and fell from above with the page (Allen's recording, 2026-12-26). One that rises as the height comes back rises beside
 * the keyboard that goes. Where the height is not told: after the time a keyboard takes, when the page is back in its place.
 * `inside`: what the sheet is put in. In the message box it waits for the box to be back at the foot as well (keyboard-lift.js): what is fixed to the screen goes along with a box that is moved.
 */
export const whenKeyboardGone = (win, then, { inside = null } = {}) => {
  const box = inside?.closest?.('#input-bar-container');
  // (Nineteen parts of twenty of its way are done by then; the rest is not waited for.)
  const moves = () => (box?.getAnimations?.() || []).filter((way) => way.playState === 'running' && (way.effect?.getKeyframes?.() || []).some((frame) => 'translate' in frame));
  const goes = () => moves().some((way) => Number(way.currentTime) - (Number(way.effect.getTiming().delay) || 0) < BOX_MS);
  const since = () => win.performance.now() - leftAt;
  const gone = () => (seenOver && win.visualViewport ? win.visualViewport.height > seenOver + 100 : since() >= GOING_MS && seenPageTop(win) <= 1);
  const look = () => {
    if (since() > MOST_MS || (gone() && !goes())) {
      for (const way of moves()) way.finish();
      then();
    } else win.setTimeout(look, 16);
  };
  look();
};
