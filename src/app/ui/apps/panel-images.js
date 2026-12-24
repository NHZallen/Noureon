// The pictures from the web of the interactive panels on this page (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §23 and §24): what the message has, what is being looked
// for (runtime/messages/start-panels.js, asked with an event), and the pictures themselves, fetched before they are needed.
//
// They come with the panel, not with the press that shows them: while the model writes, the words of a picture are looked for as soon as they are written to their end; when the panel
// is whole, so are those of its other states (the check has been through them, room/app-check.js).

import { pictureOf } from '../../../shared/apps/app-state.js';
import { DEFAULT_SERVER_API_URL } from '../../runtime/server-reply/server-url.js';
import { canAskInChat } from './ask-in-chat.js';

/** So many pictures are held for the whole page. */
const HELD = 60;
/** Words the program puts together itself (the day of a slider) are looked for before they are seen only when they are few. */
const FEW = 8;
/** `find="…"` and `find: '…'`, written to its end. */
const WRITTEN = /\bfind\s*(?:=\s*\{?|:)\s*(["'`])((?:(?!\1)[^\\\n])+)\1/g;

const siteOf = (address) => { try { const { protocol, hostname } = new URL(address); return /^https?:$/.test(protocol) ? hostname.replace(/^www\./, '') : ''; } catch { return ''; } };
/** What was found as the blocks show it. It may come from a conversation somebody shared: only a link of our own server and a page of the web are taken. */
export const asShown = (one) => {
  const from = siteOf(one?.page);
  return from && /^\/v1\/pictures\/[\w-]+\/[\w-]+$/.test(one.link || '') ? { src: `${DEFAULT_SERVER_API_URL}${one.link}`, page: one.page, from, title: String(one.title || ''), width: Math.max(1, Number(one.width) || 1), height: Math.max(1, Number(one.height) || 1) } : null;
};

/** `messageOf(app)`: the element of the answer an app stands in. */
export function createPanelImages({ messageOf }) {
  const held = new Map();
  /** Fetches a picture now, so that it is there when it is shown. */
  const fetchNow = (one) => {
    if (!one || held.has(one.src)) return one;
    const image = document.createElement('img');
    image.src = one.src;
    held.set(one.src, image);
    if (held.size > HELD) held.delete(held.keys().next().value);
    return one;
  };
  const closed = (code, find) => ['\'', '"', '`'].some((mark) => code.includes(`${mark}${find}${mark}`));

  /**
   * A picture for these words: itself when the message has it, a promise while it is looked for, null when there is none and none can be had.
   * With `look: false` nothing new is looked for; undefined then says that nobody knows.
   */
  const pictureFor = (app, find, { look = true } = {}) => {
    const element = messageOf(app);
    const kept = pictureOf(element?.__astraRenderedMessage?.metadata?.uiState, find);
    if (kept) return asShown(kept);
    if (!element || !canAskInChat(app.place)) return null;
    // Still being written: "Ragd" is no word to look for yet.
    const half = app.state === 'growing' && !closed(app.code, find);
    const detail = { element, find, look: look && !half, found: null, none: false };
    document.dispatchEvent(new CustomEvent('noureon:panel-picture', { detail }));
    if (detail.found) return detail.found.then(asShown).then(fetchNow);
    if (detail.none || !half) return look || detail.none ? null : undefined;
    app.halves ||= new Map();
    if (!app.halves.has(find)) { const wait = {}; wait.found = new Promise((resolve) => { wait.end = resolve; }); app.halves.set(find, wait); }
    return app.halves.get(find).found;
  };
  /** What was only half written may be whole now. */
  const goOn = (app) => app.halves?.forEach((wait, find) => {
    if (app.state === 'growing' && !closed(app.code, find)) return;
    app.halves.delete(find);
    wait.end(pictureFor(app, find));
  });
  const ask = (app, finds) => {
    app.asked ||= new Set();
    for (const find of finds) if (!app.asked.has(find) && pictureFor(app, find)) app.asked.add(find);
  };

  return {
    pictureFor,
    /** The program of an app that is being written has become longer. */
    written: (app) => { goOn(app); ask(app, [...app.code.matchAll(WRITTEN)].map(([, , words]) => words.trim()).filter((words) => words && !words.includes('${'))); },
    /** An app is whole; `finds`: all that its states look for, those of the first one first. */
    whole: (app, finds) => { app.finds = finds; goOn(app); },
    /** It is on the screen, or was written just now: what it may show is fetched, and looked for when nobody has yet. */
    fetchAll: (app) => {
      const finds = app.finds || [];
      app.finds = null;
      const known = finds.filter((find) => closed(app.code, find));
      ask(app, finds.length <= FEW ? finds : known);
      const state = messageOf(app)?.__astraRenderedMessage?.metadata?.uiState;
      finds.forEach((find) => fetchNow(asShown(pictureOf(state, find))));
    }
  };
}
