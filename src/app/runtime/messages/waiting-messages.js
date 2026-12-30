// A chat that is opened stands at its end, and one or two of its messages are seen. All of them were drawn before anything was shown: on a slow phone a chat of 24 long answers held the page up for
// 0.9 s (measured 2026-12-26). So the ones that are seen are drawn with the chat, and those around them a moment later, a few at a time while nobody scrolls, until there is enough to scroll through.
// The rest waits until the reader comes near it: a chat of 400 messages drawn whole held a phone up for 27 s and took 140 MB more (docs/superpowers/specs/2026-12-30-long-chat-drawing-plan.md). Each
// message has its element from the start (its number, its message), empty and not shown; what is on the screen does not move when they come. A jump to an old message draws what is around it, so what
// waits may also lie between two parts that are drawn: it is drawn from both sides as the reader comes near.

import { isReaderScrolling, keepScrollTop } from '../../ui/motion/reader-scroll-guard.js';

/** So many are drawn at once in any case, and so many screens of them. */
const FIRST = 4;
const SCREENS = 1.5;
/** Less than LOW screens left to scroll through, above or below: drawn until there are HIGH. (A strong flick on a phone goes some five screens: it ends before the edge, and nothing is moved under it.) */
const LOW = 6;
const HIGH = 10;
/** Around a message that is jumped to. */
const JUMP_ABOVE = 1.5;
const JUMP_BELOW = 2.5;
/** The others begin once the chat has come in, and take no more than this of a picture (ms). */
const START_MS = 280;
const PIECE_MS = 6;
const NEXT_MS = 16;
/** Someone scrolls, or has pressed or typed something so short a time ago: looked at again a moment later. */
const HAND_MS = 600;
const WAIT_MS = 90;
/** The way to a message that is jumped to is a smooth scroll: nothing is drawn until it is there. */
const JUMP_MS = 400;
/** A chat that scrolls so long after the reader last touched it does so by itself (the button to the end, a message that was sent): what comes on the way would move where it is going. */
const FLICK_MS = 4000;

let current = null;
/** Draws what is still waiting, at once: all of it (the printer, the search of the browser), or the message with this number and what is around it (a jump to it). */
export const drawWaitingMessages = (index) => { if (index === undefined) current?.finish(); else current?.reach(index); };

/** `list`: the messages, in `chat` (what scrolls). `draw(element)`: draws a message into its element. `onDrawn()`: those that were to come have come, for now. */
export function createWaitingMessages({ list, chat, draw, onDrawn = () => {} }) {
  const win = list?.ownerDocument?.defaultView;
  let elements = [];
  const waiting = new Set();
  let timer = 0;
  let handAt = -HAND_MS;
  let jumpAt = 0;
  let readerAt = -Infinity;
  let drew = false;
  // What waits lies between two parts that are drawn.
  let parted = false;

  const now = () => win.performance.now();
  const waits = (index) => waiting.has(elements[index]);
  const drawOne = (index) => {
    const element = elements[index];
    if (!waiting.delete(element)) return;
    element.hidden = false;
    draw(element);
    drew = true;
  };
  const later = (ms) => {
    win?.clearTimeout?.(timer);
    timer = win.setTimeout(step, ms);
  };
  const drop = () => {
    win?.clearTimeout?.(timer);
    timer = 0;
    jumpAt = 0;
    drew = false;
    parted = false;
    waiting.clear();
    elements = [];
  };

  /** The first message that is seen (its number), or the last one above the screen. */
  const seenNow = () => {
    const top = chat.getBoundingClientRect().top;
    let last = -1;
    for (let index = 0; index < elements.length; index += 1) {
      if (waits(index) || !elements[index].isConnected) continue;
      last = index;
      if (elements[index].getBoundingClientRect().bottom > top) break;
    }
    return last;
  };
  /** Does the work with what is seen staying where it is, whether the browser keeps the place itself or not. */
  const keepingPlace = (seen, work) => {
    const element = elements[seen];
    const before = element?.getBoundingClientRect().top;
    work();
    if (element) keepScrollTop(chat, chat.scrollTop + element.getBoundingClientRect().top - before);
  };
  /** What is to be drawn next: { index, above, room (px to scroll through until there), seen }, or null when there is enough. */
  const nextOne = (screens) => {
    const seen = seenNow();
    if (seen < 0) return null;
    let first = seen;
    let last = seen;
    while (first > 0 && !waits(first - 1)) first -= 1;
    while (last < elements.length - 1 && !waits(last + 1)) last += 1;
    const view = chat.getBoundingClientRect();
    const above = first > 0 ? view.top - elements[first].getBoundingClientRect().top : Infinity;
    const below = last < elements.length - 1 ? elements[last].getBoundingClientRect().bottom - view.bottom : Infinity;
    if (Math.min(above, below) >= chat.clientHeight * screens) return null;
    return above <= below ? { index: first - 1, above: true, room: above, seen } : { index: last + 1, above: false, room: below, seen };
  };
  // Drawing above the screen moves the chat, and moved under a finger the chat of an iPhone stops dead: only a reader who is about to reach the top is not kept waiting. Drawing below moves nothing: it is done as they scroll.
  const mayDraw = (next) => {
    const reading = isReaderScrolling(chat);
    if (reading && now() - readerAt > FLICK_MS) return false;
    if (jumpAt) {
      if (reading || now() - jumpAt < JUMP_MS) return false;
      jumpAt = 0;
    }
    if (!next.above && reading) return true;
    return now() - handAt >= HAND_MS && (!reading || next.room <= chat.clientHeight);
  };

  const settle = () => {
    if (parted) parted = isParted();
    if (!drew) return;
    drew = false;
    onDrawn();
  };
  function step() {
    timer = 0;
    if (!waiting.size) { settle(); return; }
    // (Put away, under a page: looked at again when it is scrolled.)
    if (!(chat.clientHeight > 0)) return;
    const began = now();
    let next = nextOne(drew ? HIGH : LOW);
    if (next && !mayDraw(next)) { later(WAIT_MS); return; }
    while (next) {
      const { index, above, seen } = next;
      if (above) keepingPlace(seen, () => drawOne(index));
      else drawOne(index);
      const over = now() - began >= PIECE_MS;
      next = nextOne(HIGH);
      // (What lies between two parts is never passed over: the reader who is about to come to it is not let by.)
      if (over && !(next && !next.above && next.room < chat.clientHeight)) { later(NEXT_MS); return; }
      if (next && next.above !== above) { later(NEXT_MS); return; }
    }
    settle();
  }

  const queue = {
    drop,
    /** The messages that are not drawn yet. */
    waiting: () => [...waiting],
    finish() {
      if (!waiting.size) return;
      win.clearTimeout(timer);
      timer = 0;
      keepingPlace(seenNow(), () => { for (let index = elements.length - 1; index >= 0; index -= 1) drawOne(index); });
      settle();
    },
    /** The message with this number is about to be scrolled to: it is drawn, with what is around it. */
    reach(index) {
      if (!waiting.size || !elements[index]) return;
      const top = () => elements[index].getBoundingClientRect().top;
      keepingPlace(seenNow(), () => {
        drawOne(index);
        for (let last = index; last < elements.length - 1 && elements[last].getBoundingClientRect().bottom - top() < chat.clientHeight * JUMP_BELOW;) drawOne(last += 1);
        for (let first = index; first > 0 && top() - elements[first].getBoundingClientRect().top < chat.clientHeight * JUMP_ABOVE;) drawOne(first -= 1);
      });
      parted = isParted();
      jumpAt = now();
      later(JUMP_MS);
    },
    /**
     * The messages of a chat (`all`, oldest first, already in the list). Shown at its end, those that are seen are drawn, and the others when they are needed; drawn again where it stood
     * (`except`: the ones that were waiting), those that were there before.
     */
    show(all, { except = null } = {}) {
      drop();
      current = queue;
      elements = [...all];
      for (const element of except || elements) waiting.add(element);
      if (except) {
        for (const element of elements) if (!waiting.has(element)) draw(element);
      } else {
        let index = elements.length;
        for (let count = 0; index > 0 && count < FIRST; count += 1) drawOne(index -= 1);
        for (const element of waiting) element.hidden = true;
        // (A chat that is not laid out has no height to go by: all of it is drawn.)
        while (index > 0 && !(chat.clientHeight > 0 && list.offsetHeight > chat.clientHeight * SCREENS)) drawOne(index -= 1);
      }
      for (const element of waiting) element.hidden = true;
      drew = !except;
      parted = isParted();
      if (waiting.size) later(START_MS);
    }
  };
  const typedIn = (event) => Boolean(event?.target?.closest?.('input, textarea, select, [contenteditable]'));
  for (const name of ['pointerdown', 'keydown', 'input']) {
    win?.addEventListener?.(name, (event) => {
      if (!waiting.size) return;
      handAt = now();
      // (Pressed in the chat, or a key that may scroll it; pressed elsewhere, what scrolls next is not the reader's.)
      readerAt = (name === 'pointerdown' && event?.target?.nodeType && !chat.contains(event.target)) || typedIn(event) ? -Infinity : handAt;
    }, { capture: true, passive: true });
  }
  for (const name of ['touchstart', 'touchmove', 'touchend', 'wheel']) {
    chat?.addEventListener?.(name, () => {
      if (!waiting.size) return;
      readerAt = now();
      // (On the way to a message that was jumped to: the way is over, and the reader's own begins.)
      if (name === 'touchstart' || name === 'wheel') jumpAt = 0;
    }, { passive: true });
  }
  const isParted = () => elements.some((element, index) => index > 0 && waiting.has(element) && !waits(index - 1));
  chat?.addEventListener?.('scroll', () => {
    if (!waiting.size) return;
    if (parted && !jumpAt) later(0);
    else if (!timer) later(WAIT_MS);
  }, { passive: true });
  win?.addEventListener?.('beforeprint', () => { if (current === queue) queue.finish(); });
  // The browser searches the page, or goes to the top of it: what waits is there first.
  win?.addEventListener?.('keydown', (event) => {
    if (current !== queue || !waiting.size || event.defaultPrevented) return;
    const command = event.ctrlKey || event.metaKey;
    if (command && !event.altKey && !event.shiftKey && String(event.key).toLowerCase() === 'f') queue.finish();
    else if (!typedIn(event) && ((event.key === 'Home' && !event.shiftKey) || (event.metaKey && event.key === 'ArrowUp'))) queue.reach(0);
  });
  return queue;
}
