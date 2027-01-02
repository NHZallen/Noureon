// What the page in the side panel and the extension say to each other (window messages between the two frames; extension/src/panel.js is the other end).
//   page -> extension   { noureon: 'ticket', server, ticket }     the background page may listen to the server now
//                       { noureon: 'page?', id }                  which page is beside the panel
//   extension -> page   { noureon: 'hello', device }              it is there, and its computer's id
//                       { noureon: 'ticket?' }                    its ticket is over
//                       { noureon: 'page', id, page }             { title, url }, or null for a page that cannot be read (one of Chrome itself)
import { panelHost } from './panel-place.js';

const ASK_MS = 700;

/** `askTicket(device)` gets a ticket from the server: { ticket, server }, or null (signed out, or this person may not use it). */
export function createPanelLink({ win = globalThis, askTicket, now = Date.now }) {
  const host = panelHost(win);
  const waiting = new Map();
  let device = '';
  let admitted = false;
  let asked = 0;
  let asking = null;
  const say = (message) => win.parent.postMessage(message, host);

  const admit = () => {
    if (!device) return Promise.resolve(false);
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
    if (message.noureon === 'hello' && typeof message.device === 'string') { device = message.device; void admit(); }
    if (message.noureon === 'ticket?') { admitted = false; void admit(); }
    if (message.noureon === 'page') { waiting.get(message.id)?.(message.page || null); waiting.delete(message.id); }
  };
  win.addEventListener('message', heard);
  say({ noureon: 'hello?' });

  return {
    /** Somebody signed in: a ticket can be had now. */
    signedIn: () => { if (!admitted) void admit(); },
    /** The computer of this panel for the request of a reply: { id, page? }, or null when the extension has no ticket. */
    async forReply() {
      if (!admitted && !(await admit())) return null;
      const id = `${now()}-${asked += 1}`;
      const page = await new Promise((resolve) => {
        waiting.set(id, resolve);
        win.setTimeout(() => { if (waiting.delete(id)) resolve(null); }, ASK_MS);
        say({ noureon: 'page?', id });
      });
      const url = String(page?.url || '');
      return { id: device, ...(/^https?:/.test(url) && url.length <= 2000 ? { page: { title: String(page.title || '').slice(0, 300), url } } : {}) };
    },
    stop: () => win.removeEventListener('message', heard)
  };
}
