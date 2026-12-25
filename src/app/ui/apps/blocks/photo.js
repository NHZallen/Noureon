// A picture from the web. The program only says what it wants to see (`find`); the page looks for it and knows where it came from (app-host.js, runtime/messages/panel-pictures.js).
//
// While it is looked for the waiting shape stands in its place, and then opens into it. When there is none, or no search key to look with, there is no picture and no empty frame:
// what stood in its place closes, and the words that came with it stay.
//
// Beside the words of something to choose the picture opens and the words choose. Where the picture itself is what is chosen it is only chosen: no button on it (Allen, 2026-12-25).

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
/** One picture after another in the same place: the new one comes up over the old one, which stays under it until then. */
const CHANGE = { duration: 240, easing: 'ease' };
const CLOSE = { duration: 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };

let viewer = null;
const loadViewer = () => (viewer ||= Promise.all([import('../../viewer/picture-viewer.js'), import('../../viewer/picture-viewer.css').catch(() => {})]).then(([module]) => module).catch((error) => { viewer = null; throw error; }));

const openInViewer = (what) => loadViewer().then(({ openPictures }) => openPictures(what));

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

  const enlarge = () => {
    const all = [...(dom.closest('.aa-body') || document).querySelectorAll('.aa-photo')].filter((node) => node.picture?.());
    void (app.enlarge || openInViewer)({ pictures: all.map((node) => node.picture()), at: all.indexOf(dom) });
  };
  /** What it stands in and is pressed as a whole, when nothing but pictures stands there: then they are what is chosen. */
  const fieldOfPictures = () => {
    const field = dom.closest('.aa-touch');
    const long = (nodes) => [...nodes].reduce((sum, node) => sum + node.textContent.trim().length, 0);
    return field && long([field]) === long(field.querySelectorAll('.aa-photo-frame, .aa-photo-place > [hidden]')) ? field : null;
  };
  open.onclick = () => {
    if (p.onClick) app.press(p.onClick);
    else if (fieldOfPictures()) fieldOfPictures().click();
    else if (found) enlarge();
  };
  // It begins to load when the finger comes down, so that it is there when it is lifted.
  open.onpointerdown = () => { if (found && !p.onClick) void loadViewer().catch(() => {}); };
  /** For the viewer (ui/viewer/picture-viewer.js): what this picture is, or nothing when it is not one to look at. */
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
    const old = [...open.children];
    open.append(shape);
    old.forEach((node) => { if (calmMotion() || !node.animate) node.remove(); else node.animate({ opacity: 0 }, CHANGE).onfinish = () => node.remove(); });
    from.hidden = true;
    stand('waiting');
  };
  /** The form of the first picture stays when others follow in its place: what stands below does not go up and down with every press. */
  let own = 0;
  const form = () => {
    const asked = RATIOS[p.ratio] || 4 / 3;
    own ||= found ? found.width / found.height : 0;
    Object.entries({ asked, near: clamp(own || asked, asked / NEAR, asked * NEAR), own: clamp(own || asked, 0.7, 1.7) }).forEach(([name, value]) => dom.style.setProperty(`--${name}`, value.toFixed(3)));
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
      const alone = () => others.forEach((node) => node.remove());
      if (!others.length || calmMotion() || !image.animate) { alone(); return; }
      if (gone) from.animate([{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }], OPEN);
      // It comes up when it is unpacked: until then the one before is seen, so nothing blinks and nothing is cut off.
      image.style.opacity = 0;
      void Promise.resolve(image.decode?.()).catch(() => {}).then(() => {
        image.style.opacity = '';
        (gone ? image.animate([{ clipPath: 'circle(12% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }], OPEN) : image.animate({ opacity: [0, 1] }, CHANGE)).onfinish = alone;
      });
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
      const name = String(p.label || p.alt || p.find || '');
      open.setAttribute('aria-label', p.onClick ? name : `${app.words.larger}: ${name}`);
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
