/**
 * Whether the keyboard of this device lies over the page and the device slides the page for it by itself: an iPhone or an iPad (which says it is a Mac). Elsewhere (Android) the page gets
 * lower. What it means for the page is in runtime/features/viewport-lock.js.
 */
export const slidesForKeyboard = (win) => {
  const agent = win.navigator?.userAgent || '';
  return /iP(?:hone|ad|od)/.test(agent) || (/Macintosh/.test(agent) && Number(win.navigator?.maxTouchPoints) > 1);
};
