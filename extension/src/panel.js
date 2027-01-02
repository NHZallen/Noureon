// The side panel: Noureon itself (noureon.com/panel) in a frame, and the go-between of that page and the background page (worker.js). It has the login of the person's Noureon already, as any tab has.

const frame = document.getElementById('app');
const away = document.getElementById('away');
const again = document.getElementById('again');
const words = (key) => chrome.i18n.getMessage(key);
document.getElementById('away-text').textContent = words('away');
again.textContent = words('again');

const LOAD_MS = 20_000;
let timer = null;
let heardOf = false;
function load() {
  away.hidden = true;
  heardOf = false;
  clearTimeout(timer);
  timer = setTimeout(() => { if (!heardOf) away.hidden = false; }, LOAD_MS);
  frame.src = `${__SITE__}/panel`;
}
again.addEventListener('click', load);

const say = (message) => frame.contentWindow?.postMessage(message, __SITE__);
const { id: windowId } = await chrome.windows.getCurrent();
const { device } = await chrome.storage.local.get('device');
const own = device || crypto.randomUUID();
if (!device) await chrome.storage.local.set({ device: own });

// The background page may be put to sleep by Chrome: the port is opened again then.
let port = null;
function open() {
  port = chrome.runtime.connect({ name: 'panel' });
  port.postMessage({ type: 'here', windowId });
  port.onMessage.addListener((message) => {
    if (message.type === 'ticket?') say({ noureon: 'ticket?' });
    if (message.type === 'page') say({ noureon: 'page', id: message.id, page: message.page });
  });
  port.onDisconnect.addListener(() => setTimeout(open, 200));
}
open();

window.addEventListener('message', (event) => {
  if (event.origin !== __SITE__ || event.source !== frame.contentWindow) return;
  const message = event.data || {};
  heardOf = true;
  away.hidden = true;
  if (message.noureon === 'hello?') say({ noureon: 'hello', device: own });
  if (message.noureon === 'ticket') port.postMessage({ type: 'ticket', server: message.server, ticket: message.ticket });
  if (message.noureon === 'page?') port.postMessage({ type: 'page?', id: message.id, windowId });
});
load();
