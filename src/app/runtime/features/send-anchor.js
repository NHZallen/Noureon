// After a message is sent, its bubble goes to the top of the chat and the reply is written below it, into room that is kept empty for it (the same as in ChatGPT and Claude): the person
// sees their own message and the start of the reply at once, and the chat does not carry them down to the end of a long reply. The room is padding at the end of the message
// list, written on the list itself (its number is kept in --send-room as well; an iPhone did not draw a `::after` of that height again when it changed, and the room stayed as it was first); it shrinks as the reply fills it, and is nothing once the reply is taller than the chat. While there is room the chat is not "at
// its end", so the streaming does not follow the reply down (chat-scroll-position.js): the person scrolls down, or taps the button that goes to the end.

import { isReaderScrolling } from '../../ui/motion/reader-scroll-guard.js';

const ROOM = '--send-room';
// Once the chat has stood still this long after a scroll, it is looked at again (ms).
const STILL_MS = 400;

// Always this much more while the bubble is held at the top: with none, a reply that has just filled the chat would rest at the chat's end, which the streaming follows (chat-scroll-position.js
// takes anything within 16 px of the end for "at the end"), and the bubble would be carried off the top. The person is at the end again only by scrolling down to it.
export const MIN_ROOM = 48;

/** The room to keep: what the chat shows, less the space above the bubble that the chat keeps clear, less what the bubble and everything after it already take (and MIN_ROOM more). */
export const roomFor = ({ viewport, topPad = 0, span = 0 }) => Math.max(0, Math.round(viewport - topPad - span)) + MIN_ROOM;

// The reply is written: there is nothing more to come for the room, so it holds only what stands on the screen now. The bubble stays where it is; nobody can pull it off the top any more, and what the person
// scrolls up is given back: scrolled down again, the chat ends with its words, not with an empty screen (Allen, 2027-01-01).
/** `ideal`: the room with which the bubble stands at the top; `kept`: what there is now; `seen`: how much of it is on the screen. */
export const restRoom = ({ ideal, kept, seen, moved }) => Math.max(0, Math.round(moved ? Math.min(ideal, kept, seen) : ideal));

const state = { over: false, moved: false, top: 0, elements: null, ResizeObserver: null, requestFrame: (callback) => callback(), anchor: null, observer: null, shown: 0, last: null, box: null, queued: false, still: 0, back: 0 };

const list = () => state.elements?.messageList || null;
const chat = () => state.elements?.chatContainer || null;
const pad = () => Number.parseFloat(globalThis.getComputedStyle?.(chat())?.scrollPaddingTop) || 0;

const setRoom = (px) => {
  if (!list()?.style || px === state.shown) return;
  state.shown = px;
  if (px > 0) list().style.setProperty(ROOM, `${px}px`);
  else list().style.removeProperty(ROOM);
  list().style.paddingBottom = px > 0 ? `${px}px` : '';
};

// The last of the messages that takes room on the page. One that is put away has no place (all its numbers are nothing): taken for the end of the chat it made the room as large as the chat.
const lastShown = (messages) => {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const box = messages[index].getBoundingClientRect();
    if (box.height !== 0 || box.width !== 0) return { element: messages[index], box };
  }
  return null;
};

// The chat was drawn again (the cloud brought a change to it): the same message has another element now, and the room is held for that one. (Without it the room went from under a chat that stood in it.)
const sameMessage = (element) => {
  const id = element?.__astraRenderedMessage?.id;
  return (id && [...(list()?.children || [])].find((other) => other.__astraRenderedMessage?.id === id)) || null;
};

const update = () => {
  if (state.anchor && !state.anchor.isConnected) state.anchor = sameMessage(state.anchor) || state.anchor;
  const anchor = state.anchor;
  const messages = list()?.children;
  const last = messages?.length ? lastShown(messages) : null;
  if (!anchor?.isConnected || !last) {
    release();
    return;
  }
  // (The reply is watched too: the list does not change its size while what is in it is lower than the chat.)
  if (state.observer && state.last !== last.element) {
    state.last = last.element;
    state.observer.observe(last.element);
  }
  const box = chat();
  const span = last.box.bottom - anchor.getBoundingClientRect().top;
  if (!state.over) {
    setRoom(roomFor({ viewport: box.clientHeight, topPad: pad(), span }));
    return;
  }
  const tail = Number.parseFloat(globalThis.getComputedStyle?.(box)?.paddingBottom) || 0;
  const ideal = Math.max(0, box.clientHeight - pad() - span - tail);
  const next = restRoom({ ideal, kept: state.shown, seen: box.scrollTop + box.clientHeight - (box.scrollHeight - state.shown), moved: state.moved });
  setRoom(next);
  // (What is under the bubble got lower, a card that folded: the browser has moved the chat already, and it is put back.)
  if (!state.moved && box.scrollTop < state.top) box.scrollTop = state.top;
  if (next === 0 && state.moved) release();
};

// A chat that stands past its end, with nobody moving it, is put back on it: an iPhone leaves it there when what it showed got lower under a finger or a flick, and a screen of nothing is left to be seen.
const backToEnd = () => {
  const box = chat();
  if (!box || isReaderScrolling(box)) return false;
  const max = box.scrollHeight - box.clientHeight;
  if (box.scrollTop > max + 1) box.scrollTop = Math.max(0, max);
  return true;
};
// (Also when the room has just been given up: then nobody else looks. A flick that is still going is waited for.)
const backToEndSoon = () => {
  globalThis.clearTimeout(state.back);
  state.back = globalThis.setTimeout(() => { if (!backToEnd()) backToEndSoon(); }, STILL_MS);
  state.back?.unref?.();
};

// The room is counted again as the person scrolls, so that what has gone stale is put right before they are far into it, and once more when the chat stands still.
const onScroll = () => {
  const win = globalThis;
  // (The way of the bubble to the top is a scroll as well: only a hand on the chat is the person's.)
  if (state.over && !state.moved) state.top = chat().scrollTop;
  win.clearTimeout(state.still);
  state.still = win.setTimeout(() => { if (state.anchor) { update(); backToEnd(); } }, STILL_MS);
  if (state.queued) return;
  state.queued = true;
  state.requestFrame(() => {
    state.queued = false;
    if (state.anchor) update();
  });
};

// A finger, a wheel, the bar at the side.
const onHand = (event) => { if (event.type !== 'mousedown' || event.target === state.box) state.moved = true; };
const HAND = ['touchmove', 'wheel', 'mousedown'];

function release() {
  state.anchor = null;
  state.over = false;
  state.moved = false;
  state.observer?.disconnect();
  state.observer = null;
  state.last = null;
  state.box?.removeEventListener?.('scroll', onScroll);
  for (const name of HAND) state.box?.removeEventListener?.(name, onHand);
  state.box = null;
  globalThis.clearTimeout(state.still);
  if (state.shown) backToEndSoon();
  setRoom(0);
}

export const sendAnchor = {
  configure({ elements, ResizeObserver, requestFrame }) {
    state.elements = elements;
    state.ResizeObserver = ResizeObserver;
    // (Called on its own: a browser's requestAnimationFrame refuses to be called as a method of another object.)
    if (requestFrame) state.requestFrame = (callback) => requestFrame(callback);
  },
  /** The room that is kept now (px): the button that goes to the end of the chat goes to the end of the messages, not of the room. */
  room: () => state.shown,
  /** What the chat shows has changed without a change of its size (the keyboard of a phone came or went: keyboard-motion.js). */
  refresh: () => { if (state.anchor) update(); },
  /**
   * The message just sent: its bubble goes to the top, with the room for the reply below it. A message the person adds to a reply that is being made is the same (its bubble is the
   * pending one, and the message it becomes takes over without the chat moving: `scroll: false`).
   */
  anchorTo(element, { scroll = true } = {}) {
    if (!element || !chat() || !list()) return;
    release();
    state.anchor = element;
    if (typeof state.ResizeObserver === 'function') {
      state.observer = new state.ResizeObserver(() => { update(); if (state.anchor) backToEnd(); });
      state.observer.observe(list());
      state.observer.observe(chat());
    }
    state.box = chat();
    state.box.addEventListener?.('scroll', onScroll, { passive: true });
    for (const name of HAND) state.box.addEventListener?.(name, onHand, { passive: true });
    update();
    if (!scroll) return;
    state.requestFrame(() => {
      if (state.anchor !== element || !element.isConnected) return;
      update();
      const top = element.getBoundingClientRect().top - chat().getBoundingClientRect().top + chat().scrollTop - pad();
      chat().scrollTo?.({ top: Math.max(0, top), behavior: 'smooth' });
    });
  },
  /** The reply is over (submit-final-cleanup-lifecycle.js). */
  rest() {
    if (!state.anchor || state.over) return;
    state.over = true;
    // (Not put back to a place further down than the bubble at the top: it may have been pulled off it.)
    state.top = 0;
    update();
    if (!state.anchor) return;
    backToEnd();
    state.top = chat().scrollTop;
  },
  release
};
