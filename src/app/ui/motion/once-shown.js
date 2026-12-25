// A movement that begins when the page is shown. An iPhone shows nothing of a page while it brings or takes its keyboard, for up to half a second, and what plays in that time is over when the page is
// seen again (Allen's recordings, 2026-12-26). The movement is laid on its first picture at once and set off when the phone asks for the next picture but one: it asks only once it has shown the one before.

/** Holds `animations` on their first picture and plays them from there; `still()` says whether they are still wanted by then. */
export function playOnceShown(win, animations, still = () => true) {
  for (const animation of animations) animation.pause();
  win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
    if (still()) for (const animation of animations) animation.play();
  }));
}
