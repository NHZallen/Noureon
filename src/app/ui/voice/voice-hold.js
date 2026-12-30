// Speaking while the line of the box is held (a phone; after Allen's recording of 2026-12-26): a finger kept on the box while it is one line records, the left half of the row says that letting go
// stops (the words are put in the box), the right half that it sends them. A short press stays the phone's own: it types in the box and raises the keyboard.

import { holdFinger } from '../motion/finger-holds.js';

/** Kept down so long, it is a hold (an iPhone takes about half a second for its own long press). */
export const HOLD_MS = 350;
/** Down so long, the press is no quick one: from here on nothing of the page is selected under it. A quicker press is left altogether to the phone. */
export const STILL_MS = 180;
/** A finger that went further than this did not hold. */
const TAP = 10;
const NOT_THE_LINE = 'button, a, input, label, select, textarea, [role="button"], #file-input-container, #model-council-control';

/** `isLine()`: the box is one line now and may record. `hold()` starts and gives { aim(side), release(), lost() }, or null when holding does nothing. */
export function installVoiceHold({ window: win, wrapper, isLine, hold }) {
  let press = null;
  let holding = null;
  const sideOf = (x) => {
    const box = wrapper.getBoundingClientRect();
    return x < box.left + box.width / 2 ? 'stop' : 'send';
  };
  // (An iPhone raises a magnifying glass over what is typed in, and selects words elsewhere on the page, for a long press: neither while the finger holds.)
  const root = win.document.documentElement;
  const unselectable = (on) => root.toggleAttribute('data-holding', on);
  const forget = () => {
    win.clearTimeout(press?.timer);
    win.clearTimeout(press?.still);
    press = null;
    if (!holding) unselectable(false);
  };
  const start = () => {
    if (!press || !isLine()) return;
    const made = hold();
    if (!made) return;
    holding = made;
    wrapper.dataset.held = '';
    // (Words that are marked are let go of; a caret in the box stays.)
    const marked = win.getSelection?.();
    if (marked && !marked.isCollapsed) marked.removeAllRanges();
    try { win.navigator.vibrate?.(10); } catch { /* no haptics here */ }
    holding.aim(sideOf(press.x));
  };
  const over = (release) => {
    const was = holding;
    holding = null;
    delete wrapper.dataset.held;
    unselectable(false);
    if (was) release(was);
  };

  wrapper.addEventListener('touchstart', (event) => {
    forget();
    const touch = event.touches?.[0];
    if (holding || !touch || event.touches.length !== 1 || event.target.closest?.(NOT_THE_LINE) || !isLine()) return;
    press = { id: touch.identifier, x: touch.clientX, y: touch.clientY, still: win.setTimeout(() => unselectable(true), STILL_MS), timer: win.setTimeout(start, HOLD_MS) };
  }, { passive: true });
  holdFinger(wrapper, 'touchmove', (event) => {
    const touch = event.touches?.[0];
    if (!press || !touch) return;
    if (!holding) {
      if (Math.hypot(touch.clientX - press.x, touch.clientY - press.y) > TAP) forget();
      return;
    }
    // (The finger is the row's now: the page does not scroll and no panel is pulled in.)
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
    holding.aim(sideOf(touch.clientX));
  });
  wrapper.addEventListener('touchend', (event) => {
    forget();
    if (!holding) return;
    // (Nothing else comes of this touch: no press that would raise the keyboard.)
    if (event.cancelable) event.preventDefault();
    over((was) => was.release());
  }, { passive: false });
  // The phone took the touch for itself (it asks for the microphone, or something of its own comes over the page).
  wrapper.addEventListener('touchcancel', () => {
    forget();
    over((was) => was.lost());
  }, { passive: true });
  // (Android has a menu for a long press, and no words are marked by one.)
  for (const name of ['contextmenu', 'selectstart']) wrapper.addEventListener(name, (event) => { if (press || holding) event.preventDefault(); });
}
