// The apps on the page. The markdown of an answer leaves a place for each (`.answer-app`, app-placeholder.js); this fills them, and is loaded with the first one.
//
// An answer is drawn anew many times (while it is being written, when a conversation is opened again): the app itself is kept and put into the new place, so what the person has
// set stays, and so does the finger on it.
//
// One the model is still writing grows in its place (`grow`): what there is of its program is drawn a few times a second with the same blocks. When it is whole the app goes on in
// that very picture, so nothing jumps.

import { appWords } from '../../../shared/apps/app-words.js';
import { createWaitingLine, tellStep } from '../waiting/waiting-line.js';
import { getPageWords, stepAt } from './app-words-of-page.js';
import { askInChat, canAskInChat } from './ask-in-chat.js';
import { createTreeView } from './app-view.js';
import { hush, playTone, sayAloud, wake } from './app-sound.js';
import { calmMotion, el } from './blocks/dom.js';
import { createRoomClient } from './room/room-client.js';

/** So many apps are kept whose answer is not on the page; the oldest are closed. */
const KEPT = 12;
const PLACE = '.answer-app';
const TOLD_MS = 5000;
const RESTARTS = 3;
/** The rest between two looks at an app that is being written; longer for one that takes long to draw. */
const LOOK_MS = 240;

/** The beginning of a program, without the marks that may be ending it: two places are of the same app when it is the same. */
const beginning = (code) => code.replace(/\s*`*\s*$/, '').trimStart().slice(0, 160);

/** What is still rising in each app. */
const rising = new WeakMap();
/** Blocks that stand one below the other. */
const STANDING = ['.aa-body', '.aa-card', '.aa-stack'].map((one) => `${one} > *`).join();
const RISE_MS = 420;
/** Keeps a chat that is read at its end at its end while something in it rises; whoever moves it up is left there. `follow`: how the chat is moved (streaming-markdown-renderer.js). */
function keepAtEnd(follow, ms) {
  const until = performance.now() + ms;
  let top = -Infinity;
  const step = () => {
    if (follow.getChatScrollTop() < top - 2) return;
    follow.keepChatPositionAfterRender(true);
    top = follow.getChatScrollTop();
    if (performance.now() < until) requestAnimationFrame(step);
  };
  step();
}
/**
 * Runs `change`, and lets every block that is new or has become higher take its room little by little instead of pushing the rest away at once. Of blocks in one another only the
 * inmost moves: the ones around it follow.
 */
function growing(body, change, follow) {
  const atEnd = follow?.isChatNearBottom();
  const standing = () => [...body.querySelectorAll(STANDING)];
  if (calmMotion() || !body.animate) { change(); if (atEnd) keepAtEnd(follow, 0); return; }
  const before = new Map(standing().map((node) => [node, node.offsetHeight]));
  change();
  // Nothing may be held at the height it was rising to while something in it grows.
  rising.get(body)?.forEach((one) => one.finish());
  const higher = standing().map((node) => ({ node, from: before.get(node) || 0, to: node.offsetHeight })).filter((one) => one.to - one.from > 6);
  rising.set(body, higher.filter((one) => !higher.some((other) => other !== one && one.node.contains(other.node))).map(({ node, from, to }) => {
    const gap = from ? 0 : Number.parseFloat(getComputedStyle(node.parentElement).rowGap) || 0;
    return node.animate([{ height: `${from}px`, minHeight: 0, marginBottom: `${-gap}px`, overflow: 'clip' }, { height: `${to}px`, minHeight: 0, marginBottom: 0, overflow: 'clip' }], { duration: RISE_MS, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }));
  if (atEnd) keepAtEnd(follow, RISE_MS + 40);
}

export function createAppHost({ client = createRoomClient(), getLanguage = () => 'zh-TW', clipboard = () => globalThis.navigator?.clipboard, now = () => performance.now(), logger = console } = {}) {
  /** Every app there is, by its code: the same code may stand in several places. */
  const apps = new Set();
  const words = () => getPageWords(getLanguage());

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
  /** A word from the page under an app, for a few seconds. */
  const tell = (app, text) => { note(app, text); clearTimeout(app.noteTimer); app.noteTimer = setTimeout(() => note(app, ''), TOLD_MS); };
  const doWish = (app, wish) => {
    if (wish.sound) playTone(wish.sound);
    if (wish.say) sayAloud(wish.say);
    if (wish.copy !== undefined) void copy(wish.copy);
    if (wish.ask) askInChat(wish.ask);
    if (wish.note) tell(app, wish.note);
  };

  const viewOf = (app) => (app.view ||= createTreeView(app.body, { press: (...args) => app.room?.press(...args), follow: (...args) => app.room?.follow(...args) || Promise.resolve(), copy, ask: askInChat, canAsk: canAskInChat(), words: words(), language: getLanguage() }));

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
    app.tree = result.tree;
    viewOf(app).show(result.tree);
    app.line?.remove();
    app.line = null;
    app.body.style.minHeight = '';
    app.body.inert = false;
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
  const blank = (code) => {
    const app = { code, state: 'growing', body: el('div', 'aa-body'), room: null, view: null, tree: null, makes: [], restarts: 0, usedAt: now(), note: null, noteTimer: 0, line: null, looking: false, looked: '', follow: null, grew: false };
    app.body.answerApp = app;
    apps.add(app);
    return app;
  };
  const make = (code) => {
    // The one that was growing goes on as the app.
    const grown = [...apps].find((one) => one.state === 'growing' && !one.body.isConnected && beginning(code).startsWith(beginning(one.code)) && beginning(one.code));
    const app = grown || blank(code);
    app.code = code;
    app.state = 'opening';
    if (app.line) tellStep(app.line, words().steps.check);
    const uses = { sound: /\bsound\s*\(/.test(code), speech: /\bsay\s*\(/.test(code) };
    if (uses.sound || uses.speech) app.body.addEventListener('pointerdown', () => wake(uses));
    app.ready = open(app).then(() => { if (app.state === 'open') sight?.observe(app.body); return app; });
    return app;
  };

  // ---- an app that is still being written ----
  // The words that it is being made stand there only as long as there is nothing of it to see. The first of it comes in their place: the page never becomes shorter, or a chat that
  // is read at its end would lose it.
  const endWords = (app) => {
    if (!app.line) return;
    app.body.style.minHeight = `${app.body.offsetHeight}px`;
    app.line.remove();
    app.line = null;
  };
  const look = async (app) => {
    if (app.looking || app.looked === app.code) return;
    app.looking = true;
    app.looked = app.code;
    const began = now();
    const seen = await client.draft(app.code, { language: getLanguage() });
    if (app.state === 'growing' && seen) {
      const step = seen.name ? stepAt(seen.name) : 'plan';
      if (app.line && step) tellStep(app.line, words().steps[step]);
      // Whatever goes wrong with one of these pictures: the next one comes, and the app itself after them.
      try { if (seen.tree) growing(app.body, () => { endWords(app); viewOf(app).show(seen.tree); }, app.follow); } catch (error) { logger.warn?.('A panel that is being written could not be drawn.', error); }
    }
    setTimeout(() => { app.looking = false; if (app.state === 'growing') void look(app); }, Math.max(LOOK_MS, (now() - began) * 2));
  };
  /** `code`: what there is so far of the program that stands in this place. `follow`: how the chat around it is kept at its end. */
  const grow = (place, code, follow) => {
    let app = place.answerApp;
    if (!app) {
      app = [...apps].find((one) => one.state === 'growing' && !one.body.isConnected && beginning(one.code) && beginning(code).startsWith(beginning(one.code))) || blank(code);
      app.body.inert = true;
      if (!app.grew) app.line = place.querySelector('.waiting-line') || createWaitingLine(document, words().making);
      if (!app.grew) app.body.append(app.line);
      app.grew = true;
      app.place = place;
      place.answerApp = app;
      place.replaceChildren(app.body);
    }
    app.code = code;
    app.follow = follow;
    app.usedAt = now();
    void look(app);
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
    // One that lost its place (the answer was drawn anew) goes on in this one. (One that is still growing becomes the app in `make`, also when its last bit was the whole program.)
    const app = [...apps].find((one) => one.state !== 'growing' && one.code === code && (!one.body.isConnected || one.body.parentElement === place) && (!one.place?.isConnected || one.place === place)) || make(code);
    app.place = place;
    app.usedAt = now();
    place.answerApp = app;
    if (app.state !== 'opening') { settle(place, app); return; }
    if (app.grew) place.replaceChildren(app.body);
    void app.ready.then(() => settle(place, app));
  }

  const codeOf = (place) => { try { return decodeURIComponent(place.dataset.code || ''); } catch { return ''; } };
  /** Fills the places of a part of the page that have no app yet. */
  const hydrate = (root = document) => {
    const places = [...root.querySelectorAll?.(`${PLACE}:not([data-ready]):not([data-growing])`) || []];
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

  return { hydrate, watch, grow, wordsFor, get size() { return apps.size; } };
}
