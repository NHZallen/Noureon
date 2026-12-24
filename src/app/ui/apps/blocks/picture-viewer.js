// A picture of a panel by itself: it grows out of its place to the whole screen and goes back into it. The other pictures of the panel lie beside it; two fingers, two taps or a double
// click bring it nearer, a pull down puts it back. The page it is from is one press away. Loaded with the first picture somebody opens.

import { button, calmMotion, clamp, el, mark, MARKS } from './dom.js';

const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const MORPH = { duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
const FAR = Object.freeze({ s: 1, x: 0, y: 0 });
const NEAREST = 5;

/** `first`: the picture that was pressed (photo.js). `words`: those of the page (app-words-of-page.js). */
export function enlarge(first, words) {
  const all = [...(first.closest('.aa-body') || document.body).querySelectorAll('.aa-photo')].filter((node) => node.picture?.());
  const list = all.map((node) => node.picture());
  let now = Math.max(0, all.indexOf(first));
  if (!list.length) return;

  // ---- what is on the screen ----
  const dom = el('dialog', 'aa-view');
  const bar = el('div', 'aa-view-bar');
  const close = button('aa-view-close');
  close.append(mark(MARKS.cross));
  close.setAttribute('aria-label', words.close);
  const about = el('div', 'aa-view-about');
  const [title, by] = [el('div', 'aa-view-title'), el('div')];
  about.append(title, by);
  const link = el('a', 'aa-view-page', words.openPage);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  bar.append(close, about, link);
  const track = el('div', 'aa-view-track');
  const slides = list.map((one) => {
    const slide = el('div', 'aa-view-slide');
    const image = el('img');
    image.src = one.src;
    image.alt = one.words || '';
    image.draggable = false;
    slide.append(image);
    track.append(slide);
    return image;
  });
  const count = el('div', 'aa-view-count');
  const [back, on] = [['back', words.previous], ['on', words.next]].map(([name, said]) => { const node = button('aa-view-turn'); node.dataset.way = name; node.append(mark(MARKS[name])); node.setAttribute('aria-label', said); return node; });
  dom.append(bar, track, count, back, on);

  const calm = calmMotion();
  const tell = () => {
    const one = list[now];
    title.textContent = one.words || '';
    by.textContent = [one.from, one.title].filter(Boolean).join(' · ');
    link.href = one.page;
    count.textContent = list.length > 1 ? `${now + 1} / ${list.length}` : '';
    back.disabled = now === 0;
    on.disabled = now === list.length - 1;
  };
  const go = (to, smooth = true) => track.scrollTo({ left: clamp(to, 0, list.length - 1) * track.clientWidth, behavior: smooth && !calm ? 'smooth' : 'instant' });

  // ---- nearer: `s` times as large, moved by x and y, kept inside its own edges ----
  let near = { ...FAR };
  /** How large the picture stands in the frame. */
  const shown = (image) => {
    const box = track.getBoundingClientRect();
    const real = image.naturalWidth / image.naturalHeight || 1;
    const width = Math.min(box.width, box.height * real);
    return { box, width, height: width / real };
  };
  const put = (ms = 0) => {
    const image = slides[now];
    const { box, width, height } = shown(image);
    const [mx, my] = [Math.max(0, (width * near.s - box.width) / 2), Math.max(0, (height * near.s - box.height) / 2)];
    near.x = clamp(near.x, -mx, mx);
    near.y = clamp(near.y, -my, my);
    image.style.transition = ms && !calm ? `transform ${ms}ms ${OUT}` : 'none';
    image.style.transform = near.s === 1 ? '' : `translate(${near.x}px, ${near.y}px) scale(${near.s})`;
    if (near.s > 1) track.dataset.near = '1'; else delete track.dataset.near;
  };
  const zoom = (s, cx, cy, ms) => {
    const box = track.getBoundingClientRect();
    const [px, py] = [cx - box.left - box.width / 2, cy - box.top - box.height / 2];
    const by2 = s / near.s;
    near = s <= 1.02 ? { ...FAR } : { s, x: px - (px - near.x) * by2, y: py - (py - near.y) * by2 };
    put(ms);
  };
  track.addEventListener('scroll', () => {
    const at = Math.round(track.scrollLeft / track.clientWidth);
    if (at === now || !list[at]) return;
    if (near.s > 1) { near = { ...FAR }; put(); }
    now = at;
    tell();
  }, { passive: true });

  // ---- out of its place and back into it ----
  let pulled = 0;
  const morph = (leave) => {
    const image = slides[now];
    const place = list[now].place.getBoundingClientRect();
    const { box, width, height } = shown(image);
    const scale = Math.max(place.width / width, place.height / height);
    const small = { clipPath: `inset(${place.top}px ${innerWidth - place.right}px ${innerHeight - place.bottom}px ${place.left}px round 14px)` };
    const full = { clipPath: 'inset(0px 0px 0px 0px round 0px)' };
    const tiny = { transform: `translate(${place.left + place.width / 2 - (box.left + box.width / 2)}px, ${place.top + place.height / 2 - (box.top + box.height / 2)}px) scale(${scale})` };
    const big = { transform: leave ? `translateY(${pulled}px)` : 'none' };
    const time = { ...MORPH, duration: calm ? 0 : MORPH.duration, fill: leave ? 'both' : 'backwards' };
    image.style.transition = 'none';
    image.animate(leave ? [big, tiny] : [tiny, big], time);
    for (const node of [bar, count]) node.animate(leave ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }], { ...time, duration: time.duration * 0.6 });
    return dom.animate(leave ? [full, small] : [small, full], time);
  };
  let leaving = false;
  const end = () => {
    if (leaving) return;
    leaving = true;
    near = { ...FAR };
    put();
    const { place } = list[now];
    if (!place.isConnected) { dom.close(); return; }
    place.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    morph(true).finished.then(() => dom.close(), () => dom.close());
  };
  close.onclick = end;
  back.onclick = () => go(now - 1);
  on.onclick = () => go(now + 1);
  dom.oncancel = (event) => { event.preventDefault(); end(); };
  dom.onclose = () => dom.remove();
  dom.onkeydown = (event) => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!way) return;
    event.preventDefault();
    go(now + way);
  };

  // ---- fingers ----
  const fingers = new Map();
  let hold = null;
  let tapped = null;
  const spread = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  track.onpointerdown = (event) => {
    if (event.button) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 2) hold = { pinch: spread(), s: near.s };
    else if (fingers.size === 1) hold = { x: event.clientX, y: event.clientY, t: event.timeStamp, from: { ...near }, way: '' };
  };
  track.onpointermove = (event) => {
    if (!fingers.has(event.pointerId) || !hold) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (hold.pinch) {
      if (fingers.size === 2) { const at = spread(); zoom(clamp(hold.s * (at.d / hold.pinch.d), 1, NEAREST), at.x, at.y, 0); }
      return;
    }
    const [dx, dy] = [event.clientX - hold.x, event.clientY - hold.y];
    if (near.s > 1) {
      Object.assign(near, { x: hold.from.x + dx, y: hold.from.y + dy });
      if (Math.hypot(dx, dy) > 6) hold.way = 'pan';
      put();
      return;
    }
    if (!hold.way && Math.hypot(dx, dy) > 6) {
      hold.way = Math.abs(dy) > Math.abs(dx) ? 'down' : 'side';
      if (hold.way === 'down') track.setPointerCapture(event.pointerId);
    }
    if (hold.way !== 'down') return;
    pulled = dy;
    slides[now].style.transition = 'none';
    slides[now].style.transform = `translateY(${pulled}px)`;
  };
  const lift = (event) => {
    if (!fingers.delete(event.pointerId) || !hold || fingers.size) return;
    const { way, t } = hold;
    hold = null;
    if (way === 'down') {
      const speed = Math.abs(pulled) / Math.max(1, event.timeStamp - t);
      if (Math.abs(pulled) > 90 || (Math.abs(pulled) > 20 && speed > 0.4)) { end(); return; }
      pulled = 0;
      slides[now].style.transition = `transform 240ms ${OUT}`;
      slides[now].style.transform = '';
      return;
    }
    if (way || event.type !== 'pointerup') return;
    if (tapped && event.timeStamp - tapped.t < 320 && Math.hypot(event.clientX - tapped.x, event.clientY - tapped.y) < 30) {
      tapped = null;
      zoom(near.s > 1 ? 1 : 2.5, event.clientX, event.clientY, 280);
    } else tapped = { t: event.timeStamp, x: event.clientX, y: event.clientY };
  };
  track.onpointerup = lift;
  track.onpointercancel = lift;

  document.body.append(dom);
  dom.showModal();
  tell();
  go(now, false);
  morph(false);
}
