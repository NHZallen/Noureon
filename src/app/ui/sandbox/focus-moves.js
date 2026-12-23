// How the big screen of the browser agent comes out of the card and goes back into it (Linear NOU-245). The page is put in its final state at once, with the transitions of the page off for that moment, so the places
// can be measured; then everything is played from where it was: the picture flies, the ground comes in (from the right on a computer, as the chat gives way; out of nothing on a phone), and on a computer the room
// the card had in the conversation closes to the pill, or opens again. `measure()` before the change, `playOpen` / `playClose` after it. Both can be cut short (`stop()`), which leaves the final state.

import { boxOf, canMove, flight, FLIGHT_MS, pictureFrames } from '../browser-live/screen-flight.js';

const CARD_RADIUS = '1.1rem';
const MOVING = 'is-browser-moving';

const mainOf = (document) => document.querySelector('main.flex-1');
const roomOf = (main) => (main ? main.ownerDocument.defaultView?.getComputedStyle?.(main)?.paddingRight || '0px' : '0px');

/** What is needed from before the change; the transitions of the page are off until the end of the move. */
export function measure({ document, root }) {
  const before = { room: roomOf(mainOf(document)), height: root.getBoundingClientRect().height };
  document.documentElement.classList.add(MOVING);
  return before;
}
const settle = (document) => {
  const html = document.documentElement;
  void html.offsetWidth; // the final values are taken with the transitions off: nothing starts to move when they are on again
  html.classList.remove(MOVING);
};

function play({ document, element, steps, finish }) {
  const moves = flight();
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    moves.stop();
    element?.classList.remove('is-moving');
    settle(document);
    finish();
  };
  element?.classList.add('is-moving');
  steps(moves);
  void moves.done().then(end);
  return { stop: end };
}

// The chat gives its room to the panel (or takes it back), and the card's place in the conversation closes to the pill (or opens to the card).
function moveConversation(moves, { document, before, root, pill, opens }) {
  const main = mainOf(document);
  const room = roomOf(main);
  const height = root.getBoundingClientRect().height; // (measured before the chat starts to move: its width decides it)
  if (main && room !== before.room) moves.add(main, [{ paddingRight: before.room }, { paddingRight: room }]);
  if (height && before.height && height !== before.height) moves.add(root, [{ height: `${before.height}px` }, { height: `${height}px` }]);
  moves.add(pill, opens ? [{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { easing: 'linear' });
}

/** The big screen is on the page: the picture grows from `from` (the box of the card, or null: it fades in). */
export function playOpen({ document, focus, from, panel, before, root, pill }) {
  const { slot, picture, ground, around } = focus.parts;
  const to = boxOf(slot);
  if (!canMove(picture) || !to) { settle(document); return null; }
  return play({
    document, element: focus.element, finish: () => { focus.view.refresh(); },
    steps: (moves) => {
      if (from) moves.add(picture, pictureFrames({ slot, from, to, radiusFrom: CARD_RADIUS }));
      else moves.add(picture, [{ opacity: 0, transform: 'scale(0.96)' }, { opacity: 1, transform: 'none' }]);
      moves.add(ground, panel ? [{ transform: 'translateX(100%)' }, { transform: 'none' }] : [{ opacity: 0 }, { opacity: 1 }]);
      around.forEach((part) => moves.add(part, [{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { easing: 'linear' }));
      if (panel) moveConversation(moves, { document, before, root, pill, opens: false });
    }
  });
}

/** The big screen goes back: the picture flies from `from` (where it was seen) to `card`, which stays out of sight until it is there. `finish()` takes the big screen off the page. */
export function playClose({ document, focus, from, panel, before, root, card, pill, finish }) {
  const { slot, picture, ground, around } = focus.parts;
  const to = boxOf(card);
  if (!canMove(picture) || !from || !to) { settle(document); finish(); return null; }
  const pulled = { ground: ground.style.opacity || '1', around: around.map((part) => part.style.opacity || '1') };
  root.dataset.away = '1';
  if (panel) { pill.hidden = false; pill.classList.add('is-leaving'); }
  return play({
    document, element: focus.element,
    finish: () => {
      if (panel) { pill.hidden = true; pill.classList.remove('is-leaving'); }
      delete root.dataset.away;
      finish();
    },
    steps: (moves) => {
      moves.add(picture, pictureFrames({ slot, from, to, radiusTo: CARD_RADIUS }));
      moves.add(ground, panel ? [{ transform: 'none' }, { transform: 'translateX(100%)' }] : [{ opacity: pulled.ground }, { opacity: 0 }]);
      around.forEach((part, index) => moves.add(part, [{ opacity: pulled.around[index] }, { opacity: 0, offset: 0.3 }, { opacity: 0 }], { easing: 'linear' }));
      if (panel) moveConversation(moves, { document, before, root, pill, opens: true });
    }
  });
}

/** The big screen goes without a card to go back to (the browser was ended, the reply is over): it fades, and the chat takes its room by the transition of the page. */
export function fadeAway(focus) {
  const element = focus.element;
  if (!canMove(element) || !element.isConnected) { focus.destroy(); return; }
  element.classList.add('is-moving');
  const over = () => focus.destroy();
  element.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FLIGHT_MS / 2, easing: 'ease-out', fill: 'forwards' }).finished.then(over, over);
}
