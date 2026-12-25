// A picture, a GIF or a video by itself, on black: every one in the app is looked at here (those of messages, files and projects: runtime/messages/media-preview-lifecycle.js; those the model made:
// runtime/images/; those of a panel: ui/apps/blocks/photo.js). It grows out of its place in the page and goes back into it (viewer-motion.js). Above it the buttons that share and save it, and for a
// picture from the web the site it is from (a press opens that page); below it our own message box, to ask about it in the conversation it stands in (viewer-ask.js). The others of its place lie
// beside it, a swipe away. Two fingers, two taps or a double click bring a picture nearer, a pull up or down puts it back. Loaded, with its styles, with the first one somebody opens.

import { accentForDarkTheme, getTextColorForBackground } from '../../../utils/color-contrast.js';
import { siteIconUrl } from '../../../shared/run-record/site-icon.js';
import { calmMotion } from '../waiting/calm-motion.js';
import { scrolledBy, slidesForKeyboard } from '../motion/phone-slide.js';
import { createAskBox } from './viewer-ask.js';
import { GROW, LARGE, SHRINK, asItStands, overPlace } from './viewer-motion.js';
import { clamp, make, press } from './viewer-parts.js';
import { createPictureFile } from './picture-file.js';
import { getViewerWords } from './viewer-words.js';

const OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const FAR = Object.freeze({ s: 1, x: 0, y: 0 });
const NEAREST = 5;
/** A small picture is not blown up more than this. */
const MOST = 1.6;
/** It is unpacked before it moves (it is there already, small); one that takes longer is not waited for. */
const UNPACK_MS = 240;
const VIDEO_MS = 600;
const isVideo = (one) => /^video\//i.test(one.type || '');
const isDrawing = (one) => /svg/i.test(one.type || '');

/**
 * `pictures`: [{ src, width, height, place }], `place` being the element of the page it stands in; one from the web also has { words, title, from (its site), page }, one of the person's own or
 * of the model { name, type, share }: its file name, its kind, and whether it may be shared. `at`: the one that was pressed. `gifSpeed`: the name of the button for the speed of a GIF.
 * What is asked about it is the business of the page: it answers the event `noureon:viewer-asks` ({ place }) with `detail.asking` = { takes, changes, read(file), camera({ take, fail }) or null,
 * send({ text, files, picture }) }. Where nobody answers (a shared page, the conversation of someone else, a file that is not sent yet) there is no box.
 */
export async function openPictures({ pictures, at = 0, language, gifSpeed = '', navigator: nav = globalThis.navigator, FileCtor = globalThis.File }) {
  if (!pictures.length || document.querySelector('.pv')) return;
  const words = getViewerWords(language || document.documentElement.lang);
  const calm = calmMotion() || document.documentElement.dataset.motion === 'reduced';
  let now = clamp(at, 0, pictures.length - 1);

  // ---- what is on the screen ----
  const dom = make('dialog', 'pv');
  dom.tabIndex = -1;
  const veil = make('div', 'pv-veil');
  const seen = make('div', 'pv-seen');
  const track = make('div', 'pv-track');
  /** What moves: a box with the picture in it, and what lies on the picture. */
  const images = pictures.map((one) => {
    const [slide, room, shot, seenThing] = [make('div', 'pv-slide'), make('div', 'pv-room'), make('div', 'pv-shot'), make(isVideo(one) ? 'video' : 'img')];
    const form = (width, height) => {
      if (!width || !height) return;
      shot.style.setProperty('--form', (width / height).toFixed(5));
      shot.style.setProperty('--most', isDrawing(one) || isVideo(one) ? '100cqw' : `${Math.round(width * MOST)}px`);
    };
    const small = one.place?.querySelector?.('img, video') || one.place;
    form(one.width || small?.naturalWidth || small?.videoWidth || 1, one.height || small?.naturalHeight || small?.videoHeight || 1);
    if (isVideo(one)) {
      Object.assign(seenThing, { controls: true, playsInline: true, preload: 'auto', onloadedmetadata: () => form(seenThing.videoWidth, seenThing.videoHeight) });
      seenThing.setAttribute('aria-label', one.name || '');
    } else Object.assign(seenThing, { alt: one.words || one.title || one.name || '', draggable: false, onload: () => { if (!one.width) form(seenThing.naturalWidth, seenThing.naturalHeight); } });
    seenThing.src = one.src;
    shot.append(seenThing);
    room.append(shot);
    slide.append(room);
    track.append(slide);
    return shot;
  });
  const bar = make('div', 'pv-bar');
  const close = press('pv-round pv-close', words.close, 'close');
  const about = make('a', 'pv-about');
  Object.assign(about, { target: '_blank', rel: 'noopener noreferrer' });
  const [site, title] = [make('span', 'pv-site'), make('span', 'pv-title')];
  about.append(site, title);
  const [share, save] = [press('pv-round pv-share', words.share, 'share'), press('pv-round pv-save', words.download, 'save')];
  const tools = make('div', 'pv-tools');
  tools.append(share, save);
  bar.append(close, about, tools);
  const [back, on] = [['back', words.previous, -1], ['on', words.next, 1]].map(([name, label, way]) => { const node = press('pv-round pv-turn', label, name); node.dataset.way = name; node.onclick = () => go(now + way); return node; });
  const foot = make('div', 'pv-foot');
  seen.append(track, bar, back, on, foot);
  dom.append(veil, seen);
  // Black in both themes, so the accent is the one of the dark theme.
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--button-primary-bg').trim();
  const shown = document.documentElement.dataset.theme === 'dark' ? accent : accentForDarkTheme(accent);
  if (shown) { dom.style.setProperty('--pv-accent', shown); dom.style.setProperty('--pv-on-accent', getTextColorForBackground(shown)); }

  const files = pictures.map((one) => createPictureFile(one, { navigator: nav, FileCtor }));
  const asks = new CustomEvent('noureon:viewer-asks', { bubbles: true, detail: { place: pictures[now].place } });
  (pictures[now].place?.isConnected ? pictures[now].place : document).dispatchEvent(asks);
  const { asking } = asks.detail;
  const box = asking && createAskBox({
    takes: asking.takes,
    read: asking.read,
    camera: asking.camera,
    words,
    send: async ({ text, files: added }) => {
      const one = pictures[now];
      const file = asking.takes.pictures && !isVideo(one) ? await files[now].ready().catch(() => null) : null;
      leave('gone');
      await asking.send({ text, files: added, picture: { ...one, video: isVideo(one), file } });
    }
  });
  if (box) foot.append(box.dom);

  // ---- which one ----
  /** The place of the one that is looked at is empty: it is here. */
  let emptied = null;
  const empty = (place) => {
    if (emptied) emptied.style.visibility = '';
    emptied = place || null;
    if (emptied) emptied.style.visibility = 'hidden';
  };
  const tell = () => {
    const one = pictures[now];
    about.hidden = !one.page;
    if (one.page) {
      about.href = one.page;
      about.setAttribute('aria-label', `${words.openPage}: ${one.from || one.page}`);
      const host = URL.canParse?.(one.page) ? new URL(one.page).hostname : '';
      const small = make('img');
      Object.assign(small, { alt: '', src: siteIconUrl(host), onerror: () => small.remove() });
      site.replaceChildren(...(host ? [small] : []), make('span', '', one.from || host));
    }
    title.textContent = one.title || one.words || '';
    title.hidden = !title.textContent;
    share.hidden = !one.share || typeof nav.share !== 'function';
    box?.about(isVideo(one) ? words.askVideo : asking.changes ? words.change : words.ask);
    dom.setAttribute('aria-label', one.words || title.textContent || one.name || '');
    back.disabled = now === 0;
    on.disabled = now === pictures.length - 1;
  };
  let making = 0;
  // (One of the person's own is there in full already: it is made into a file when a button is pressed down.)
  const settle = () => { clearTimeout(making); if (!pictures[now].name) making = setTimeout(() => { void files[now].ready().catch(() => {}); }, 300); };
  const go = (to, smooth = true) => track.scrollTo({ left: clamp(to, 0, pictures.length - 1) * track.clientWidth, behavior: smooth && !calm ? 'smooth' : 'instant' });
  track.addEventListener('scroll', () => {
    const next = Math.round(track.scrollLeft / track.clientWidth);
    if (next === now || !pictures[next] || leaving || !track.clientWidth) return;
    near = { ...FAR };
    put(images[now]);
    images[now].querySelector('video')?.pause();
    now = next;
    tell();
    settle();
    // Behind the black the row of the page goes along, so the picture has a place to go back to.
    const { place } = pictures[now];
    if (place?.isConnected) place.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    empty(place);
  }, { passive: true });

  // ---- nearer: `s` times as large, moved by x and y, kept inside its own edges ----
  let near = { ...FAR };
  /** Where the picture stands by itself: without what a hand has done to it. */
  const standing = (image = images[now]) => {
    const room = image.parentNode.getBoundingClientRect();
    // (Its own size, to a part of a pixel; `getBoundingClientRect` would take in what a hand has done.)
    const [width, height] = ['width', 'height'].map((side) => parseFloat(getComputedStyle(image)[side]) || 0);
    return { left: room.left + (room.width - width) / 2, top: room.top + (room.height - height) / 2, width, height };
  };
  const put = (image = images[now], ms = 0) => {
    const frame = track.getBoundingClientRect();
    const [mx, my] = [Math.max(0, (image.offsetWidth * near.s - frame.width) / 2), Math.max(0, (image.offsetHeight * near.s - frame.height) / 2)];
    near.x = clamp(near.x, -mx, mx);
    near.y = clamp(near.y, -my, my);
    image.style.transition = ms && !calm ? `transform ${ms}ms ${OUT}` : 'none';
    image.style.transform = near.s === 1 ? '' : `translate(${near.x}px, ${near.y}px) scale(${near.s})`;
    seen.classList.toggle('is-near', near.s > 1);
  };
  const zoom = (s, cx, cy, ms = 0) => {
    const { left, top, width, height } = standing();
    const [px, py] = [cx - left - width / 2, cy - top - height / 2];
    const by = s / near.s;
    near = s <= 1.02 ? { ...FAR } : { s, x: px - (px - near.x) * by, y: py - (py - near.y) * by };
    put(images[now], ms);
  };

  // ---- out of its place and back into it ----
  let leaving = false;
  const chrome = [bar, foot, back, on];
  const fade = (nodes, frames, time) => nodes.forEach((node) => node.animate(frames, { fill: leaving ? 'both' : 'backwards', easing: 'ease-out', ...time, duration: calm ? 0 : time.duration }));
  const enter = () => {
    const image = images[now];
    const { place } = pictures[now];
    const start = calm ? null : overPlace(standing(image), place);
    empty(place);
    fade([veil], { opacity: [0, 1] }, { duration: start ? 260 : 200 });
    fade(chrome, { opacity: [0, 1] }, { duration: 200, delay: calm ? 0 : 120 });
    image.animate(start ? [start, LARGE] : { opacity: [0, 1] }, start ? GROW : { duration: calm ? 0 : 200, easing: 'ease-out' });
  };
  const gone = () => {
    empty(null);
    watch.disconnect();
    clearTimeout(making);
    box?.end();
    images.forEach((shot) => { const video = shot.querySelector('video'); if (video) { video.pause(); video.removeAttribute('src'); video.load(); } });
    if (dom.open) dom.close();
    dom.remove();
  };
  /** `how`: 'back' into its place, or 'gone' (it goes where it is: something was asked, the chat goes on). */
  function leave(how = 'back') {
    if (leaving) return;
    leaving = true;
    box?.rest();
    const image = images[now];
    image.querySelector('video')?.pause();
    const { place } = pictures[now];
    const from = asItStands(image);
    const dark = Number(getComputedStyle(veil).opacity);
    image.getAnimations().forEach((one) => one.cancel());
    Object.assign(image.style, { transition: 'none', transform: '' });
    // (On its way back it leaves from its own place; going away where it is, it stays there.)
    if (how === 'back') Object.assign(track.style, { transition: 'none', transform: '' });
    const end = how === 'back' && !calm ? overPlace(standing(image), place) : null;
    dom.classList.add('is-leaving');
    fade(chrome, { opacity: 0 }, { duration: 120 });
    fade([veil], { opacity: [dark, 0] }, { duration: end ? 260 : 180 });
    const last = image.animate(end ? [from, end] : [{ ...from, opacity: 1 }, { ...from, opacity: 0 }], { ...(end ? SHRINK : { duration: calm ? 0 : 180, easing: 'ease-out' }), fill: 'both' });
    last.finished.catch(() => {}).then(() => {
      gone();
      // What stood on the small picture (its source, its tick) comes back over it.
      if (end) for (const node of place.children) if (!node.matches('img, video') && !node.querySelector('img, video')) node.animate({ opacity: [0, getComputedStyle(node).opacity] }, { duration: 160, easing: 'ease-out' });
    });
  }
  close.onclick = () => leave();
  for (const node of [save, share]) node.onpointerdown = () => { void files[now].ready().catch(() => {}); };
  save.onclick = () => { void files[now].save(); };
  // (Closing the sheet without choosing anything is no mistake.)
  share.onclick = () => { void files[now].share().catch((error) => { if (error?.name !== 'AbortError') console.warn('Sharing did not work.', error); }); };
  dom.oncancel = (event) => { event.preventDefault(); if (!box?.shut()) leave(); };
  // (Pressed twice, Escape closes a dialog without asking.)
  dom.onclose = () => { if (!leaving) { leaving = true; gone(); } };
  dom.onkeydown = (event) => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!way || box?.typing() || event.target.tagName === 'VIDEO') return;
    event.preventDefault();
    go(now + way);
  };
  dom.addEventListener('pointerdown', (event) => { if (!event.target.closest('.pv-menu, .pv-add')) box?.shut(); });

  // ---- the keyboard comes and goes, the box grows, the phone is turned: what stands moves to where it stands then ----
  let before = null;
  // (An iPhone carries it all up and down by itself, so there only what moves on the page counts: features/viewport-lock.js.)
  const carried = slidesForKeyboard(globalThis);
  const measure = () => ({ image: standing(), foot: foot.getBoundingClientRect().bottom, wide: seen.clientWidth, slid: carried ? -scrolledBy(globalThis) : globalThis.visualViewport?.offsetTop || 0 });
  const watch = new ResizeObserver(() => {
    seen.style.setProperty('--pv-foot', `${foot.offsetHeight}px`);
    if (track.clientWidth && Math.abs(track.scrollLeft - now * track.clientWidth) > 1 && before?.wide !== seen.clientWidth) go(now, false);
    const [then, here] = [before, measure()];
    before = here;
    if (!then || leaving || calm || then.wide !== here.wide || near.s > 1) return;
    const slid = here.slid - then.slid;
    const [a, b] = [then.image, here.image];
    const [dy, ds] = [a.top + a.height / 2 + slid - b.top - b.height / 2, a.height / (b.height || 1)];
    if (!track.style.transform && (Math.abs(dy) > 1 || Math.abs(ds - 1) > 0.01)) images[now].animate([{ transform: `translate(0px, ${dy}px) scale(${ds})` }, { transform: 'translate(0px, 0px) scale(1)' }], { duration: 280, easing: GROW.easing });
    const down = then.foot + slid - here.foot;
    if (Math.abs(down) > 1) foot.animate([{ transform: `translateY(${down}px)` }, { transform: 'none' }], { duration: 280, easing: GROW.easing });
  });

  // There the picture is carried out of sight: it comes into what is left above the box, as large as fits, and is on its way back to its place as soon as the box is left.
  dom.addEventListener('keyboardroom', ({ detail }) => {
    if (leaving || near.s > 1) return;
    const was = track.style.transform;
    if (!detail.bottom) {
      track.style.transform = '';
      return;
    }
    Object.assign(track.style, { transition: 'none', transform: '' });
    const [picture, frame] = [standing(), track.getBoundingClientRect()];
    const down = scrolledBy(globalThis);
    const [from, to] = [detail.top + 12, foot.getBoundingClientRect().top + down - 12];
    const s = Math.min(1, Math.max(0.2, (to - from) / picture.height));
    const middle = picture.top + picture.height / 2;
    Object.assign(track.style, { transform: was, transformOrigin: `${picture.left + picture.width / 2 - frame.left}px ${middle - frame.top}px` });
    void track.offsetWidth;
    Object.assign(track.style, { transition: calm ? 'none' : `transform 280ms ${GROW.easing}`, transform: `translateY(${(from + to) / 2 - middle - down}px) scale(${s})` });
  });

  // ---- fingers ----
  const fingers = new Map();
  let hold = null;
  let tapped = null;
  let pulled = null;
  const spread = () => { const [a, b] = [...fingers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const pull = (x, y) => {
    pulled = { x, y };
    const far = Math.min(1, Math.abs(y) / (seen.clientHeight * 0.6));
    images[now].style.transition = 'none';
    images[now].style.transform = `translate(${x}px, ${y}px) scale(${1 - far * 0.2})`;
    veil.getAnimations().forEach((one) => one.cancel());
    veil.style.opacity = 1 - far * 0.75;
    seen.classList.add('is-pulled');
  };
  const letGo = () => {
    pulled = null;
    put(images[now], 260);
    veil.animate({ opacity: [veil.style.opacity, 1] }, { duration: 200, easing: 'ease-out' });
    veil.style.opacity = '';
    seen.classList.remove('is-pulled');
  };
  track.onpointerdown = (event) => {
    if (event.button || leaving || event.target.closest('button')) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 2) { if (pulled) letGo(); hold = isVideo(pictures[now]) ? null : { pinch: spread(), s: near.s }; } else if (fingers.size === 1) hold = { x: event.clientX, y: event.clientY, t: event.timeStamp, from: { ...near }, way: '', typing: box?.typing() };
  };
  track.onpointermove = (event) => {
    if (!fingers.has(event.pointerId) || !hold || leaving) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (hold.pinch) {
      if (fingers.size === 2) { const middle = spread(); zoom(clamp(hold.s * (middle.d / hold.pinch.d), 1, NEAREST), middle.x, middle.y); }
      return;
    }
    const [dx, dy] = [event.clientX - hold.x, event.clientY - hold.y];
    if (near.s > 1) {
      if (Math.hypot(dx, dy) > 6 && !hold.way) { hold.way = 'pan'; track.setPointerCapture(event.pointerId); }
      Object.assign(near, { x: hold.from.x + dx, y: hold.from.y + dy });
      put();
      return;
    }
    if (!hold.way && Math.hypot(dx, dy) > 6) {
      hold.way = event.pointerType !== 'mouse' && Math.abs(dy) > Math.abs(dx) ? 'down' : 'side';
      if (hold.way === 'down') { track.setPointerCapture(event.pointerId); box?.rest(); }
    }
    if (hold.way === 'down') pull(dx * 0.6, dy);
  };
  const lift = (event) => {
    if (!fingers.delete(event.pointerId) || !hold || fingers.size) return;
    const { way, t, typing } = hold;
    hold = null;
    if (way === 'down') {
      const speed = Math.abs(pulled?.y || 0) / Math.max(1, event.timeStamp - t);
      if (Math.abs(pulled?.y || 0) > 90 || (Math.abs(pulled?.y || 0) > 20 && speed > 0.4)) leave(); else letGo();
      return;
    }
    if (way || event.type !== 'pointerup') return;
    const onPicture = event.target.closest('.pv-shot');
    // Beside the picture: first the keyboard goes, then (with a mouse) the picture.
    if (typing) { box.rest(); return; }
    if (!onPicture) { if (event.pointerType === 'mouse') leave(); return; }
    if (isVideo(pictures[now])) return;
    if (tapped && event.timeStamp - tapped.t < 320 && Math.hypot(event.clientX - tapped.x, event.clientY - tapped.y) < 30) {
      tapped = null;
      zoom(near.s > 1 ? 1 : 2.5, event.clientX, event.clientY, 280);
    } else tapped = { t: event.timeStamp, x: event.clientX, y: event.clientY };
  };
  track.onpointerup = lift;
  track.onpointercancel = lift;
  // Two fingers on the pad of a computer.
  track.addEventListener('wheel', (event) => { if (!event.ctrlKey || isVideo(pictures[now])) return; event.preventDefault(); zoom(clamp(near.s * Math.exp(-event.deltaY / 100), 1, NEAREST), event.clientX, event.clientY); }, { passive: false });

  // ---- there it is ----
  const first = images[now].firstChild;
  const video = isVideo(pictures[now]);
  const unpacked = video ? new Promise((done) => { if (first.readyState > 1) done(); else first.addEventListener('loadeddata', done, { once: true }); }) : first.decode().catch(() => {});
  await Promise.race([unpacked, new Promise((done) => { setTimeout(done, video ? VIDEO_MS : UNPACK_MS); })]);
  if (document.querySelector('.pv')) return;
  document.body.append(dom);
  dom.showModal();
  dom.focus({ preventScroll: true });
  tell();
  seen.style.setProperty('--pv-foot', `${foot.offsetHeight}px`);
  go(now, false);
  before = measure();
  watch.observe(seen);
  watch.observe(foot);
  enter();
  settle();
  if (video) void first.play()?.catch?.(() => {});
  pictures.forEach((one, index) => {
    if (!/gif/i.test(one.type || '')) return;
    void import('../../runtime/images/gif-speed.js').then(({ attachGifSpeed }) => attachGifSpeed({
      document, host: images[index], image: images[index].firstChild, getSource: async () => one.src, label: gifSpeed,
      // Saved and shared it has the speed that was chosen.
      onRetimed: (blob) => files[index].instead(blob)
    }));
  });
}
