// A whole page that comes up from below on a phone (the settings). A phone paints what is on the screen: of a page that started below it, it painted the top only, and the rest of the list came late
// (Allen's recording, 2026-12-26). So it is painted in its place first, unseen: ahead, while its button is in sight (`painted`, runtime/features/open-settings-when-built.js), or else in the picture before it moves.
// Played by hand and once: as an animation of the stylesheet it started over in WebKit when the rest of the page was built behind it.

const RISE = { duration: 400, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };

/** Shows `dialog` and has its page come up. */
export function riseFromBelow(win, dialog, painted = false) {
  // (At once and not in the next picture, as the other dialogs do, which fade in.)
  dialog.classList.add('visible');
  const page = dialog.firstElementChild;
  if (typeof page?.animate !== 'function' || win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || win.document.documentElement.matches('.is-instant, [data-motion="reduced"]')) return;
  const rise = () => page.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], RISE);
  if (painted) {
    rise();
    return;
  }
  const unseen = page.animate([{ opacity: 0.001 }, { opacity: 0.001 }], { duration: 2000 });
  win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
    rise();
    unseen.cancel();
  }));
}
