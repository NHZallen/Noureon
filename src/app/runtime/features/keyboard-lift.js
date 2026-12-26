// A trial, on an iPhone or an iPad only and only where it was asked for (?kb=fixed, ?kb=off; viewport-lock.js): the bar at the top of the chat does not move at all when the box is typed in.
// The slide of the phone cannot do that: it lays the page out as it will be at the end and moves that one picture, so whatever is held at the top is drawn in the middle of the screen on the
// way (Allen's recording of 10:51, 2026-12-26). So the phone is not let slide (the field stands unseen far above the page until the keyboard is up, and there is nowhere to slide to), and the
// page moves the chat and the box up by itself. (Away for one picture only was not enough: Chrome on an iPhone decides later, and slid as before; recording of 11:08.) The phone tells how high its keyboard is only when it is up: they go by what it was the last time, and are put right when it is told.
// What is seen of the phone's answers is written small at the top, to be read from a recording.

import { KEYBOARD_CURVE, KEYBOARD_MS, createKeyboardMotion } from './keyboard-motion.js';

const STORE = 'noureon_kb_height';
/** The share of the page a keyboard is taken to cover before it was ever measured (316 of 655 on Allen's iPhone). */
const GUESS = 0.48;
/** Less than this is no keyboard. */
const LEAST = 100;
/** So long at most the field stands away, where the phone never tells of its keyboard. */
const HOLD_MS = 700;
/** A finger that went further than this did not press. */
const TAP = 10;
/** So much room under the last words is the chat's own; more than that is room the keyboard may take before anything has to move. */
const FOOT = 24;
/** The bar Chrome on an iPhone puts over the foot of the page when the page is not told of it. */
const CHROME_BAR = 48;

export function installKeyboardLift(win, doc) {
  const viewport = win.visualViewport;
  const root = doc.documentElement;
  const motion = createKeyboardMotion(win, doc);
  const prototype = win.HTMLElement.prototype;
  const nativeFocus = prototype.focus;
  const byId = (id) => doc.getElementById(id);
  const isBox = (element) => element?.id === 'message-input';
  let lifted = 0;
  let start = null;
  let since = 0;
  let away = null;
  let after = 0;

  root.setAttribute('data-kb-lift', '');

  const readout = doc.createElement('pre');
  readout.style.cssText = 'position:fixed;top:56px;left:8px;z-index:9999;margin:0;font:10px/1.3 monospace;pointer-events:none;color:var(--text-tertiary)';
  doc.body.appendChild(readout);
  const lines = [];
  const note = (name) => {
    lines.push(`${Math.round(win.performance.now() - since)}ms ${name} seen ${Math.round(viewport.height)} page ${win.innerHeight} over ${Math.round(viewport.offsetTop)} slid ${Math.round(win.scrollY)}`);
    readout.textContent = lines.slice(-6).join('\n');
  };

  const full = () => Number.parseFloat(root.style.getPropertyValue('--vv-page-bottom')) || win.innerHeight;
  const covered = () => {
    const seen = viewport.height;
    const bar = /CriOS/.test(win.navigator.userAgent) && win.innerHeight - seen >= 20 ? CHROME_BAR : 0;
    return full() - (seen - bar);
  };
  const stored = () => {
    try { return Number(win.localStorage.getItem(`${STORE}_${win.innerWidth}`)) || 0; } catch { return 0; }
  };
  const store = (px) => {
    try { win.localStorage.setItem(`${STORE}_${win.innerWidth}`, String(px)); } catch { /* the guess is used next time */ }
  };

  const move = (element, px) => {
    if (element) Object.assign(element.style, { transition: `translate ${KEYBOARD_MS}ms ${KEYBOARD_CURVE}`, translate: `0px ${-px}px` });
  };
  // As much as is needed to keep what is read over the box: a chat that does not reach that far stays where it is.
  const shiftOfChat = (px) => {
    const chat = byId('chat-container');
    const last = byId('message-list')?.lastElementChild;
    if (!chat || !last) return 0;
    const spare = chat.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom - FOOT;
    return Math.max(0, Math.round(px - Math.max(0, spare)));
  };
  const lift = (px) => {
    if (Math.abs(px - lifted) < 2) return;
    const shift = px ? shiftOfChat(px) : 0;
    lifted = px;
    move(byId('input-bar-container'), px);
    move(byId('scroll-to-bottom-btn'), px);
    move(byId('chat-container'), shift);
    // (The top of the chat went under the bar with it: room to scroll it into view.)
    if (shift) motion.makeRoom(shift);
    else motion.takeRoom();
  };

  const comeBack = () => {
    if (!away) return;
    Object.assign(away.style, { transform: '', opacity: '' });
    away = null;
  };

  prototype.focus = function focus(options) {
    if (!isBox(this) || doc.activeElement === this) {
      nativeFocus.call(this, options);
      return;
    }
    // The phone decides how far to slide by where the field stands, at some time before its keyboard is up: far above the page, it has nowhere to go.
    away = this;
    Object.assign(this.style, { transform: 'translateY(-2000px)', opacity: '0' });
    nativeFocus.call(this, { ...options, preventScroll: true });
    win.setTimeout(comeBack, HOLD_MS);
  };

  const onTouchStart = (event) => {
    const box = event.target?.closest?.('#message-input');
    const touch = event.touches?.[0];
    start = box && touch && doc.activeElement !== box ? { box, x: touch.clientX, y: touch.clientY } : null;
  };
  // A press on the box is taken over: the focus the phone would give by itself would slide the page.
  const onTouchEnd = (event) => {
    const was = start;
    start = null;
    const touch = event.changedTouches?.[0];
    if (!was || !touch || !event.cancelable || Math.hypot(touch.clientX - was.x, touch.clientY - was.y) > TAP) return;
    if (was.box.getAttribute('aria-disabled') === 'true' || was.box.disabled) return;
    event.preventDefault();
    const range = doc.caretRangeFromPoint?.(touch.clientX, touch.clientY);
    was.box.focus();
    const selection = doc.getSelection?.();
    if (range && selection && was.box.contains(range.startContainer)) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  };
  const onFocusIn = (event) => {
    if (!isBox(event.target)) return;
    since = win.performance.now();
    note('focus');
    // (The box opens to two rows, which takes a row from the chat: a chat at its end stays there.)
    motion.followEnd();
    lift(stored() || Math.round(full() * GUESS));
    // (What the phone says when all has come to rest.)
    win.clearTimeout(after);
    after = win.setTimeout(() => note('rest'), 1200);
  };
  const onFocusOut = (event) => {
    if (!isBox(event.target)) return;
    note('left');
    comeBack();
    lift(0);
  };
  const onResize = () => {
    note('resize');
    const px = Math.round(covered());
    if (!isBox(doc.activeElement) || px <= LEAST) return;
    store(px);
    lift(px);
    comeBack();
  };
  const onScroll = () => note('scroll');

  doc.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
  doc.addEventListener('touchend', onTouchEnd, { capture: true, passive: false });
  doc.addEventListener('focusin', onFocusIn);
  doc.addEventListener('focusout', onFocusOut);
  viewport.addEventListener('resize', onResize);
  viewport.addEventListener('scroll', onScroll);

  return () => {
    prototype.focus = nativeFocus;
    comeBack();
    win.clearTimeout(after);
    doc.removeEventListener('touchstart', onTouchStart, { capture: true });
    doc.removeEventListener('touchend', onTouchEnd, { capture: true });
    doc.removeEventListener('focusin', onFocusIn);
    doc.removeEventListener('focusout', onFocusOut);
    viewport.removeEventListener('resize', onResize);
    viewport.removeEventListener('scroll', onScroll);
    lift(0);
    readout.remove();
    root.removeAttribute('data-kb-lift');
  };
}
