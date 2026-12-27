// The card of a space in the chat (docs/superpowers/specs/2026-12-27-spaces-design.md, §6): the space itself, running and small, under it its icon, its name and a "⋯". While a reply makes or changes the space the
// card shows how far that is and never the page (the old one or the half made one); when it is made, the model is told how it went and how it looks (space-picture.js, run out of sight). The page runs only while its
// card is in sight (and a little after), and nothing that costs the person or writes in their name happens in it (space-bridge.js, `preview`); a press on it opens the space.

import { make } from '../projects/project-parts.js';
import { spacesBeingMade } from './space-events.js';
import { createSpaceFrame, whenSettled } from './space-frame.js';
import { spaceButton, spaceIcon } from './space-parts.js';
import { createMakingBar } from './space-progress-view.js';
import { spaceText } from './space-texts.js';

// The page is drawn as wide as a phone, and the card shows its top.
const WIDTH = 390;
const EDGES = Object.freeze({ top: 22, bottom: 0 });
const FADE_MS = 240;
const SETTLE_MS = 6000;
// A page that went out of sight runs so long, then it is stopped; it begins again when it is seen.
const KEEP_MS = 30_000;
// What a background program changed comes into a page that is seen as into the open one.
const JOB_LATE_MS = 12_000;
const LEAST_WAIT_MS = 15_000;
const MOST_WAIT_MS = 10 * 60_000;

/**
 * deps: document, language(), client (runtime/spaces/space-client.js), serve(space, name, args), open(space, rect), menu(space, button). Returns { mark(element, message), live(detail), over(runId), refresh(), stale(id), cover(on) }.
 */
export function createSpaceCards({ document, language, client, serve, open, menu }) {
  const win = document.defaultView || globalThis;
  const t = (key, values) => spaceText(language(), key, values);
  const cards = new Set();
  const live = new Map();
  const spaceOf = (id) => (client.known || []).find((one) => one.id === id) || null;
  const seen = win.IntersectionObserver ? new win.IntersectionObserver((entries) => { for (const entry of entries) entry.target.__spaceCard?.see(entry.isIntersecting); }, { rootMargin: '200px' }) : null;
  // (What lies over the chat on a phone, the open space or the left menu: what runs in the cards rests meanwhile.)
  const over = new Set();

  function cardOf(id, hint = {}) {
    const element = make(document, 'div', 'sp-card');
    // (Not the words of the answer: it is not copied with them.)
    element.setAttribute('contenteditable', 'false');
    const shot = make(document, 'button', 'sp-shot');
    shot.type = 'button';
    // (With a light going over it until there is something to see. It is a layer of its own: no button of the app has a picture as its ground (settings.css), so the light on the button itself is not drawn.)
    const light = make(document, 'span', 'sp-light glint');
    light.setAttribute('aria-hidden', 'true');
    shot.append(light);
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
    // The page that runs here: { frame, version (of the space it was made from) }.
    let running = null;
    let inView = !seen;
    let starting = false;
    let again = false;
    let sleeping = null;
    let following = null;
    // A space a reply is making or changing now (space-events.js).
    const making = () => (card.id ? spacesBeingMade().find((one) => one.spaceId === card.id) || null : null);
    const busy = () => card.working || Boolean(making());
    const awake = () => inView && !over.size && !busy();
    // (A run that was begun before the card was hushed is of a page that is not to be seen.)
    let turn = 0;
    /** Nothing of the page is shown: its place with the light on it, for the bar. */
    const hush = () => {
      turn += 1;
      starting = false;
      win.clearTimeout(sleeping);
      win.clearTimeout(following);
      sleeping = null;
      running?.frame.dispose();
      running = null;
      layer?.dispose();
      layer = null;
      light.hidden = false;
    };
    /** Stopped: it begins again, under the light, when it is seen. */
    const stop = () => {
      sleeping = null;
      if (awake()) return;
      running?.frame.dispose();
      running = null;
      layer?.dispose();
      layer = null;
      light.hidden = false;
    };
    /** In sight: it runs (from the start if it does not, or if the space is another one now). Out of sight: it rests, and after a while stops. */
    const rouse = () => {
      const space = spaceOf(card.id);
      if (busy()) return;
      if (!awake()) {
        win.clearTimeout(following);
        if (running && !sleeping) { running.frame.rest(); sleeping = win.setTimeout(stop, KEEP_MS); }
        return;
      }
      if (sleeping) { win.clearTimeout(sleeping); sleeping = null; running?.frame.wake(); follow(); }
      if (!space || starting || (running && !again && running.version === space.updatedAt)) return;
      const fresh = again || Boolean(running);
      again = false;
      void card.run(space, { fresh }).catch((error) => { console.warn('A space could not be shown in its card.', error); light.hidden = true; });
    };
    /** What its background program wrote comes into the page that is seen. */
    const follow = () => {
      win.clearTimeout(following);
      const space = spaceOf(card.id);
      if (!space?.job || !running || !awake()) return;
      const next = space.job.nextRunAt ? Date.parse(space.job.nextRunAt) - Date.now() + JOB_LATE_MS : MOST_WAIT_MS;
      following = win.setTimeout(async () => { const found = await client.refresh(space.id); if (found.ok && found.changed) running?.frame.tell('data', { data: found.data }); follow(); }, Math.min(MOST_WAIT_MS, Math.max(LEAST_WAIT_MS, next)));
    };
    const unbar = () => { bar?.stop(); bar?.element.remove(); bar = null; };
    /** Puts a page into the card's place, over what is there; that goes once the new one is seen. */
    const show = (node, dispose) => {
      const before = layer;
      layer = { node, dispose };
      node.classList.add('sp-layer');
      if (node.parentNode !== shot) shot.append(node);
      size();
      win.requestAnimationFrame(() => node.classList.add('is-shown'));
      win.setTimeout(() => { before?.dispose(); if (layer?.node === node) { light.hidden = true; unbar(); } }, FADE_MS + 40);
    };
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
        const atWork = busy();
        if (space) label(space); else if (!atWork) label(hint);
        kind.textContent = atWork ? t('making') : t('kind');
        kind.classList.toggle('glint-words', atWork);
        // (A press on one that is being changed opens it: the page of it shows the bar too.)
        shot.disabled = !space;
        more.hidden = card.working || !space;
        // (Deleted meanwhile, here or on another device.)
        element.hidden = !atWork && client.known !== null && !space;
        if (atWork) { hush(); const entry = making(); if (entry) card.progress(entry); return; }
        unbar();
        if (!space) return;
        if (seen && !card.watched) { card.watched = true; seen.observe(card.element); }
        rouse();
      },
      see(now) { inView = now; rouse(); },
      rouse,
      /** What the space remembers may be other now: the page begins again, and is changed over when the new one is there. */
      stale() { again = true; rouse(); },
      /** How far the making of it is (space-events.js), over the place of the picture while there is none yet. */
      progress(entry) {
        const space = spaceOf(card.id);
        if (entry.name || entry.icon) label({ name: entry.name || space?.name, icon: entry.icon || space?.icon });
        if (layer) return;
        bar ||= createMakingBar({ document, language, className: 'is-card' });
        if (!bar.element.parentNode) shot.append(bar.element);
        bar.show(entry);
      },
      /** Runs the space in the card, where it stays. `report({ errors, picture })`: how that went and how it looks, for the model that made it. */
      async run(space, { report = null, fresh = false } = {}) {
        starting = true;
        const mine = turn;
        const old = () => mine !== turn;
        try {
          const found = await client.open(space.id, { fresh });
          if (!found.ok) { report?.({ errors: [], picture: null }); light.hidden = true; return false; }
          const errors = [];
          const frame = createSpaceFrame({ document, opened: found.opened, serve: (asked, args) => serve(found.opened.space, asked, args), preview: true, check: Boolean(report), edges: EDGES, onError: (error) => { if (errors.length < 12) errors.push(error); } });
          frame.element.classList.add('is-page', 'sp-layer');
          // (While it is being made it is run out of sight, for the model to be told how it went.)
          const host = element.isConnected && !busy() && !old() ? shot : hidden();
          host.append(frame.element);
          size();
          if (host === shot) running = { frame, version: found.opened.space.updatedAt };
          await whenSettled(frame, { view: win, mostMs: SETTLE_MS });
          if (host === shot && !old()) show(frame.element, frame.dispose);
          if (report) report({ errors, picture: await frame.picture({ waitMs: 4500 }) });
          if (host === shot && !old()) follow(); else frame.dispose();
          return true;
        } finally { if (!old()) starting = false; }
      },
      dispose() { cards.delete(card); resizing?.disconnect(); seen?.unobserve(element); win.clearTimeout(sleeping); win.clearTimeout(following); running?.frame.dispose(); layer?.dispose(); unbar(); element.remove(); }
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
        entry = { card: cardOf('', {}), all: new Set() };
        live.set(detail.runId, entry);
        if (live.size > 6) live.delete(live.keys().next().value);
      }
      let { card } = entry;
      // (Another space is begun in the same reply: it has a card of its own.)
      if (detail.event === 'stage' && card.id && detail.id !== card.id) { card.working = false; card.paint(); card = entry.card = cardOf('', {}); }
      if (box && card.element.parentNode !== box) box.append(card.element);
      entry.all.add(card);
      // (A change says from its first word which space it is of: the card has its name and icon from then on.)
      if (detail.event === 'stage' && detail.id && !card.id) card.id = detail.id;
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
      entry.all.add(shown);
      shown.id = id;
      shown.working = true;
      shown.paint();
      const at = spacesBeingMade().find((one) => one.runId === detail.runId);
      if (at) shown.progress(at);
      void shown.run(detail.space, { fresh: true, report: (report) => { void client.report(detail.runId, detail.id, report); } }).catch((error) => { console.warn('A space could not be tried.', error); void client.report(detail.runId, detail.id, { errors: [], picture: null }); });
    },
    /** The reply is over: what it made or changed is shown; a card of a space that was never made goes. */
    over(runId) {
      const entry = live.get(runId);
      if (!entry) return;
      live.delete(runId);
      for (const card of new Set([...entry.all, entry.card])) {
        if (!card.id) { card.dispose(); continue; }
        card.working = false;
        card.paint();
      }
    },
    refresh() { for (const card of [...cards]) if (!card.element.isConnected && !card.working) card.dispose(); else card.paint(); },
    /** The space was open and may look different now: its cards begin again. */
    stale(id) { for (const card of cards) if (card.id === id) card.stale(); },
    /** The chat is covered (by the open space or the left menu on a phone), or seen again: what runs in the cards rests meanwhile. */
    cover(on, by = 'space') { if (on) over.add(by); else over.delete(by); for (const card of cards) card.rouse(); }
  };
}
