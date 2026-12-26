// The keyboard goes with a pull down, as in the apps of a phone (Allen's recording and drawing, 2026-12-25): a finger that comes down from above the message box takes the keyboard with it as it
// reaches its upper edge, and one that goes up again before it is let go leaves it. A finger that starts on the message box, or below, does nothing.
//
// In an app the keyboard hangs on the finger. A page cannot move the keyboard of a phone: it can only leave what is typed in, and the phone takes the keyboard away by itself. So a finger that is
// clearly on its way takes it at once; one that comes over the edge slowly has a little way to turn back, and takes it when it is let go or goes deeper. One that turns back after that gets it again
// as it is let go (the phone raises it for that touch).

import { typeInComposer } from '../../ui/composer/type-again.js';
import { seenTop } from '../../ui/motion/phone-slide.js';

/** How deep (px) a slow finger may be over the edge before the keyboard goes, and how fast (px a millisecond) one is that takes it at once. */
export const DEEP = 36;
export const FAST = 0.35;
const BOX = '#input-bar-container .input-wrapper';

/** `isUp()`: the keyboard is up for what is typed in now. */
export function createKeyboardSwipe(win, doc, { isUp }) {
  let swipe = null;
  // (On the screen: the page slides back under the finger as the keyboard goes.)
  const heightOf = (touch) => touch.clientY - seenTop(win);

  const start = (event) => {
    swipe = null;
    const touch = event.touches?.[0];
    const editor = doc.activeElement;
    const box = editor?.closest?.(BOX);
    if (!touch || event.touches.length !== 1 || !box || !isUp()) return;
    const place = box.getBoundingClientRect();
    if (event.target.closest?.('#input-bar-container, .sd-root') || touch.clientY >= place.top) return;
    swipe = { editor, edge: place.bottom - seenTop(win), at: heightOf(touch), time: event.timeStamp, gone: false };
  };

  const move = (event) => {
    const touch = event.touches?.[0];
    if (!swipe || !touch) return;
    if (event.touches.length > 1) {
      swipe = null;
      return;
    }
    const at = heightOf(touch);
    const speed = (at - swipe.at) / Math.max(1, event.timeStamp - swipe.time);
    swipe.at = at;
    swipe.time = event.timeStamp;
    if (swipe.gone || at < swipe.edge || (speed < FAST && at - swipe.edge < DEEP)) return;
    swipe.gone = true;
    swipe.editor.blur();
  };

  const end = (event) => {
    const was = swipe;
    swipe = null;
    if (!was || event.type !== 'touchend') return;
    if (!was.gone && was.at >= was.edge) was.editor.blur();
    else if (was.gone && was.at < was.edge) typeInComposer(doc);
  };

  return { start, move, end };
}
