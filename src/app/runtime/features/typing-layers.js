// The layers laid over the app (the settings, the search, the projects, the extensions, a picture looked at, every small dialog) while something in them is typed in on an iPhone or an iPad.
// The same as in the chat (viewport-lock.js): the slide of the phone carries the box up with the keyboard and down again, and nothing here is given another size or place while it does.
//   enter(field)    at once, before the slide: the layers the field stands in are taken off the screen and put on the page, where they are and as large as they are. A layer fixed to the
//                   screen is left behind by the slide (the caret is drawn too low), and in Chrome it gets lower by the height of the browser's bars as the keyboard comes, so that a
//                   dialog in its middle jumps.
//   keepSizes()     a box in them that is as tall as a share of the screen keeps its size, for the same reason.
//   fit()           once nothing moves: what can be scrolled gets room above and below, as much as is covered there, so that all of it can still be reached; a list that stands at its start
//                   comes down into view; the buttons at the foot (`data-keyboard-foot`) come up above the keyboard; and the layer is told (`keyboardroom`: where the seen part of the page
//                   starts and ends) for what it does by itself.
//   takeRoom(true)  the keyboard goes: what was brought into view goes back while the page slides. The rest waits until nothing moves.
//   leave()         the keyboard has gone: everything is as it was.

import { scrolledBy } from '../../ui/motion/phone-slide.js';
import { KEYBOARD_CURVE, KEYBOARD_MS, playOn } from './keyboard-motion.js';

const PLACE = ['position', 'top', 'right', 'bottom', 'left', 'width', 'height', 'margin', 'box-sizing'];
const SHARES = ['max-height', 'min-height', 'padding-top'];
/** A box that is lower than this is not a list or a page. */
const LOWEST = 80;
const MOST_CHILDREN = 60;

export function createTypingLayers(win, doc) {
  // element → what its own style said of it before.
  const kept = new Map();
  let sizes = new Map();
  let root = null;
  let typedIn = null;
  const rooms = new Map();
  const lifts = new Map();

  const styleOf = (element) => win.getComputedStyle(element);
  const say = (element, values) => {
    const before = kept.get(element) || new Map();
    kept.set(element, before);
    for (const [name, value] of Object.entries(values)) {
      if (!before.has(name)) before.set(name, [element.style.getPropertyValue(name), element.style.getPropertyPriority(name)]);
      element.style.setProperty(name, value, 'important');
    }
  };
  const restore = () => {
    for (const [element, before] of kept) {
      for (const [name, [value, priority]] of before) {
        if (value) element.style.setProperty(name, value, priority);
        else element.style.removeProperty(name);
      }
      element.removeAttribute('data-on-page');
    }
    kept.clear();
  };

  const onPage = (layer) => {
    const { offsetWidth, offsetHeight } = layer;
    // (By its style, never by where it is seen: for a while after a keyboard has gone an iPhone still tells where a fixed thing stood while the page was slid.)
    const style = styleOf(layer);
    let [left, top] = [style.left, style.top].map((value) => Number.parseFloat(value) || 0);
    say(layer, Object.fromEntries(PLACE.map((name) => [name, { position: 'absolute', width: `${offsetWidth}px`, height: `${offsetHeight}px`, margin: '0', 'box-sizing': 'border-box' }[name] || 'auto'])));
    // It may now stand in another box than the page.
    for (let box = layer.offsetParent; box && box !== doc.body && box !== doc.documentElement; box = box.offsetParent) {
      left -= box.offsetLeft || 0;
      top -= box.offsetTop || 0;
    }
    say(layer, { left: `${left}px`, top: `${top}px` });
    layer.setAttribute('data-on-page', '');
  };

  const enter = (field) => {
    const over = [];
    const between = [];
    for (let node = field.parentElement; node && node !== doc.body; node = node.parentElement) {
      between.push(node);
      if (node.id !== 'app-container' && styleOf(node).position === 'fixed') over.push(node);
    }
    typedIn = field;
    // (From one field to another of the same layer: that one stands on the page already.)
    root = between.findLast((node) => over.includes(node) || kept.get(node)?.has('position')) || null;
    if (!root) return;
    for (const layer of over.reverse()) onPage(layer);
    sizes = new Map(between.slice(0, between.indexOf(root) + 1).map((node) => {
      const style = styleOf(node);
      return [node, SHARES.map((name) => style.getPropertyValue(name))];
    }));
  };
  /** (A layer that was drawn again, or was not one yet, when the field was entered.) */
  const stand = () => {
    for (let node = typedIn?.isConnected ? typedIn.parentElement : null; node && node !== doc.body; node = node.parentElement) {
      if (node.id === 'app-container' || styleOf(node).position !== 'fixed') continue;
      enter(typedIn);
      return;
    }
  };
  const keepSizes = () => {
    for (const [node, values] of sizes) {
      if (rooms.has(node)) continue;
      const style = styleOf(node);
      SHARES.forEach((name, index) => { if (values[index].endsWith('px') && style.getPropertyValue(name) !== values[index]) say(node, { [name]: values[index] }); });
    }
  };

  const parts = (scroller) => [...scroller.children].slice(0, MOST_CHILDREN);
  const setRoom = (scroller, above, below) => {
    const room = rooms.get(scroller);
    const probe = scroller.firstElementChild;
    const place = () => (probe ? probe.getBoundingClientRect().top + scroller.scrollTop : 0);
    const was = place();
    scroller.style.paddingTop = above ? `${room.pad[0] + above}px` : room.own[0];
    scroller.style.paddingBottom = below ? `${room.pad[1] + below}px` : room.own[1];
    Object.assign(room, { above, below });
    const went = place() - was;
    room.given += went;
    return went;
  };
  const makeRoom = (scroller, above, below) => {
    if (!rooms.has(scroller)) {
      const style = styleOf(scroller);
      rooms.set(scroller, {
        own: [scroller.style.paddingTop, scroller.style.paddingBottom], pad: [style.paddingTop, style.paddingBottom].map((value) => Number.parseFloat(value) || 0),
        above: 0, below: 0, given: 0, down: 0
      });
    }
    const room = rooms.get(scroller);
    if (Math.abs(room.above - above) < 2 && Math.abs(room.below - below) < 2) return;
    const top = scroller.scrollTop;
    const went = setRoom(scroller, above, below);
    // What is typed in must not move under the finger; a list that stands at its start shows its start.
    const down = top <= 1 && !scroller.contains(typedIn) ? went : 0;
    room.down += down;
    scroller.scrollTop = Math.max(0, top + went - down);
    if (Math.abs(down) > 1) for (const part of parts(scroller)) playOn(win, part, [{ transform: `translateY(${-Math.round(down)}px)` }, { transform: 'translateY(0)' }]);
  };
  const endRoom = (scroller) => {
    const { given, down } = rooms.get(scroller);
    const shown = scroller.scrollTop < given - 1;
    const top = scroller.scrollTop;
    const probe = scroller.firstElementChild;
    const stood = probe?.getBoundingClientRect().top || 0;
    const went = setRoom(scroller, 0, 0);
    scroller.scrollTop = Math.max(0, top + went + (shown ? down : 0));
    rooms.delete(scroller);
    // It goes to its own place from where it stood: a list that was brought into view, or one that was scrolled into the room below. (The page hears that the keyboard goes when the phone has
    // slid it back already, so nothing else moves then.)
    const moved = probe ? Math.round(probe.getBoundingClientRect().top - stood) : 0;
    if (Math.abs(moved) > 1) for (const part of parts(scroller)) playOn(win, part, [{ transform: `translateY(${-moved}px)` }, { transform: 'translateY(0)' }]);
  };

  const lift = (foot, px) => {
    if (!lifts.has(foot)) lifts.set(foot, { px: 0, transform: foot.style.transform, transition: foot.style.transition });
    lifts.get(foot).px = px;
    foot.style.transition = win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 'none' : `transform ${KEYBOARD_MS}ms ${KEYBOARD_CURVE}`;
    foot.style.transform = px ? `translateY(${-px}px)` : 'none';
  };
  let told = false;
  const tell = (top, bottom) => {
    told = Boolean(bottom);
    root?.dispatchEvent(new win.CustomEvent('keyboardroom', { detail: { top, bottom } }));
  };

  /** `top`, `end`: where the seen part of the page starts and ends. */
  const fit = ({ top, end }) => {
    if (!root?.isConnected || !typedIn?.isConnected) return;
    const down = scrolledBy(win);
    const stands = (element) => { const box = element.getBoundingClientRect(); return { top: box.top + down, bottom: box.bottom + down }; };
    let floor = end;
    for (const foot of root.querySelectorAll('[data-keyboard-foot]')) {
      const by = lifts.get(foot)?.px || 0;
      // (Where it stands by itself; a lift that is still going on is not in the way: it is asked for once and stays.)
      const box = by ? { top: lifts.get(foot).top, bottom: lifts.get(foot).bottom } : stands(foot);
      const px = Math.max(0, Math.round(box.bottom - end));
      if (px !== by) lift(foot, px);
      if (px) { Object.assign(lifts.get(foot), box); floor = Math.min(floor, box.top - px); }
    }
    const scrollers = [];
    for (const element of [root, ...root.querySelectorAll('*')]) {
      if (!(element.offsetHeight >= LOWEST) || element.tagName === 'TEXTAREA' || element.isContentEditable || scrollers.at(-1)?.contains(element)) continue;
      if (/auto|scroll/.test(styleOf(element).overflowY)) scrollers.push(element);
    }
    for (const scroller of scrollers) {
      const box = stands(scroller);
      const [above, below] = [Math.max(0, Math.round(top - box.top)), Math.max(0, Math.round(box.bottom - floor))];
      if (above || below || rooms.has(scroller)) makeRoom(scroller, above, below);
    }
    tell(top, end);
  };
  const takeRoom = (now = false) => {
    for (const foot of lifts.keys()) if (lifts.get(foot).px) lift(foot, 0);
    if (told) tell(0, 0);
    for (const [scroller, room] of rooms) {
      if (!scroller.isConnected) rooms.delete(scroller);
      else if (!now || scroller.scrollTop < room.given - 1) endRoom(scroller);
    }
  };
  const leave = () => {
    if (!root && !kept.size) return;
    takeRoom();
    for (const [foot, { transform, transition }] of lifts) Object.assign(foot.style, { transform, transition });
    lifts.clear();
    restore();
    sizes = new Map();
    root = null;
    typedIn = null;
  };

  return { enter, stand, keepSizes, fit, takeRoom, leave, layerOf: () => root };
}
