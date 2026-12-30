// The buttons that bring and take the side panels and the settings act as the finger comes down on them, not when it leaves. A press (`click`) is told only after the finger has left, about a tenth of
// a second after it came, and a panel that begins to move then feels slow however fast it is drawn (Allen, 2026-12-26). Only for things that stand still: a row of a list that is scrolled must
// wait and see whether the finger moves. A mouse, a keyboard and a screen reader press as before.

const AT_ONCE = ['#menu-toggle-btn', '#settings-btn', '#close-settings-btn', '#history-panel-toggle-btn', '#history-sidebar [data-history-close]'];
// The veil beside a side panel is as large as the screen and lies under the panel too: listened on itself, it had the phone ask the page before the list of the panel scrolled (finger-holds.js). So it is touched on a
// part of it that is there only while the panel is open, and ends where the panel begins (styles/layout.css `.veil-press`).
// (How wide the panels are: 18rem on a phone; from 768 px on the left one stands beside the rail, 3.5rem, and the right one is 25rem.)
const VEILS = { '#sidebar-overlay': '0 0 0 clamp(18rem, (100vw - 767px) * 999, 21.5rem)', '#history-sidebar-overlay': '0 clamp(18rem, (100vw - 767px) * 999, 25rem) 0 0' };

// What a phone makes of the same touch once the finger has left (a press on whatever lies there by then) is not done.
const ONCE_LIFTED = ['mousedown', 'mouseup', 'click'];
const LATEST_MS = 700;
export function dropPress(win) {
  let timer = 0;
  // (`element.click()` below is no press of the phone.)
  const drop = (event) => { if (!event.isTrusted) return; event.preventDefault(); event.stopImmediatePropagation(); if (event.type === 'click') over(); };
  const lifted = () => { win.clearTimeout(timer); timer = win.setTimeout(over, LATEST_MS); };
  const over = () => {
    win.clearTimeout(timer);
    for (const type of ONCE_LIFTED) win.removeEventListener(type, drop, true);
    for (const type of ['touchend', 'touchcancel']) win.removeEventListener(type, lifted, true);
    win.removeEventListener('touchstart', over, true);
  };
  for (const type of ONCE_LIFTED) win.addEventListener(type, drop, true);
  for (const type of ['touchend', 'touchcancel']) win.addEventListener(type, lifted, { capture: true, passive: true });
  // (The next finger is another press. Not this one: it is still on its way.)
  win.setTimeout(() => win.addEventListener('touchstart', over, { capture: true, passive: true }), 0);
}

/** Has `element` do what a press on it does as soon as it is touched. */
export function actOnTouch(element) {
  element?.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1 || element.disabled) return;
    // (Nothing else comes of this touch: no press on what lies under the finger by the time it leaves, and no swipe. A browser that did not wait for the answer cannot be told so by the event.)
    if (event.cancelable) event.preventDefault();
    else dropPress(element.ownerDocument.defaultView);
    event.stopPropagation();
    element.click();
  }, { passive: false, capture: true });
}

export function installTouchNow(document) {
  AT_ONCE.forEach((selector) => actOnTouch(document.querySelector(selector)));
  for (const [selector, inset] of Object.entries(VEILS)) {
    const veil = document.querySelector(selector);
    if (!veil) continue;
    const part = document.createElement('div');
    part.className = 'veil-press';
    part.style.inset = inset;
    veil.append(part);
    actOnTouch(part);
  }
}
