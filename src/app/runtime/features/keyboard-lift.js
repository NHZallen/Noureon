// A trial, on an iPhone or an iPad only and only where it was asked for (?kb=fixed, ?kb=off; viewport-lock.js): the bar at the top of the chat does not move at all when the box is typed in.
// The slide of the phone cannot do that: it lays the page out as it will be at the end and moves that one picture, so whatever is held at the top is drawn in the middle of the screen on the
// way. So the phone is not let slide, and the page moves the chat and the box up by itself. What Allen's recordings of 2026-12-26 showed:
//   11:08  A field that cannot be seen and stands far above the page gives the phone nothing to slide to, but it has to stay there until the keyboard is up: the phone decides late.
//   11:45  Then nothing slides (0 instead of 316). But the press has to be the phone's own: focused by the page as the finger left, the keyboard came only at times, and the page stood still for
//          more than a second. So a press is left alone, and the field is only made unseen as the finger lands and sent away as it gets the focus.
//   11:45  The phone shows nothing of the page from the press until its keyboard sets off: a movement that began at once was over by then.
//   12:05  What it shows then is the page as it was left right after the press, and nothing newer until the keyboard is half way (an eighth of a second later): so the movement is laid down at
//          the press, to set off by itself at the time the keyboard does (START_MS). And of the page it shows only what will stand over the keyboard, from the start: the sooner the box is there
//          the better. The first opening and closing after a start hung for up to a second: that was other work of the page (ui/motion/calm.js), not the keyboard.
//   12:05  The window tells that it is left 30 ms before the height is told, as the keyboard goes.
//   11:45  The keyboard goes like a spring (measured picture by picture, SPRING); the curve used elsewhere is much faster at its start.
// What the phone answers is written small at the top, to be read from a recording.

import { createKeyboardMotion } from './keyboard-motion.js';

const STORE = 'noureon_kb_height';
/** The share of the page a keyboard is taken to cover before it was ever measured (316 of 655 on Allen's iPhone). */
const GUESS = 0.48;
/** Less than this is no keyboard. */
const LEAST = 100;
/** How fast the spring is that the keyboard of an iPhone moves on (a second), how long it takes to come to rest, and at how many places it is taken. */
const SPRING = 24;
const WAY_MS = 400;
const STEPS = 16;
/** Another keyboard, a row of words over it: a short way. */
const NEXT_MS = 160;
/** From the press (the focus) until the keyboard sets off: 125 to 175 ms, measured five times. */
const START_MS = 140;
/** The window was left and the keyboard is still there after so long: it stays. */
const STAYS_MS = 300;
/** The same where the page takes it away itself (a pull down, a press elsewhere). */
const CLOSE_MS = 60;
/** No keyboard was told of by then: there is none, and everything goes back. */
const NONE_MS = 1100;
/** The bar Chrome on an iPhone puts over the foot of the page when the page is not told of it. */
const CHROME_BAR = 48;
/** So much room under the last words is the chat's own; more than that is room the keyboard may take before anything has to move. */
const FOOT = 24;
/** A finger that went further than this did not press. */
const TAP = 10;

/** How much of the way is done after `ms`. */
export const springAt = (ms) => 1 - (1 + (SPRING * ms) / 1000) * Math.exp((-SPRING * ms) / 1000);
/** The way as places in even steps: a phone plays those by itself, and a curve given as a list of points it does not. */
export const wayBetween = (from, to) => Array.from({ length: STEPS + 1 }, (_, step) => {
  const done = step === STEPS ? 1 : springAt((step * WAY_MS) / STEPS);
  return { translate: `0px ${-(from + (to - from) * done)}px`, easing: 'linear' };
});

export function installKeyboardLift(win, doc) {
  const viewport = win.visualViewport;
  const root = doc.documentElement;
  const motion = createKeyboardMotion(win, doc);
  const prototype = win.HTMLElement.prototype;
  const nativeFocus = prototype.focus;
  const byId = (id) => doc.getElementById(id);
  const isBox = (element) => element?.id === 'message-input';
  const still = () => Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  let lifted = 0;
  let told = false;
  let ways = [];
  let away = null;
  let standIn = null;
  let press = null;
  let since = 0;
  let none = 0;
  let rest = 0;
  let stays = 0;

  root.setAttribute('data-kb-lift', '');

  const readout = doc.createElement('pre');
  readout.style.cssText = 'position:fixed;top:56px;left:8px;z-index:9999;margin:0;font:10px/1.3 monospace;pointer-events:none;color:var(--text-tertiary)';
  doc.body.appendChild(readout);
  const lines = [];
  const note = (name) => {
    lines.push(`${Math.round(win.performance.now() - since)} ${name} seen ${Math.round(viewport.height)} over ${Math.round(viewport.offsetTop)} slid ${Math.round(win.scrollY)}`);
    readout.textContent = lines.slice(-8).join('\n');
  };

  const full = () => Number.parseFloat(root.style.getPropertyValue('--vv-page-bottom')) || win.innerHeight;
  const covered = () => {
    const seen = viewport.height;
    const bar = /CriOS/.test(win.navigator.userAgent) && win.innerHeight - seen >= 20 ? CHROME_BAR : 0;
    return Math.round(full() - (seen - bar));
  };
  const stored = () => {
    try { return Number(win.localStorage.getItem(`${STORE}_${win.innerWidth}`)) || 0; } catch { return 0; }
  };
  const store = (px) => {
    try { win.localStorage.setItem(`${STORE}_${win.innerWidth}`, String(px)); } catch { /* the guess is used next time */ }
  };

  // As much as is needed to keep what is read over the box: a chat that does not reach that far stays where it is.
  const shiftOfChat = (px) => {
    const chat = byId('chat-container');
    const last = byId('message-list')?.lastElementChild;
    if (!px || !chat || !last) return 0;
    const spare = chat.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom - FOOT;
    return Math.max(0, Math.round(px - Math.max(0, spare)));
  };
  const placeOf = (element) => -Number.parseFloat(win.getComputedStyle(element).translate?.split(' ')[1]) || 0;

  /** `after`: when it sets off (ms from now). */
  const lift = (px, after = 0) => {
    if (Math.abs(px - lifted) < 2) return;
    const shift = shiftOfChat(px);
    const near = Boolean(px && lifted);
    lifted = px;
    const parts = [['input-bar-container', px], ['scroll-to-bottom-btn', px], ['chat-container', shift]].map(([id, to]) => [byId(id), to]).filter(([element]) => element);
    const from = parts.map(([element]) => placeOf(element));
    for (const way of ways) way.cancel();
    ways = [];
    parts.forEach(([element, to], index) => {
      element.style.translate = to ? `0px ${-to}px` : '';
      if (from[index] === to || still() || typeof element.animate !== 'function') return;
      ways.push(element.animate(wayBetween(from[index], to), { duration: near ? NEXT_MS : WAY_MS, delay: after, fill: 'backwards' }));
    });
    // (The top of the chat went under the bar with it: room to scroll it into view.)
    if (shift) motion.makeRoom(shift);
    else motion.takeRoom();
  };

  // What was written stays in sight meanwhile: a copy stands in for it. (The words that ask are not in the field.)
  const hide = (box) => {
    if (away) return;
    away = box;
    if (box.textContent) {
      standIn = box.cloneNode(true);
      for (const name of ['tabindex', 'role', 'aria-label']) standIn.removeAttribute(name);
      standIn.setAttribute('contenteditable', 'false');
      standIn.setAttribute('aria-hidden', 'true');
      Object.assign(standIn.style, { position: 'absolute', left: `${box.offsetLeft}px`, top: `${box.offsetTop}px`, width: `${box.offsetWidth}px`, height: `${box.offsetHeight}px`, margin: '0', pointerEvents: 'none' });
      box.after(standIn);
      standIn.scrollTop = box.scrollTop;
    }
    box.style.opacity = '0';
  };
  const comeBack = () => {
    if (!away) return;
    Object.assign(away.style, { transform: '', opacity: '' });
    standIn?.remove();
    away = null;
    standIn = null;
  };
  /** The keyboard is up and the box stands over it: the field can be seen again, and there is nothing to slide for. */
  const comeBackOverKeyboard = () => {
    const mine = ways;
    Promise.all(mine.map((way) => way.finished)).then(() => { if (mine === ways && told) comeBack(); }, () => {});
  };

  prototype.focus = function focus(options) {
    if (!isBox(this) || doc.activeElement === this) {
      nativeFocus.call(this, options);
      return;
    }
    hide(this);
    this.style.transform = 'translateY(-2000px)';
    nativeFocus.call(this, { ...options, preventScroll: true });
    if (doc.activeElement !== this) comeBack();
  };

  const onTouchStart = (event) => {
    const box = event.target?.closest?.('#message-input');
    const touch = event.touches?.[0];
    press = null;
    if (!box || !touch || event.touches.length !== 1 || doc.activeElement === box || box.getAttribute('aria-disabled') === 'true') return;
    press = { box, x: touch.clientX, y: touch.clientY };
    hide(box);
  };
  const noPress = () => {
    const was = press;
    press = null;
    if (was && doc.activeElement !== was.box) comeBack();
  };
  const onTouchMove = (event) => {
    const touch = event.touches?.[0];
    if (press && touch && Math.hypot(touch.clientX - press.x, touch.clientY - press.y) > TAP) noPress();
  };
  // (The focus comes a little after the finger has left.)
  const onTouchEnd = () => { if (press) win.setTimeout(noPress, 500); };
  const onFocusIn = (event) => {
    if (!isBox(event.target)) return;
    since = win.performance.now();
    told = false;
    note('focus');
    hide(event.target);
    event.target.style.transform = 'translateY(-2000px)';
    // (The box opens to two rows, which takes a row from the chat: a chat at its end stays there.)
    motion.followEnd();
    lift(stored() || Math.round(full() * GUESS), START_MS);
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => note('shown')));
    win.clearTimeout(none);
    none = win.setTimeout(() => {
      if (told) return;
      note('none');
      comeBack();
      lift(0);
    }, NONE_MS);
    win.clearTimeout(rest);
    rest = win.setTimeout(() => note('rest'), NONE_MS + 300);
  };
  const onFocusOut = (event) => {
    if (!isBox(event.target)) return;
    note('left');
    win.clearTimeout(none);
    comeBack();
    lift(0, told ? CLOSE_MS : 0);
    told = false;
  };
  const onResize = () => {
    note('told');
    const px = covered();
    if (px > LEAST) {
      if (!isBox(doc.activeElement)) return;
      told = true;
      store(px);
      // (Told on the way: it is put right at its end.)
      const mine = ways;
      if (ways.some((way) => way.playState === 'running')) Promise.all(mine.map((way) => way.finished)).then(() => { if (mine === ways && told) lift(covered()); comeBackOverKeyboard(); }, () => {});
      else {
        lift(px);
        comeBackOverKeyboard();
      }
      return;
    }
    // Hidden by the button of Chrome: the field is still the one typed in, and is left a moment later (viewport-lock.js).
    if (!told) return;
    told = false;
    comeBack();
    lift(0);
  };
  const onScroll = () => note('scroll');
  // The keyboard is being taken away by the button of Chrome (or the person went elsewhere): the first to tell of it. Should it stay, everything goes back up.
  const onWindow = (event) => {
    note(`window ${event.type}`);
    if (!told || !isBox(doc.activeElement)) return;
    win.clearTimeout(stays);
    if (event.type === 'blur') lift(0);
    stays = win.setTimeout(() => { if (told && !doc.hidden && isBox(doc.activeElement) && covered() > LEAST) lift(covered()); }, event.type === 'blur' ? STAYS_MS : 0);
  };
  // (How long the page answered nothing, for the recording.)
  let beat = win.performance.now();
  const heart = win.setInterval(() => {
    const now = win.performance.now();
    if (now - beat > 170) note(`busy ${Math.round(now - beat)}`);
    beat = now;
  }, 50);

  const TOUCHES = [['touchstart', onTouchStart], ['touchmove', onTouchMove], ['touchend', onTouchEnd], ['touchcancel', noPress]];
  for (const [name, listener] of TOUCHES) doc.addEventListener(name, listener, { capture: true, passive: true });
  doc.addEventListener('focusin', onFocusIn, true);
  doc.addEventListener('focusout', onFocusOut, true);
  viewport.addEventListener('resize', onResize);
  viewport.addEventListener('scroll', onScroll);
  for (const name of ['focus', 'blur']) win.addEventListener(name, onWindow);

  return () => {
    prototype.focus = nativeFocus;
    for (const timer of [none, rest, stays]) win.clearTimeout(timer);
    win.clearInterval(heart);
    for (const [name, listener] of TOUCHES) doc.removeEventListener(name, listener, { capture: true });
    doc.removeEventListener('focusin', onFocusIn, true);
    doc.removeEventListener('focusout', onFocusOut, true);
    viewport.removeEventListener('resize', onResize);
    viewport.removeEventListener('scroll', onScroll);
    for (const name of ['focus', 'blur']) win.removeEventListener(name, onWindow);
    comeBack();
    lift(0);
    readout.remove();
    root.removeAttribute('data-kb-lift');
  };
}
