// A chat that is opened stands at its end, and one or two of its messages are seen. All of them were drawn before anything was shown: on a slow phone a chat of 24 long answers held the page up for
// 0.9 s (measured 2026-12-26). So the ones that are seen are drawn with the chat, and those above a moment later, from the newest to the oldest, a few at a time while nobody scrolls. Each has its
// element from the start (its number, its message), empty and not shown; what is on the screen does not move when they come.

import { isReaderScrolling, keepScrollTop } from '../../ui/motion/reader-scroll-guard.js';

/** So many are drawn at once in any case, and so many screens of them. */
const FIRST = 4;
const SCREENS = 1.5;
/** The others begin once the chat has come in, and take no more than this of a picture (ms). */
const START_MS = 280;
const PIECE_MS = 6;
const NEXT_MS = 16;
/** Someone scrolls, or has pressed or typed something so short a time ago: looked at again a moment later. */
const HAND_MS = 600;
const WAIT_MS = 90;

let current = null;
/** Draws what is still waiting, at once: something looks for a message that may not be drawn yet (a jump to it, a search, the printer). */
export const drawWaitingMessages = () => current?.finish();

/** `list`: the messages, in `chat` (what scrolls). `draw(element)`: draws a message into its element. `onDrawn()`: all of them are there. */
export function createWaitingMessages({ list, chat, draw, onDrawn = () => {} }) {
  const win = list?.ownerDocument?.defaultView;
  let waiting = [];
  let timer = 0;
  let handAt = -HAND_MS;

  const drawNext = () => {
    const element = waiting.pop();
    element.hidden = false;
    draw(element);
  };
  // (Counted from the end of the chat, which stays where it is. Where the browser keeps the place itself, this changes nothing.)
  const keepingPlace = (work) => {
    const fromEnd = chat.scrollHeight - chat.scrollTop;
    work();
    keepScrollTop(chat, chat.scrollHeight - fromEnd);
  };
  const drop = () => {
    win?.clearTimeout?.(timer);
    waiting = [];
  };
  const step = () => {
    // (Moved under a finger the chat of an iPhone stops dead. Only a reader who is about to reach the top is not kept waiting.)
    const began = win.performance.now();
    if ((isReaderScrolling(chat) && chat.scrollTop > chat.clientHeight) || began - handAt < HAND_MS) {
      timer = win.setTimeout(step, WAIT_MS);
      return;
    }
    keepingPlace(() => {
      do drawNext(); while (waiting.length && win.performance.now() - began < PIECE_MS);
    });
    if (waiting.length) timer = win.setTimeout(step, NEXT_MS);
    else onDrawn();
  };

  const queue = {
    drop,
    finish() {
      if (!waiting.length) return;
      win.clearTimeout(timer);
      keepingPlace(() => { while (waiting.length) drawNext(); });
      onDrawn();
    },
    /** The messages of a chat that is shown at its end (`elements`, oldest first, already in the list): draws those that are seen, and the rest a moment later. */
    show(elements) {
      drop();
      current = queue;
      waiting = [...elements];
      for (let count = 0; waiting.length && count < FIRST; count += 1) drawNext();
      for (const element of waiting) element.hidden = true;
      // (A chat that is not laid out has no height to go by: all of it is drawn.)
      while (waiting.length && !(chat.clientHeight > 0 && list.offsetHeight > chat.clientHeight * SCREENS)) drawNext();
      if (waiting.length) timer = win.setTimeout(step, START_MS);
    }
  };
  for (const name of ['pointerdown', 'keydown', 'input']) win?.addEventListener?.(name, () => { if (waiting.length) handAt = win.performance.now(); }, { capture: true, passive: true });
  win?.addEventListener?.('beforeprint', () => { if (current === queue) queue.finish(); });
  return queue;
}
