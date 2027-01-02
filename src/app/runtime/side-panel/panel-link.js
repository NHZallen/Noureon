// What the page in the side panel and the extension say to each other (window messages between the two frames; extension/src/panel.js is the other end).
//   page -> extension   { noureon: 'ticket', server, ticket }     the background page may listen to the server now
//                       { noureon: 'ask', id, what, args }        'sent' (a message goes off: what it is about), 'over' (its reply is there), 'tabs', 'name', 'show', 'pictures', 'capture', 'hold' (extension/src/worker.js)
//                       { noureon: 'drawn' }                      the panel can be seen: what covers it while it loads may go
//   extension -> page   { noureon: 'hello', device, speaks, version }   it is there, and its computer's id; what it can be asked (`NEEDS`)
//                       { noureon: 'ticket?' }                    its ticket is over
//                       { noureon: 'told', id, value }            the answer to `ask`
//                       { noureon: 'beside', page, work }         the page beside the panel, and the one that is being worked: { tabId, title, url, readable, icon, picture? }
import { panelHost } from './panel-place.js';

const ASK_MS = 1500;
// What the page needs the extension to be able to do (`SPEAKS` in extension/src/panel.js). One loaded by hand is not brought up to date by Chrome: the panel says so (ui/side-panel/start-side-panel.js).
export const NEEDS = 2;
// The person cut this computer off (the settings of the panel): remembered here, until they connect it again.
const HELD = 'noureon-panel-held';
const ICON = /^data:image\/(png|jpeg|webp|x-icon|vnd\.microsoft\.icon|svg\+xml);base64,/;

/** A page as the extension tells of it, with nothing in it that is not what it should be. */
const pageOf = (page) => (page && typeof page.url === 'string' ? {
  tabId: Number(page.tabId), title: String(page.title || '').slice(0, 300), url: page.url.slice(0, 2000), readable: page.readable === true,
  icon: ICON.test(page.icon) ? page.icon : '', picture: ICON.test(page.picture) ? page.picture : '', away: page.away === true
} : null);

/** `askTicket(device)` gets a ticket from the server: { ticket, server }, or null (signed out). */
export function createPanelLink({ win = globalThis, askTicket }) {
  const host = panelHost(win);
  const waiting = new Map();
  const watchers = new Set();
  const senders = new Set();
  const store = (() => { try { return win.localStorage; } catch { return null; } })();
  let held = store?.getItem(HELD) === '1';
  let device = '';
  let version = '';
  let old = false;
  let admitted = false;
  let asked = 0;
  let asking = null;
  let beside = { page: null, work: null };
  // What the person added to the next message or took out of it (ui/side-panel/): other tabs by their number, and whether the page beside the panel stays out.
  // `mode(conversationId)`: how much the model may do before it asks, in that chat (chat-modes.js).
  // `nameOf(conversationId)`: what that chat is called, for the group of its tabs.
  const next = { more: [], without: false, mode: null, blocked: null, nameOf: null };
  const say = (message) => win.parent.postMessage(message, host);

  const admit = () => {
    if (!device || held) return Promise.resolve(false);
    asking ||= (async () => {
      try {
        const given = await askTicket(device);
        admitted = Boolean(given);
        if (given) say({ noureon: 'ticket', ...given });
      } catch { admitted = false; } finally { asking = null; }
      return admitted;
    })();
    return asking;
  };
  const heard = (event) => {
    if (event.origin !== host || event.source !== win.parent) return;
    const message = event.data || {};
    if (message.noureon === 'hello' && typeof message.device === 'string') {
      device = message.device;
      version = String(message.version || '').slice(0, 20);
      old = !(Number(message.speaks) >= NEEDS);
      void admit();
      for (const watch of watchers) watch(beside);
    }
    if (message.noureon === 'ticket?') { admitted = false; void admit(); }
    if (message.noureon === 'told') { waiting.get(message.id)?.(message.value ?? null); waiting.delete(message.id); }
    if (message.noureon === 'beside') {
      beside = { page: pageOf(message.page), work: pageOf(message.work) };
      for (const watch of watchers) watch(beside);
    }
  };
  win.addEventListener('message', heard);
  say({ noureon: 'hello?' });

  const ask = (what, args = {}, most = ASK_MS) => new Promise((resolve) => {
    const id = `a${asked += 1}`;
    waiting.set(id, resolve);
    win.setTimeout(() => { if (waiting.delete(id)) resolve(null); }, most);
    say({ noureon: 'ask', id, what, args });
  });
  const plain = (page) => ({ title: page.title, url: page.url });

  return {
    ask,
    next,
    get beside() { return beside; },
    get held() { return held; },
    /** Whether the extension is one from before this page (it has to be loaded again by hand), and which version it is. */
    get old() { return old; },
    get version() { return version; },
    /** Cuts this computer off (`on`), or connects it again. */
    async hold(on) {
      held = on;
      try { if (on) store?.setItem(HELD, '1'); else store?.removeItem(HELD); } catch { /* for this time only */ }
      admitted = false;
      if (on) await ask('hold'); else await admit();
      for (const watch of watchers) watch(beside);
    },
    drawn: () => say({ noureon: 'drawn' }),
    /** `heard()` when a message went off with what was added to it. */
    onSent: (heard) => { senders.add(heard); },
    /** `watch(beside)` at once and whenever another page is beside the panel, or the work goes on in another one. Returns how to stop. */
    watch(watch) { watchers.add(watch); watch(beside); return () => watchers.delete(watch); },
    async tabs() { return ((await ask('tabs')) || []).map(pageOf).filter(Boolean); },
    /** Somebody signed in: a ticket can be had now. */
    signedIn: () => { if (!admitted) void admit(); },
    /** The computer of this panel for the request of a reply: { id, mode, page?, more? }, or null when the extension has no ticket. */
    async forReply({ conversationId = '' } = {}) {
      if (!admitted && !(await admit())) return null;
      const told = await ask('sent', { conversation: conversationId, name: next.nameOf?.(conversationId) || '', more: next.more.map(({ tabId }) => tabId), without: next.without, blocked: next.blocked?.() || [] });
      for (const heard of senders) heard();
      const page = pageOf(told?.page);
      const more = (Array.isArray(told?.more) ? told.more : []).map(pageOf).filter((one) => one?.readable && one.tabId !== page?.tabId).slice(0, 8);
      return { id: device, mode: next.mode?.(conversationId) || '', ...(page?.readable ? { page: plain(page) } : {}), ...(more.length ? { more: more.map(plain) } : {}) };
    },
    stop: () => win.removeEventListener('message', heard)
  };
}
