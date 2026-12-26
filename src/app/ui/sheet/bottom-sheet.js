// The one engine behind every sheet that rises from the bottom on a phone (the "+" sheet, the sources, the "add" choices of a project):
// a card that floats above the page with a gap at both sides and at the bottom, and that is pulled by the finger between its medium
// height and its large height (the gaps close as it grows), or down to close it. The numbers and the arithmetic are in sheet-physics.js;
// what a caller brings is what goes inside: the parts of the card, which of them is the handle and which the scrolling body.
//
//   const sheet = createBottomSheet({ document, parts: [grip, head, body], handles: [grip, head], body, label, onClose });
//   sheet.snap('large')  /  sheet.refit()  /  sheet.close()  /  sheet.leave() (out of the way at once: something else comes)
//
// Medium height: as tall as what it holds, up to a share of the screen (MEDIUM_FRACTION). At that height the body does not scroll: a
// pull on it moves the card (up makes it larger, as iOS sheets do); at the large height the body scrolls and the handle moves the card.
// A sheet that cannot grow (`expandable: false`) scrolls its body at every height and only closes.

import { playOnceShown } from '../motion/once-shown.js';
import { dropKeyboard, whenKeyboardGone } from '../motion/phone-slide.js';
import { MEDIUM_FRACTION, decideRelease, geometry, resist, springPath, springStep, velocityOf } from './sheet-physics.js';

const NO_DRAG = 'input, textarea, select, [data-no-drag]';
const THRESHOLD = 6;
const LEAVE = { duration: 170, easing: 'cubic-bezier(0.4, 0, 0.7, 1)', fill: 'forwards' };
let current = null;

export const closeBottomSheet = () => current?.close();
// A sheet that is asked for while another is open takes its place at once (no slide out for the one that goes).
const replaceCurrent = () => current?.dispose();

export function createBottomSheet({ document, parts, handles = [], body, label = '', expandable = true, closable = true, cap = MEDIUM_FRACTION, initial = 'medium', zIndex = 0, mount = null, typesNext = () => false, onClose = () => {} }) {
  replaceCurrent();
  const win = document.defaultView;
  // (Nothing rises over a keyboard: it goes first, see below.)
  dropKeyboard(win);
  const reduced = () => Boolean(win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const root = document.createElement('div');
  root.className = 'bs-root';
  root.style.visibility = 'hidden';
  root.style.pointerEvents = 'none';
  if (zIndex) root.style.zIndex = String(zIndex);
  const backdrop = document.createElement('div');
  backdrop.className = 'bs-backdrop';
  const card = document.createElement('div');
  card.className = 'bs-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  if (label) card.setAttribute('aria-label', label);
  card.tabIndex = -1;
  card.append(...parts);
  // (Below the screen until it comes: what is in it may be made visible by styles of its own.)
  card.style.transform = 'translate3d(0, 200vh, 0)';
  // The body scrolls with the finger at every height (the card takes the touch over where a list would stop: see the pull below).
  body.style.overflowY = 'auto';
  body.style.touchAction = 'pan-y';
  body.style.overscrollBehavior = 'contain';
  root.append(backdrop, card);
  // (`mount`: a caller whose styles are tied to its own box puts the sheet there; it is fixed to the screen all the same.)
  (mount || document.body).append(root);
  document.documentElement.classList.add('source-sheet-open');

  const opener = document.activeElement;
  let state = initial;
  let top = 0;
  let stops = { medium: 0, large: 0, height: 0, screen: 0, sideGap: 8, bottomGap: 8 };
  let frame = 0;
  // A movement the phone draws by itself: { animations, path }.
  let playing = null;
  let closed = false;
  let waiting = true;
  let drag = null;
  let suppressClick = false;

  // The gap under the card follows the home bar of the phone (the reference keeps the card above it); the top follows the status bar.
  // (Asked at once and outside the sheet: a node that comes and goes among the rows of a long list has all of them look at their styles again, four times over.)
  const edges = () => {
    const node = document.createElement('div');
    node.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top, 0px);padding-bottom:calc(var(--safe-bottom, 0px) - 12px)';
    document.body.append(node);
    const { paddingTop, paddingBottom } = win.getComputedStyle(node);
    const found = { top: parseFloat(paddingTop) || 0, bottom: parseFloat(paddingBottom) || 0 };
    node.remove();
    return found;
  };

  // How tall the card would be if it were as tall as its content: measured with the body let go of its box.
  const naturalHeight = () => {
    const saved = [card.style.top, body.style.flex, body.style.overflowY, card.style.transform];
    card.style.top = 'auto';
    card.style.transform = '';
    body.style.flex = 'none';
    body.style.overflowY = 'visible';
    const height = card.offsetHeight;
    [card.style.top, body.style.flex, body.style.overflowY, card.style.transform] = saved;
    return height;
  };

  const measure = () => {
    const screen = root.clientHeight || win.innerHeight;
    const edge = edges();
    const bottomGap = Math.max(8, edge.bottom);
    const largeTop = Math.max(edge.top, 16) - 1;
    const height = Math.min(naturalHeight(), Math.round(screen * cap));
    stops = { screen, height, bottomGap, sideGap: 8, large: largeTop, medium: Math.max(largeTop, screen - bottomGap - height) };
  };

  const paint = (value) => {
    top = value;
    const g = geometry({ top, medium: stops.medium, large: stops.large, sideGap: stops.sideGap, bottomGap: stops.bottomGap });
    const s = card.style;
    s.top = `${g.top}px`;
    s.left = `${g.side}px`;
    s.right = `${g.side}px`;
    s.bottom = `${g.bottom}px`;
    s.borderBottomLeftRadius = s.borderBottomRightRadius = `${g.bottomRadius}px`;
    s.transform = g.shift ? `translate3d(0, ${g.shift}px, 0)` : '';
    backdrop.style.opacity = String(Math.max(0, 1 - g.shift / Math.max(1, stops.height)));
  };

  const stopFrame = () => {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    if (!playing) return;
    // (Taken hold of on its way: from where it is.)
    const { animations, path } = playing;
    playing = null;
    paint(path.at(Number(animations[0].currentTime) || 0));
    for (const animation of animations) animation.cancel();
  };

  // A card that only comes and goes, at its medium size, is moved and nothing in it changes: the whole way of the spring is worked out first and the phone draws it by itself, also while the
  // page is busy with what the sheet brings or leaves behind.
  const slide = (to, velocity, done) => {
    // (The box it has at its medium size, which may have just changed.)
    paint(top);
    const path = springPath(top, velocity, to);
    const shiftOf = (value) => Math.max(0, value - stops.medium);
    const timing = { duration: path.duration, easing: 'linear', fill: 'forwards' };
    const mine = {
      path,
      animations: [
        card.animate(path.places.map((value) => ({ transform: `translate3d(0, ${shiftOf(value)}px, 0)` })), timing),
        backdrop.animate(path.places.map((value) => ({ opacity: Math.max(0, 1 - shiftOf(value) / Math.max(1, stops.height)) })), timing)
      ]
    };
    playing = mine;
    const over = () => {
      if (playing !== mine) return;
      playing = null;
      paint(to);
      for (const animation of mine.animations) animation.cancel();
      done();
    };
    mine.animations[0].finished.then(over, () => {});
    win.setTimeout(over, path.duration + 600);
    // (One that comes may have to wait for the page to be shown; one that goes is under way at once.)
    if (to < stops.screen) playOnceShown(win, mine.animations, () => playing === mine);
  };

  // Moves the card to a stop with the spring (it jumps there with reduced motion).
  const settle = (target, velocity = 0, done = () => {}) => {
    stopFrame();
    // (Not come yet: it goes to its stop when it does, or it never came.)
    if (waiting) { if (target === 'close') done(); return; }
    const to = target === 'large' ? stops.large : target === 'medium' ? stops.medium : stops.screen + 12;
    if (reduced()) { paint(to); done(); return; }
    if (typeof card.animate === 'function' && target !== 'large' && top >= stops.medium && velocity > -200) {
      slide(to, velocity, done);
      return;
    }
    let motion = { x: top, v: velocity };
    const began = win.performance.now();
    let last = began;
    const tick = (now) => {
      // Gone from the page (or taking longer than a spring can): it ends where it was going.
      if (!root.isConnected || now - began > 3000) { paint(to); frame = 0; done(); return; }
      let remaining = Math.min(0.05, (now - last) / 1000);
      last = now;
      while (remaining > 0) {
        const dt = Math.min(remaining, 1 / 240);
        motion = springStep(motion, to, dt);
        remaining -= dt;
      }
      // Never above the top it is going to (a pull up stops there), nor past the screen's edge when it leaves.
      if (target === 'large' && motion.x < stops.large) motion = { x: stops.large, v: 0 };
      paint(motion.x);
      if (Math.abs(motion.x - to) < 0.5 && Math.abs(motion.v) < 12) { paint(to); frame = 0; done(); return; }
      frame = win.requestAnimationFrame(tick);
    };
    frame = win.requestAnimationFrame(tick);
  };

  const setState = (next) => {
    state = next;
    card.dataset.state = state;
  };

  const close = (velocity = 0, quick = false) => {
    if (closed) return;
    closed = true;
    // (`typesNext`: what is typed in next has been given the focus, in the press or the pull that closes the sheet: it gets out of the way of the page, which slides up with the keyboard.)
    if (typesNext()) quick = true;
    win.removeEventListener('keydown', onKey, true);
    win.removeEventListener('resize', onResize);
    document.documentElement.classList.remove('source-sheet-open');
    card.classList.add('is-closing');
    if (current === api) current = null;
    const finish = () => { stopFrame(); root.remove(); };
    if (quick && !waiting && !reduced() && typeof card.animate === 'function') {
      stopFrame();
      const from = `translate3d(0, ${Math.max(0, top - stops.medium)}px, 0)`;
      root.animate([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], LEAVE).finished.then(finish, finish);
      card.animate([{ transform: from }, { transform: `translate3d(0, ${stops.screen - stops.medium + 12}px, 0)` }], LEAVE);
      win.setTimeout(finish, LEAVE.duration + 150);
    } else settle('close', velocity, finish);
    if (!quick) try { opener?.focus?.({ preventScroll: true }); } catch { /* the opener is gone */ }
    onClose();
  };

  const dispose = () => {
    if (closed) return;
    close();
    stopFrame();
    root.remove();
  };

  const snap = (target, velocity = 0) => {
    if (closed || (target === 'large' && !expandable)) return;
    setState(target);
    settle(target, velocity);
  };

  // The content changed (another page, more rows): the medium height is worked out again and the card goes to its stop.
  const refit = (target = state) => {
    if (closed) return;
    measure();
    setState(target);
    settle(target);
  };

  const onKey = (event) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (closable) close();
  };
  const onResize = () => {
    if (drag || waiting) return;
    // (The phone tells of its height late, also while the card is on its way: it goes on to where its stop is now.)
    const moving = Boolean(playing || frame);
    stopFrame();
    measure();
    if (moving) settle(state);
    else paint(state === 'large' ? stops.large : stops.medium);
  };
  win.addEventListener('keydown', onKey, true);
  win.addEventListener('resize', onResize);
  backdrop.addEventListener('click', () => { if (closable) close(); });

  // The pull. A handle moves the card at any height (it starts at once, after a few pixels). The body scrolls with the finger as any list does
  // and hands the touch to the card where a list would stop: a pull down while it is at its top moves the card down (and closes it), a pull
  // up while the card is not large makes it larger first. (A mouse pulls the body of a card that is not large, as a handle.)
  const startDrag = (y, stamp) => {
    stopFrame();
    drag = { y, start: top, samples: [{ t: stamp, y }], live: false };
  };
  const moveDrag = (y, stamp) => {
    drag.samples.push({ t: stamp, y });
    if (drag.samples.length > 12) drag.samples.shift();
    let value = drag.start + (y - drag.y);
    if (!expandable) value = Math.max(value, stops.medium);
    paint(resist(value, stops.large));
  };
  const endDrag = (cancelled) => {
    const moved = drag.live;
    const velocity = moved && !cancelled ? velocityOf(drag.samples) : 0;
    drag = null;
    card.classList.remove('is-dragging');
    if (!moved) return;
    // The click that ends this touch is not a press on what is under the finger.
    suppressClick = true;
    win.setTimeout(() => { suppressClick = false; }, 0);
    const outcome = decideRelease({ top, velocity, medium: stops.medium, large: stops.large, mediumHeight: stops.height, expandable, closable });
    if (outcome === 'close') close(velocity);
    else snap(outcome, velocity);
  };
  const onHandle = (target) => handles.some((handle) => handle.contains(target));
  card.addEventListener('pointerdown', (event) => {
    if (event.button > 0 || event.target.closest?.(NO_DRAG)) return;
    const mouseOnBody = event.pointerType === 'mouse' && expandable && state !== 'large' && body.contains(event.target);
    if (onHandle(event.target) || mouseOnBody) { drag = null; startDrag(event.clientY, event.timeStamp); drag.id = event.pointerId; }
  });
  card.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.live) {
      const dy = event.clientY - drag.y;
      if (Math.abs(dy) < THRESHOLD && Math.abs(event.clientX - (drag.x ?? event.clientX)) < THRESHOLD) return;
      drag.live = true;
      try { card.setPointerCapture?.(event.pointerId); } catch { /* no capture */ }
      card.classList.add('is-dragging');
    }
    moveDrag(event.clientY, event.timeStamp);
  });
  const release = (event) => {
    if (drag && drag.id === event.pointerId) endDrag(event.type === 'pointercancel');
  };
  card.addEventListener('pointerup', release);
  card.addEventListener('pointercancel', release);

  // A touch on the body: decided at the first few pixels, then it is the list's (scrolls) or the card's (follows the finger).
  let touch = null;
  body.addEventListener('touchstart', (event) => {
    touch = event.touches.length === 1 && !event.target.closest?.(NO_DRAG) ? { x: event.touches[0].clientX, y: event.touches[0].clientY, native: false } : null;
  }, { passive: true });
  body.addEventListener('touchmove', (event) => {
    if (!touch || touch.native) return;
    const point = event.touches[0];
    if (!drag) {
      const dy = point.clientY - touch.y;
      if (Math.abs(dy) < THRESHOLD && Math.abs(point.clientX - touch.x) < THRESHOLD) return;
      const hand = Math.abs(point.clientX - touch.x) <= Math.abs(dy) && event.cancelable
        && (dy > 0 ? body.scrollTop <= 0 : expandable && state !== 'large');
      if (!hand) { touch.native = true; return; }
      startDrag(point.clientY, event.timeStamp);
      drag.live = true;
      drag.touch = true;
      card.classList.add('is-dragging');
    }
    event.preventDefault();
    moveDrag(point.clientY, event.timeStamp);
  }, { passive: false });
  const touchEnd = (event) => {
    if (drag?.touch) endDrag(event.type === 'touchcancel');
    touch = null;
  };
  body.addEventListener('touchend', touchEnd);
  body.addEventListener('touchcancel', touchEnd);
  card.addEventListener('click', (event) => { if (suppressClick) { event.stopPropagation(); event.preventDefault(); } }, true);

  const api = { close, leave: () => close(0, true), dispose, snap, refit, element: root, card, state: () => state };
  current = api;
  setState(initial);
  whenKeyboardGone(win, () => {
    if (closed) return;
    // (Measured now: the screen is as high as it will be.)
    measure();
    paint(stops.screen + 12);
    root.style.visibility = root.style.pointerEvents = '';
    win.requestAnimationFrame(() => {
      waiting = false;
      if (closed) return;
      settle(state);
      card.focus?.({ preventScroll: true });
    });
  }, { inside: mount });
  return api;
}
