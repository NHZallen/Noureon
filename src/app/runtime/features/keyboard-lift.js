// The message box of the chat over the keyboard of an iPhone or an iPad: the bar at the top of the chat stays where it is, and the page moves the chat and the box up by itself.
//
// Everything else that is typed in is carried by the slide of the phone (viewport-lock.js). That slide cannot leave the bar where it is: the phone lays the page out as it will be at the end and
// moves that one picture, so whatever is held at the top is drawn in the middle of the screen on the way. What Allen's recordings of 2026-12-26 showed, picture by picture (Chrome):
//   - A field that cannot be seen and stands far above the page gives the phone nothing to slide to. It has to stay there until the keyboard is up: the phone decides late (put back after one
//     picture, the page was slid by 316 as before).
//   - The press has to be the phone's own. Focused by the page as the finger left, the keyboard came only at times and the page stood still for more than a second. So a press is left alone, and the
//     field is only made unseen as the finger lands, and sent away as it gets the focus.
//   - The phone shows nothing new from the press until its keyboard sets off, then the page as it was left right after the press, and nothing newer until the keyboard is half way. So the movement is
//     laid down at the press, to set off by itself when the keyboard does (START_MS).
//   - The keyboard goes like a spring (SPRING); the curve used elsewhere is much faster at its start.
//   - As the keyboard goes, the window is told that it was left 30 ms before the height is told.
//
// While it goes the box is moved by `translate`; where it stands is a place of the layout (`top`). In a box that is moved by a transform whatever is fixed to the screen is fixed to that box: the veil
// behind the slider of the model, the sheet with the list of the models (ui/motion/phone-slide.js waits for the way to be over before it rises).

import { createKeyboardMotion, isChatBox } from './keyboard-motion.js';

const MARK = 'data-kb-lift';
const BOX_MOVED = 'noureon:box-moved';
const STORE = 'noureon_kb_height';
/** The share of the page a keyboard is taken to cover before it was ever measured (316 of 655 on Allen's iPhone). */
const GUESS = 0.48;
/** Less than this is no keyboard. */
const LEAST = 100;
/** How fast the spring is that the keyboard moves on (a second), how long it takes to come to rest, and at how many places it is taken. */
const SPRING = 24;
const WAY_MS = 400;
const STEPS = 16;
/** Another keyboard, a row of words over it: a short way. */
const NEXT_MS = 160;
/** From the press (the focus) until the keyboard sets off: 125 to 175 ms, measured five times. */
const START_MS = 140;
/** The same where the page takes the keyboard away itself (a pull down, a press elsewhere). */
const CLOSE_MS = 60;
/** The window was left and the keyboard is still there after so long: it stays. */
const STAYS_MS = 300;
/** No keyboard was told of by then: there is none (one of its own is attached), and everything goes back. The second is for a device that had none the last time: nothing was moved for it. */
const NONE_MS = [1100, 450];
/** The bar Chrome on an iPhone puts over the foot of the page when the page is not told of it. */
const CHROME_BAR = 48;
/** So much room under the last words is the chat's own; more than that is room the keyboard may take before anything has to move. */
const FOOT = 24;
/** A finger that went further than this did not press. */
const TAP = 10;
const AWAY = 'translateY(-2000px)';

/** How much of the way is done after `ms`. */
export const springAt = (ms) => 1 - (1 + (SPRING * ms) / 1000) * Math.exp((-SPRING * ms) / 1000);
/** The way back to its place from `far` px beside it, as places in even steps: a phone plays those by itself, and a curve given as a list of points it does not. */
export const wayFrom = (far) => leftOf(far).map((left) => ({ translate: `0px ${left}px`, easing: 'linear' }));
const leftOf = (far) => Array.from({ length: STEPS + 1 }, (_, step) => far * (step === STEPS ? 0 : 1 - springAt((step * WAY_MS) / STEPS)));

export function installKeyboardLift(win, doc) {
  const viewport = win.visualViewport;
  const root = doc.documentElement;
  const motion = createKeyboardMotion(win, doc);
  const byId = (id) => doc.getElementById(id);
  const still = () => Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  let lifted = 0;
  let told = false;
  // element → how far up it stands.
  const stands = new Map();
  let ways = [];
  let away = null;
  let standIn = null;
  let press = null;
  let owned = null;
  let none = 0;
  let stays = 0;

  /** Whether the box is looked after here; where it is not (the keyboard was up already, for another field), the slide of the phone does it all, as everywhere else. */
  const mark = (on) => root.toggleAttribute(MARK, on);
  mark(!isChatBox(doc.activeElement));

  const full = () => Number.parseFloat(root.style.getPropertyValue('--vv-page-bottom')) || win.innerHeight;
  const covered = () => {
    const seen = viewport.height;
    const bar = /CriOS/.test(win.navigator.userAgent) && win.innerHeight - seen >= 20 ? CHROME_BAR : 0;
    return Math.round(full() - (seen - bar));
  };
  const isUp = () => covered() > LEAST;
  // How high the keyboard was the last time; 0: none came.
  const expected = () => {
    try {
      const kept = win.localStorage.getItem(`${STORE}_${win.innerWidth}`);
      if (kept !== null && Number.isFinite(Number(kept))) return Number(kept);
    } catch { /* the guess */ }
    return Math.round(full() * GUESS);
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
  const stand = (element, px) => {
    if (element.id === 'scroll-to-bottom-btn') element.style.marginBottom = px ? `${px}px` : '';
    else Object.assign(element.style, { position: px ? 'relative' : '', top: px ? `${-px}px` : '' });
    if (px) stands.set(element, px);
    else stands.delete(element);
  };
  const stop = () => {
    for (const way of ways) way.cancel();
    ways = [];
  };

  /** `after`: when it sets off (ms from now). */
  const lift = (px, after = 0) => {
    if (Math.abs(px - lifted) < 2) return;
    const shift = shiftOfChat(px);
    const near = Boolean(px && lifted);
    lifted = px;
    const parts = [['input-bar-container', px], ['scroll-to-bottom-btn', px], ['chat-container', shift]].map(([id, to]) => [byId(id), to]).filter(([element]) => element);
    // (From where it is seen now: it may be on its way.)
    const seen = parts.map(([element]) => (stands.get(element) || 0) - (Number.parseFloat(win.getComputedStyle(element).translate?.split(' ')[1]) || 0));
    stop();
    parts.forEach(([element, to], index) => {
      stand(element, to);
      if (seen[index] === to || still() || typeof element.animate !== 'function') return;
      // (With a sheet in it that is still going down it is moved by its place in the layout, which leaves what is fixed to the screen alone.)
      const far = to - seen[index];
      const way = element.querySelector?.(':scope .bs-root') ? leftOf(far).map((left) => ({ position: 'relative', top: `${left - to}px`, easing: 'linear' })) : wayFrom(far);
      ways.push(element.animate(way, { duration: near ? NEXT_MS : WAY_MS, delay: after, fill: 'backwards' }));
    });
    // (The top of the chat went under the bar with it: room to scroll it into view.)
    if (shift) motion.makeRoom(shift);
    else motion.takeRoom();
    // Where the box stands has changed (it is laid there at once): what is sized by the room over it looks again (ui/composer/mention-list.js).
    if (win.CustomEvent) doc.dispatchEvent(new win.CustomEvent(BOX_MOVED));
  };
  /** Everything as it was, at once: the box was moved to another page. */
  const reset = () => {
    stop();
    for (const element of [...stands.keys()]) stand(element, 0);
    lifted = 0;
    motion.takeRoom();
  };

  // What was written stays in sight meanwhile: a copy stands in for it. (The words that ask are not in the field.)
  const copy = (box) => {
    standIn?.remove();
    standIn = null;
    if (!box.textContent) return;
    standIn = box.cloneNode(true);
    for (const name of ['tabindex', 'role', 'aria-label']) standIn.removeAttribute(name);
    standIn.setAttribute('contenteditable', 'false');
    standIn.setAttribute('aria-hidden', 'true');
    Object.assign(standIn.style, { position: 'absolute', left: `${box.offsetLeft}px`, top: `${box.offsetTop}px`, width: `${box.offsetWidth}px`, height: `${box.offsetHeight}px`, margin: '0', pointerEvents: 'none', transform: '', opacity: '' });
    box.after(standIn);
    standIn.scrollTop = box.scrollTop;
  };
  const hide = (box) => {
    if (away) return;
    away = box;
    copy(box);
    box.style.opacity = '0';
  };
  const comeBack = () => {
    if (!away) return;
    Object.assign(away.style, { transform: '', opacity: '' });
    standIn?.remove();
    away = null;
    standIn = null;
  };
  const onceThere = (then) => {
    const mine = ways;
    Promise.all(mine.map((way) => way.finished)).then(() => { if (mine === ways && told) then(); }, () => {});
  };

  /** The box may be focused by the page (what comes after a file, a model, a tool is to write): it is sent away before the phone looks. (Its own `focus` alone: no other field is touched.) */
  const own = () => {
    const box = byId('message-input');
    if (!box || box === owned) return;
    owned = box;
    box.focus = (options) => {
      const mine = isChatBox(box) && doc.activeElement !== box && !isUp();
      if (mine) {
        hide(box);
        box.style.transform = AWAY;
      }
      win.HTMLElement.prototype.focus.call(box, mine ? { ...options, preventScroll: true } : options);
      if (mine && doc.activeElement !== box) comeBack();
    };
  };
  own();

  const onTouchStart = (event) => {
    own();
    const box = event.target?.closest?.('#message-input');
    const touch = event.touches?.[0];
    press = null;
    if (!touch || event.touches.length !== 1 || !isChatBox(box) || doc.activeElement === box || box.getAttribute('aria-disabled') === 'true' || isUp()) return;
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
    const box = event.target;
    if (box?.id !== 'message-input') return;
    told = false;
    if (!isChatBox(box)) {
      comeBack();
      reset();
      return;
    }
    if (isUp()) {
      comeBack();
      mark(false);
      return;
    }
    hide(box);
    box.style.transform = AWAY;
    // (The box opens to two rows, which takes a row from the chat: a chat at its end stays there.)
    motion.followEnd();
    // Asked for by the page with no finger on the screen (after a file, ui/plus-sheet/type-after-files.js): an iPhone may raise no keyboard then. The box stays where it is until one is told of (it went
    // up and came down again: Allen's recording, 2026-12-26), and none coming says nothing of this device.
    const pressed = box.dataset.unpressed === undefined;
    const px = pressed ? expected() : 0;
    if (px) lift(px, START_MS);
    win.clearTimeout(none);
    none = win.setTimeout(() => {
      if (told) return;
      if (pressed) store(0);
      comeBack();
      lift(0);
    }, NONE_MS[px || !pressed ? 0 : 1]);
  };
  const onFocusOut = (event) => {
    if (event.target?.id !== 'message-input') return;
    win.clearTimeout(none);
    comeBack();
    lift(0, told ? CLOSE_MS : 0);
    told = false;
    mark(true);
  };
  // Something is written already: it has to be seen. (Written by the person. What the page puts in, as the beginning of a sentence, is shown by the copy: the field back on the screen before the keyboard
  // is up makes the phone slide the page, and the caret is then drawn that much too low: Allen's picture of "Create a space", 2026-12-27.)
  const onInput = (event) => {
    if (event.target !== away) return;
    if (event.isTrusted) comeBack();
    else copy(away);
  };

  const onResize = () => {
    if (!root.hasAttribute(MARK)) return;
    if (isUp()) {
      if (!isChatBox(doc.activeElement)) return;
      told = true;
      store(covered());
      // (Told on the way: it is put right at its end. Then the box stands over the keyboard, the field can be seen, and there is nothing to slide for.)
      if (!ways.some((way) => way.playState === 'running')) lift(covered());
      onceThere(() => {
        lift(covered());
        onceThere(comeBack);
      });
      return;
    }
    // Hidden by the button of Chrome: the field is still the one typed in, and is left a moment later (viewport-lock.js).
    if (!told) return;
    told = false;
    comeBack();
    lift(0);
  };
  // The keyboard is being taken away by the button of Chrome (or the person went elsewhere): the first to tell of it. Should it stay, everything goes back up.
  const onWindow = (event) => {
    if (!told || !isChatBox(doc.activeElement)) return;
    win.clearTimeout(stays);
    if (event.type === 'blur') lift(0);
    stays = win.setTimeout(() => { if (told && !doc.hidden && isChatBox(doc.activeElement) && isUp()) lift(covered()); }, event.type === 'blur' ? STAYS_MS : 0);
  };

  const LISTENERS = [
    ...[['touchstart', onTouchStart], ['touchmove', onTouchMove], ['touchend', onTouchEnd], ['touchcancel', noPress], ['focusin', onFocusIn], ['focusout', onFocusOut], ['input', onInput]].map(([name, listener]) => [doc, name, listener, { capture: true, passive: true }]),
    [viewport, 'resize', onResize, false], [win, 'focus', onWindow, false], [win, 'blur', onWindow, false]
  ];
  for (const [target, name, listener, options] of LISTENERS) target.addEventListener?.(name, listener, options);

  return () => {
    for (const [target, name, listener, options] of LISTENERS) target.removeEventListener?.(name, listener, options);
    for (const timer of [none, stays]) win.clearTimeout(timer);
    if (owned) delete owned.focus;
    comeBack();
    reset();
    mark(false);
  };
}
