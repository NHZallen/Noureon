// The buttons that bring and take the side panels and the settings act as the finger comes down on them, not when it leaves. A press (`click`) is told only after the finger has left, about a tenth of
// a second after it came, and a panel that begins to move then feels slow however fast it is drawn (Allen, 2026-12-26). Only for things that stand still: a row of a list that is scrolled must
// wait and see whether the finger moves. A mouse, a keyboard and a screen reader press as before.

const AT_ONCE = ['#menu-toggle-btn', '#sidebar-overlay', '#settings-btn', '#close-settings-btn', '#history-panel-toggle-btn', '#history-sidebar-overlay', '#history-sidebar [data-history-close]'];

/** Has `element` do what a press on it does as soon as it is touched. */
export function actOnTouch(element) {
  element?.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1 || !event.cancelable || element.disabled) return;
    // (Nothing else comes of this touch: no press on what lies under the finger by the time it leaves, and no swipe.)
    event.preventDefault();
    event.stopPropagation();
    element.click();
  }, { passive: false, capture: true });
}

export const installTouchNow = (document) => AT_ONCE.forEach((selector) => actOnTouch(document.querySelector(selector)));
