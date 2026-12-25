// A whole page that comes up from below on a phone (the settings). It stands in its place for two pictures, unseen, and then comes from below: a phone paints what is on the screen, and of a page that
// started below it, it painted the top only; the rest of the list came late (Allen's recording, 2026-12-26). Played by hand and once: as an animation of the stylesheet it started over in WebKit when
// the rest of the page was built behind it.

const RISE = { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };

export function riseFromBelow(win, page) {
  if (typeof page?.animate !== 'function' || win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || win.document.documentElement.matches('.is-instant, [data-motion="reduced"]')) return;
  const unseen = page.animate([{ opacity: 0.001 }, { opacity: 0.001 }], { duration: 2000 });
  win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
    page.animate([{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }], RISE);
    unseen.cancel();
  }));
}
