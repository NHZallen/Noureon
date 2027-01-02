// The background page of the extension: it opens the panel, listens to the server while there is something to listen for (channel.js) and does in Chrome what it is told (act.js).

import { createActor } from './act.js';
import { createChannel } from './channel.js';
import { createOwnBrowser } from './own-browser.js';
import { createTabScope } from './tab-scope.js';

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

const scope = createTabScope({ chrome });
// Cancel in the bar Chrome shows while a page is worked ends the whole work, not that tab alone. (A tab that was closed, or that the person opened the developer tools on, is only gone.)
const onDetached = (_tabId, reason) => { if (reason === 'canceled_by_user') void finish({ byUser: true }); };
const browser = createOwnBrowser({ chrome, scope, onDetached });
const act = createActor({ chrome, browser, scope });
const panels = new Map(); // the ports of the open panels -> their window
let asked = null; // the tab that was beside the panel when the person sent the message

const tabBeside = async (windowId) => (await chrome.tabs.query({ active: true, ...(windowId ? { windowId } : { lastFocusedWindow: true }) }))[0] || null;

async function begin(name) {
  if (scope.running) await finish();
  const tab = (asked && await chrome.tabs.get(asked).catch(() => null)) || await tabBeside([...panels.values()].at(-1));
  if (!tab) return { ok: false, error: 'there is no window' };
  await scope.begin({ tab, name });
  keepLine();
  return { ok: true };
}
async function finish({ byUser = false } = {}) {
  if (byUser) await channel.ended();
  await browser.release();
  await scope.end();
  keepLine();
  return { ok: true };
}

const restored = Promise.all([scope.restore(), chrome.storage.session.get('access')]).then(([, { access }]) => { if (access) channel.use(access); keepLine(); });
const channel = createChannel({
  onAction: async (action) => {
    await restored;
    if (action.type === 'begin') return begin(String(action.name || 'Noureon').slice(0, 40));
    if (action.type === 'end') return finish();
    return act(action);
  },
  onTicketOver: () => { void chrome.storage.session.remove('access'); for (const port of panels.keys()) port.postMessage({ type: 'ticket?' }); },
  // (A call of Chrome's own counts as work; waiting for the server does not.)
  stayAwake: () => { void chrome.runtime.getPlatformInfo(); }
});
function keepLine() { channel.want(panels.size > 0 || scope.running); }

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'panel' || port.sender?.id !== chrome.runtime.id) return;
  panels.set(port, null);
  port.onDisconnect.addListener(() => { panels.delete(port); keepLine(); });
  port.onMessage.addListener(async (message) => {
    if (message.type === 'here') { panels.set(port, message.windowId); await restored; if (!channel.access) port.postMessage({ type: 'ticket?' }); keepLine(); }
    if (message.type === 'ticket' && /^https?:\/\//.test(message.server)) {
      const access = { server: message.server, ticket: message.ticket };
      await chrome.storage.session.set({ access });
      channel.use(access);
    }
    if (message.type === 'page?') {
      const tab = await tabBeside(message.windowId);
      asked = tab?.id || null;
      port.postMessage({ type: 'page', id: message.id, page: tab?.url ? { title: tab.title || '', url: tab.url } : null });
    }
  });
});

if (__TRY__) Object.assign(globalThis, { tryScope: scope, tryBrowser: browser, tryAct: act, tryDetached: onDetached });
