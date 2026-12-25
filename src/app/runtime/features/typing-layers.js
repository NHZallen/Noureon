// The layers laid over the app (the settings, the search, the projects, the extensions, a picture looked at, every small dialog) while something in them is typed in on an iPhone or an iPad.
// The same as in the chat (viewport-lock.js): the slide of the phone carries the box up with the keyboard and down again, and nothing here is given another size or place while it does.
//   enter(field)    at once, before the slide: the layers the field stands in are taken off the screen and put on the page, where they are and as large as they are. A layer fixed to the
//                   screen is left behind by the slide (the caret is drawn too low), and in Chrome it gets lower by the height of the browser's bars as the keyboard comes, so that a
//                   dialog in its middle jumps.
//                   What the phone keeps free at the end of the screen stays what it was as well (--safe-bottom, styles/tokens.css).
//   keepSizes()     a box in them that is as tall as a share of the screen keeps its size, for the same reason.
//   fit()           once nothing moves: what can be scrolled gets room above and below, as much as is covered there, so that all of it can still be reached, and nothing on the screen moves
//                   with it.
//   takeRoom()      the keyboard has gone: the room goes.
// Nothing else is brought into view, and nothing goes back: while the phone slides it shows what the page looked like before, and what the page does then is seen at once and late, as a jump
// (Allen's recording of 15:52: the results of the search went away, jumped back, and jumped again when the keyboard went). A layer that is read while one types has its field at the top.
// Buttons at the foot of a layer stay there, under the keyboard: brought up above it they came after it, and hung in the middle of the page when it went (Allen's recording of 16:17).
//   leave()         the keyboard has gone: everything is as it was.

import { scrolledBy } from '../../ui/motion/phone-slide.js';
import { playOn } from './keyboard-motion.js';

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
  let free = '';
  const rooms = new Map();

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
    // Its own ground goes on under its end: the phone may show a little more than the page, and what lies under the layer is not to be seen there.
    if (!/^rgba\(.*, 0\)$|^transparent$/.test(style.backgroundColor)) say(layer, { 'box-shadow': `0 50vh 0 0 ${style.backgroundColor}` });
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
    if (!kept.size) free = styleOf(doc.documentElement).getPropertyValue('--safe-bottom').trim();
    for (const layer of over.reverse()) onPage(layer);
    if (free) say(root, { '--safe-bottom': free });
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
    const heights = above || below ? parts(scroller).map((part) => [part, part.offsetHeight, styleOf(part).height]) : [];
    scroller.style.paddingTop = above ? `${room.pad[0] + above}px` : room.own[0];
    scroller.style.paddingBottom = below ? `${room.pad[1] + below}px` : room.own[1];
    Object.assign(room, { above, below });
    // (A row that can be scrolled sideways gives way when there is less room for all: it keeps its height.)
    for (const [part, height, own] of heights) if (part.offsetHeight < height && own.endsWith('px')) say(part, { 'min-height': own });
    return place() - was;
  };
  const makeRoom = (scroller, above, below) => {
    if (!rooms.has(scroller)) {
      const style = styleOf(scroller);
      rooms.set(scroller, {
        own: [scroller.style.paddingTop, scroller.style.paddingBottom], pad: [style.paddingTop, style.paddingBottom].map((value) => Number.parseFloat(value) || 0),
        above: 0, below: 0
      });
    }
    const room = rooms.get(scroller);
    if (Math.abs(room.above - above) < 2 && Math.abs(room.below - below) < 2) return;
    const top = scroller.scrollTop;
    scroller.scrollTop = Math.max(0, top + setRoom(scroller, above, below));
  };
  const endRoom = (scroller) => {
    const top = scroller.scrollTop;
    const probe = scroller.firstElementChild;
    const stood = probe?.getBoundingClientRect().top || 0;
    scroller.scrollTop = Math.max(0, top + setRoom(scroller, 0, 0));
    rooms.delete(scroller);
    // (One that was scrolled into its room goes to its own end from where it stood.)
    const moved = probe ? Math.round(probe.getBoundingClientRect().top - stood) : 0;
    if (Math.abs(moved) > 1) for (const part of parts(scroller)) playOn(win, part, [{ transform: `translateY(${-moved}px)` }, { transform: 'translateY(0)' }]);
  };

  /** `top`, `end`: where the seen part of the page starts and ends. */
  const fit = ({ top, end }) => {
    if (!root?.isConnected || !typedIn?.isConnected) return;
    const down = scrolledBy(win);
    const stands = (element) => { const box = element.getBoundingClientRect(); return { top: box.top + down, bottom: box.bottom + down }; };
    const scrollers = [];
    for (const element of [root, ...root.querySelectorAll('*')]) {
      if (!(element.offsetHeight >= LOWEST) || element.tagName === 'TEXTAREA' || element.isContentEditable || scrollers.at(-1)?.contains(element)) continue;
      if (/auto|scroll/.test(styleOf(element).overflowY)) scrollers.push(element);
    }
    for (const scroller of scrollers) {
      const box = stands(scroller);
      const [above, below] = [Math.max(0, Math.round(top - box.top)), Math.max(0, Math.round(box.bottom - end))];
      if (above || below || rooms.has(scroller)) makeRoom(scroller, above, below);
    }
  };
  const takeRoom = () => {
    for (const scroller of [...rooms.keys()]) {
      if (scroller.isConnected) endRoom(scroller);
      else rooms.delete(scroller);
    }
  };
  const leave = () => {
    if (!root && !kept.size) return;
    takeRoom();
    restore();
    sizes = new Map();
    root = null;
    typedIn = null;
  };

  return { enter, stand, keepSizes, fit, takeRoom, leave, layerOf: () => root };
}
