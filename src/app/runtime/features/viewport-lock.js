// On a phone the page does not shrink when the keyboard comes up: the phone slides the page up under the keyboard until what is typed in stands in the middle of what is left (or the page
// ends), and slides it back when the keyboard goes. That slide is the phone's own and smooth, and the page cannot do it as well: it hears of the keyboard late, and with the keyboard's going
// 50 to 100 ms after it began (Allen's recordings, 2026-12-25). So on an iPhone or an iPad, while something in the chat is typed in (its box, a field of a panel), NOTHING of the page is
// given another size or place: the slide carries the box and the text up, and down again. Whatever undoes the slide while the keyboard is up (putting the page back, making the app end
// above the keyboard) takes the way back from the phone: the box then hangs in the air until the page hears of it and jumps down (four of the seven closings of the recording of 14:21, the
// ones after the page had been put back). What that costs: the bar at the top of the chat stands above the screen while the keyboard is up, and so does the top of the chat, which gets
// that much room to be scrolled into view (keyboard-motion.js).
// A height that only a keyboard explains counts for nothing when nothing is being typed in: the phone tells of a keyboard that has gone once more.
// While something is typed in on such a phone the app stands in the page (`data-typing` on <html>, layout.css) and is not fixed to the screen: a fixed one is left behind by the slide, and
// the caret is drawn that much too low. At all other times it is fixed: the side menu inside an app that is not fixed was drawn in two steps, its list first and its ground, its search and
// its foot a fifth of a second later (Allen's recording, 2026-12-25). Its end is told in the page's measures (--vv-page-bottom). The panels laid over the app (the projects, the
// extensions, a picture that is looked at) are fixed: they are told where the seen area starts and ends on the screen (--vv-top, --vv-bottom).
// While the page can be dragged under a finger (it is taller than what is seen), a finger that would drag it is held: the boxes that scroll still scroll, and two fingers still zoom.
// Chrome on iPhone also puts its own bar (the cog, the arrows and the tick) over the foot of the page while a box is being typed in, and the
// page is not told of it, so that much is kept free at the foot of the panels while the keyboard is up.

import { createKeyboardMotion } from './keyboard-motion.js';

const KEYBOARD_MIN_HEIGHT = 100; // what the visible height must lose before it is taken for a keyboard
const CHROME_IOS_ACCESSORY_BAR = 48;
/** The seen area is at rest when it has not moved for this long. */
const REST_MS = 160;
/** The phone tells of a keyboard that has gone once more (for 117 ms, measured): a missing height that lasts longer than this is no keyboard. */
const STALE_MS = 700;
/** So often is the page put back after the keyboard came or went: a phone that insists on its scroll is let be, or the two would pull at the page in turn. */
const MOST_RETURNS = 2;

const isTypingTarget = (element) => Boolean(element && (element.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName)));

/** Whether something under the finger, or around it, can still scroll the way the finger goes (dy > 0: the finger moves down, the box toward its top). */
const scrollsToward = (win, start, stop, dy) => {
  for (let node = start; node && node !== stop; node = node.parentElement) {
    if (node.nodeType !== 1) continue;
    const range = node.scrollHeight - node.clientHeight;
    if (range <= 1) continue;
    const overflow = win.getComputedStyle?.(node)?.overflowY;
    if (overflow !== 'auto' && overflow !== 'scroll') continue;
    if (dy > 0 ? node.scrollTop > 0 : node.scrollTop < range - 1) return true;
  }
  return false;
};

export function installViewportLock(win = window, doc = document) {
  const viewport = win?.visualViewport;
  if (!viewport || !doc?.documentElement) return () => {};
  const root = doc.documentElement;
  const chromeOnIphone = /CriOS/.test(win.navigator?.userAgent || '');
  // Only an iPhone or an iPad lays its keyboard over the page and slides the page by itself; elsewhere (Android) the page gets a smaller height at once, and the app follows at once.
  const slides = /iP(?:hone|ad|od)/.test(win.navigator?.userAgent || '') || (/Macintosh/.test(win.navigator?.userAgent || '') && Number(win.navigator?.maxTouchPoints) > 1);
  const motion = createKeyboardMotion(win, doc);
  let frame = 0;
  let rest = 0;
  let returns = 0;
  let touching = false;
  // Where the app ends with no keyboard (px).
  let full = 0;
  let width = 0;
  let staleSince = 0;
  let chatMoved = 0;
  // Where the page stood at the last look: it is at rest when it stands there still.
  let stood = -1;
  const pageTop = () => Math.max(0, Number(win.scrollY) || 0, Number(viewport.pageTop) || 0);
  const zoomed = () => Math.abs((viewport.scale || 1) - 1) > 0.01;
  const typedIn = () => (isTypingTarget(doc.activeElement) ? doc.activeElement : null);
  // (By the height that is seen, not by where it ends: a page that is slid as far as it goes ends where the keyboard begins.)
  const heightLost = () => Math.max(full, Number(win.innerHeight) || 0) - viewport.height > KEYBOARD_MIN_HEIGHT;
  const reserved = () => (chromeOnIphone ? CHROME_IOS_ACCESSORY_BAR : 0);
  // (Only what is new: a value on <html> makes the whole page look at its styles again.)
  const set = (name, px) => {
    const value = `${Math.max(0, Math.round(px))}px`;
    if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
  };
  const putBack = () => {
    if ((returns += 1) > MOST_RETURNS) return;
    win.scrollTo?.(0, 0);
    queue();
  };

  const atRest = () => {
    rest = 0;
    // (The page a visitor sees is a long one that scrolls: it is left alone. So is a page under a finger.)
    if (touching || zoomed() || isSignInPageShown()) return;
    const top = pageTop();
    // (Nor is a chat that still moves given another place: that would stop it dead.)
    if (top !== stood || Date.now() - chatMoved < REST_MS) {
      stood = top;
      whenAtRest();
      return;
    }
    const box = typedIn();
    if (box && heightLost()) {
      if (!slides) {
        if (top) putBack();
      } else if (motion.inComposer(box)) {
        motion.makeRoom(top);
        motion.hold(box);
      }
      return;
    }
    // The keyboard has gone. The phone slides the page back by itself; one it left slid is put back.
    motion.letGo();
    motion.takeRoom();
    if (box) return;
    if (top) putBack();
    else root.removeAttribute('data-typing');
  };
  const whenAtRest = () => {
    if (rest) win.clearTimeout(rest);
    rest = win.setTimeout(atRest, REST_MS);
  };

  const sync = () => {
    frame = 0;
    whenAtRest();
    // A page the person has zoomed is left as it is.
    if (zoomed()) {
      for (const name of ['--vv-bottom', '--vv-page-bottom', '--vv-top']) root.style.removeProperty(name);
      return;
    }
    if (slides) motion.keep();
    // The phone was turned: it has another height.
    if (win.innerWidth !== width) {
      width = win.innerWidth;
      full = 0;
      set('--vv-page-bottom', win.innerHeight);
    }
    const lost = heightLost();
    const box = typedIn();
    // Something in the chat is typed in: the slide of the phone does it all.
    if (slides && lost && motion.inChat(box)) return;
    // Nothing is typed in and yet a keyboard's height is missing: the phone still tells of the one that has just gone.
    if (slides && lost && !box) {
      staleSince ||= Date.now();
      if (Date.now() - staleSince < STALE_MS) {
        win.setTimeout(queue, STALE_MS + 50);
        if (full) {
          set('--vv-bottom', full);
          set('--vv-top', 0);
        }
        return;
      }
      full = 0;
    } else staleSince = 0;
    const keyboardUp = lost && Boolean(box);
    const top = Number(viewport.offsetTop) || 0;
    const free = keyboardUp ? reserved() : 0;
    // Where the seen area starts and ends on the screen a fixed panel is laid on: the same end whether or not the phone has slid the page.
    set('--vv-bottom', top + viewport.height - free);
    set('--vv-top', keyboardUp ? top : 0);
    if (keyboardUp) {
      if (!slides) set('--vv-page-bottom', pageTop() + viewport.height - free);
      return;
    }
    if (!box) full = Math.round(viewport.height);
    // (Not where it ends in the page: a page that is just being slid would take the app along.)
    set('--vv-page-bottom', viewport.height);
  };
  const queue = () => {
    if (frame) return;
    if (typeof win.requestAnimationFrame !== 'function') {
      sync();
      return;
    }
    frame = 1;
    win.requestAnimationFrame(sync);
  };
  const afterFocusLeaves = () => {
    returns = 0;
    win.setTimeout(() => {
      // (At once, so that it is done while the page still slides; all else waits until nothing moves.)
      if (!typedIn() && motion.showsRoom()) motion.takeRoom();
      queue();
    }, 0);
  };
  const onFocus = () => {
    returns = 0;
    const box = typedIn();
    if (slides && motion.inChat(box)) {
      // (At once: the phone looks at where the box stands right after this.)
      root.setAttribute('data-typing', '');
      motion.hold(box);
    }
    queue();
  };
  const onResize = () => { if (slides) motion.keep(); queue(); };
  const onChatScroll = (event) => {
    if (!slides || event.target?.id !== 'chat-container') return;
    chatMoved = Date.now();
    motion.keep();
  };

  // A finger that would drag the whole page is held, but only while the page can be dragged at all (the keyboard is up: the page is taller than
  // what is seen) and is not zoomed. Sideways moves and two fingers are left alone.
  let lastX = 0;
  let lastY = 0;
  const isSignInPageShown = () => {
    const signIn = doc.getElementById?.('auth-container');
    return Boolean(signIn) && signIn.style.display !== 'none';
  };
  const onTouchStart = (event) => {
    const touch = event.touches?.[0];
    if (!touch) return;
    touching = true;
    lastX = touch.clientX;
    lastY = touch.clientY;
  };
  const onTouchEnd = (event) => {
    touching = Boolean(event.touches?.length);
    if (!touching) whenAtRest();
  };
  const onTouchMove = (event) => {
    const touch = event.touches?.[0];
    if (!touch || event.touches.length > 1) return;
    const dx = touch.clientX - lastX;
    const dy = touch.clientY - lastY;
    lastX = touch.clientX;
    lastY = touch.clientY;
    if (!event.cancelable || dy === 0 || Math.abs(dx) > Math.abs(dy)) return;
    if (zoomed()) return;
    // The page before sign-in (the home page) is a long page the person scrolls: nothing is held there.
    if (isSignInPageShown()) return;
    const page = doc.scrollingElement || root;
    if (page.scrollHeight - viewport.height <= 1) return;
    if (scrollsToward(win, event.target, root, dy)) return;
    event.preventDefault();
  };

  viewport.addEventListener('resize', onResize);
  win.addEventListener?.('resize', onResize);
  viewport.addEventListener('scroll', queue);
  doc.addEventListener('scroll', onChatScroll, { capture: true, passive: true });
  doc.addEventListener('focusin', onFocus);
  doc.addEventListener('focusout', afterFocusLeaves);
  doc.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
  doc.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
  for (const name of ['touchend', 'touchcancel']) doc.addEventListener(name, onTouchEnd, { capture: true, passive: true });
  sync();

  return () => {
    viewport.removeEventListener('resize', onResize);
    win.removeEventListener?.('resize', onResize);
    viewport.removeEventListener('scroll', queue);
    doc.removeEventListener('scroll', onChatScroll, { capture: true });
    root.removeAttribute('data-typing');
    if (rest) win.clearTimeout(rest);
    doc.removeEventListener('focusin', onFocus);
    doc.removeEventListener('focusout', afterFocusLeaves);
    doc.removeEventListener('touchstart', onTouchStart, { capture: true });
    doc.removeEventListener('touchmove', onTouchMove, { capture: true });
    for (const name of ['touchend', 'touchcancel']) doc.removeEventListener(name, onTouchEnd, { capture: true });
    root.style.removeProperty('--vv-bottom');
    root.style.removeProperty('--vv-page-bottom');
    root.style.removeProperty('--vv-top');
  };
}
