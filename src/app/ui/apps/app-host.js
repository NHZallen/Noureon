// The apps on the page. The markdown of an answer leaves a place for each (`.answer-app`, app-placeholder.js); this fills them, and is loaded with the first one.
//
// An answer is drawn anew many times (while it is being written, when a conversation is opened again): the app itself is kept and put into the new place, so what the person has
// set stays, and so does the finger on it.
//
// One the model is still writing grows in its place (`grow`): what there is of its program is drawn a few times a second with the same blocks. When it is whole the app goes on in
// that very picture, so nothing jumps.

import { DEFAULT_SERVER_API_URL } from '../../runtime/server-reply/server-url.js';
import { panelState, pictureOf } from '../../../shared/apps/app-state.js';
import { appWords } from '../../../shared/apps/app-words.js';
import { createWaitingLine, tellStep } from '../waiting/waiting-line.js';
import { getPageWords, stepAt } from './app-words-of-page.js';
import { askInChat, canAskInChat } from './ask-in-chat.js';
import { createTreeView } from './app-view.js';
import { hush, playTone, sayAloud, wake } from './app-sound.js';
import { button, calmMotion, el } from './blocks/dom.js';
import { createRoomClient } from './room/room-client.js';
import { sameCallback } from './room/room-replay.js';

/** So many apps are kept whose answer is not on the page; the oldest are closed. */
const KEPT = 12;
const PLACE = '.answer-app';
const TOLD_MS = 5000;
const RESTARTS = 3;
/** An app whose engine could not be loaded is tried again so often, as long as it has not taken too long. */
const LOADS = 3;
const LOADS_MS = 50_000;
/** The rest between two looks at an app that is being written; longer for one that takes long to draw. */
const LOOK_MS = 240;
/** The hand rests this long before what it has set is kept with the message. */
const KEEP_MS = 400;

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

const siteOf = (address) => { try { const { protocol, hostname } = new URL(address); return /^https?:$/.test(protocol) ? hostname.replace(/^www\./, '') : ''; } catch { return ''; } };
/** What was found as the blocks show it. It may come from a conversation somebody shared: only a link of our own server and a page of the web are taken. */
export const asShown = (one) => {
  const from = siteOf(one?.page);
  return from && /^\/v1\/pictures\/[\w-]+\/[\w-]+$/.test(one.link || '') ? { src: `${DEFAULT_SERVER_API_URL}${one.link}`, page: one.page, from, title: String(one.title || ''), width: Math.max(1, Number(one.width) || 1), height: Math.max(1, Number(one.height) || 1) } : null;
};

export function createAppHost({ client = createRoomClient(), getLanguage = () => 'zh-TW', clipboard = () => globalThis.navigator?.clipboard, now = () => performance.now(), logger = console } = {}) {
  /** Every app there is, by its code: the same code may stand in several places. */
  const apps = new Set();
  const words = () => getPageWords(getLanguage());

  const sight = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => entries.forEach((entry) => { const app = entry.target.answerApp; if (!app) return; app.slow = !entry.isIntersecting; app.room?.pace(app.slow); }), { rootMargin: '200px' })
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
    if (wish.ask) void sayInChat(app, wish.ask);
    if (wish.note) tell(app, wish.note);
  };

  // ---- pictures from the web ----
  /** A picture for these words: at once when the message has it, a promise while it is looked for (runtime/messages/start-panels.js), null when there is none and none can be looked for. */
  const pictureFor = (app, find) => {
    const element = messageOf(app);
    const kept = pictureOf(element?.__astraRenderedMessage?.metadata?.uiState, find);
    if (kept) return asShown(kept);
    if (!element || !canAskInChat(app.place)) return null;
    const detail = { element, find, found: null };
    document.dispatchEvent(new CustomEvent('noureon:panel-picture', { detail }));
    return detail.found ? detail.found.then(asShown) : null;
  };

  // ---- what the person sets is kept with the message (runtime/messages/panel-states.js) ----
  const messageOf = (app) => app.place?.closest?.('[data-message-index]') || null;
  /** Only in the open chat of the person: a shared page has no box to write in, someone else's conversation is read in a sheet of its own. */
  const canMend = (app) => canAskInChat(app.place) && Boolean(messageOf(app)?.__astraRenderedMessage);
  const keep = async (app) => {
    clearTimeout(app.keepTimer);
    if (!app.room || !app.used) return;
    const kept = await app.room.keep();
    if (kept) app.kept = { kept }; // a worker that is lost gives nothing any more: its app goes on from here
    const element = messageOf(app);
    if (!kept || !element) return;
    const detail = { element, code: app.code, kept, words: appWords(app.tree), done: false };
    document.dispatchEvent(new CustomEvent('noureon:panel-kept', { detail }));
    // A reply that is still being written is no message yet: it is kept when it is one (`settled`).
    app.unkept = !detail.done;
  };
  const keepSoon = (app) => { app.unkept = true; clearTimeout(app.keepTimer); app.keepTimer = setTimeout(() => void keep(app), KEEP_MS); };
  /** What the person does in an app: `how` is 'press' or 'follow' (room-client.js). */
  const act = async (app, how, args) => {
    if (!app.room) return;
    app.used = true;
    const [to, ...more] = args;
    const pressed = app.tree;
    let answered = await app.room[how](to, ...more);
    if (!answered) {
      // Its room is gone (a phone stopped the worker): it gets a new one, and what was pressed is pressed there.
      await revive(app);
      const again = sameCallback(to, pressed, app.opened);
      answered = Boolean(again) && await app.room[how](again, ...more);
    }
    if (answered) keepSoon(app); else tell(app, words().stopped);
  };
  /** The assistant is asked: it is told first what the panel shows now. */
  const sayInChat = async (app, text) => { app.used = true; await keep(app); askInChat(text); };
  // A clock or a game goes on by itself: where it stands is kept when the page is left.
  // When it is come back to, the worker is asked whether it is still there.
  document.addEventListener?.('visibilitychange', () => { if (document.visibilityState !== 'hidden') client.ping?.(); else apps.forEach((app) => { if (app.used && (app.unkept || app.moved)) { app.moved = false; void keep(app); } }); });

  globalThis.addEventListener?.('pageshow', () => client.ping?.());

  const viewOf = (app) => (app.view ||= createTreeView(app.body, { press: (...args) => act(app, 'press', args), follow: (...args) => act(app, 'follow', args), copy, picture: (find) => pictureFor(app, find), ask: (text) => void sayInChat(app, text), canAsk: canAskInChat(app.place), words: words(), language: getLanguage() }));

  /** Gives an app a room and shows what it draws. Resolves with the app; its state is then 'open', 'empty' or 'failed'. */
  const open = async (app) => {
    const before = app.kept || panelState(messageOf(app)?.__astraRenderedMessage?.metadata?.uiState, app.code);
    const began = now();
    let result = null;
    for (let tries = 1; !result || (result.step === 'load' && !result.ok && tries <= LOADS && now() - began < LOADS_MS); tries += 1) {
      result = await client.open(app.code, {
        language: getLanguage(),
        kept: before?.kept || null,
        onDraw: (tree) => { app.tree = tree; app.moved = true; app.view.show(tree); },
        onWish: (wish) => doWish(app, wish),
        onBreak: (lost) => { if (lost) void again(app); else { app.broke = true; tell(app, words().stopped); } },
        onWell: () => { app.restarts = 0; if (app.broke) { app.broke = false; note(app, ''); } }
      });
    }
    app.makes = result.makes || app.makes;
    if (!result.ok) {
      // One that has been on the page stays there as it was; the next press tries again.
      if (app.room) { logger.warn?.(`An interactive panel could not be opened again (${result.step}): ${result.message}`); return app; }
      app.state = result.empty ? 'empty' : 'failed';
      app.needs = result.needs || [];
      app.unloaded = result.step === 'load';
      if (!result.empty) { logger.warn?.(`An interactive panel was not shown (${result.step}): ${result.message}`); app.why = `${result.step === 'draw' ? '' : `${result.step}: `}${result.message}`; }
      return app;
    }
    app.room = result.room;
    if (app.slow) app.room.pace(true);
    app.used ||= Boolean(before);
    app.tree = result.tree;
    app.opened = result.tree;
    viewOf(app).show(result.tree);
    app.line?.remove();
    app.line = null;
    app.body.style.minHeight = '';
    app.body.inert = false;
    app.state = 'open';
    return app;
  };
  // The worker was lost (a phone stops it without a word): the app gets a new room and goes on from what was kept. All who ask at the same time wait for the same one.
  const revive = (app) => (app.reviving ||= (apps.has(app) ? open(app) : Promise.resolve()).finally(() => { app.reviving = null; }));
  // By itself not for ever; a press always asks for it (`act`).
  const again = async (app) => {
    app.restarts += 1;
    if (app.restarts <= RESTARTS) await revive(app);
  };
  const blank = (code) => {
    const app = { code, state: 'growing', body: el('div', 'aa-body'), room: null, view: null, tree: null, makes: [], restarts: 0, usedAt: now(), note: null, noteTimer: 0, line: null, looking: false, looked: '', follow: null, grew: false, used: false, unkept: false, moved: false, keepTimer: 0, kept: null, why: '', mending: false, gaveUp: false, slow: false, opened: null, reviving: null, unloaded: false };
    app.body.answerApp = app;
    apps.add(app);
    return app;
  };
  const make = (code, place) => {
    // The one that was growing goes on as the app.
    const grown = [...apps].find((one) => one.state === 'growing' && !one.body.isConnected && beginning(code).startsWith(beginning(one.code)) && beginning(one.code));
    const app = grown || blank(code);
    app.code = code;
    app.place = place;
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
    clearTimeout(app.keepTimer);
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
    if (app.mending) return;
    // It was never tried: there is nothing wrong with its program, and nothing to ask the model for.
    if (app.unloaded) { showFailed(place, app); return; }
    // The reply is still being written: it is no message yet that something could be put right in. It comes by here again when it is (`settled`).
    if (canAskInChat(place) && messageOf(app) && !messageOf(app).__astraRenderedMessage) { if (app.view) place.replaceChildren(app.body); return; }
    if (app.gaveUp || panelState(messageOf(app)?.__astraRenderedMessage?.metadata?.uiState, app.code)?.failed || !mend(place, app)) showFailed(place, app);
  };
  /** A reply was written to its end and is a message from now on: `element` shows it. */
  const settled = (element) => apps.forEach((app) => {
    if (!element.contains?.(app.place)) return;
    if (app.unkept) keepSoon(app);
    if (app.state === 'failed') settle(app.place, app);
  });
  document.addEventListener?.('noureon:reply-settled', (event) => settled(event.target));

  // ---- an app that does not work goes back to its model, once (runtime/messages/start-panels.js; nobody listens on a page that only shows a conversation) ----
  const askToMend = (app, asked) => {
    const element = messageOf(app);
    if (!element) return null;
    const detail = { element, code: app.code, why: app.why || 'it does not run', asked, mending: null };
    document.dispatchEvent(new CustomEvent('noureon:panel-broken', { detail }));
    return detail.mending;
  };
  /** Whether it is being put right now. What was there of it stays to be seen meanwhile; when there was nothing, words say what goes on. */
  const mend = (place, app, asked = false) => {
    const mending = askToMend(app, asked);
    if (!mending) return false;
    app.mending = true;
    app.gaveUp = false;
    if (app.view) { app.body.inert = true; place.replaceChildren(app.body); } else {
      const line = createWaitingLine(document, words().making);
      tellStep(line, words().steps.mend);
      place.replaceChildren(line);
    }
    void mending.then(async (made) => {
      const broken = { code: app.code, element: messageOf(app) };
      if (made?.code) {
        app.code = made.code;
        await open(app);
      }
      app.mending = false;
      const here = app.place?.isConnected ? app.place : place;
      if (app.state === 'open') {
        made.accept();
        here.dataset.code = encodeURIComponent(app.code);
        sight?.observe(app.body);
      } else {
        app.code = broken.code;
        app.gaveUp = true;
        if (made) document.dispatchEvent(new CustomEvent('noureon:panel-failed', { detail: broken }));
      }
      settle(here, app);
    });
    return true;
  };
  /** Once more from the beginning, for an app whose engine could not be loaded. */
  const load = (place, app) => {
    app.state = 'opening';
    app.unloaded = false;
    app.view = null;
    app.body.replaceChildren();
    place.replaceChildren(createWaitingLine(document, words().making));
    app.ready = open(app).then(() => { if (app.state === 'open') sight?.observe(app.body); settle(place, app); return app; });
  };
  const showFailed = (place, app) => {
    const box = el('div', 'aa-body');
    const row = el('div', 'aa-row');
    row.append(el('div', 'aa-app-note aa-words', words().failed));
    if (app.unloaded || canMend(app)) {
      const again = button('aa-button', words().again);
      again.onclick = () => { if (app.unloaded) load(place, app); else mend(place, app, true); };
      row.append(again);
    }
    box.append(row);
    place.replaceChildren(box);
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
    const app = [...apps].find((one) => one.state !== 'growing' && one.code === code && (!one.body.isConnected || one.body.parentElement === place) && (!one.place?.isConnected || one.place === place)) || make(code, place);
    app.place = place;
    app.usedAt = now();
    place.answerApp = app;
    if (app.unkept) keepSoon(app);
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
