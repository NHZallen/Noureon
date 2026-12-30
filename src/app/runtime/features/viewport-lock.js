// On a phone the page does not shrink when the keyboard comes up: the phone slides the page up under the keyboard until what is typed in stands in the middle of what is left (or the page
// ends), and slides it back when the keyboard goes. That slide is the phone's own and smooth, and the page cannot do it as well: it hears of the keyboard late, and with the keyboard's going
// 50 to 100 ms after it began (Allen's recordings, 2026-12-25). So on an iPhone or an iPad, while something is typed in (the box of the chat, a field of a panel, of the settings, of a
// dialog: whatever it is), NOTHING of the page is
// given another size or place: the slide carries the box and the text up, and down again. Whatever undoes the slide while the keyboard is up (putting the page back, making the app end
// above the keyboard) takes the way back from the phone: the box then hangs in the air until the page hears of it and jumps down (four of the seven closings of the recording of 14:21, the
// ones after the page had been put back). What that costs: the bar at the top of a page stands above the screen while the keyboard is up, and so does the top of the chat, which gets that much room
// to be scrolled into view (keyboard-motion.js).
// The message box of the chat is the exception since 2026-12-26: there the bar has to stay, so the phone is not let slide at all, and the page moves the box itself (keyboard-lift.js).
// A height that only a keyboard explains counts for nothing when nothing is being typed in: the phone tells of a keyboard that has gone once more.
// While something is typed in on such a phone the app stands in the page (`data-typing` on <html>, layout.css) and is not fixed to the screen: a fixed one is left behind by the slide, and
// the caret is drawn that much too low. At all other times it is fixed: the side menu inside an app that is not fixed was drawn in two steps, its list first and its ground, its search and
// its foot a fifth of a second later (Allen's recording, 2026-12-25). Its end is told in the page's measures (--vv-page-bottom). What is laid over the app (the
// settings, the search, the projects, the extensions, a picture that is looked at, every dialog) is done the same way in typing-layers.js. On an Android phone they end above the keyboard
// instead: they are told where the seen area starts and ends on the screen (--vv-top, --vv-bottom).
// While the page can be dragged under a finger (it is taller than what is seen), a finger that would drag it is held: the boxes that scroll still scroll, and two fingers still zoom.
// Chrome on iPhone also puts its own bar (the cog, the arrows and the tick) over the foot of the page while a box is being typed in, and the
// page is not told of it, so that much does not count as seen.

import { isTouched, scrolledBy, seenPageTop, slidesForKeyboard } from '../../ui/motion/phone-slide.js';
import { KEYBOARD_CURVE, KEYBOARD_MS, createKeyboardMotion, isChatBox } from './keyboard-motion.js';
import { createTypingLayers } from './typing-layers.js';

const KEYBOARD_MIN_HEIGHT = 100; // what the visible height must lose before it is taken for a keyboard
const CHROME_IOS_ACCESSORY_BAR = 48;
/** What is typed in stands at least this far above what covers it. */
const SEEN_GAP = 8;
/** The seen area is at rest when it has not moved for this long. */
const REST_MS = 160;
/** The phone tells of a keyboard that has gone once more (for 117 ms, measured): a missing height that lasts longer than this is no keyboard. */
const STALE_MS = 700;
/** A keyboard that is told to have gone is taken for gone when that still holds so much later. */
const GONE_MS = 60;
/** So often is the page put back after the keyboard came or went: a phone that insists on its scroll is let be, or the two would pull at the page in turn. */
const MOST_RETURNS = 2;

/** (Not a box that is only ticked or pushed: no keyboard comes for it.) */
/** (Nor the field that only holds the place of the message box while files are chosen: ui/plus-sheet/type-after-files.js.) */
const isTypingTarget = (element) => Boolean(element && element.dataset?.keyboardHolder === undefined && (element.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName) && !/^(checkbox|radio|range|button|submit|reset|file|color|image)$/.test(element.type))));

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
  // Elsewhere than on an iPhone or an iPad (Android) the page gets a smaller height at once, and the app follows at once.
  const slides = slidesForKeyboard(win);
  const motion = createKeyboardMotion(win, doc);
  const layers = createTypingLayers(win, doc);
  let frame = 0;
  let rest = 0;
  let returns = 0;
  let touching = false;
  // Where the app ends with no keyboard (px).
  let full = 0;
  let width = 0;
  let staleSince = 0;
  let chatMoved = 0;
  // The keyboard has been up for what is typed in now, and when it was last seen to go. (Chrome's own button hides it and leaves the field the one that is typed in: nothing tells the page.)
  let wasUp = false;
  let goneAt = 0;
  // Where the page stood at the last look: it is at rest when it stands there still.
  let stood = -1;
  const pageTop = () => seenPageTop(win);
  const zoomed = () => Math.abs((viewport.scale || 1) - 1) > 0.01;
  const typedIn = () => (isTypingTarget(doc.activeElement) ? doc.activeElement : null);
  // The message box of the chat: the page moves it itself, and nothing here does (keyboard-lift.js).
  const lifted = (element) => root.hasAttribute('data-kb-lift') && isChatBox(element);
  // (By the height that is seen, not by where it ends: a page that is slid as far as it goes ends where the keyboard begins.)
  const heightLost = () => Math.max(full, Number(win.innerHeight) || 0) - viewport.height > KEYBOARD_MIN_HEIGHT;
  // (Mostly the page is told of the bar: then it is as low as what is seen of it. Measured on Allen's iPhone: 339 and 339; the other way 522 and 387.)
  const toldAll = () => (Number(win.innerHeight) || 0) - viewport.height < 20;
  const reserved = () => (chromeOnIphone && !toldAll() ? CHROME_IOS_ACCESSORY_BAR : 0);
  // (Only what is new: a value on <html> makes the whole page look at its styles again.)
  const set = (name, px) => {
    const value = `${Math.max(0, Math.round(px))}px`;
    if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
  };
  // The notices stand at the top of the screen: where that is on a page that is slid.
  const noticesAt = (px) => {
    const notices = doc.getElementById?.('notification-container');
    if (notices) notices.style.marginTop = px ? `${Math.round(px)}px` : '';
  };
  // The keyboard has gone, or the field was left.
  const goes = () => {
    if (motion.showsRoom()) motion.takeRoom();
    layers.takeRoom();
    noticesAt(0);
    uncover(null);
  };
  /** What is typed in and yet covered comes into view with all that stands around it: the phone does not always slide the page as far as it takes. */
  let raised = null;
  let raisedAt = 0;
  const uncover = (box, top = 0, end = 0) => {
    // (Measured only when it stands still: a place on its way gave a move that was too large, and the menu under the search showed; Allen's recording of 15:52.)
    if (box && Date.now() - raisedAt < KEYBOARD_MS + REST_MS) {
      whenAtRest();
      return;
    }
    const by = Number.parseFloat(raised?.style.translate.split(' ')[1]) || 0;
    // (The message box with its buttons; a field in a menu that hangs on it, as the search of the models, is one of its own.)
    const part = box?.id === 'message-input' ? box.closest('.input-wrapper') || box : box;
    const place = part?.getBoundingClientRect();
    const down = scrolledBy(win) - by;
    // (Its end is brought into view, but never its start out of it: a tall box is where the phone has put its caret.)
    const covered = place ? place.bottom + down - end : 0;
    const px = covered > 0 ? Math.max(0, Math.round(Math.min(covered + SEEN_GAP, place.top + down - SEEN_GAP - top))) : 0;
    if (!px && !by) return;
    raised ||= layers.layerOf() || doc.getElementById?.('app-container');
    if (!raised || px === -by) return;
    raisedAt = Date.now();
    if (box) whenAtRest();
    Object.assign(raised.style, { transition: `translate ${KEYBOARD_MS}ms ${KEYBOARD_CURVE}`, translate: px ? `0px ${-px}px` : '0px 0px' });
  };
  const settled = () => {
    if (raised) Object.assign(raised.style, { transition: '', translate: '' });
    raised = null;
  };
  const putBack = () => {
    if ((returns += 1) > MOST_RETURNS) return;
    win.scrollTo?.(0, 0);
    queue();
  };

  const atRest = () => {
    rest = 0;
    holdFingers();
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
    // (It has just gone, and is told of once more.)
    const stale = slides && Date.now() - goneAt < STALE_MS;
    if (stale && heightLost()) {
      whenAtRest();
      return;
    }
    if (box && heightLost()) {
      if (lifted(box)) {
        // (The page is not to be slid for it. One the phone slid all the same is put back, or the bar at the top is cut off and the caret stands too low.)
        if (top) putBack();
        return;
      }
      if (!slides) {
        if (top) putBack();
      } else if (motion.inComposer(box)) {
        motion.makeRoom(top);
        motion.hold(box);
      } else {
        layers.stand();
        layers.fit({ top, end: top + viewport.height - reserved() });
      }
      if (slides) {
        // (What is fixed to the screen stands where the page is scrolled to; it is only to go along where what is seen has moved over the page.)
        noticesAt(Number(viewport.offsetTop) || 0);
        uncover(box, top, top + viewport.height);
      }
      return;
    }
    // The keyboard has gone. The phone slides the page back by itself; one it left slid is put back.
    motion.letGo();
    motion.takeRoom();
    layers.takeRoom();
    if (box) {
      // Its keyboard was hidden: it is left, so that the next press on it is one that begins to type.
      if (slides && wasUp) box.blur?.();
      return;
    }
    if (top) {
      putBack();
      return;
    }
    settled();
    layers.leave();
    root.removeAttribute('data-typing');
  };
  const whenAtRest = () => {
    if (rest) win.clearTimeout(rest);
    rest = win.setTimeout(atRest, REST_MS);
  };

  const sync = () => {
    frame = 0;
    holdFingers();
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
    // Something is typed in: the slide of the phone does it all.
    if (slides && lost && box) {
      if (Date.now() - goneAt >= STALE_MS) {
        wasUp = true;
        goneAt = 0;
      }
      return;
    }
    if (slides && box && wasUp && !goneAt) {
      goneAt = Date.now();
      goes();
      // Chrome's own button hides the keyboard and leaves the box the one that is typed in: it is left as soon as that is sure, or it stood open for half a second at the foot of the
      // page before it became one line again (Allen's recording of 22:47).
      if (motion.inComposer(box)) win.setTimeout(() => { if (goneAt && typedIn() === box && !heightLost()) box.blur?.(); }, GONE_MS);
    }
    // (The page is told of more than it has for a moment as the keyboard goes, 735 for 655: the box would be laid out under the bar of Chrome.)
    if (box && lifted(box)) return;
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
    // Where the seen area starts and ends on the screen a fixed panel is laid on: the same end whether or not the phone has slid the page. (An iPhone tells the height of a keyboard that goes
    // while it still slides the page back: how far that has come does not count.)
    set('--vv-bottom', (slides ? 0 : top) + viewport.height - free);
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
      if (slides && !typedIn()) goes();
      holdFingers();
      queue();
    }, 0);
  };
  const onFocus = () => {
    returns = 0;
    wasUp = false;
    goneAt = 0;
    holdFingers();
    const box = typedIn();
    if (slides && box && !lifted(box)) {
      // (At once: the phone looks at where the box stands right after this.)
      if (box.closest('#app-container')) root.setAttribute('data-typing', '');
      layers.enter(box);
      if (motion.inComposer(box)) motion.followEnd();
      if (motion.inChat(box)) motion.hold(box);
    }
    queue();
  };
  const onResize = () => {
    if (slides) {
      motion.keep();
      layers.keepSizes();
    }
    queue();
  };
  // The text of a box was changed: a list that is searched is drawn again, a box grows, and the phone slides the page a little further for the caret.
  const onInput = () => { if (slides && heightLost()) whenAtRest(); };
  const onChatScroll = (event) => {
    if (!slides || event.target?.id !== 'chat-container') return;
    chatMoved = Date.now();
    motion.keep();
  };

  // (Until it is loaded the phone slides the page for the message box too.)
  let takeLiftOff = () => {};
  let taken = false;
  if (slides) import('./keyboard-lift.js').then(({ installKeyboardLift }) => { if (!taken) takeLiftOff = installKeyboardLift(win, doc); }, () => {});

  // (A pull down that takes the keyboard away. Only where there are fingers.)
  let swipe = null;
  if (isTouched(win)) {
    import('./keyboard-swipe.js').then(({ createKeyboardSwipe }) => {
      swipe = createKeyboardSwipe(win, doc, { isUp: () => Boolean(typedIn()) && heightLost() });
    }, () => {});
  }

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
    swipe?.start(event);
    touching = true;
    lastX = touch.clientX;
    lastY = touch.clientY;
  };
  const onTouchEnd = (event) => {
    swipe?.end(event);
    touching = Boolean(event.touches?.length);
    if (touching) return;
    // A press on the field that is still the one typed in, though its keyboard has gone: it begins again, and nothing else tells of it.
    const box = typedIn();
    if (slides && goneAt && box?.contains?.(event.target)) onFocus();
    whenAtRest();
  };
  const onTouchMove = (event) => {
    swipe?.move(event);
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

  // Such a listener is there only while something is typed in or a keyboard is up. A phone asks a page that may stop a finger before it scrolls anything at all, and waits as long as the page is busy: with
  // this one always there, the left menu, the timeline and every other list stood still for a moment before they followed the finger (NOU-283). It has to be there before the finger comes down.
  let holds = false;
  function holdFingers(on = Boolean(typedIn()) || heightLost()) {
    if (on === holds) return;
    holds = on;
    if (on) doc.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
    else doc.removeEventListener('touchmove', onTouchMove, { capture: true });
  }

  viewport.addEventListener('resize', onResize);
  win.addEventListener?.('resize', onResize);
  viewport.addEventListener('scroll', queue);
  doc.addEventListener('scroll', onChatScroll, { capture: true, passive: true });
  doc.addEventListener('focusin', onFocus);
  doc.addEventListener('input', onInput);
  doc.addEventListener('focusout', afterFocusLeaves);
  doc.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
  for (const name of ['touchend', 'touchcancel']) doc.addEventListener(name, onTouchEnd, { capture: true, passive: true });
  sync();

  return () => {
    taken = true;
    takeLiftOff();
    viewport.removeEventListener('resize', onResize);
    win.removeEventListener?.('resize', onResize);
    viewport.removeEventListener('scroll', queue);
    doc.removeEventListener('scroll', onChatScroll, { capture: true });
    root.removeAttribute('data-typing');
    if (rest) win.clearTimeout(rest);
    doc.removeEventListener('focusin', onFocus);
    doc.removeEventListener('input', onInput);
    layers.leave();
    doc.removeEventListener('focusout', afterFocusLeaves);
    doc.removeEventListener('touchstart', onTouchStart, { capture: true });
    holdFingers(false);
    for (const name of ['touchend', 'touchcancel']) doc.removeEventListener(name, onTouchEnd, { capture: true });
    root.style.removeProperty('--vv-bottom');
    root.style.removeProperty('--vv-page-bottom');
    root.style.removeProperty('--vv-top');
  };
}
