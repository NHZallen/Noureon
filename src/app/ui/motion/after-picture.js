/**
 * Does `run` once the page as it is now has been shown. For what answers a press at once and then has something long to do: the answer is seen first. (Where the page draws no pictures, a test, at once.)
 */
export const afterPicture = (win, run) => {
  if (typeof win?.requestAnimationFrame !== 'function' || typeof win.setTimeout !== 'function') run();
  else win.requestAnimationFrame(() => win.setTimeout(run, 0));
};
