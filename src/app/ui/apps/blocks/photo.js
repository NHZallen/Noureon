// A picture from the web. The program only says what it wants to see (`find`); the page looks for it and knows where it came from (app-host.js, runtime/messages/panel-pictures.js).
//
// While it is looked for the waiting shape stands in its place, and then opens into it. When there is none, or no search key to look with, there is no picture and no empty frame:
// what stood in its place closes, and the words that came with it stay.

import { createWaitingShape } from '../../waiting/waiting-shape.js';
import { button, calmMotion, chosenMark, clamp, el, fill, flag } from './dom.js';

const RATIOS = { square: 1, tall: 0.75, wide: 1.6 };
/** A picture by itself comes this near to its own form, whatever was asked for: a cat keeps its head. (In a row to swipe it keeps its own form, beside others the one asked for.) */
const NEAR = 1.4;
/** The words of a program that change while somebody types are looked for when they have rested. */
const REST_MS = 700;
/** A picture that comes sooner than this is waited for without a word. */
const SHORT_MS = 120;
const OPEN = { duration: 520, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };
const CLOSE = { duration: 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };

/** `there(shown)` is told whether there is a picture (or one is being looked for). */
export function photo(app, there = () => {}) {
  const dom = el('div', 'aa-photo');
  const frame = el('div', 'aa-photo-frame');
  const open = button('aa-photo-open');
  const from = el('a', 'aa-photo-from');
  const words = el('div', 'aa-photo-words');
  from.target = '_blank';
  from.rel = 'noopener noreferrer';
  frame.append(open, from, chosenMark());
  dom.append(frame, words);
  let p = {};
  let wanted = null;
  let found = null;
  let shape = null;
  let timer = 0;

  open.onclick = () => {
    if (p.onClick) { app.press(p.onClick); return; }
    if (found) void import('./picture-viewer.js').then(({ enlarge }) => enlarge(dom, app.words));
  };
  /** For the viewer: what this picture is, or nothing when it is not one to look at. */
  dom.picture = () => (found && !p.onClick ? { ...found, words: p.label || p.alt || p.find, place: frame } : null);

  const stand = (state) => { dom.dataset.state = state; dom.hidden = state === 'none'; there(state !== 'none'); };
  const none = () => {
    clearTimeout(timer);
    const before = frame.offsetHeight;
    const wasWaiting = Boolean(shape);
    shape = null;
    found = null;
    from.hidden = true;
    if (!wasWaiting || !before || calmMotion() || !frame.animate) { open.replaceChildren(); stand('none'); return; }
    // The place closes little by little; what stands below comes up with it.
    frame.animate([{ height: `${before}px`, minHeight: 0, aspectRatio: 'auto', opacity: 1, overflow: 'clip' }, { height: 0, minHeight: 0, aspectRatio: 'auto', opacity: 0, overflow: 'clip' }], CLOSE).onfinish = () => { if (!found && !shape) { open.replaceChildren(); stand('none'); } };
  };
  const wait = () => {
    if (shape) return;
    found = null;
    form();
    shape = createWaitingShape(document);
    open.replaceChildren(shape);
    from.hidden = true;
    stand('waiting');
  };
  const form = () => {
    const asked = RATIOS[p.ratio] || 4 / 3;
    const own = found ? found.width / found.height : asked;
    Object.entries({ asked, near: clamp(own, asked / NEAR, asked * NEAR), own: clamp(own, 0.7, 1.7) }).forEach(([name, value]) => dom.style.setProperty(`--${name}`, value.toFixed(3)));
  };
  const show = (one) => {
    const mine = wanted;
    const image = el('img');
    image.alt = '';
    image.draggable = false;
    image.width = one.width;
    image.height = one.height;
    const put = () => {
      if (wanted !== mine || image.parentNode) return;
      clearTimeout(timer);
      const gone = shape;
      shape = null;
      found = one;
      form();
      open.append(image);
      stand('there');
      from.textContent = one.from;
      from.href = one.page;
      from.setAttribute('aria-label', `${app.words.source}: ${one.from}`);
      from.hidden = false;
      const others = [...open.children].filter((node) => node !== image);
      if (!gone || calmMotion() || !image.animate) { others.forEach((node) => node.remove()); return; }
      from.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], OPEN);
      image.animate([{ clipPath: 'circle(12% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }], OPEN).onfinish = () => others.forEach((node) => node.remove());
    };
    image.onerror = () => { if (wanted === mine) none(); };
    image.onload = put;
    image.src = one.src;
    // One that was fetched before (panel-images.js) is there at once. The one shown so far is of other words: it does not stay for long.
    if (image.complete && image.naturalWidth) put(); else if (!shape) timer = setTimeout(() => { if (wanted === mine && !image.parentNode && dom.isConnected) wait(); }, SHORT_MS);
  };
  const take = (answer) => {
    const mine = wanted;
    if (!answer) { none(); return; }
    if (typeof answer.then !== 'function') { show(answer); return; }
    wait();
    void answer.then((one) => { if (wanted !== mine) return; if (one) show(one); else none(); });
  };

  stand('none');
  return {
    dom,
    set: (props) => {
      p = props;
      form();
      flag(dom, 'pick', p.onClick);
      fill(words, p.words === false ? '' : p.label);
      open.setAttribute('aria-label', String(p.label || p.alt || p.find || ''));
      if (p.onClick) open.setAttribute('aria-pressed', String(Boolean(p.selected))); else open.removeAttribute('aria-pressed');
      flag(dom, 'chosen', p.onClick && p.selected);
      const next = String(p.find ?? p.alt ?? p.label ?? '').trim();
      if (next === wanted) return;
      const first = wanted === null;
      wanted = next;
      clearTimeout(timer);
      const known = next ? app.picture(next, { look: first }) : null;
      if (known !== undefined) { take(known); return; }
      // Nobody has looked for these words: they may be changing under the hand of somebody who types.
      if (found) wait();
      timer = setTimeout(() => take(app.picture(next)), REST_MS);
    }
  };
}
