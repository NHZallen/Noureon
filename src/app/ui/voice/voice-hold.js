// Speaking while the line of the box is held (a phone; after Allen's recording of 2026-12-26): a finger kept on the box while it is one line records, the left half of the row says that letting go
// stops (the words are put in the box), the right half that it sends them. A short press stays the phone's own: it types in the box and raises the keyboard.

/** Kept down so long, it is a hold (an iPhone takes about half a second for its own long press). */
export const HOLD_MS = 350;
/** A finger that went further than this did not hold. */
const TAP = 10;
const NOT_THE_LINE = 'button, a, input, label, select, textarea, [role="button"], #file-input-container, #model-council-control';

/** `isLine()`: the box is one line now and may record. `hold()` starts and gives { aim(side), release(), keep() }, or null when holding does nothing. */
export function installVoiceHold({ window: win, wrapper, isLine, hold }) {
  let press = null;
  let holding = null;
  const sideOf = (x) => {
    const box = wrapper.getBoundingClientRect();
    return x < box.left + box.width / 2 ? 'stop' : 'send';
  };
  const forget = () => {
    win.clearTimeout(press?.timer);
    press = null;
  };
  const start = () => {
    if (!press || !isLine()) return;
    const made = hold();
    if (!made) return;
    holding = made;
    wrapper.dataset.held = '';
    try { win.navigator.vibrate?.(10); } catch { /* no haptics here */ }
    holding.aim(sideOf(press.x));
  };
  const over = (release) => {
    const was = holding;
    holding = null;
    delete wrapper.dataset.held;
    if (was) release(was);
  };

  wrapper.addEventListener('touchstart', (event) => {
    forget();
    const touch = event.touches?.[0];
    if (holding || !touch || event.touches.length !== 1 || event.target.closest?.(NOT_THE_LINE) || !isLine()) return;
    press = { id: touch.identifier, x: touch.clientX, y: touch.clientY, timer: win.setTimeout(start, HOLD_MS) };
  }, { passive: true });
  wrapper.addEventListener('touchmove', (event) => {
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
  }, { passive: false });
  wrapper.addEventListener('touchend', (event) => {
    forget();
    if (!holding) return;
    // (Nothing else comes of this touch: no press that would raise the keyboard.)
    if (event.cancelable) event.preventDefault();
    over((was) => was.release());
  }, { passive: false });
  // The phone took the touch for itself (it asks for the microphone): the recording stays, with the buttons to tap.
  wrapper.addEventListener('touchcancel', () => {
    forget();
    over((was) => was.keep());
  }, { passive: true });
  // (Android has a menu for a long press.)
  wrapper.addEventListener('contextmenu', (event) => { if (press || holding) event.preventDefault(); });
}
