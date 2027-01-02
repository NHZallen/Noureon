// The background page of the extension: it opens the panel, listens to the server while there is something to listen for (channel.js), does in Chrome what it is told (act.js), and tells the panel what is
// beside it.

import { createSteady } from './steady.js';
import { createActor } from './act.js';
import { captureOf } from './capture.js';
import { createChannel } from './channel.js';
import { createFiller } from './filler.js';
import { createOwnBrowser } from './own-browser.js';
import { createPictures } from './pictures.js';
import { createTabScope } from './tab-scope.js';

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

// The person closed what was being worked: nobody wants it done any more. (A tab the model closes because it was asked to is none of that.)
const scope = createTabScope({ chrome, onLeft: (tabId) => { if (browser.closing !== tabId) void finish({ byUser: true }); } });
const pictures = createPictures({ chrome });
// Cancel in the bar Chrome shows while a page is worked ends the whole work, not that tab alone. (A tab that was closed, or that the person opened the developer tools on, is only gone.)
const onDetached = (_tabId, reason) => { if (reason === 'canceled_by_user') void finish({ byUser: true }); };
const browser = createOwnBrowser({ chrome, scope, onDetached, mayHold: () => panels.size > 0 });
const runAction = createSteady({ chrome, browser, scope });
const filler = createFiller({ chrome, browser, scope, runAction });
const act = createActor({ chrome, browser, scope, filler, runAction });
const panels = new Map(); // the ports of the open panels -> their window
let asked = { tab: null, more: [] }; // what was beside the panel, and added to the message, when the person sent it

const READABLE = /^https?:\/\/(?!chromewebstore\.google\.com|chrome\.google\.com\/webstore)/;
const tabBeside = async (windowId) => (await chrome.tabs.query({ active: true, ...(windowId ? { windowId } : { lastFocusedWindow: true }) }))[0] || null;
const told = async (tab, { picture = false } = {}) => (tab ? {
  tabId: tab.id, title: tab.title || '', url: tab.url || '', readable: READABLE.test(tab.url || ''), icon: await pictures.icon(tab.url), ...(picture ? { picture: await pictures.ofTab(tab) } : {})
} : null);

// ---- What the panel is told of by itself: the page beside it, and the page that is worked (the person may be looking at another one) ----
async function tell(port) {
  const tab = await tabBeside(panels.get(port));
  const work = scope.running ? await chrome.tabs.get(scope.front).catch(() => null) : null;
  const message = { type: 'beside', page: await told(tab, { picture: true }), work: work ? { ...await told(work), away: work.id !== tab?.id } : null };
  if (panels.has(port)) port.postMessage(message);
}
let telling = null;
const tellAll = () => { telling ||= setTimeout(() => { telling = null; for (const port of panels.keys()) void tell(port).catch(() => {}); }, 120); };
chrome.tabs.onActivated.addListener(tellAll);
chrome.tabs.onUpdated.addListener((_id, change, tab) => { if (tab.active && (change.status === 'complete' || change.title || change.url)) tellAll(); });
chrome.tabs.onRemoved.addListener((id) => { pictures.forget(id); tellAll(); });

// ---- The work of a message ----
async function begin(name, conversation) {
  if (scope.running) await finish();
  const tab = (asked.tab && await chrome.tabs.get(asked.tab).catch(() => null)) || await tabBeside([...panels.values()].at(-1));
  if (!tab) return { ok: false, error: 'there is no window' };
  browser.begin();
  await scope.begin({ tab, name, conversation, more: (await Promise.all(asked.more.map((id) => chrome.tabs.get(id).catch(() => null)))).filter((one) => one && READABLE.test(one.url || '')) });
  keepLine();
  stirred();
  tellAll();
  return { ok: true };
}
// A work the server forgot (it was started anew meanwhile) ends by itself: no question waits longer than ten minutes, and no action takes as long.
const QUIET_MS = 12 * 60_000;
let quiet = null;
const stirred = () => { clearTimeout(quiet); quiet = scope.running ? setTimeout(() => { if (scope.running) void finish(); }, QUIET_MS) : null; };
async function finish({ byUser = false, mark = '' } = {}) {
  // (The server is told first, and not waited for: what is on the screen of the person is put right at once.)
  const told = byUser ? channel.ended() : null;
  filler.forget();
  await browser.release();
  await scope.end(mark);
  stirred();
  await told;
  // (A question the server took back meanwhile may have left its mark.)
  if (byUser && !scope.running) await scope.mark('');
  keepLine();
  tellAll();
  return { ok: true };
}

const restored = Promise.all([scope.restore(), chrome.storage.session.get('access')]).then(([, { access }]) => { if (access) channel.use(access); keepLine(); });
const channel = createChannel({
  onAction: async (action) => {
    await restored;
    if (action.type === 'begin') return begin(String(action.name || 'Noureon').slice(0, 60), String(action.conversation || ''));
    // (The end of a reply of another chat is not the end of the work of this one.)
    if (action.type === 'end') return action.conversation && scope.conversation && action.conversation !== scope.conversation ? { ok: true } : finish({ mark: action.mark });
    if (action.type === 'mark') { await scope.mark(action.mark); stirred(); if (action.mark === 'need') { await browser.toPerson(); if (!panels.size) await browser.rest(); } return { ok: true }; }
    stirred();
    const before = scope.front;
    const result = await act(action);
    if (scope.front !== before) tellAll();
    // The picture of a look is kept here for the step it belongs to.
    if (action.type === 'screenshot' && result.ok) result.picture = pictures.keep(result.mime, result.base64);
    return result;
  },
  onTicketOver: () => { if (scope.running) void finish(); void chrome.storage.session.remove('access'); for (const port of panels.keys()) port.postMessage({ type: 'ticket?' }); },
  // (A call of Chrome's own counts as work; waiting for the server does not.)
  stayAwake: () => { void chrome.runtime.getPlatformInfo(); }
});
function keepLine() { channel.want(panels.size > 0 || scope.running); }

// ---- What the person marked on a page: asked about with the right button (the panel opens), or taken along when they go over to the panel ----
const QUOTE_CHARS = 4000;
const quoteOf = (text, tab) => ({ text: String(text || '').trim().slice(0, QUOTE_CHARS), title: tab?.title || '', url: tab?.url || '' });
chrome.runtime.onInstalled.addListener(() => { chrome.contextMenus.create({ id: 'ask', title: chrome.i18n.getMessage('ask'), contexts: ['selection'] }, () => { void chrome.runtime.lastError; }); });
let quoted = null; // { windowId, quote }: for a panel that is still opening
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== 'ask' || !tab) return;
  // (Only the press itself may open the panel: nothing is waited for before.)
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  const quote = quoteOf(info.selectionText, tab);
  const port = [...panels].find(([, windowId]) => windowId === tab.windowId)?.[0];
  if (port) port.postMessage({ type: 'quote', quote }); else quoted = { windowId: tab.windowId, quote };
});

// ---- What the panel asks for ----
const ANSWERS = {
  /** The person sends a message: what is beside the panel then is what it is about, and the mark of the work before is taken back. */
  async sent({ conversation, name = '', more = [], without = false, blocked = [] }, windowId) {
    const tab = await tabBeside(windowId);
    asked = { tab: tab?.id || null, more: more.filter(Number.isInteger).slice(0, 8) };
    await restored;
    scope.block(blocked);
    const others = (await Promise.all(asked.more.map((id) => chrome.tabs.get(id).catch(() => null)))).filter((one) => READABLE.test(one?.url || ''));
    await scope.prepare({ tab, name: String(name || '').slice(0, 60), conversation: String(conversation || ''), more: others });
    return { page: without || !READABLE.test(tab?.url || '') ? null : await told(tab), more: await Promise.all(others.map((one) => told(one))), conversation };
  },
  async tabs(_args, windowId) {
    const tabs = (await chrome.tabs.query(windowId ? { windowId } : { lastFocusedWindow: true })).filter((tab) => READABLE.test(tab.url || ''));
    return Promise.all(tabs.slice(0, 40).map((tab) => told(tab, { picture: true })));
  },
  async selection(_args, windowId) {
    const tab = await tabBeside(windowId);
    if (!tab || !READABLE.test(tab.url || '') || scope.isBlocked(tab.url)) return null;
    const found = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: () => String(getSelection() || '') }).catch(() => []);
    return quoteOf(found.map((one) => one?.result).find((text) => text?.trim()), tab);
  },
  async name({ conversation, name }) { await scope.rename(String(conversation || ''), String(name || '').slice(0, 60)); return true; },
  /** A reply is over: how it went, for the name of its group (the work in a page says it by itself: this is for a reply that needed none). */
  async over({ conversation, mark }) { await restored; await scope.over(String(conversation || ''), mark); return true; },
  async show() {
    const tab = scope.front === null ? null : await chrome.tabs.get(scope.front).catch(() => null);
    if (tab) { await chrome.tabs.update(tab.id, { active: true }); await chrome.windows.update(tab.windowId, { focused: true }); }
    return Boolean(tab);
  },
  /** What the person typed in a panel (a login, a code, a card) goes into the page of the work. */
  fill: (typed) => filler.fill(typed),
  pictures: ({ names = [] }) => pictures.kept(names),
  async capture({ hint }, windowId) { const tab = await tabBeside(windowId); return tab ? captureOf(chrome, tab, hint) : null; },
  /** The person cut this computer off: the work ends, and the server is not listened to until the page gives a new ticket. */
  async hold() { if (scope.running) await finish({ byUser: true }); channel.drop(); await chrome.storage.session.remove('access'); return true; }
};

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'panel' || port.sender?.id !== chrome.runtime.id) return;
  panels.set(port, null);
  port.onDisconnect.addListener(() => {
    const windowId = panels.get(port);
    panels.delete(port);
    keepLine();
    // (With the panel closed nothing is held: a work that still goes on has its own tab, and one that waits for an answer waits without it.)
    if (!panels.size) void (scope.waits ? browser.rest() : browser.unhold());
    if (windowId && ![...panels.values()].includes(windowId)) void restored.then(() => scope.close(windowId));
  });
  port.onMessage.addListener(async (message) => {
    if (message.type === 'here') { panels.set(port, message.windowId); await restored; if (!channel.access) port.postMessage({ type: 'ticket?' }); keepLine(); void tell(port).catch(() => {}); void tabBeside(message.windowId).then((tab) => scope.open(tab)); if (quoted?.windowId === message.windowId) { port.postMessage({ type: 'quote', quote: quoted.quote }); quoted = null; } }
    if (message.type === 'ticket' && /^https?:\/\//.test(message.server)) {
      const access = { server: message.server, ticket: message.ticket };
      await chrome.storage.session.set({ access });
      channel.use(access);
    }
    if (message.type === 'ask' && Object.hasOwn(ANSWERS, message.what)) {
      const value = await Promise.resolve(ANSWERS[message.what](message.args || {}, message.windowId)).catch(() => null);
      port.postMessage({ type: 'told', id: message.id, value });
    }
  });
});

if (__TRY__) Object.assign(globalThis, { tryScope: scope, tryBrowser: browser, tryAct: act, tryDetached: (tabId, reason) => browser.detached({ tabId }, reason) });
