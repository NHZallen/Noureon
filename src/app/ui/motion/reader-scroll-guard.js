// Scroll boxes that the app moves by itself (the chat following a reply, the thinking box following the
// thinking) must never be moved while a person is scrolling them, and must never be left resting exactly on an
// end when a finger lands on them.
//
// On iPhone, setting scrollTop while a finger is down, or while a flick is still coasting, stops the scroll dead.
// And a swipe that starts with a box exactly at its end is handed to the page instead of the box, so a box that
// follows new text (always exactly at its end) could not be scrolled at all. One pixel of room in both directions
// lets WebKit give every swipe to the box (measured on an iPhone for the chat, see chat-scroll-edges.js).

// How far off an end a box is kept. One pixel was enough for the chat; a thinking box's height and content are
// often fractions of a pixel, so its real end can be a fraction short of the reported one, and two pixels of room
// leave a clear gap on both sides.
export const EDGE_ROOM = 2;

const SETTLE_MS = 250; // a flick keeps scrolling after the finger lifts; its scroll events push this forward
// A finger down is told by touchstart and touchend, but a touch that began on something the app then removed (a step of
// the work finishing, a reply redrawn) never reports its end to the box: touchend goes to the removed element, which
// no longer has the box above it. Without a limit the box was taken for held forever, and the chat stopped following
// a reply and stopped being given room at its end. Every touch event renews the hold; with none for this long, the
// finger is taken to be gone.
const HOLD_MAX_MS = 1500;

// The scroll event for a position the app set arrives a frame later, so the app's own moves are known by where
// they land, not by a flag around the assignment.
const moveBox = (box, guard, top) => {
  guard.expected = top;
  box.scrollTop = top;
};

// A box resting on its end is taken off it by making its range two pixels longer, not by moving it: what is on
// screen does not change at all (moving it, even by two pixels, shows as a tick). (The room was a `::after` whose
// height came from a CSS variable, and an iPhone did not draw that again when the variable changed: the room stayed
// as it was first, Allen's recording of 2027-01-02.) The number is kept in a property of the box as well, for whoever
// counts with it; no style reads it.
// In the chat the room is an empty element after the messages (its padding is written by others: the message box as it
// opens and closes). The other boxes are rewritten as they stream, and take it as padding of their own.
const END_ROOM = '--end-room';
// The box's own padding at its end, as it was before room was given.
const ownPadding = new WeakMap();
const paintRoom = (box, px) => {
  if (box.id === 'chat-container' && typeof box.append === 'function') {
    let block = box.querySelector(':scope > [data-end-room]');
    if (!block) {
      if (px <= 0) return;
      block = box.ownerDocument.createElement('div');
      block.setAttribute('data-end-room', '');
      block.setAttribute('aria-hidden', 'true');
    }
    if (box.lastElementChild !== block) box.append(block);
    block.style.height = `${px}px`;
    return;
  }
  if (px <= 0) {
    box.style.paddingBottom = '';
    ownPadding.delete(box);
    return;
  }
  if (!ownPadding.has(box)) ownPadding.set(box, Number.parseFloat(box.ownerDocument?.defaultView?.getComputedStyle?.(box)?.paddingBottom) || 0);
  box.style.paddingBottom = `${ownPadding.get(box) + px}px`;
};
const ROOM_STEP = 2;
// When a scroll arrives at the end (a fling, the end of a chat being opened) it is given more at once, while it is still
// moving: a swipe started a moment after the scrolling stopped lands on a chat already off the end.
const ROOM_ON_ARRIVAL = 6;
const ROOM_MAX = 12;
// A box that has come to rest on its end with the arrival room used up (a fling that carried it through the room it was
// given) is given more once it is still, whatever the cap: a box resting exactly on its end is the one swipes cannot move.
const ROOM_SETTLED_MAX = 60;
// Further than this from the content's end, the room is given back.
const ROOM_AWAY = 8;

/** The spare range the box has at its end now (px): at rest it stands this much short of the end, though all that is in it is seen. */
export const endRoomOf = (box) => Number.parseFloat(box.style?.getPropertyValue?.(END_ROOM)) || 0;
// While the room changes the browser keeps nothing in place (its scroll anchoring is off). It can still owe the box a move: the chat grew wider and shorter (a panel beside it was closed), what was on
// screen could only stay where it was by scrolling further than the end, and the browser takes that move later, in whatever room appears there. Given room, the box then walked down by itself, came to
// rest on its end again, was given more, and so on two pixels at a time (reported on a computer after closing a space). Turning it off drops what was owed; on again, it starts from what is seen.
const setRoom = (box, px) => {
  if (!box.style) return;
  box.style.overflowAnchor = 'none';
  if (px > 0) box.style.setProperty(END_ROOM, `${px}px`);
  else box.style.removeProperty(END_ROOM);
  paintRoom(box, px);
  void box.scrollHeight; // (laid out while it is off)
  box.style.overflowAnchor = '';
};

// The extra range at an end matters: recordings from an iPhone showed that without it a swipe from the very end of the chat
// sometimes fails over and over (the chat does not move at all), in some sessions and not in others.

/** A box on (within a pixel of) its end gets a little more range there, so it rests off the end. */
export function giveEndRoom(box, step = ROOM_STEP, cap = ROOM_MAX) {
  if (!box) return false;
  const max = box.scrollHeight - box.clientHeight;
  if (max <= EDGE_ROOM * 2) return false;
  const top = box.scrollTop;
  // Only when resting on the end: past it (still bouncing) is left alone.
  if (!(top <= max && top > max - 1)) return false;
  const room = endRoomOf(box);
  if (room >= cap) return false;
  setRoom(box, Math.min(room + step, cap));
  return true;
}

/** Far from the end, the room is given back (nothing moves: the box is nowhere near the end it shortens). */
export function takeBackEndRoom(box) {
  const room = box ? endRoomOf(box) : 0;
  if (!room) return false;
  const max = box.scrollHeight - box.clientHeight;
  if (max - box.scrollTop - room <= ROOM_AWAY) return false;
  setRoom(box, 0);
  return true;
}

export function watchReader(box, { nudge = true } = {}) {
  if (!box) return null;
  if (box.__readerGuard) return box.__readerGuard;
  const guard = { holding: false, holdStamp: 0, lastScroll: 0, expected: null, pinned: false };
  box.__readerGuard = guard;
  if (typeof box.addEventListener !== 'function') return guard;
  const stamp = () => { guard.lastScroll = Date.now(); };
  const hold = () => { guard.holding = true; guard.holdStamp = Date.now(); };
  box.addEventListener('touchstart', (event) => {
    guard.pinned = false;
    // The fingers on the screen tell the truth even when an earlier touchend was lost.
    if (event?.touches && event.touches.length === 0) guard.holding = false;
    else hold();
    stamp();
    if (nudge) giveEndRoom(box);
  }, { passive: true });
  box.addEventListener('touchmove', hold, { passive: true });
  const release = (event) => {
    // Another finger may still be down.
    guard.holding = Boolean(event?.touches?.length);
    if (guard.holding) guard.holdStamp = Date.now();
    stamp();
  };
  box.addEventListener('wheel', () => { guard.pinned = false; }, { passive: true });
  box.addEventListener('touchend', release, { passive: true });
  box.addEventListener('touchcancel', release, { passive: true });
  box.addEventListener('scroll', () => {
    if (guard.expected !== null && Math.abs(box.scrollTop - guard.expected) <= 1) {
      guard.expected = null;
      return;
    }
    guard.expected = null;
    stamp();
  }, { passive: true });
  return guard;
}

/** Whether a person is dragging the box, or it is still coasting from their flick. */
export function isReaderScrolling(box) {
  const guard = watchReader(box);
  if (!guard) return false;
  const now = Date.now();
  if (guard.holding && now - guard.holdStamp >= HOLD_MAX_MS) guard.holding = false;
  return guard.holding || now - guard.lastScroll < SETTLE_MS;
}

/** Puts the box at `top` after something above it was changed, whoever is scrolling it, and does not take the move for the reader's own (nor the one a browser that keeps the place by itself has made already). */
export function keepScrollTop(box, top) {
  watchReader(box).expected = top;
  if (Math.abs(box.scrollTop - top) > 0.5) box.scrollTop = top;
}

/** Moves the box, unless a person is scrolling it or it is already there. Returns whether it moved. */
export function setScrollTopQuietly(box, top) {
  if (!box || isReaderScrolling(box)) return false;
  if (Math.abs(box.scrollTop - top) <= 0.5) return false;
  const guard = watchReader(box);
  if (guard) moveBox(box, guard, top);
  else box.scrollTop = top;
  return true;
}

/**
 * Where a box that follows its end rests: a little short of the end, never on it. The room it was given there (giveEndRoom) is not walked into: that brought the box onto its end again, where it was given
 * more, so a chat whose reply was being written went down two pixels at every few words though nothing new was below (NOU-288). A box that stands in that room already stays where it is.
 */
export function followTop(box) {
  const max = box.scrollHeight - box.clientHeight;
  const short = Math.max(0, max - (max > EDGE_ROOM * 2 ? EDGE_ROOM : 0));
  const room = endRoomOf(box);
  return room > EDGE_ROOM ? Math.min(short, Math.max(0, max - room, box.scrollTop)) : short;
}

/** How far the box stands from the end of what is in it (px): the room given below that is not counted. */
export const distanceToEnd = (box) => Math.max(0, box.scrollHeight - box.scrollTop - box.clientHeight - endRoomOf(box));

/** Whether the box is following its end: it was sent there, or is resting there, and the reader has not scrolled since. */
export function isFollowingEnd(box, threshold = 24) {
  const guard = watchReader(box);
  return Boolean(guard?.pinned) || distanceToEnd(box) < threshold;
}

/** The button that takes the chat down to its end: the box follows its end from now on (a reply still growing is not left behind when the smooth scroll arrives short), until the reader touches or wheels it. */
export function followEndFromNow(box) {
  const guard = watchReader(box);
  if (guard) guard.pinned = true;
}

/** Whether the box was sent to its end and the reader has not touched it since (a finger that is down now is not following). */
export function isPinnedToEnd(box) {
  const guard = watchReader(box);
  return Boolean(guard?.pinned) && !guard.holding;
}

/** Sends the box to its newest end and keeps it following from there until the reader scrolls it. */
export function pinToEnd(box) {
  const guard = watchReader(box);
  if (!guard) return;
  guard.pinned = true;
  moveBox(box, guard, followTop(box));
}

const NUDGED_BOXES = '.ledger-thought, .ledger-code, .ledger-output';
const STILL_MS = 160;

/**
 * A scroll box that arrives at its end, or rests within a pixel of it, is given more range there (giveEndRoom), so it rests
 * off the end and the next swipe goes to the box. Nothing
 * moves: measured on an iPhone, writing the position as the finger lands stops that swipe dead, and moving the box
 * a moment after it stopped shows as a tick. Boxes reach an end by the reader's own fling, by opening a chat or by
 * following new text, so this is done when they stop. Scroll events do not bubble, so one listener on the page
 * catches them on the way down. Far from the end again, the extra range is given back.
 *
 * Only for a hand that scrolls with its fingers. A wheel (or a touchpad) has no swipe to lose, and what is left of its push goes into whatever room appears: pushed to the end, the chat was given
 * room, went into it, was given more, and walked down two pixels every sixth of a second (Allen's recording of 2026-12-31, NOU-288).
 */
export function settleScrollBoxesOffTheirEdges(doc = document, { selector = `${NUDGED_BOXES}, #chat-container`, view = doc.defaultView } = {}) {
  if (!view || typeof doc.addEventListener !== 'function') return () => {};
  const timers = new WeakMap();
  // Fingers down, as the touch events last said, and when. Not a count of starts and ends: an end that is never
  // delivered (the element was removed under the finger) would leave it above zero for the rest of the session.
  let touching = 0;
  let touchStamp = 0;
  // Whether the box is scrolled by fingers: what the device has at first, then what was used last.
  let byFinger = view.matchMedia?.('(any-pointer: coarse)')?.matches !== false;
  const fingersDown = () => touching > 0 && Date.now() - touchStamp < HOLD_MAX_MS;
  const settle = (box) => {
    timers.delete(box);
    // A finger on the screen, even one held still, is not the time to move anything.
    if (fingersDown()) {
      timers.set(box, view.setTimeout(() => settle(box), STILL_MS));
      return;
    }
    // On the end: more range, so it rests off it. Far from it: the extra range goes again.
    if (!(byFinger && giveEndRoom(box, ROOM_STEP, ROOM_SETTLED_MAX))) takeBackEndRoom(box);
  };
  const onScroll = (event) => {
    const target = event.target;
    const box = target?.nodeType === 1 ? (target.matches?.(selector) ? target : target.closest?.(selector)) : null;
    if (!box) return;
    // Arriving at the end: more range at once, not after the scrolling has stopped. Measured on an iPhone, a swipe
    // that began 50 ms after a fling came to rest on the end did not scroll the chat.
    if (byFinger) giveEndRoom(box, ROOM_ON_ARRIVAL);
    const pending = timers.get(box);
    if (pending !== undefined) view.clearTimeout(pending);
    timers.set(box, view.setTimeout(() => settle(box), STILL_MS));
  };
  const wheeled = () => { byFinger = false; };
  const touched = (event) => {
    byFinger = true;
    touching = event?.touches ? event.touches.length : (event?.type === 'touchend' || event?.type === 'touchcancel' ? 0 : 1);
    touchStamp = Date.now();
  };
  doc.addEventListener('scroll', onScroll, { capture: true, passive: true });
  doc.addEventListener('wheel', wheeled, { capture: true, passive: true });
  ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach((name) => {
    doc.addEventListener(name, touched, { capture: true, passive: true });
  });
  return () => {
    doc.removeEventListener('scroll', onScroll, { capture: true });
    doc.removeEventListener('wheel', wheeled, { capture: true });
    ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach((name) => {
      doc.removeEventListener(name, touched, { capture: true });
    });
  };
}

/**
 * One listener for every box the app fills with thinking, code or output, also the ones saved with a reply and
 * opened later: a finger landing on one that rests exactly at its end moves it one pixel off that end, so an
 * iPhone gives the swipe to the box (the thinking box "could not be scrolled" from its bottom).
 */
export function keepScrollBoxesOffTheirEdges(doc = document) {
  const onTouchStart = (event) => {
    const box = event.target?.closest?.(NUDGED_BOXES);
    if (box) giveEndRoom(box);
  };
  doc.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
  return () => doc.removeEventListener('touchstart', onTouchStart, { capture: true });
}
