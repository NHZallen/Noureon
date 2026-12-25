// On a phone the page does not shrink when the keyboard comes up: the phone slides the page up under the keyboard until what is typed in stands in the middle of what is left (or the page
// ends), and slides it back when the keyboard goes. That slide is the phone's own and smooth. Everything that jumped was the page's doing: the app was given another height while the
// slide was going on, and the page was put back under it (Allen's recording, 2026-12-25: the text jumped 94 px as the keyboard arrived, and 93 to 289 px when it had gone, twice there and
// back, because the phone tells the page the keyboard's height once more after it is gone). So:
//   - a box in the chat (a panel, a table) is typed in: nothing is changed at all, the slide does it both ways;
//   - the chat's own box is typed in: once the slide has come to rest the app is made to end above the keyboard (--vv-page-bottom) and the page is put back, both at once and with the
//     text of the chat taken along, so that nothing on the screen moves but the bar at the top, which comes back (without this the top of the chat, and a message just sent, stay out of
//     reach above the screen). When the keyboard goes the box glides down;
//   - a height that only a keyboard explains counts for nothing when nothing is being typed in.
// While something is typed in on such a phone the app stands in the page (`data-typing` on <html>, layout.css) and is not fixed to the screen: a fixed one is left behind by the slide, and
// the caret is drawn that much too low. At all other times it is fixed: the side menu inside an app that is not fixed was drawn in two steps, its list first and its ground, its search and
// its foot a fifth of a second later (Allen's recording, 2026-12-25). Its end is told in the page's measures. The panels laid over the app (the projects, the
// extensions, a picture that is looked at) are fixed: they are told where the seen area starts and ends on the screen (--vv-top, --vv-bottom).
// While the page can be dragged under a finger (it is taller than what is seen), a finger that would drag it is held: the boxes that scroll still scroll, and two fingers still zoom.
// Chrome on iPhone also puts its own bar (the cog, the arrows and the tick) over the foot of the page while a box is being typed in, and the
// page is not told of it, so that much is kept free at the foot while the keyboard is up.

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
  // Where the app ends with no keyboard (px), and whether it now ends above one.
  let full = 0;
  let raised = false;
  let width = 0;
  let staleSince = 0;
  // Where the page stood at the last look: it is at rest when it stands there still.
  let stood = -1;
  const pageTop = () => Math.max(0, Number(win.scrollY) || 0, Number(viewport.pageTop) || 0);
  const zoomed = () => Math.abs((viewport.scale || 1) - 1) > 0.01;
  const typedIn = () => (isTypingTarget(doc.activeElement) ? doc.activeElement : null);
  // (By the height that is seen, not by where it ends: a page that is slid as far as it goes ends where the keyboard begins.)
  const heightLost = () => Math.max(full, Number(win.innerHeight) || 0) - viewport.height > KEYBOARD_MIN_HEIGHT;
  const reserved = () => (chromeOnIphone ? CHROME_IOS_ACCESSORY_BAR : 0);
  const set = (name, px) => root.style.setProperty(name, `${Math.max(0, Math.round(px))}px`);
  /** The app ends there. With a keyboard that came or went what it moves glides; the few pixels of a browser's own bars are followed as they come. */
  const endAt = (px, { gliding = false } = {}) => {
    const now = root.style.getPropertyValue('--vv-page-bottom');
    if (now === `${Math.max(0, Math.round(px))}px`) return;
    if (gliding && now) motion.carry(() => set('--vv-page-bottom', px), { pageTop: pageTop() });
    else set('--vv-page-bottom', px);
  };

  // The keyboard is there, the chat's box is typed in and nothing moves any more: the app ends above the keyboard and the page is put back, in one go.
  const raise = () => {
    const slid = pageTop();
    if (raised && !slid) return;
    if (slid && (returns += 1) > MOST_RETURNS) return;
    raised = true;
    motion.carry(() => motion.withText(() => {
      set('--vv-page-bottom', viewport.height - reserved());
      set('--vv-bottom', viewport.height - reserved());
      set('--vv-top', 0);
      if (slid) win.scrollTo?.(0, 0);
    }, slid), { pageTop: slid, after: 0 });
    if (slid > 8) motion.showHeader();
    if (slides) motion.hold(typedIn());
    queue();
  };
  const atRest = () => {
    rest = 0;
    // (The page a visitor sees is a long one that scrolls: it is left alone. So is a page under a finger.)
    if (touching || zoomed() || isSignInPageShown()) return;
    const top = pageTop();
    if (top !== stood) {
      stood = top;
      whenAtRest();
      return;
    }
    if (typedIn() && heightLost()) {
      if (slides ? motion.inComposer(typedIn()) : top > 0) raise();
      return;
    }
    // The keyboard has gone. The phone slides the page back by itself; one it left slid is put back.
    motion.letGo();
    if (typedIn()) return;
    if (!top) {
      root.removeAttribute('data-typing');
      return;
    }
    if ((returns += 1) > MOST_RETURNS) return;
    win.scrollTo?.(0, 0);
    queue();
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
    }
    const lost = heightLost();
    const keyboardUp = lost && Boolean(typedIn());
    // Nothing is typed in and yet a keyboard's height is missing: the phone still tells of the one that has just gone.
    if (slides && lost && !keyboardUp) {
      staleSince ||= Date.now();
      if (Date.now() - staleSince < STALE_MS) {
        win.setTimeout(queue, STALE_MS + 50);
        if (full) lower();
        return;
      }
      full = 0;
    } else staleSince = 0;
    const top = Number(viewport.offsetTop) || 0;
    const room = keyboardUp ? reserved() : 0;
    // Where the seen area starts and ends on the screen a fixed panel is laid on: the same end whether or not the phone has slid the page.
    set('--vv-bottom', top + viewport.height - room);
    set('--vv-top', keyboardUp ? top : 0);
    if (keyboardUp) {
      if (raised || !slides) endAt(pageTop() + viewport.height - room, { gliding: slides });
      return;
    }
    if (!typedIn()) full = Math.round(viewport.height);
    const gliding = raised;
    raised = false;
    // (Not where it ends in the page: a page that is just being slid would take the app along.)
    endAt(viewport.height, { gliding });
  };
  // The app has its whole height again.
  const lower = () => {
    const gliding = raised;
    raised = false;
    set('--vv-bottom', full);
    set('--vv-top', 0);
    endAt(full, { gliding });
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
      // (With the app above the keyboard the page stands at its top already: fixed or not, it is the same place.)
      if (raised && !typedIn() && !pageTop()) root.removeAttribute('data-typing');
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
    // From the chat's box to one in the chat while the keyboard stays: the phone slides the page for that one, and the app is out of its way.
    if (box && slides && raised && full && !motion.inComposer(box)) lower();
    queue();
  };
  const onResize = () => { if (slides) motion.keep(); queue(); };
  const onChatScroll = (event) => { if (slides && event.target?.id === 'chat-container') motion.keep(); };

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
