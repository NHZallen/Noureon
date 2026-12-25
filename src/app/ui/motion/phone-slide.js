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
