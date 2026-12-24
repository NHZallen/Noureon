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
const TOLD_MS = 5000;
const RESTARTS = 3;

/** How far the inside of what scrolls around a place begins below its edge: what sticks to the top would stand that much too low. */
function insideOf(place) {
  for (let node = place.parentElement; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (/auto|scroll/.test(style.overflowY)) return parseFloat(style.paddingTop) || 0;
  }
  return 0;
}

const keepTop = (body) => body.style.setProperty('--aa-top', `${-insideOf(body)}px`);

export function createAppHost({ client = createRoomClient(), getLanguage = () => 'zh-TW', clipboard = () => globalThis.navigator?.clipboard, now = () => performance.now(), logger = console } = {}) {
  /** Every app there is, by its code: the same code may stand in several places. */
  const apps = new Set();
  const words = () => getAppTexts(getLanguage());

  const sight = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => entries.forEach((entry) => {
      entry.target.answerApp?.room?.pace(!entry.isIntersecting);
      if (entry.isIntersecting) keepTop(entry.target);
    }), { rootMargin: '200px' })
    : null;

  const note = (app, text) => {
    app.note?.remove();
    app.note = text ? el('div', 'aa-app-note', text) : null;
    if (app.note) app.body.append(app.note);
  };
  const copy = async (text) => {
    try { await clipboard().writeText(text); return true; } catch { return false; }
  };
  /** A word from the page under an app, for a few seconds. */
  const tell = (app, text) => { note(app, text); clearTimeout(app.noteTimer); app.noteTimer = setTimeout(() => note(app, ''), TOLD_MS); };
  const doWish = (app, wish) => {
    if (wish.sound) playTone(wish.sound);
    if (wish.say) sayAloud(wish.say);
    if (wish.copy !== undefined) void copy(wish.copy);
    if (wish.ask) askInChat(wish.ask);
    if (wish.note) tell(app, wish.note);
  };

  /** Gives an app a room and shows what it draws. Resolves with the app; its state is then 'open', 'empty' or 'failed'. */
  const open = async (app) => {
    const result = await client.open(app.code, {
      language: getLanguage(),
      onDraw: (tree) => { app.tree = tree; app.view.show(tree); },
      onWish: (wish) => doWish(app, wish),
      onBreak: (lost) => { if (lost) void again(app); else { app.broke = true; tell(app, words().stopped); } },
      onWell: () => { if (app.broke) { app.broke = false; note(app, ''); } }
    });
    app.makes = result.makes || app.makes;
    if (!result.ok) { app.state = result.empty ? 'empty' : 'failed'; app.needs = result.needs || []; if (!result.empty) logger.warn?.(`An interactive panel was not shown (${result.step}): ${result.message}`); return app; }
    app.room = result.room;
    app.view ||= createTreeView(app.body, { press: (...args) => app.room.press(...args), follow: (...args) => app.room.follow(...args), copy, ask: askInChat, canAsk: canAskInChat(), words: words(), language: getLanguage() });
    app.tree = result.tree;
    app.view.show(result.tree);
    app.state = 'open';
    return app;
  };
  // The worker was lost (a phone short of memory stops it): the app gets a new room, from its beginning. Not for ever.
  const again = async (app) => {
    app.restarts += 1;
    if (app.restarts > RESTARTS || !apps.has(app)) { note(app, words().failed); return; }
    await open(app);
    if (app.state !== 'open') note(app, words().failed);
  };
  const make = (code) => {
    const app = { code, state: 'opening', body: el('div', 'aa-body'), room: null, view: null, tree: null, makes: [], restarts: 0, usedAt: now(), note: null, noteTimer: 0 };
    const uses = { sound: /\bsound\s*\(/.test(code), speech: /\bsay\s*\(/.test(code) };
    if (uses.sound || uses.speech) app.body.addEventListener('pointerdown', () => wake(uses));
    app.body.answerApp = app;
    apps.add(app);
    app.ready = open(app).then(() => { if (app.state === 'open') sight?.observe(app.body); return app; });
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
    if (app.state === 'open') { place.replaceChildren(app.body); keepTop(app.body); return; }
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
    const app = [...apps].find((one) => one.code === code && (!one.body.isConnected || one.body.parentElement === place) && (!one.place?.isConnected || one.place === place)) || make(code);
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
