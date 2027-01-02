// While the model works, the step it is at is kept in view: the panel is low, and the list of the steps is soon longer than it. Only as long as the person leaves the chat alone, and only for the steps: the answer
// is read from its beginning, so nothing follows it.
import { sendAnchor } from '../../runtime/features/send-anchor.js';
import { distanceToEnd } from '../motion/reader-scroll-guard.js';
import { calmMotion } from '../waiting/calm-motion.js';

const NEAR = 24;
const AWAY_KEYS = new Set(['ArrowUp', 'PageUp', 'Home']);

export function createStepFollower({ document, win }) {
  const chat = document.getElementById('chat-container');
  let left = false; // the person went to read something above
  const below = () => distanceToEnd(chat) - sendAnchor.room();
  const isWorking = () => Boolean(chat.querySelector('#message-list .ledger-row.is-grouped.is-running > .ledger-body:not([hidden])'));
  const leave = () => { left = true; };
  chat.addEventListener('wheel', (event) => { if (event.deltaY < 0) leave(); }, { passive: true });
  chat.addEventListener('touchmove', leave, { passive: true });
  chat.addEventListener('keydown', (event) => { if (AWAY_KEYS.has(event.key)) leave(); });
  // (The bar at the side is pressed on the chat itself, not on anything in it.)
  chat.addEventListener('mousedown', (event) => { if (event.target === chat) leave(); });
  // Back at the end: it goes on from there.
  chat.addEventListener('scroll', () => { if (left && below() < NEAR) left = false; }, { passive: true });
  let waiting = 0;
  const look = () => {
    waiting = 0;
    if (left || !isWorking()) return;
    const more = below();
    if (more > 1) chat.scrollTo({ top: chat.scrollTop + more, behavior: calmMotion() ? 'instant' : 'smooth' });
  };
  return {
    /** Something in the chat changed. */
    changed() { waiting ||= win.requestAnimationFrame(look); },
    /** A message goes off: its work is followed from the start. */
    sent() { left = false; }
  };
}
