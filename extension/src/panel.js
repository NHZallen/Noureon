// The side panel: Noureon itself (noureon.com/panel) in a frame, and the go-between of that page and the background page (worker.js). It has the login of the person's Noureon already, as any tab has.

const frame = document.getElementById('app');
const away = document.getElementById('away');
const again = document.getElementById('again');
const words = (key) => chrome.i18n.getMessage(key);
document.getElementById('away-text').textContent = words('away');
again.textContent = words('again');

// What the page may ask of this extension (src/app/runtime/side-panel/panel-link.js, `NEEDS`): one more with every change the page cannot do without.
const SPEAKS = 2;
const LOAD_MS = 20_000;
let timer = null;
let heardOf = false;
function load() {
  away.hidden = true;
  heardOf = false;
  drawn = false;
  document.body.classList.remove('is-drawn');
  clearTimeout(timer);
  timer = setTimeout(() => { if (!heardOf) away.hidden = false; }, LOAD_MS);
  frame.src = `${__SITE__}/panel`;
}
again.addEventListener('click', load);

const say = (message) => frame.contentWindow?.postMessage(message, __SITE__);
// (In the tests the panel is a window of its own beside the one it belongs to.)
const windowId = (__TRY__ && Number(location.hash.slice(1))) || (await chrome.windows.getCurrent()).id;
const { device } = await chrome.storage.local.get('device');
const own = device || crypto.randomUUID();
if (!device) await chrome.storage.local.set({ device: own });

// The background page may be put to sleep by Chrome: the port is opened again then.
let port = null;
let quote = null; // what was asked about before the page was there
let drawn = false;
let beside = null; // what the page was told last, for one that is loaded again
function open() {
  port = chrome.runtime.connect({ name: 'panel' });
  port.postMessage({ type: 'here', windowId });
  port.onMessage.addListener((message) => {
    if (message.type === 'ticket?') say({ noureon: 'ticket?' });
    if (message.type === 'told') say({ noureon: 'told', id: message.id, value: message.value });
    if (message.type === 'quote') { if (drawn) say({ noureon: 'quote', quote: message.quote }); else quote = message.quote; }
    if (message.type === 'beside') { beside = message; say({ noureon: 'beside', page: message.page, work: message.work }); }
  });
  port.onDisconnect.addListener(() => setTimeout(open, 200));
}
open();

window.addEventListener('message', (event) => {
  if (event.origin !== __SITE__ || event.source !== frame.contentWindow) return;
  const message = event.data || {};
  heardOf = true;
  away.hidden = true;
  if (message.noureon === 'hello?') { say({ noureon: 'hello', device: own, speaks: SPEAKS, version: chrome.runtime.getManifest().version }); if (beside) say({ noureon: 'beside', page: beside.page, work: beside.work }); }
  // (The page is the one of the website until its own interface for the panel is there.)
  if (message.noureon === 'drawn') {
    document.body.classList.add('is-drawn');
    drawn = true;
    if (quote) say({ noureon: 'quote', quote });
    quote = null;
  }
  if (message.noureon === 'ticket') port.postMessage({ type: 'ticket', server: message.server, ticket: message.ticket });
  if (message.noureon === 'ask') port.postMessage({ type: 'ask', id: message.id, what: message.what, args: message.args, windowId });
});
load();
