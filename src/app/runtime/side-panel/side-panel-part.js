// The one place where the page meets the side panel of the extension: in the panel its own interface is loaded (ui/side-panel/); on the website an address with `?chat=` (the panel's "open on the website")
// opens that chat.
import { replyUnderWay } from '../features/reply-stop.js';
import { USER_READY_EVENT } from '../features/user-ready.js';
import { keepAllowedSites } from './chat-modes.js';
import { MODELS } from '../shell/model-registry.js';
import { isSidePanel } from './panel-place.js';

const PARAM = 'chat';
const TRIES = 40;

export function startSidePanelPart(app, win = globalThis) {
  keepAllowedSites(app);
  if (isSidePanel(win)) {
    // (The controller is taken away when the reply is over: what became of the last one is remembered.)
    let last = null;
    const controller = () => { const now = app.getAbortController(); if (now) last = now; return now; };
    return import('../../ui/side-panel/start-side-panel.js').then(({ startSidePanel }) => startSidePanel({ ...app, models: MODELS, isReplying: () => replyUnderWay(controller()), wasStopped: () => last?.signal?.aborted === true, stopReply: () => app.getAbortController()?.abort() }))
      .catch((error) => console.warn('The interface of the side panel did not start.', error));
  }
  const url = new URL(win.location.href);
  const id = url.searchParams.get(PARAM);
  if (!id) return null;
  url.searchParams.delete(PARAM);
  win.history.replaceState(win.history.state, '', url);
  // (A chat written in the panel a moment ago may still be on its way here.)
  const open = (left) => {
    if (app.getConversations().some((chat) => chat.id === id)) void app.loadChat(id);
    else if (left) win.setTimeout(open, 500, left - 1);
  };
  win.document.addEventListener(USER_READY_EVENT, () => open(TRIES), { once: true });
  return null;
}
export const addressOfChat = (id, origin) => `${origin}/?${PARAM}=${encodeURIComponent(id)}`;
