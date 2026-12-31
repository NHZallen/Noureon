// The pages one turn of the model opens, loaded at the same time (NOU-287, third round; design doc §18.3). A turn that says "open these four" waited for each of them, one after the other. The first page is
// opened as a single one is, in the tab the model works in. The others begin to load at that same moment, each in a tab of its own behind it, and are ready, or nearly, when it is their turn: then the tab comes
// to the front and is looked at as any page is. So the first page takes what it always took, and the ones after it only what is left of their loading.
//
// A tab behind draws nothing by itself, so the host is asked to let it draw (`behind`, cdp-actions.mjs); one of before does not know that, and a page is always looked at in front, and given a moment there. The tabs of the pages that were read are closed after the last one was looked at; that
// one stays, with the tab the model came from behind it (browser_back goes there). It works with a host of any version: tabs (list, new, activate, close) and text, with the number of the tab.

import { BrowserHostError } from './browser-host-client.js';

export const MAX_TOGETHER = 4;
export const TOGETHER = Object.freeze({
  everyMs: 150,
  // A page with this many words is looked at at once: what it still draws is noticed after that look (browser-page-ready.js), as for any page.
  enoughChars: 800,
  // With fewer, what a page draws only when it is seen shows within this long after its tab came to the front; while that makes it grow, it is waited for until it has been quiet this long.
  frontMs: 300,
  quietMs: 600,
  // A page without any words is given up on after this from the moment it was in front (it may be a map or a picture: the look then says so), one that has no address yet after `mostMs`.
  emptyMs: 1_500,
  mostMs: 15_000
});

/** The runs of calls that open pages right after each other, at most `most` in one: Map from the place of a call in the turn to the places of its group. */
export function openGroups(names, most = MAX_TOGETHER) {
  const groups = new Map();
  for (let at = 0; at < names.length;) {
    let end = at;
    while (end < names.length && names[end] === 'browser_open' && end - at < most) end += 1;
    if (end - at >= 2) { const group = Array.from({ length: end - at }, (_, i) => at + i); for (const place of group) groups.set(place, group); }
    at = Math.max(end, at + 1);
  }
  return groups;
}

// The tab the last turn like this went on in, for each browser: it outlives the reply, and so does its tab. (Forgotten when the server starts anew: one tab more, no harm.)
const keptTabs = new Map();
const keep = (sessionId, tabId) => {
  keptTabs.delete(sessionId);
  if (tabId) keptTabs.set(sessionId, tabId);
  if (keptTabs.size > 500) keptTabs.delete(keptTabs.keys().next().value);
};

const sizeOf = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().length;
// (As the host says it of a page it could not open: that is for the model to handle, the browser is fine.)
const failed = (message) => new BrowserHostError(message, { status: 400, code: 'action_failed' });

/** Waits until the page of a tab that has just come to the front can be looked at: `read()` is { url, title, text }. Resolves { url, title }. */
export async function tabReady({ read, stopped = () => false, sleep, now = Date.now, limits = TOGETHER }) {
  const startedAt = now();
  let slept = 0;
  const passed = () => Math.max(slept, now() - startedAt);
  let here = null;
  let size = -1;
  let grewAt = null;
  while (!stopped() && passed() < limits.mostMs) {
    const seen = await Promise.resolve(read()).catch(() => null);
    if (/^chrome-error:/i.test(seen?.url || '')) throw failed('could not open the page');
    if (/^https?:/i.test(seen?.url || '')) {
      const length = sizeOf(seen.text);
      if (size >= 0 && (seen.url !== here.url || length > size + Math.max(20, size * 0.02))) grewAt = passed();
      here = seen;
      size = length;
      if (size >= limits.enoughChars && grewAt === null) break;
      if (size > 0 ? passed() >= limits.frontMs && (grewAt === null || passed() - grewAt >= limits.quietMs) : passed() >= limits.emptyMs) break;
    }
    await sleep(limits.everyMs);
    slept += limits.everyMs;
  }
  if (!here && !stopped()) throw failed('the page did not open in time');
  return { ok: true, url: here?.url || '', title: here?.title || '' };
}

/**
 * `act(sessionId, action)` does one action of the browser (the reply's own, with its tries); `openMain(sessionId, tabId, url)` opens a page in the tab the model works in, as a single one is opened.
 */
export function createTogether({ act, openMain, stopped = () => false, sleep, now = Date.now, limits = TOGETHER }) {
  let group = null;
  // The tabs opened here that are still to be closed.
  const extra = new Set();
  const close = (sessionId, tabId) => { extra.delete(tabId); if (keptTabs.get(sessionId) === tabId) keep(sessionId, ''); return act(sessionId, { type: 'tabs', op: 'close', tabId }).catch(() => {}); };

  return {
    /** Starts the pages of a group (the places of the calls in the turn, and their addresses); false when it cannot: they are then opened one after the other. */
    async start(sessionId, places, urls) {
      try {
        const { tabs = [] } = await act(sessionId, { type: 'tabs', op: 'list' });
        // (A browser that has just started may have no tab yet.)
        const main = (tabs.find((tab) => tab.active) || (tabs.length ? (tabs.length === 1 ? tabs[0] : null) : await act(sessionId, { type: 'tabs', op: 'new' })))?.tabId;
        if (!main) return false;
        // (A host of before brings every new tab to the front, so they are all there before the first page, which is looked at first, is opened.)
        const opened = await Promise.all(urls.slice(1).map((url) => act(sessionId, { type: 'tabs', op: 'new', url, behind: true }).then((tab) => { if (tab?.tabId) extra.add(tab.tabId); return tab?.tabId || ''; }, () => '')));
        group = { sessionId, main, pages: new Map(places.map((place, i) => [place, { url: urls[i], tabId: i ? opened[i - 1] : main }])), first: places[0], last: places.at(-1), shown: '' };
        return true;
      } catch { return false; }
    },
    /** The page of this place of the turn belongs to a group that has been started. */
    has: (place) => Boolean(group?.pages.has(place)),
    /** Brings that page to the front when it is there; what opening it answered, or its error. */
    async show(place) {
      const { sessionId, main, pages, first, shown } = group;
      const { tabId, url } = pages.get(place);
      // (A tab that could not be opened: the page is opened where the model is, as a single one.)
      if (place === first || !tabId) return openMain(sessionId, shown || main, url);
      try {
        await act(sessionId, { type: 'tabs', op: 'activate', tabId });
        const page = await tabReady({ stopped, sleep, now, limits, read: () => act(sessionId, { type: 'text', tabId, maxChars: 4_000 }) });
        if (group) group.shown = tabId;
        // The model goes on in this tab. The one it worked in before goes when it is the last one of an earlier turn like this (nothing is behind it that is wanted).
        const kept = keptTabs.get(sessionId);
        if (kept && kept !== tabId) extra.add(kept);
        extra.delete(tabId);
        keep(sessionId, tabId);
        if (shown) extra.add(shown);
        return page;
      } catch (error) {
        // It is not left in front: the page before it is.
        close(sessionId, tabId);
        await act(sessionId, { type: 'tabs', op: 'activate', tabId: shown || main }).catch(() => {});
        throw error;
      }
    },
    /** The page of this place was looked at. After the last one the other tabs are closed: not before, a look at a page while another tab was closing took 2 s instead of 0.1. The model is thinking then. */
    async read(place) { if (group?.last === place) await this.clear(); },
    /** Closes the tabs that are not needed any more (also of a turn that ended in the middle); the one the model is in stays. */
    async clear() {
      const from = group;
      group = null;
      if (!from) return;
      await Promise.all([...extra].map((tabId) => close(from.sessionId, tabId)));
    }
  };
}
