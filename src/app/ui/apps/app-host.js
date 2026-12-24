// The apps on the page. The markdown of an answer leaves a place for each (`.answer-app`, app-placeholder.js); this fills them, and is loaded with the first one.
//
// An answer is drawn anew many times (while it is being written, when a conversation is opened again): the app itself is kept and put into the new place, so what the person has
// set stays, and so does the finger on it.

import { appWords } from '../../../shared/apps/app-words.js';
import { getAppTexts } from './app-texts.js';
import { askInChat, canAskInChat } from './ask-in-chat.js';
import { createTreeView } from './app-view.js';
import { hush, playTone, sayAloud, wake } from './app-sound.js';
import { el } from './blocks/dom.js';
import { createRoomClient } from './room/room-client.js';

/** So many apps are kept whose answer is not on the page; the oldest are closed. */
const KEPT = 12;
const PLACE = '.answer-app';

export function createAppHost({ client = createRoomClient(), getLanguage = () => 'zh-TW', clipboard = () => globalThis.navigator?.clipboard, now = () => performance.now() } = {}) {
  /** Every app there is, by its code: the same code may stand in several places. */
  const apps = new Set();
  const words = () => getAppTexts(getLanguage());

  const sight = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => entries.forEach((entry) => entry.target.answerApp?.room?.pace(!entry.isIntersecting)), { rootMargin: '200px' })
    : null;

  const note = (app, text) => {
    app.note?.remove();
    app.note = text ? el('div', 'aa-app-note', text) : null;
    if (app.note) app.body.append(app.note);
  };
  const copy = async (text) => {
    try { await clipboard().writeText(text); return true; } catch { return false; }
  };
  const doWish = (app, wish) => {
    if (wish.sound) playTone(wish.sound);
    if (wish.say) sayAloud(wish.say);
    if (wish.copy !== undefined) void copy(wish.copy);
    if (wish.ask) askInChat(wish.ask);
    if (wish.note) { note(app, wish.note); clearTimeout(app.noteTimer); app.noteTimer = setTimeout(() => note(app, ''), 5000); }
  };

  const make = (code) => {
    const app = { code, state: 'opening', body: el('div', 'aa-body'), room: null, tree: null, makes: [], usedAt: now(), note: null, noteTimer: 0 };
    const uses = { sound: /\bsound\s*\(/.test(code), speech: /\bsay\s*\(/.test(code) };
    if (uses.sound || uses.speech) app.body.addEventListener('pointerdown', () => wake(uses));
    app.body.answerApp = app;
    apps.add(app);
    app.ready = client.open(code, {
      language: getLanguage(),
      onDraw: (tree) => { app.tree = tree; app.view.show(tree); },
      onWish: (wish) => doWish(app, wish),
      onBreak: (lost) => { app.broken = true; app.lost = Boolean(lost); note(app, words().stopped); },
      onWell: () => { if (app.broken && !app.lost) { app.broken = false; note(app, ''); } }
    }).then((result) => {
      app.makes = result.makes || [];
      if (!result.ok) { app.state = result.empty ? 'empty' : 'failed'; app.needs = result.needs || []; return app; }
      app.room = result.room;
      app.view = createTreeView(app.body, { press: app.room.press, follow: app.room.follow, copy, ask: askInChat, canAsk: canAskInChat(), words: words(), language: getLanguage() });
      app.tree = result.tree;
      app.view.show(result.tree);
      app.state = 'open';
      sight?.observe(app.body);
      return app;
    });
    return app;
  };
  const close = (app) => {
    apps.delete(app);
    clearTimeout(app.noteTimer);
    sight?.unobserve(app.body);
    app.room?.close();
    app.body.remove();
  };
  const tidy = () => {
    const away = [...apps].filter((app) => !app.body.isConnected && app.state !== 'opening').sort((one, other) => one.usedAt - other.usedAt);
    away.slice(0, Math.max(0, away.length - KEPT)).forEach(close);
    if (away.some((app) => app.room)) hush();
  };

  const settle = (place, app) => {
    if (place.answerApp !== app) return;
    place.dataset.state = app.state;
    if (app.state === 'open') { place.replaceChildren(app.body); return; }
    if (app.state === 'empty') { place.replaceChildren(); return; }
    if (app.needs?.length && !place.dataset.joined) { void join(place, app); return; }
    place.replaceChildren(el('div', 'aa-app-note', words().failed));
  };
  // An app a model split over two blocks: the later one needs what the earlier one made. Both together stand where the later one is.
  const join = async (place, app) => {
    place.dataset.joined = '1';
    const before = placesBefore(place).filter((one) => one.answerApp);
    await Promise.all(before.map((one) => one.answerApp.ready));
    if (place.answerApp !== app) return;
    const earlier = before.findLast((one) => one.isConnected && one.answerApp.makes.some((name) => app.needs.includes(name)));
    if (!earlier) { settle(place, app); return; }
    const code = `${earlier.answerApp.code}\n${app.code}`;
    apps.delete(app);
    earlier.dataset.state = 'empty';
    earlier.replaceChildren();
    fill(place, code);
  };
  const placesBefore = (place) => {
    const all = [...(place.closest('[data-message-index]') || place.parentElement || document).querySelectorAll(PLACE)];
    return all.slice(0, Math.max(0, all.indexOf(place)));
  };
  function fill(place, code) {
    // One that lost its place (the answer was drawn anew) goes on in this one.
    const app = [...apps].find((one) => one.code === code && !one.lost && (!one.body.isConnected || one.body.parentElement === place) && (!one.place?.isConnected || one.place === place)) || make(code);
    app.place = place;
    app.usedAt = now();
    place.answerApp = app;
    if (app.state === 'opening') void app.ready.then(() => settle(place, app)); else settle(place, app);
  }

  const codeOf = (place) => { try { return decodeURIComponent(place.dataset.code || ''); } catch { return ''; } };
  /** Fills the places of a part of the page that have no app yet. */
  const hydrate = (root = document) => {
    const places = [...root.querySelectorAll?.(`${PLACE}:not([data-ready])`) || []];
    for (const place of places) {
      place.dataset.ready = '1';
      fill(place, codeOf(place));
    }
    if (places.length) tidy();
  };
  /** Keeps filling the places that come later. */
  const watch = (root = document.body) => {
    hydrate(root);
    new MutationObserver((changes) => { if (changes.some((change) => change.addedNodes.length)) hydrate(root); }).observe(root, { childList: true, subtree: true });
  };
  /** What an app says now, by its code: '' when it is not open. */
  const wordsFor = (code) => { const app = [...apps].find((one) => one.code.trim() === String(code).trim() && one.tree); return app ? appWords(app.tree) : ''; };

  return { hydrate, watch, wordsFor, get size() { return apps.size; } };
}
