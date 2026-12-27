// The card of a space in the chat (docs/superpowers/specs/2026-12-27-spaces-design.md, §6): a picture of the space, under it its icon, its name and a "⋯". While the model writes the page the card shows how far
// that is; then the page is run there once, the model is told how that went and how it looks (space-picture.js), and the card keeps a picture of it: nothing of a space runs in a chat that is only read.

import { make } from '../projects/project-parts.js';
import { spacesBeingMade } from './space-events.js';
import { createSpaceFrame, whenSettled } from './space-frame.js';
import { spaceButton, spaceIcon } from './space-parts.js';
import { createMakingBar } from './space-progress-view.js';
import { spaceText } from './space-texts.js';

// The page is drawn as wide as a phone, and the card shows its top.
const WIDTH = 390;
const SHOWN = 300;
const EDGES = Object.freeze({ top: 22, bottom: 0 });
const POSTER_MS = 10 * 60_000;
const FADE_MS = 240;

/**
 * deps: document, language(), client (runtime/spaces/space-client.js), serve(space, name, args), open(space, rect), menu(space, button). Returns { mark(element, message), live(detail), refresh(), stale(id) }.
 */
export function createSpaceCards({ document, language, client, serve, open, menu }) {
  const win = document.defaultView || globalThis;
  const t = (key, values) => spaceText(language(), key, values);
  const posters = new Map();
  const cards = new Set();
  const live = new Map();
  const spaceOf = (id) => (client.known || []).find((one) => one.id === id) || null;
  const posterOf = (space) => { const kept = posters.get(space.id); return kept && kept.stamp === space.updatedAt && Date.now() - kept.at < POSTER_MS ? kept.url : ''; };
  const keepPoster = (space, picture) => {
    const url = `data:${picture.mimeType};base64,${picture.data}`;
    posters.set(space.id, { at: Date.now(), stamp: space.updatedAt, url });
    if (posters.size > 40) posters.delete(posters.keys().next().value);
    return url;
  };

  // The pictures are taken one after the other, only of the cards that are on the screen.
  let busy = Promise.resolve();
  const seen = win.IntersectionObserver ? new win.IntersectionObserver((entries) => { for (const entry of entries) if (entry.isIntersecting) { seen.unobserve(entry.target); entry.target.__spaceCard?.take(); } }, { rootMargin: '200px' }) : null;
  const whenSeen = (card) => { if (seen) seen.observe(card.element); else card.take(); };

  function cardOf(id, hint = {}) {
    const element = make(document, 'div', 'sp-card');
    // (Not the words of the answer: it is not copied with them.)
    element.setAttribute('contenteditable', 'false');
    // (With a light going over it until there is something to see.)
    const shot = make(document, 'button', 'sp-shot sp-glint');
    shot.type = 'button';
    const foot = make(document, 'div', 'sp-foot');
    const words = make(document, 'div', 'sp-words');
    const name = make(document, 'div', 'sp-name');
    const kind = make(document, 'div', 'sp-kind', t('kind'));
    words.append(name, kind);
    let icon = spaceIcon(document, hint.icon);
    const more = spaceButton(document, 'dots', t('more'), () => { const space = spaceOf(card.id); if (space) menu(space, more); }, 'sp-more');
    more.setAttribute('aria-haspopup', 'menu');
    foot.append(icon, words, more);
    element.append(shot, foot);

    const size = () => { const width = shot.clientWidth; if (width) shot.style.setProperty('--sp-scale', String(width / WIDTH)); };
    const resizing = win.ResizeObserver ? new win.ResizeObserver(size) : null;
    resizing?.observe(shot);
    let layer = null;
    let bar = null;
    const unbar = () => { bar?.stop(); bar?.element.remove(); bar = null; };
    /** Puts something into the picture's place, over what is there; that goes once the new one is seen. */
    const show = (node, dispose = () => node.remove()) => {
      const before = layer;
      layer = { node, dispose };
      node.classList.add('sp-layer');
      if (node.parentNode !== shot) shot.append(node);
      size();
      win.requestAnimationFrame(() => node.classList.add('is-shown'));
      win.setTimeout(() => { before?.dispose(); if (layer?.node === node) { shot.classList.remove('sp-glint'); unbar(); } }, FADE_MS + 40);
    };
    const image = (url) => { const node = make(document, 'img'); node.alt = ''; node.decoding = 'async'; node.src = url; return node; };
    const label = (space) => {
      name.textContent = space?.name || '';
      const next = spaceIcon(document, space?.icon);
      icon.replaceWith(next);
      icon = next;
      shot.setAttribute('aria-label', t('open', { name: space?.name || '' }));
    };
    shot.addEventListener('click', () => { const space = spaceOf(card.id); if (space) open(space, shot.getBoundingClientRect()); });

    const card = {
      element, id, working: false,
      paint() {
        const space = spaceOf(card.id);
        if (space) label(space); else if (!card.working) label(hint);
        kind.textContent = card.working ? t('making') : t('kind');
        kind.classList.toggle('is-working', card.working);
        shot.disabled = more.hidden = card.working || !space;
        // (Deleted meanwhile, here or on another device.)
        element.hidden = !card.working && client.known !== null && !space;
        if (!space || card.working) return;
        const url = posterOf(space);
        if (url && layer?.url !== url) { const node = image(url); show(node); layer.url = url; } else if (!url && !card.taking) whenSeen(card);
      },
      /** How far the making of it is (space-events.js), over the place of the picture while there is none yet. */
      progress(entry) {
        if (entry.name || entry.icon) label({ name: entry.name, icon: entry.icon });
        if (layer) return;
        bar ||= createMakingBar({ document, language, className: 'is-card' });
        if (!bar.element.parentNode) shot.append(bar.element);
        bar.show(entry);
      },
      /** Runs the space in the card: resolves { errors, picture, opened } once it has settled, and shows the picture of it. `report({ errors, picture })` is called as soon as both are there. */
      async run(space, { report = null, fresh = false } = {}) {
        const found = await client.open(space.id, { fresh });
        if (!found.ok) { report?.({ errors: [], picture: null }); return false; }
        const errors = [];
        const frame = createSpaceFrame({ document, opened: found.opened, serve: (asked, args) => serve(found.opened.space, asked, args), preview: true, check: true, edges: EDGES, onError: (error) => { if (errors.length < 12) errors.push(error); } });
        frame.element.classList.add('is-page', 'sp-layer');
        const host = element.isConnected ? shot : hidden();
        host.append(frame.element);
        size();
        await whenSettled(frame, { view: win, mostMs: report ? 6000 : 9000 });
        // (The page is not shown: the picture taken of it draws its words a little otherwise (the fonts of the web are not in it), and going from the one to the other was seen as a jump. Only the picture is shown.)
        if (report) report({ errors, picture: await frame.picture({ waitMs: 4500 }) });
        const top = await frame.picture({ scale: 2, height: SHOWN, waitMs: 6000 });
        if (top) {
          const url = keepPoster(found.opened.space, top);
          if (host === shot) { const node = image(url); await node.decode?.().catch(() => {}); show(node); layer.url = url; }
          frame.dispose();
        } else if (host === shot) { frame.tell('still'); show(frame.element, frame.dispose); } else frame.dispose();
        return true;
      },
      take() {
        if (card.taking || !element.isConnected) return;
        card.taking = true;
        busy = busy.then(async () => { const space = spaceOf(card.id); if (space && element.isConnected && !posterOf(space)) await card.run(space); else if (space) card.taking = false; card.paint(); }).catch((error) => console.warn('The picture of a space could not be taken.', error)).finally(() => { card.taking = false; if (!layer && !bar) shot.classList.remove('sp-glint'); });
      },
      dispose() { cards.delete(card); resizing?.disconnect(); seen?.unobserve(element); layer?.dispose(); unbar(); element.remove(); }
    };
    element.__spaceCard = card;
    cards.add(card);
    return card;
  }
  // (The chat of the reply was left: the model is told how its space looks all the same.)
  let place = null;
  const hidden = () => {
    if (!place?.isConnected) { place = make(document, 'div', 'sp-away'); place.setAttribute('aria-hidden', 'true'); document.body.append(place); }
    return place;
  };

  /** The box of the cards in a message, at the end of what the reply says (`over`: it is said; while it is being written its words are drawn again and again, and the box stands after them). */
  const boxOf = (element, { wanted = true, over = false } = {}) => {
    const stack = element?.closest?.('.message-stack') || element?.querySelector?.('.message-stack');
    let box = stack?.querySelector?.('.sp-cards') || null;
    if (!box && stack && wanted) {
      box = make(document, 'div', 'sp-cards');
      const content = [...stack.querySelectorAll('.message-content')].at(-1);
      if (!content) stack.append(box); else if (over) content.append(box); else content.after(box);
    }
    return box;
  };

  return {
    /** Draws the cards of a message that is over. */
    mark(element, message) {
      const updates = [...new Map((message?.metadata?.spaceUpdates || []).filter((one) => one?.id && one.action !== 'delete').map((one) => [one.id, one])).values()];
      const box = boxOf(element, { wanted: updates.length > 0, over: true });
      if (!box) return;
      const had = [...box.children].map((node) => node.__spaceCard).filter(Boolean);
      const wanted = updates.map((one) => { const kept = had.find((card) => card.id === one.id); if (kept) { kept.working = false; return kept; } return cardOf(one.id, one); });
      for (const card of had) if (!wanted.includes(card)) card.dispose();
      for (const card of wanted) if (card.element.parentNode !== box) box.append(card.element);
      if (!wanted.length) { box.remove(); return; }
      for (const card of wanted) card.paint();
    },
    /** What a reply that is being made says of a space it makes (space-events.js). */
    live(detail) {
      if (detail.event !== 'check' && !(detail.event === 'stage' && detail.stage === 'writing')) return;
      const box = boxOf(detail.element);
      let entry = live.get(detail.runId);
      if (!entry) {
        entry = { card: cardOf('', {}) };
        live.set(detail.runId, entry);
        if (live.size > 6) live.delete(live.keys().next().value);
      }
      let { card } = entry;
      // (Another space is begun in the same reply: it has a card of its own.)
      if (detail.event === 'stage' && card.id && detail.id !== card.id) { card.working = false; card.paint(); card = entry.card = cardOf('', {}); }
      if (box && card.element.parentNode !== box) box.append(card.element);
      card.working = true;
      if (detail.event === 'stage') {
        card.paint();
        const at = spacesBeingMade().find((one) => one.runId === detail.runId);
        if (at) card.progress(at);
        return;
      }
      const { id } = detail.space;
      // (A change of a space that has its card in this reply already is run in that card.)
      const other = [...cards].find((one) => one.id === id && one.element.parentNode === box);
      const shown = other || card;
      if (other && other !== card && !card.id) card.dispose();
      entry.card = shown;
      shown.id = id;
      shown.working = true;
      shown.paint();
      const at = spacesBeingMade().find((one) => one.runId === detail.runId);
      if (at) shown.progress(at);
      void shown.run(detail.space, { fresh: true, report: (report) => { void client.report(detail.runId, detail.id, report); } }).catch((error) => { console.warn('A space could not be tried.', error); void client.report(detail.runId, detail.id, { errors: [], picture: null }); }).finally(() => { shown.working = false; shown.paint(); });
    },
    /** The reply is over: a card of a space that was never made goes. */
    over(runId) { const entry = live.get(runId); if (entry && !entry.card.id) entry.card.dispose(); },
    refresh() { for (const card of [...cards]) if (!card.element.isConnected && !card.working) card.dispose(); else card.paint(); },
    /** The space was open and may look different now: its picture is taken again when it is seen. */
    stale(id) { posters.delete(id); for (const card of cards) if (card.id === id) card.paint(); },
    posterOf
  };
}
