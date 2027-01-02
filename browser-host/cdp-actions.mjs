#!/usr/bin/env node
// One DevTools action, run in a throw-away container that joins the browser's network (docker-args.mjs sidecarArgs). Prints ONE line of JSON: {"ok":true,...} or
// {"ok":false,"error":"..."}; the exit code is 0 only for ok. Needs Node 22 (global WebSocket). The browser does not need --remote-allow-origins: this client sends no Origin.
//   node cdp-actions.mjs '{"type":"navigate","url":"https://example.com/"}'
//   actions: navigate {url, tabId?}   screenshot {tabId?, format?: "png"|"jpeg", quality?}   text {tabId?, maxChars?}   tabs {op: "list"|"new"|"close"|"activate"|"reload", tabId?, url?}
//   snapshot {tabId?, maxChars?}  the page as a list of things to act on, each with a number (`ref`) that stays good while the page stays the same document
//   snapshot {inOrder: true, scrolled?, tabId?, maxChars?}  the same page as `content`: words and things in the order of the page, the part around the window when it is long (page-look.mjs); `elements` is every thing of it. `scrolled`: it follows a scroll, menus that stay on the screen are not told again
//   click {ref, tabId?}   type {ref, text, submit?, tabId?}   press {key, tabId?}   scroll {direction: "up"|"down"|"left"|"right"|"top"|"bottom", by?, tabId?}   back {tabId?}   wait {ms}
//   hover {ref, tabId?}  puts the mouse over a thing (a menu that opens that way)      scroll with {ref} moves the part of the page that thing is in
//   type on a list of choices chooses the one with those words; on a date, a time, a colour or a slider it sets the value (2027-01-31, 14:30, 2027-01-31T14:30, #ff0000, 40)
//   click {force: true}  clicks a thing that something else lies over (the click of the page itself, not of the mouse)
//   click, type and press take {dialog: {message, text?}}: OK is pressed when the page asks exactly that; any other question is answered with Cancel, a message is closed. What a page asked is in `dialogs`.
//   Without tabId an action is on the tab in front, which is the one the person sees; a click that opens a new tab answers with that one (`newTab`).
//   clear-site {sites: ["example.com"]}  logs the browser out of those sites: their cookies and what they stored (local storage, caches) are removed; says how many cookies went
//   download {ref? | url?, maxBytes?, tabId?}  does what makes the page send a file (a click on the thing, or the address) and takes the file itself out of the browser: { name, mime, size, base64 }; the file is not kept in the browser
//   fill-card {card: {number, expMonth, expYear, expYear4, cvc, name, line1?, …}, origins: ["https://…"], tabId?}  (also on standard input)  types the card into the fields of the page it can find; says which fields it filled and which it did not find, never a value
//   fill-code {code, origins: ["https://…"], tabId?}  (also on standard input)  types a one-time code into the code field of the page (one box, or one box for each digit); says only how many boxes it filled
//   upload {ref, files: [{name, mime, base64}]}  (body arrives on standard input: `--stdin`)  puts the files into the file field of the page (the element given, or the field it belongs to); at most 5 files and 8 MB together
//   fill-login {username?, password?, origins: ["https://…"], tabId?}  (body arrives on standard input: `--stdin`)  fills the visible login fields of the page, only when the page is of one of `origins`; says which
//   fields it filled, never their values. A password field is never read and never typed into by the other actions (logins go through the password vault, design doc §7).
import { pathToFileURL } from 'node:url';
import { FIELD_ROLES, MOST_WINDOWS, findRef, frameCorner, framesOf, lookAtPage } from './page-look.mjs';

const MAX_URL = 4096;
/** Only web pages may be opened. Not chrome://, file://, javascript:, data:, blob:, view-source:, devtools:, extension pages, or addresses with a password in them. */
export function checkNavigableUrl(text, { allowBlank = false } = {}) {
  if (typeof text !== 'string' || !text || text.length > MAX_URL) throw new Error('bad url');
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\s]/.test(text.trim()) ) throw new Error('bad url');
  if (allowBlank && text === 'about:blank') return text;
  let url;
  try { url = new URL(text.trim()); } catch { throw new Error('bad url'); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('only http and https pages may be opened');
  if (!url.hostname) throw new Error('bad url');
  if (url.username || url.password) throw new Error('an address with a user name or password in it is not allowed');
  return url.href;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The browser is called ready when its screen answers, which can be a moment before DevTools does (0.2 to 0.3 seconds, seen on the real host): the first action waits for it.
const DEVTOOLS_WAIT_MS = 10_000;
async function versionOf(devtools) {
  for (const until = Date.now() + DEVTOOLS_WAIT_MS; ;) {
    try { return await (await fetch(`${devtools}/json/version`)).json(); } catch (error) { if (Date.now() >= until) throw error; }
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
}
export async function connect(devtools, { onDialog = null, onEvent = null } = {}) {
  // (Not an address: the person's own Chrome, which the extension reaches through its debugger API — extension/src/own-browser.js. It answers the same calls.)
  if (typeof devtools?.connect === 'function') return devtools.connect({ onDialog, onEvent });
  const version = await versionOf(devtools);
  const socket = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', () => reject(new Error('could not open the DevTools socket')), { once: true }); });
  let nextId = 1; const waiting = new Map(); const events = [];
  socket.addEventListener('message', (event) => {
    const m = JSON.parse(String(event.data));
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } else if (m.method) { if (onEvent?.(m) !== false) events.push(m); if (m.method === 'Page.javascriptDialogOpening') onDialog?.(m, send); }
  });
  const send = (method, params = {}, sessionId, limitMs = 20_000) => new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`${method} took more than ${limitMs / 1000} s`)); }, limitMs);
    waiting.set(id, (m) => { clearTimeout(timer); m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result); });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  return { send, events, devtools, socket, close: () => socket.close() };
}

// ---- The small windows of a page (alert, confirm, prompt, "leave this page?") ----
// A page stands still while one is open, and only a connection that was there when it opened can close it. An action answers those that open while it goes on; the watch of the long-lived sidecar
// (cdp-service.mjs) those that open between two actions. A message is closed. A question is answered with Cancel, unless the action says that it is to be OK and the page asks just that: what is agreed to
// is what the server has read (it asks the person about paying and deleting).
const sameWords = (a, b) => String(a ?? '').replace(/\s+/g, ' ').trim() === String(b ?? '').replace(/\s+/g, ' ').trim();
export function answerTo({ type, message }, expected) {
  if (type === 'alert' || type === 'beforeunload') return { accept: true };
  // (The message the server has is cut at the same length as the one that is told.)
  if (!expected || !sameWords(clip(message, 500), expected.message)) return { accept: false };
  return { accept: true, ...(type === 'prompt' ? { promptText: String(expected.text ?? '').slice(0, 2000) } : {}) };
}
/** Answers the window an event tells of: { type, message, answer }, for the answer of the action. */
export async function answerDialog(event, send, expected) {
  const { type, message } = event.params;
  const answer = answerTo({ type, message }, expected);
  await send('Page.handleJavaScriptDialog', answer, event.sessionId, 5000).catch(() => {});
  return { type, message: clip(message, 500), answer: answer.accept ? 'ok' : 'cancel' };
}

// The browser's own windows (the address bar's drop-down, the tab strip, DevTools…) are also "page" targets; they are not what a person sees as a tab, and the
// policy turns their documents into error pages. Seen on the real machine: pages were opened in the drop-down of the address bar, and the next action looked at another target.
// Real tabs: any web page, about:blank, the new tab page, and the error page of a tab that could not load.
export function isUserPage(info) {
  if (!info || info.type !== 'page') return false;
  const url = String(info.url || '');
  if (/^(chrome-untrusted|devtools|chrome-extension):/.test(url)) return false;
  // The new tab page has more than one address ("new-tab-page", "newtab", and "new-tab-page-third-party" when Google is the search engine): all of them are tabs a person sees.
  if (/^chrome:\/\//.test(url)) return /^chrome:\/\/(newtab|new-tab-page(-third-party)?)(\/|$)/.test(url);
  return true;
}
const pagesOf = async (cdp) => (await cdp.send('Target.getTargets')).targetInfos.filter(isUserPage);

// ---- The order of the tabs ----
// Target.getTargets lists the tabs in no order that means anything (seen on the real machine: not the order they were made in, not the one of the tab strip), and /json/list lists them newest
// first. DevTools has no index of a tab in the strip (only the extension API has, and we decided not to put an extension in the browser for it: the screen has the real strip anyway).
// So the order is worked out: the order the tabs were made in, with a tab that another tab opened standing right after that one, as the browser does it.

export function orderByCreation(pages, newestFirst) {
  const rank = new Map([...newestFirst].reverse().map((id, i) => [id, i]));
  const made = [...pages].sort((a, b) => (rank.has(a.targetId) ? rank.get(a.targetId) : Infinity) - (rank.has(b.targetId) ? rank.get(b.targetId) : Infinity));
  const out = [];
  for (const page of made) {
    const parent = page.openerId ? out.findIndex((other) => other.targetId === page.openerId) : -1;
    if (parent < 0) { out.push(page); continue; }
    let at = parent + 1;
    while (at < out.length && out[at].openerId === page.openerId) at += 1;
    out.splice(at, 0, page);
  }
  return out;
}

async function inTabOrder(cdp, pages) {
  if (cdp.front) return pages;
  try {
    const listed = await (await fetch(`${cdp.devtools}/json/list`)).json();
    return orderByCreation(pages, listed.map((item) => item.id));
  } catch { return pages; }
}
// The tab in front: the one that is drawn. Of several windows (a site's sign-in window over the page) it is the one that has the keyboard, else the newest.
async function stateOfTabs(cdp, pages) {
  return Promise.all(pages.map(async (page) => {
    let session;
    try {
      session = await attach(cdp, page.targetId);
      const state = await cdp.send('Runtime.evaluate', { expression: '(document.visibilityState === "visible" ? 1 : 0) + (document.visibilityState === "visible" && document.hasFocus() ? 1 : 0)', returnByValue: true }, session, 2000);
      return Number(state.result?.value) || 0;
    } catch { return 0; } finally { if (session) await cdp.send('Target.detachFromTarget', { sessionId: session }).catch(() => {}); }
  }));
}
async function frontTab(cdp, all) {
  if (cdp.front) return cdp.front(all);
  // (A page that loads behind says that it is seen, though it is not: loadBehind.)
  const seen = all.filter((page) => !behind.has(page.targetId));
  const pages = seen.length ? seen : all;
  if (pages.length < 2) return pages[0];
  const states = await stateOfTabs(cdp, pages);
  const best = Math.max(...states);
  if (!best) return pages[0];
  const front = pages.filter((_, i) => states[i] === best);
  if (front.length === 1) return front[0];
  const newestFirst = await fetch(`${cdp.devtools}/json/list`).then((answer) => answer.json(), () => []);
  return newestFirst.map((item) => front.find((page) => page.targetId === item.id)).find(Boolean) || front[0];
}
async function pickTab(cdp, tabId) {
  const pages = await pagesOf(cdp);
  if (tabId) { const found = pages.find((p) => p.targetId === tabId); if (!found) throw new Error('no such tab'); return found.targetId; }
  if (pages.length) return (await frontTab(cdp, pages)).targetId;
  return (await cdp.send('Target.createTarget', { url: 'about:blank' })).targetId;
}
// ---- A page that loads behind the one in front ----
// A tab that is not in front draws nothing, and many sites (X) ask for their content only when they draw: opened behind, such a page was as empty when its turn came as at the start (seen with a browser that has
// a screen; one without draws every tab, so the first measurements did not show it). Told that it is seen and at work, the page draws and loads there too. That holds as long as the connection that said it, so
// one is kept for each such tab, until the tab comes to the front or is closed, a minute at most. Only the long-lived sidecar (cdp-service.mjs) can keep one.
const BEHIND_MS = 60_000;
const behind = new Map();
async function loadBehind(devtools, url) {
  const cdp = await connect(devtools, { onEvent: () => false });
  try {
    const { targetId } = await cdp.send('Target.createTarget', { url, background: true });
    const kept = { cdp, timer: setTimeout(() => inFront(targetId), BEHIND_MS) };
    kept.timer.unref?.();
    behind.set(targetId, kept);
    cdp.socket.addEventListener('close', () => inFront(targetId), { once: true });
    // (A browser that does not know one of these still loads the page, as a tab behind does.)
    const sessionId = await attach(cdp, targetId);
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId).catch(() => {});
    await cdp.send('Page.setWebLifecycleState', { state: 'active' }, sessionId).catch(() => {});
    return targetId;
  } catch (error) { cdp.close(); throw error; }
}
/** That tab is in front now, or gone: it needs no help any more. */
function inFront(targetId) {
  const kept = behind.get(targetId);
  if (!kept) return;
  behind.delete(targetId);
  clearTimeout(kept.timer);
  kept.cdp.close();
}
async function toFront(cdp, targetId) {
  await cdp.send('Target.activateTarget', { targetId });
  inFront(targetId);
}
// ---- The pages that are opened again next time ----
const EMPTY_PAGE = /^(about:blank|chrome:\/\/new-?tab(-page)?\/?)$/;
const keptAddress = (url) => { try { return /^https?:/i.test(checkNavigableUrl(url)); } catch { return false; } };
/** Whether the page has a field for a card, or a frame of a payment provider; a page that cannot be asked counts as one. */
async function asksForACard(cdp, targetId) {
  let sessionId = '';
  try {
    sessionId = await attach(cdp, targetId);
    const expression = `[...document.querySelectorAll('input, select, iframe')].some((e) => e.tagName === 'IFRAME'
      ? ${JSON.stringify(PAYMENT_FRAME_HOSTS)}.some((h) => { try { const u = new URL(e.src).hostname; return u === h || u.endsWith('.' + h); } catch { return false; } })
      : /^cc-/.test(e.getAttribute('autocomplete') || '') || /card.?number|cardnumber|cc-?num|\\bcvc\\b|\\bcvv\\b|卡號|安全碼/i.test([e.name, e.id, e.placeholder, e.getAttribute('aria-label')].join(' ')))`;
    const answer = await cdp.send('Runtime.evaluate', { expression, returnByValue: true }, sessionId, 3000);
    return answer.result?.value !== false;
  } catch {
    return true;
  } finally {
    if (sessionId) await cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {});
  }
}

async function attach(cdp, targetId) { return (await cdp.send('Target.attachToTarget', { targetId, flatten: true })).sessionId; }


// ---- What the page looks like to a model: the accessibility tree reduced to what can be acted on (design doc §4.3) ----
const ACTIONABLE = new Set(['link', 'button', 'textbox', 'searchbox', 'checkbox', 'radio', 'combobox', 'listbox', 'option', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'switch', 'slider', 'spinbutton', 'treeitem', 'textarea']);
const MAX_ELEMENTS = 300;
const TEXT_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton', 'textarea']);
const clip = (value, limit) => { const text = String(value ?? '').replace(/\s+/g, ' ').trim(); return text.length > limit ? `${text.slice(0, limit)}…` : text; };
const checkRef = (ref) => { if (!Number.isInteger(ref) || ref < 1) throw new Error('ref must be a number from the last snapshot'); return ref; };

/** The elements of an accessibility tree (CDP Accessibility.getFullAXTree `nodes`) that can be acted on, with the words that name them. A password field has no value and is labelled as one. */
export function elementsOfTree(nodes) {
  const out = [];
  for (const node of nodes || []) {
    const role = String(node.role?.value || '');
    if (node.ignored || !node.backendDOMNodeId) continue;
    const props = Object.fromEntries((node.properties || []).map((p) => [p.name, p.value?.value]));
    if (role === 'heading') { out.push({ ref: node.backendDOMNodeId, role: 'heading', level: Number(props.level) || undefined, name: clip(node.name?.value, 160) }); continue; }
    if (!ACTIONABLE.has(role)) continue;
    const element = { ref: node.backendDOMNodeId, role, name: clip(node.name?.value, 160) };
    if (props.protected === true || props.protected === 'true') { element.role = 'password field'; } else if (node.value?.value !== undefined && node.value.value !== '') element.value = clip(node.value.value, 160);
    for (const flag of ['disabled', 'required', 'focused', 'readonly']) if (props[flag] === true) element[flag] = true;
    if (props.checked !== undefined && props.checked !== false) element.checked = props.checked;
    if (props.expanded !== undefined) element.expanded = props.expanded;
    if (props.url) element.href = clip(props.url, 200);
    if (element.name || element.value || element.role === 'password field') out.push(element);
  }
  return out;
}

const KEYS = {
  Enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' }, Tab: { key: 'Tab', code: 'Tab', vk: 9 }, Escape: { key: 'Escape', code: 'Escape', vk: 27 },
  Backspace: { key: 'Backspace', code: 'Backspace', vk: 8 }, Delete: { key: 'Delete', code: 'Delete', vk: 46 }, ' ': { key: ' ', code: 'Space', vk: 32, text: ' ' },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 }, ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 }, ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 }, ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
  PageUp: { key: 'PageUp', code: 'PageUp', vk: 33 }, PageDown: { key: 'PageDown', code: 'PageDown', vk: 34 }, Home: { key: 'Home', code: 'Home', vk: 36 }, End: { key: 'End', code: 'End', vk: 35 }
};
KEYS.Space = KEYS[' '];

async function pressKey(cdp, sessionId, name) {
  const spec = KEYS[name];
  if (!spec) throw new Error(`that key is not supported (${Object.keys(KEYS).filter((k) => k !== ' ').join(', ')})`);
  const base = { key: spec.key, code: spec.code, windowsVirtualKeyCode: spec.vk, nativeVirtualKeyCode: spec.vk };
  await cdp.send('Input.dispatchKeyEvent', { type: spec.text ? 'keyDown' : 'rawKeyDown', ...base, ...(spec.text ? { text: spec.text } : {}) }, sessionId);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }, sessionId);
}

async function describeHere(cdp, sessionId) {
  const here = await cdp.send('Runtime.evaluate', { expression: 'JSON.stringify({ url: location.href, title: document.title })', returnByValue: true }, sessionId);
  return JSON.parse(here.result?.value || '{}');
}

const enableDom = async (cdp, sessionId) => { await cdp.send('DOM.enable', {}, sessionId).catch(() => {}); await cdp.send('Runtime.enable', {}, sessionId).catch(() => {}); };

// Where an element is on the screen (after scrolling it into view), as the middle of its first box.
async function centerOf(cdp, sessionId, ref, { x: across = 0.5, y: down = 0.5 } = {}) {
  await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId: ref }, sessionId).catch(() => {});
  const { quads } = await cdp.send('DOM.getContentQuads', { backendNodeId: ref }, sessionId).catch(() => ({ quads: [] }));
  const quad = (quads || []).find((q) => q.length === 8);
  if (!quad) throw new Error('that element is not on the page any more or cannot be seen: take a new snapshot (one of a menu that opens under the mouse is there after a hover over the menu)');
  const at = (i) => (quad[i] * (1 - across) + quad[i + 2] * across) * (1 - down) + (quad[i + 6] * (1 - across) + quad[i + 4] * across) * down;
  return { x: at(0), y: at(1) };
}
// The same for a thing of a look, which may be in a frame of another site: the frame is brought into the window too, and its place is added.
async function pointOf(cdp, sessionId, place, where) {
  if (!place.frame) return centerOf(cdp, sessionId, place.node, where);
  const frames = await framesOf(cdp, sessionId);
  const chain = [];
  for (let at = frames.find((frame) => frame.targetId === place.frame.targetId) || place.frame; at; at = frames.find((frame) => frame.sessionId === at.parentSession)) chain.unshift(at);
  for (const frame of chain) await frameCorner(cdp, frame).then(({ backendNodeId }) => cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId }, frame.parentSession)).catch(() => {});
  const inside = await centerOf(cdp, place.sessionId, place.node, where);
  let { x, y } = inside;
  for (const frame of chain) { const corner = await frameCorner(cdp, frame); x += corner.x; y += corner.y; }
  return { x, y };
}

const objectOf = async (cdp, place) => {
  if (place.frame) await enableDom(cdp, place.sessionId);
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: place.node }, place.sessionId).catch(() => { throw new Error('that element is not on the page any more: take a new snapshot'); });
  return object;
};

// Whether a click on a thing would reach it: the page is asked what lies at its middle, and, when that is something else, with the thing in the middle of the window (a bar at the top may lie over it) and at
// other places of it. { x, y } (0 to 1 of the thing) is a place that is open; { cover } the words of what lies over it. Something small that lies there is taken for a part of the thing itself (the drawing
// of a button, the words in a field).
const OPEN_PLACE_FN = `function (places, still) {
  const up = (node) => node.assignedSlot || node.parentNode || node.host || null;
  const within = (node, top) => { for (let at = node; at; at = up(at)) if (at === top) return true; return false; };
  const doc = this.ownerDocument;
  const hitAt = (x, y) => { let hit = doc.elementFromPoint(x, y); while (hit && hit.shadowRoot) { const deeper = hit.shadowRoot.elementFromPoint(x, y); if (!deeper || deeper === hit) break; hit = deeper; } return hit; };
  const near = this.closest && this.closest('a[href],button,label,[role=button],[role=option],[role=menuitem],[role=tab],[role=link]');
  const labels = this.labels ? [...this.labels] : [];
  let cover = null;
  const open = (place) => {
    const box = this.getClientRects()[0];
    if (!box) return true;
    const x = box.left + box.width * place[0]; const y = box.top + box.height * place[1];
    if (x < 0 || y < 0 || x >= doc.defaultView.innerWidth || y >= doc.defaultView.innerHeight) return true;
    const hit = hitAt(x, y);
    if (!hit || within(hit, this) || within(this, hit) || (near && within(hit, near)) || labels.some((label) => within(hit, label)) || (this.control && within(hit, this.control))) return true;
    let top = hit;
    for (let at = hit; at && !within(this, at); at = up(at)) if (at.nodeType === 1) top = at;
    const size = top.getBoundingClientRect(); const own = this.getBoundingClientRect();
    const fixed = /fixed|sticky/.test(doc.defaultView.getComputedStyle(top).position);
    if (!fixed && size.width * size.height <= Math.max(own.width * own.height * 3, 2500)) return true;
    cover = (top.innerText || top.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
    return false;
  };
  if (open(places[0])) return { x: places[0][0], y: places[0][1] };
  if (!still) { this.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); if (open(places[0])) return { x: places[0][0], y: places[0][1] }; }
  for (const place of places.slice(1)) if (open(place)) return { x: place[0], y: place[1] };
  return { cover };
}`;
const PLACES = [[0.5, 0.5], [0.12, 0.5], [0.88, 0.5], [0.5, 0.15], [0.5, 0.85]];
const openPlace = async (cdp, sessionId, objectId, places, still) => (await cdp.send('Runtime.callFunctionOn', { objectId, functionDeclaration: OPEN_PLACE_FN, arguments: [{ value: places }, { value: still }], returnByValue: true }, sessionId, 5000).catch(() => null))?.result?.value || { x: 0.5, y: 0.5 };
/** Where to click a thing so that the click reaches it; an error with the words of what lies over it when there is no such place. */
async function openPointOf(cdp, sessionId, place) {
  const covered = (words) => new Error(`that element is covered by something else on the page${words ? ` (it says: "${words}")` : ''}, so it was not clicked. Close or finish what covers it first`);
  // (This also brings it, and the frames it is in, into the window.)
  await pointOf(cdp, sessionId, place);
  const object = await objectOf(cdp, place);
  const found = await openPlace(cdp, place.sessionId, object.objectId, PLACES, false);
  if (found.cover !== undefined) throw covered(found.cover);
  const point = await pointOf(cdp, sessionId, place, found);
  // In a frame of another site: something of the page around it may lie over the frame.
  for (let frame = place.frame; frame; frame = (await framesOf(cdp, sessionId)).find((entry) => entry.sessionId === frame.parentSession)) {
    if (frame.parentSession !== sessionId) continue;
    const corner = await frameCorner(cdp, frame);
    const owner = await cdp.send('DOM.resolveNode', { backendNodeId: corner.backendNodeId }, sessionId);
    const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: corner.backendNodeId }, sessionId);
    const over = await openPlace(cdp, sessionId, owner.object.objectId, [[(point.x - model.border[0]) / model.width, (point.y - model.border[1]) / model.height]], true);
    if (over.cover !== undefined) throw covered(over.cover);
  }
  return point;
}

// A field whose value is chosen, not typed: a list of choices, a date, a time, a colour, a slider. Set the way the page notices it (its own setter, then the two events). null for any other field.
const CHOOSE_FN = `function (text) {
  const win = this.ownerDocument.defaultView;
  const tell = () => { this.dispatchEvent(new win.Event('input', { bubbles: true })); this.dispatchEvent(new win.Event('change', { bubbles: true })); };
  const plain = (value) => String(value).replace(/\\s+/g, ' ').trim().toLowerCase();
  if (this.tagName === 'SELECT') {
    if (this.disabled) return { disabled: true };
    const options = [...this.options].filter((option) => !option.disabled);
    const wanted = plain(text);
    const only = (list) => (list.length === 1 ? list[0] : null);
    const found = options.find((option) => plain(option.text) === wanted) || options.find((option) => plain(option.value) === wanted) || (wanted && (only(options.filter((option) => plain(option.text).startsWith(wanted))) || only(options.filter((option) => plain(option.text).includes(wanted)))));
    if (!found) return { options: options.slice(0, 30).map((option) => option.text) };
    this.focus();
    if (this.multiple) found.selected = true; else this.selectedIndex = found.index;
    tell();
    return { value: found.text };
  }
  const LIKE = { date: '2027-01-31', time: '14:30', 'datetime-local': '2027-01-31T14:30', month: '2027-01', week: '2027-W05', color: '#ff0000', range: '40' };
  if (this.tagName !== 'INPUT' || !Object.hasOwn(LIKE, this.type)) return null;
  if (this.disabled || this.readOnly) return { disabled: true };
  const before = this.value;
  const set = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set;
  if (this.type === 'range' && !(Number.isFinite(Number(text)) && text.trim())) return { wants: LIKE.range };
  set.call(this, this.type === 'color' ? text.trim().toLowerCase() : text.trim());
  if ((text.trim() && !this.value) || (this.type === 'color' && this.value !== text.trim().toLowerCase())) { set.call(this, before); return { wants: LIKE[this.type] }; }
  this.focus();
  tell();
  return { value: this.value };
}`;

// Where a point of the page is on the live screen, as 0 to 1 of the whole screen: the picture the person sees has the tabs and the address bar over the page, so their height is added
// (measured with outerHeight - innerHeight, never written in). Gives null when it cannot be measured; it only tells the screen where the model's circle goes.
async function screenPointOf(cdp, sessionId, x, y) {
  try {
    const here = await cdp.send('Runtime.evaluate', { expression: 'JSON.stringify({ iw: innerWidth, ih: innerHeight, ow: outerWidth, oh: outerHeight, sx: screenX, sy: screenY, sw: screen.width, sh: screen.height })', returnByValue: true }, sessionId);
    const m = JSON.parse(here.result?.value || '{}');
    const width = m.sw || m.ow;
    const height = m.sh || m.oh;
    if (!(width > 0 && height > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const left = (m.sx || 0) + Math.max(0, ((m.ow || m.iw) - m.iw) / 2);
    const top = (m.sy || 0) + Math.max(0, (m.oh || m.ih) - m.ih);
    const unit = (value) => Math.round(Math.min(1, Math.max(0, value)) * 10_000) / 10_000;
    return { x: unit((left + x) / width), y: unit((top + y) / height) };
  } catch { return null; }
}

// What kind of field it is, by the page itself: 'password', 'card', 'code', 'bank', 'login' (the user name or e-mail of a login) or '' (an ordinary field); the fields of a kind are drawn as dots and given to a model without their value.
async function isPasswordField(cdp, sessionId, ref) {
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: ref }, sessionId).catch(() => { throw new Error('that element is not on the page any more: take a new snapshot'); });
  const answer = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: FIELD_KIND_FN, returnByValue: true }, sessionId);
  const kind = String(answer.result?.value || '');
  return { objectId: object.objectId, password: kind === 'password', kind };
}

// After an action: what it did gets a moment to start. A page that starts to load (a click on a link, a form sent) is waited for until it has loaded (at most 10 s); a page that stays
// where it is is waited for until it has stopped changing (at most about a second); then where it is. This takes about 0.2 s on a page that does nothing, where a fixed wait of 0.4 s
// plus a look every 0.25 s took twice that for every action. `cdp.mark` is how many events there were before the action, so that only what the action started is looked at.
const NAVIGATION_WINDOW_MS = 75;
const QUIET_PROBE = `new Promise((resolve) => {
  const start = performance.now(); let last = start;
  const observer = new MutationObserver(() => { last = performance.now(); });
  observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  const tick = () => { const now = performance.now(); if (now - last >= 120 || now - start >= 1200) { observer.disconnect(); resolve(true); } else setTimeout(tick, 40); };
  setTimeout(tick, 120);
})`;
// After a scroll only what comes in or goes counts (a moving advertisement changes its style all the time): 0.25 s when nothing does, as before.
const QUIET_LIST_PROBE = `new Promise((resolve) => {
  const start = performance.now(); let last = 0;
  const observer = new MutationObserver((list) => { if (list.some((entry) => entry.addedNodes.length)) last = performance.now(); });
  observer.observe(document, { subtree: true, childList: true });
  const tick = () => { const now = performance.now(); if ((now - start >= 250 && (!last || now - last >= 150)) || now - start >= 1200) { observer.disconnect(); resolve(true); } else setTimeout(tick, 50); };
  setTimeout(tick, 250);
})`;
// The tab an action opened (a link that opens in a new one), when there is one: it is in front now, so it is waited for until it is loaded (at most 10 s) and the answer is about it.
async function openedTab(cdp, { targetId, before }) {
  const known = new Set(before.map((page) => page.targetId));
  const page = (await pagesOf(cdp).catch(() => [])).find((entry) => !known.has(entry.targetId) && entry.openerId === targetId);
  if (!page) return null;
  try {
    const session = await attach(cdp, page.targetId);
    let here = {};
    for (let waited = 0; waited < 10_000; waited += 100) {
      const state = await cdp.send('Runtime.evaluate', { expression: 'JSON.stringify({ url: location.href, title: document.title, ready: document.readyState })', returnByValue: true }, session, 5000).catch(() => null);
      here = JSON.parse(state?.result?.value || '{}');
      if (here.ready === 'complete' && here.url !== 'about:blank') break;
      if (here.url === 'about:blank' && waited >= 3000) break; // (an empty tab stays empty)
      await wait(100);
    }
    return { tabId: page.targetId, url: here.url || page.url, title: here.title || '', newTab: true };
  } catch { return { tabId: page.targetId, url: page.url, title: page.title, newTab: true }; }
}

// `place` is where the action was (findRef); `tab` { targetId, before } are the tabs there were before it: a new one that it opened is what the answer is about.
async function settle(cdp, sessionId, { place = null, tab = null } = {}) {
  const mine = () => cdp.events.slice(cdp.mark || 0).filter((e) => e.sessionId === sessionId);
  const since = (method) => mine().some((e) => e.method === method);
  // Loaded, or nothing is left that loads: a frame that was taken out of the page while it loaded never says that it is done (ten seconds were waited for it).
  const loaded = () => {
    const going = new Set();
    for (const { method, params = {} } of mine()) {
      if (method === 'Page.frameStoppedLoading') return true;
      if (method === 'Page.frameStartedLoading') going.add(params.frameId);
      if (method === 'Page.frameDetached' && params.reason !== 'swap') going.delete(params.frameId);
    }
    return !going.size;
  };
  let loading = false;
  for (let waited = 0; waited < NAVIGATION_WINDOW_MS && !loading; waited += 25) {
    loading = since('Page.frameStartedLoading');
    if (!loading) await wait(25);
  }
  loading = loading || since('Page.frameStartedLoading');
  const opened = tab && await openedTab(cdp, tab);
  if (opened) return opened;
  if (loading) {
    for (let i = 0; i < 200 && !loaded(); i += 1) await wait(50);
    await wait(60);
  } else {
    // (After an action in a frame of another site, the frame is what changes.)
    await Promise.all([sessionId, ...(place?.frame ? [place.sessionId] : [])].map((session) => cdp.send('Runtime.evaluate', { expression: QUIET_PROBE, awaitPromise: true, returnByValue: true }, session, 4000).catch(() => null)));
    // The page may have started to load while it was being looked at (the old document answers until the new one arrives).
    if (since('Page.frameStartedLoading')) {
      for (let i = 0; i < 200 && !loaded(); i += 1) await wait(50);
      await wait(60);
    }
  }
  return tab && await openedTab(cdp, tab) || describeHere(cdp, sessionId).catch(() => ({}));
}


// ---- Fields that hold a secret are drawn as dots, whoever looks (design doc §7): the page itself shows them so, so the model's pictures, the picture kept with the message and the live screen all
// show dots. A password field is dots in any browser; the others are the card (number, expiry, security code, name on the card), a code of a message or an app, an identifier of a bank or a state, and the user name or e-mail of a login (a field of
// a form that holds a password, or one the page itself calls a user name or an e-mail). They get `data-nb-secret` and `-webkit-text-security: disc`; a snapshot gives them without their value (only that they are filled).
// Done with a constructed style sheet and the style of the element (a page's content security policy does not stop either), in the page and in its frames of the same site; the frames of a payment provider are done one by one.
const FIELD_KIND_SRC = `(() => {
  const CARD = /card.?number|cardnumber|credit.?card|cc-?num|cvc|cvv|csc|security.?code|expir|exp.?date|mm ?\\/ ?yy|name on card|card.?holder|卡號|信用卡|安全碼|有效期|持卡人|numéro de carte|номер карты|número de tarjeta/i;
  const CODE = /otp|one.?time|verification.?code|驗證碼|验证码|2fa/i;
  const BANK = /iban|account.?number|routing|sort.?code|swift|身分證|身份证|銀行帳|帳戶號|ssn|social.?security/i;
  return (el) => {
    if (!el || el.tagName !== 'INPUT') return ''; // (no instanceof test: an element of a frame is of the frame own class)
    if (el.type === 'password' || el.hasAttribute('data-nb-pw')) return 'password'; // (data-nb-pw: one the eye showed as typed, its type is text for the time being)
    if (el.hasAttribute('data-nb-secret')) return el.getAttribute('data-nb-secret') || 'filled'; // a field a tool filled, or one that was marked before
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (!['text', 'email', 'tel', 'search', 'number', 'url', ''].includes(type)) return '';
    const ac = (el.autocomplete || '').toLowerCase();
    const text = [el.name, el.id, el.getAttribute('aria-label'), el.placeholder, el.labels && el.labels[0] && el.labels[0].textContent].join(' ');
    if (/(^|\\s)cc-/.test(ac) || CARD.test(text)) return 'card';
    if (/one-time-code/.test(ac) || CODE.test(text)) return 'code';
    if (BANK.test(text)) return 'bank';
    if (/(^|\\s)(username|email|tel)(\\s|$)/.test(ac) || /(^|\\s)(current|new)-password/.test(ac)) return 'login';
    if (el.form && el.form.querySelector('input[type=password]')) return 'login';
    return '';
  };
})()`;
const SECRET_SHEET_SRC = `(d) => {
  if (d.__nbSecretSheet) return;
  const win = d.defaultView;
  if (!win || typeof win.CSSStyleSheet !== 'function') return;
  const sheet = new win.CSSStyleSheet();
  sheet.replaceSync('html:not([data-nb-reveal]) [data-nb-secret] { -webkit-text-security: disc !important; }');
  d.adoptedStyleSheets = [...d.adoptedStyleSheets, sheet];
  d.__nbSecretSheet = true;
}`;
// The whole page (and the frames of the same site in it): every field that holds a secret is marked. Gives how many fields there are of each kind.
// (`kept`: the fields are marked and look as they did: who takes the picture covers them in it, extension/src/own-browser.js.)
const maskPageSrc = (reveal, kept = false) => `(() => {
  const REVEAL = ${reveal ? 'true' : 'false'};
  const kindOf = ${FIELD_KIND_SRC};
  const sheetFor = ${SECRET_SHEET_SRC};
  const docs = [];
  const walk = (d, depth) => { docs.push(d); if (depth > 4) return; for (const f of d.querySelectorAll('iframe')) { try { if (f.contentDocument) walk(f.contentDocument, depth + 1); } catch (e) { /* another site */ } } };
  walk(document, 0);
  const found = {};
  for (const d of docs) {
    if (d.documentElement) d.documentElement.toggleAttribute('data-nb-reveal', REVEAL || ${kept ? 'true' : 'false'});
    for (const el of d.querySelectorAll('input')) {
      const kind = kindOf(el);
      if (!kind) continue;
      found[kind] = (found[kind] || 0) + 1;
      if (kind === 'password') {
        // The eye of the person shows a password as typed by making the field a plain one for the time being; the dots come back (type password) with the next look of the model or when the eye is closed.
        if (REVEAL && el.type === 'password') { el.setAttribute('data-nb-pw', '1'); el.type = 'text'; }
        else if (!REVEAL && el.hasAttribute('data-nb-pw')) { el.type = 'password'; el.removeAttribute('data-nb-pw'); }
        continue;
      }
      sheetFor(d);
      el.setAttribute('data-nb-secret', kind);
    }
  }
  return JSON.stringify(found);
})()`;
// One element a tool is about to type a secret into: marked first, so that what is typed is never seen in the clear.
const MARK_SECRET_FN = `function () {
  const sheetFor = ${SECRET_SHEET_SRC};
  sheetFor(this.ownerDocument);
  this.setAttribute('data-nb-secret', 'filled');
  return true;
}`;
const FIELD_KIND_FN = `function () { const kindOf = ${FIELD_KIND_SRC}; return kindOf(this); }`;

async function markSecret(cdp, sessionId, objectId) {
  await cdp.send('Runtime.callFunctionOn', { objectId, functionDeclaration: MARK_SECRET_FN, returnByValue: true }, sessionId).catch(() => {});
}
// While the person holds the browser from the live screen and pressed the eye, the fields are shown as typed (the model waits and looks at nothing then); every look of the model puts the dots back first.
let revealing = false;
/** Marks the fields of the page that hold a secret, in the page and in the frames of the payment providers (a frame of another site is its own target). `reveal` shows them as typed instead of as dots. */
export async function maskPage(cdp, sessionId, { reveal = false } = {}) {
  const expression = maskPageSrc(reveal);
  await cdp.send('Runtime.evaluate', { expression: cdp.covers ? maskPageSrc(reveal, true) : expression, returnByValue: true }, sessionId, 5000).catch(() => {});
  for (const frame of await paymentFrames(cdp).catch(() => [])) {
    let frameSession;
    try {
      frameSession = await attach(cdp, frame.targetId);
      await cdp.send('Runtime.evaluate', { expression, returnByValue: true }, frameSession, 5000);
    } catch { /* a frame that cannot be reached is left */ } finally {
      if (frameSession) await cdp.send('Target.detachFromTarget', { sessionId: frameSession }).catch(() => {});
    }
  }
}
// What a look of the model does first: the dots are back, and they stay (the eye is off) until the person asks again.
const maskForModel = (cdp, sessionId) => { revealing = false; return maskPage(cdp, sessionId); };

// ---- The password vault: the login fields of the page, filled with what the server handed over (design doc §7). Nothing that is typed here is ever given back. ----
const FIELD_FINDER = `(() => {
  const visible = (el) => { const box = el.getBoundingClientRect(); const style = getComputedStyle(el); return box.width > 4 && box.height > 4 && style.visibility !== 'hidden' && style.display !== 'none' && !el.disabled && !el.readOnly; };
  const inputs = [...document.querySelectorAll('input')].filter(visible);
  const password = inputs.find((el) => el.type === 'password' || el.hasAttribute('data-nb-pw')) || null;
  const textual = (el) => ['text', 'email', 'tel', 'search', ''].includes((el.getAttribute('type') || '').toLowerCase());
  const hinted = (el) => /user|email|login|account|identifier|phone|mail/i.test([el.name, el.id, el.autocomplete, el.getAttribute('aria-label'), el.placeholder].join(' '));
  let user = null;
  const candidates = inputs.filter(textual);
  if (password) {
    const before = candidates.filter((el) => el.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING);
    user = before.filter(hinted).at(-1) || before.at(-1) || null;
  } else {
    user = candidates.find((el) => /username|email/.test(el.autocomplete)) || candidates.find(hinted) || (candidates.length === 1 ? candidates[0] : null);
  }
  return { user, password, origin: location.origin };
})()`;

async function fillLogin(cdp, action, targetId, sessionId) {
  const allowed = Array.isArray(action.origins) ? action.origins.filter((o) => typeof o === 'string' && /^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(o)) : [];
  if (!allowed.length) throw new Error('the login does not say which sites it is for');
  const username = typeof action.username === 'string' && action.username.length <= 1024 ? action.username : '';
  const password = typeof action.password === 'string' && action.password.length <= 4096 ? action.password : '';
  if (!username && !password) throw new Error('there is nothing to fill');
  const found = await cdp.send('Runtime.evaluate', { expression: FIELD_FINDER, returnByValue: false }, sessionId);
  if (found.exceptionDetails) throw new Error('the page could not be looked at');
  const props = await cdp.send('Runtime.getProperties', { objectId: found.result.objectId, ownProperties: true }, sessionId);
  const of = (name) => props.result.find((p) => p.name === name)?.value;
  const origin = String(of('origin')?.value || '');
  // The page must be a site of this login at the moment of filling (the server looked before, a page can move after that).
  if (!allowed.includes(origin)) throw new Error('this page is not a site of that login; nothing was filled');
  const filled = [];
  for (const [kind, text, element] of [['username', username, of('user')], ['password', password, of('password')]]) {
    if (!text || !element?.objectId) continue;
    await markSecret(cdp, sessionId, element.objectId);
    await cdp.reach?.(sessionId, element.objectId);
    const focused = await cdp.send('Runtime.callFunctionOn', { objectId: element.objectId, functionDeclaration: 'function () { this.scrollIntoView({ block: "center" }); this.focus(); if (typeof this.select === "function") this.select(); return document.activeElement === this; }', returnByValue: true }, sessionId);
    if (focused.result?.value !== true) continue;
    await cdp.send('Input.insertText', { text }, sessionId);
    filled.push(kind);
  }
  if (!filled.length) throw new Error('no login field can be seen on this page');
  return { ok: true, tabId: targetId, origin, filled };
}

// The code of a message or an authenticator app: one box (autocomplete one-time-code, a name like otp or code) or one box for each digit. The code is typed, never given back.
const CODE_FINDER = `(() => {
  const visible = (el) => { const box = el.getBoundingClientRect(); const style = getComputedStyle(el); return box.width > 4 && box.height > 4 && style.visibility !== 'hidden' && style.display !== 'none' && !el.disabled && !el.readOnly; };
  const inputs = [...document.querySelectorAll('input')].filter((el) => visible(el) && !['password', 'checkbox', 'radio', 'hidden', 'submit', 'button'].includes(el.type));
  const hinted = (el) => /one-time-code/.test(el.autocomplete) || /otp|code|token|verification|pin|驗證/i.test([el.name, el.id, el.getAttribute('aria-label'), el.placeholder].join(' '));
  const single = inputs.filter((el) => Number(el.maxLength) === 1);
  if (single.length >= 4 && single.length <= 8) return { boxes: single, origin: location.origin };
  const one = inputs.find(hinted) || null;
  return { boxes: one ? [one] : [], origin: location.origin };
})()`;

async function fillCode(cdp, action, targetId, sessionId) {
  const allowed = Array.isArray(action.origins) ? action.origins.filter((o) => typeof o === 'string' && /^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(o)) : [];
  if (!allowed.length) throw new Error('the code does not say which sites it is for');
  const code = typeof action.code === 'string' && /^[0-9]{4,8}$/.test(action.code) ? action.code : '';
  if (!code) throw new Error('there is no code to type');
  const found = await cdp.send('Runtime.evaluate', { expression: CODE_FINDER, returnByValue: false }, sessionId);
  if (found.exceptionDetails) throw new Error('the page could not be looked at');
  const top = await cdp.send('Runtime.getProperties', { objectId: found.result.objectId, ownProperties: true }, sessionId);
  const origin = String(top.result.find((p) => p.name === 'origin')?.value?.value || '');
  if (!allowed.includes(origin)) throw new Error('this page is not a site of that login; nothing was typed');
  const list = top.result.find((p) => p.name === 'boxes')?.value;
  const boxes = list?.objectId ? (await cdp.send('Runtime.getProperties', { objectId: list.objectId, ownProperties: true }, sessionId)).result.filter((p) => /^\d+$/.test(p.name)).map((p) => p.value) : [];
  if (!boxes.length) throw new Error('no code field can be seen on this page');
  for (const box of boxes) await markSecret(cdp, sessionId, box.objectId);
  await cdp.reach?.(sessionId, boxes[0].objectId);
  const focus = (objectId) => cdp.send('Runtime.callFunctionOn', { objectId, functionDeclaration: 'function () { this.scrollIntoView({ block: "center" }); this.focus(); if (typeof this.select === "function") this.select(); return document.activeElement === this; }', returnByValue: true }, sessionId);
  if (boxes.length === 1) {
    if ((await focus(boxes[0].objectId)).result?.value !== true) throw new Error('the code field cannot take text');
    await cdp.send('Input.insertText', { text: code }, sessionId);
    return { ok: true, tabId: targetId, origin, boxes: 1 };
  }
  // A box for each digit: each box takes its digit (a page that moves on by itself is not in the way: the box is focused again for the next one).
  for (const [index, digit] of [...code].entries()) {
    const box = boxes[index];
    if (!box) break;
    if ((await focus(box.objectId)).result?.value !== true) throw new Error('a code box cannot take text');
    await cdp.send('Input.insertText', { text: digit }, sessionId);
  }
  return { ok: true, tabId: targetId, origin, boxes: boxes.length };
}

// A card: the fields of the page that take it, found by what the page itself says they are (autocomplete, then name, label and the like). The page may have its card fields in a frame of
// another site (many shops do); those cannot be reached from here, and the answer says which fields were not found so that the person can finish by taking over.
const CARD_FINDER = `(() => {
  const visible = (el) => { const box = el.getBoundingClientRect(); const style = getComputedStyle(el); return box.width > 4 && box.height > 4 && style.visibility !== 'hidden' && style.display !== 'none' && !el.disabled && !el.readOnly; };
  const fields = [...document.querySelectorAll('input, select')].filter(visible);
  const text = (el) => [el.name, el.id, el.autocomplete, el.getAttribute('aria-label'), el.placeholder, el.labels && el.labels[0] && el.labels[0].textContent].join(' ');
  const pick = (autocompletes, pattern, tag) => fields.find((el) => (!tag || el.tagName === tag) && autocompletes.includes(el.autocomplete)) || fields.find((el) => (!tag || el.tagName === tag) && pattern.test(text(el))) || null;
  const found = {
    number: pick(['cc-number'], /card.?number|cardnumber|card no|卡號|numéro de carte|номер карты|número de tarjeta/i),
    exp: pick(['cc-exp'], /expir|exp.?date|mm ?\\/ ?yy|有效期/i),
    expMonth: pick(['cc-exp-month'], /exp.*month|month|有效月/i),
    expYear: pick(['cc-exp-year'], /exp.*year|year|有效年/i),
    cvc: pick(['cc-csc'], /cvc|cvv|csc|security code|安全碼|code de sécurité|код безопасности|código de seguridad/i),
    name: pick(['cc-name'], /name on card|card.?holder|cardholder|持卡人|titulaire|держатель|titular/i),
    line1: pick(['address-line1', 'street-address'], /address.*1|street|addr1|地址/i),
    line2: pick(['address-line2'], /address.*2|apt|suite|addr2/i),
    city: pick(['address-level2'], /city|town|城市|ville|город|ciudad/i),
    state: pick(['address-level1'], /state|province|region|縣|州|省/i),
    zip: pick(['postal-code'], /zip|postal|post.?code|郵遞區號|code postal|индекс|código postal/i),
    country: pick(['country', 'country-name'], /country|國家|pays|страна|país/i),
    phone: pick(['tel'], /phone|tel|電話/i),
    email: pick(['email'], /e-?mail|信箱/i)
  };
  return Object.assign({ origin: location.origin }, found);
})()`;

// The frames that may hold card fields of a page: only those of a payment provider (a page cannot make the card go to a frame of its own choosing).
const PAYMENT_FRAME_HOSTS = ['stripe.com', 'stripe.network', 'paypal.com', 'braintreegateway.com', 'braintree-api.com', 'adyen.com', 'checkout.com', 'squareup.com', 'squarecdn.com', 'recurly.com', 'authorize.net', 'tappaysdk.com'];
let extraPaymentFrameHosts = [];
/** For tests only: more hosts that count as a payment provider (the real command never calls it). */
export const setPaymentFrameHostsForTest = (hosts) => { extraPaymentFrameHosts = Array.isArray(hosts) ? hosts.map(String) : []; };
const isPaymentFrame = (info) => {
  if (info?.type !== 'iframe') return false;
  let host = '';
  try { const url = new URL(info.url); if (url.protocol !== 'https:') return false; host = url.hostname.toLowerCase(); } catch { return false; }
  return [...PAYMENT_FRAME_HOSTS, ...extraPaymentFrameHosts].some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
};
async function paymentFrames(cdp) {
  const { targetInfos } = await cdp.send('Target.getTargets').catch(() => ({ targetInfos: [] }));
  return (targetInfos || []).filter(isPaymentFrame).slice(0, 12);
}

// The fields a finder gave back for one document (the page, or a frame of it), typed with the keys asked for; `of(name)` is the element of that name or nothing.
async function typeCardFields(cdp, frameSession, of, values, keys, filled, missing, required) {
  for (const key of keys) {
    const value = values[key];
    const element = of(key);
    if (!value) continue;
    // One of the two ways to give the expiry is enough (a box for both, or one for the month and one for the year).
    if (!element?.objectId) { if (required.includes(key) && !(key === 'exp' && of('expMonth')?.objectId && of('expYear')?.objectId)) missing.push(key); continue; }
    const kind = await cdp.send('Runtime.callFunctionOn', { objectId: element.objectId, functionDeclaration: 'function () { return this.tagName; }', returnByValue: true }, frameSession);
    if (kind.result?.value === 'SELECT') {
      const chosen = await cdp.send('Runtime.callFunctionOn', { objectId: element.objectId, functionDeclaration: 'function (wanted) { const w = String(wanted).toLowerCase(); const o = [...this.options].find((x) => x.value.toLowerCase() === w || x.text.trim().toLowerCase() === w || (w.length <= 2 && x.value.replace(/^0+/, "") === w.replace(/^0+/, ""))); if (!o) return false; this.value = o.value; this.dispatchEvent(new Event("input", { bubbles: true })); this.dispatchEvent(new Event("change", { bubbles: true })); return true; }', arguments: [{ value }], returnByValue: true }, frameSession);
      (chosen.result?.value === true ? filled : missing).push(key);
    } else {
      // The card itself is drawn as dots; the address that goes with it is an ordinary field.
      if (['number', 'exp', 'expMonth', 'expYear', 'cvc', 'name'].includes(key)) await markSecret(cdp, frameSession, element.objectId);
      await cdp.reach?.(frameSession, element.objectId);
      const focused = await cdp.send('Runtime.callFunctionOn', { objectId: element.objectId, functionDeclaration: 'function () { this.scrollIntoView({ block: "center" }); this.focus(); if (typeof this.select === "function") this.select(); return document.activeElement === this; }', returnByValue: true }, frameSession);
      if (focused.result?.value !== true) { missing.push(key); continue; }
      await cdp.send('Input.insertText', { text: String(value) }, frameSession);
      filled.push(key);
    }
  }
}

// eslint-disable-next-line no-control-regex
const clean = (value, limit) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, limit) : '');
/** The card as it is typed: only these fields, each checked; `null` when what is needed (number, expiry, security code, name) is not there. Nothing of it is ever logged or given back. */
export function checkCard(input) {
  const digits = clean(input?.number, 40).replace(/[\s-]/g, '');
  if (!/^[0-9]{12,19}$/.test(digits)) return null;
  const exp = clean(input?.exp, 10).replace(/\s/g, '');
  const match = /^(0?[1-9]|1[0-2])\/?([0-9]{2}|[0-9]{4})$/.exec(exp);
  if (!match) return null;
  const cvc = clean(input?.cvc, 6);
  if (!/^[0-9]{3,4}$/.test(cvc)) return null;
  const name = clean(input?.name, 80);
  if (!name) return null;
  const card = { number: digits, expMonth: match[1].padStart(2, '0'), expYear: match[2].slice(-2), expYear4: match[2].length === 4 ? match[2] : `20${match[2]}`, cvc, name };
  for (const [key, limit] of [['line1', 120], ['line2', 120], ['city', 80], ['state', 60], ['zip', 20], ['country', 60], ['phone', 30], ['email', 120]]) { const value = clean(input?.[key], limit); if (value) card[key] = value; }
  return card;
}

async function fillCard(cdp, action, targetId, sessionId) {
  const allowed = Array.isArray(action.origins) ? action.origins.filter((o) => typeof o === 'string' && /^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(o)) : [];
  if (!allowed.length) throw new Error('the card does not say which site it is for');
  const card = action.card && typeof action.card === 'object' ? action.card : null;
  if (!card || typeof card.number !== 'string' || typeof card.cvc !== 'string') throw new Error('there is no card to type');
  const found = await cdp.send('Runtime.evaluate', { expression: CARD_FINDER, returnByValue: false }, sessionId);
  if (found.exceptionDetails) throw new Error('the page could not be looked at');
  const props = await cdp.send('Runtime.getProperties', { objectId: found.result.objectId, ownProperties: true }, sessionId);
  const of = (name) => props.result.find((p) => p.name === name)?.value;
  const origin = String(of('origin')?.value || '');
  if (!allowed.includes(origin)) throw new Error('this page is not the site the card is for; nothing was typed');
  const values = { number: card.number, exp: `${card.expMonth}/${card.expYear}`, expMonth: card.expMonth, expYear: card.expYear4 || card.expYear, cvc: card.cvc, name: card.name, line1: card.line1, line2: card.line2, city: card.city, state: card.state, zip: card.zip, country: card.country, phone: card.phone, email: card.email };
  const filled = []; const missing = [];
  const required = ['number', 'exp', 'cvc', 'name'];
  await typeCardFields(cdp, sessionId, of, values, Object.keys(values), filled, missing, required);
  // Card fields that live in a frame of another site (a payment provider's: Stripe's number, expiry and security code boxes are one frame each) are typed into the same way, but only in frames of the providers named below.
  const wanted = Object.keys(values).filter((key) => values[key] && !filled.includes(key));
  if (wanted.length) {
    for (const frame of await paymentFrames(cdp)) {
      const stillWanted = wanted.filter((key) => !filled.includes(key));
      if (!stillWanted.length) break;
      let frameSession;
      try {
        frameSession = await attach(cdp, frame.targetId);
        const seen = await cdp.send('Runtime.evaluate', { expression: CARD_FINDER, returnByValue: false }, frameSession);
        if (seen.exceptionDetails) continue;
        const frameProps = await cdp.send('Runtime.getProperties', { objectId: seen.result.objectId, ownProperties: true }, frameSession);
        const frameOf = (name) => frameProps.result.find((p) => p.name === name)?.value;
        await typeCardFields(cdp, frameSession, frameOf, values, stillWanted, filled, missing, required);
      } catch { /* a frame that cannot be reached is skipped */ } finally {
        if (frameSession) await cdp.send('Target.detachFromTarget', { sessionId: frameSession }).catch(() => {});
      }
    }
    // What a frame filled is no longer missing.
    for (let i = missing.length - 1; i >= 0; i -= 1) if (filled.includes(missing[i])) missing.splice(i, 1);
    if (!filled.includes('exp') && filled.includes('expMonth') && filled.includes('expYear')) { const at = missing.indexOf('exp'); if (at >= 0) missing.splice(at, 1); }
  }
  if (!filled.length) throw new Error('no card field can be seen on this page; the person can take over and type the card');
  return { ok: true, tabId: targetId, origin, filled, missing };
}

// ---- Files: what the page sends as a download is taken out of the browser before it can be saved there, and handed back (design doc §8.2) ----
const MAX_DOWNLOAD = 25 * 1024 * 1024;
const DOWNLOADABLE = /^(application\/(octet-stream|pdf|zip|gzip|x-[\w.+-]+|vnd\.[\w.+-]+|msword|rtf|epub\+zip)|audio\/|video\/|text\/csv|text\/calendar|image\/(vnd|heic|tiff))/i;
const headerOf = (headers, name) => (headers || []).find((h) => h.name.toLowerCase() === name)?.value || '';
const isDownloadResponse = (headers) => /attachment/i.test(headerOf(headers, 'content-disposition')) || DOWNLOADABLE.test(headerOf(headers, 'content-type'));
/** The name of a downloaded file: the one the server says, else the last part of the address; never a path. */
export function downloadName(headers, url) {
  const disposition = headerOf(headers, 'content-disposition');
  let name = '';
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(disposition);
  if (star) { try { name = decodeURIComponent(star[1].trim()); } catch { name = star[1]; } }
  if (!name) name = /filename\s*=\s*"?([^";]+)"?/.exec(disposition)?.[1] || '';
  if (!name) { try { name = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || ''); } catch { name = ''; } }
  // eslint-disable-next-line no-control-regex
  name = name.split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '_').replace(/^\.+/, '').trim().slice(0, 120);
  return name || 'download';
}

// ---- Putting the person's file into the file field of the page: the file is built in the page from its bytes (no file lives on the machine of the browser), then the field is told it changed ----
const MAX_UPLOAD_FILES = 5;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
async function uploadFiles(cdp, action, targetId, sessionId) {
  const ref = checkRef(action.ref);
  const list = Array.isArray(action.files) ? action.files.slice(0, MAX_UPLOAD_FILES) : [];
  if (!list.length) throw new Error('say which files');
  let total = 0;
  for (const file of list) {
    // eslint-disable-next-line no-control-regex
    if (typeof file?.name !== 'string' || !file.name || file.name.length > 255 || /[\\/\u0000-\u001f]/.test(file.name)) throw new Error('a file name is not valid');
    if (typeof file.base64 !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(file.base64)) throw new Error('a file could not be read');
    total += Math.floor(file.base64.length * 0.75);
  }
  if (total > MAX_UPLOAD_BYTES) throw new Error('the files are larger than the page may be given at once');
  const place = await findRef(cdp, sessionId, ref);
  if (place.frame) await enableDom(cdp, place.sessionId);
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: place.node }, place.sessionId).catch(() => { throw new Error('that element is not on the page any more: take a new snapshot'); });
  const declaration = `function (files) {
    var input = this;
    if (!(input instanceof HTMLInputElement && input.type === "file")) {
      input = (this.control && this.control.type === "file" ? this.control : null) || (this.querySelector && this.querySelector('input[type="file"]')) || (this.closest && this.closest('label') && this.closest('label').control) || null;
    }
    if (!(input instanceof HTMLInputElement) || input.type !== "file") return "no_file_field";
    if (files.length > 1 && !input.multiple) return "single_file_only";
    var transfer = new DataTransfer();
    for (var i = 0; i < files.length; i++) {
      var raw = atob(files[i].base64), bytes = new Uint8Array(raw.length);
      for (var j = 0; j < raw.length; j++) bytes[j] = raw.charCodeAt(j);
      transfer.items.add(new File([bytes], files[i].name, { type: files[i].mime || "application/octet-stream" }));
    }
    input.files = transfer.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return "ok:" + input.files.length;
  }`;
  const answer = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: declaration, arguments: [{ value: list.map((file) => ({ name: file.name, mime: typeof file.mime === 'string' ? file.mime.slice(0, 100) : '', base64: file.base64 })) }], returnByValue: true }, place.sessionId, 45_000);
  const result = String(answer.result?.value || '');
  if (result === 'no_file_field') throw new Error('that element is not a file field: look for the button or field that takes a file');
  if (result === 'single_file_only') throw new Error('that field takes one file only');
  if (!result.startsWith('ok:')) throw new Error('the page did not take the file');
  return { ok: true, tabId: targetId, uploaded: Number(result.slice(3)), ...(await settle(cdp, sessionId)) };
}

async function downloadFile(cdp, action, targetId, sessionId) {
  const limit = Math.min(MAX_DOWNLOAD, Math.max(1024, Math.floor(Number(action.maxBytes)) || MAX_DOWNLOAD));
  if (!action.ref && !action.url) throw new Error('say what to click (ref) or which address (url)');
  const url = action.url ? checkNavigableUrl(action.url) : '';
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {});
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Response' }] }, sessionId);
  let found = null;
  let tooLarge = false;
  const seen = new Set();
  const handle = async () => {
    for (const event of cdp.events) {
      if (event.method !== 'Fetch.requestPaused' || event.sessionId !== sessionId || seen.has(event.params.requestId)) continue;
      seen.add(event.params.requestId);
      const { requestId, responseHeaders, request, responseStatusCode } = event.params;
      if (!found && responseStatusCode >= 200 && responseStatusCode < 300 && isDownloadResponse(responseHeaders)) {
        const declared = Number(headerOf(responseHeaders, 'content-length')) || 0;
        if (declared > limit) { tooLarge = true; await cdp.send('Fetch.failRequest', { requestId, errorReason: 'Aborted' }, sessionId).catch(() => {}); continue; }
        found = { requestId, headers: responseHeaders, url: request.url };
        continue;
      }
      await cdp.send('Fetch.continueResponse', { requestId }, sessionId).catch(() => cdp.send('Fetch.continueRequest', { requestId }, sessionId).catch(() => {}));
    }
  };
  try {
    if (action.ref) {
      const { x, y } = await pointOf(cdp, sessionId, await findRef(cdp, sessionId, checkRef(action.ref)));
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }, sessionId);
    } else {
      cdp.send('Page.navigate', { url }, sessionId, 30_000).catch(() => {}); // a download "fails" to navigate
    }
    for (let i = 0; i < 120 && !found && !tooLarge; i += 1) { await handle(); if (!found && !tooLarge) await wait(250); }
    if (tooLarge) throw new Error(`the file is larger than ${Math.round(limit / 1024 / 1024)} MB`);
    if (!found) throw new Error('the page did not send a file');
    const body = await cdp.send('Fetch.getResponseBody', { requestId: found.requestId }, sessionId, 40_000);
    // (Without `Buffer`: this also runs in the extension.)
    const base64 = body.base64Encoded ? body.body.replace(/\s/g, '') : btoa(Array.from(new TextEncoder().encode(body.body), (byte) => String.fromCharCode(byte)).join(''));
    const size = base64 ? base64.length * 0.75 - (/=*$/.exec(base64)[0].length) : 0;
    await cdp.send('Fetch.failRequest', { requestId: found.requestId, errorReason: 'Aborted' }, sessionId).catch(() => {});
    if (size > limit) throw new Error(`the file is larger than ${Math.round(limit / 1024 / 1024)} MB`);
    return { ok: true, tabId: targetId, name: downloadName(found.headers, found.url), mime: headerOf(found.headers, 'content-type').split(';')[0].trim().toLowerCase() || 'application/octet-stream', size, base64 };
  } finally {
    await cdp.send('Fetch.disable', {}, sessionId).catch(() => {});
  }
}

// ---- What scrolls: the page itself, or, where the page stands still (most web apps), the box in the middle of the window. In a page that is one frame, the frame. ----
const SCROLLER = `(win) => {
  const document = win.document;
  const root = document.scrollingElement || document.documentElement;
  const flow = (el) => win.getComputedStyle(el).overflowY;
  const still = (el) => el && /hidden|clip/.test(flow(el));
  if (root.scrollHeight > win.innerHeight + 4 && !still(document.documentElement) && !(still(document.body) && flow(document.documentElement) === 'visible')) return { root, box: root };
  const scrolls = (el) => el.scrollHeight > el.clientHeight + 4 && el.clientHeight > 80 && /auto|scroll|overlay/.test(flow(el));
  const up = (el) => { for (let at = el; at; at = at.assignedSlot || at.parentElement || at.getRootNode().host) if (scrolls(at)) return at; return null; };
  const under = (x, y) => { let el = document.elementFromPoint(x, y); while (el && el.shadowRoot) { const deeper = el.shadowRoot.elementFromPoint(x, y); if (!deeper || deeper === el) break; el = deeper; } return el; };
  for (const [x, y] of [[0.5, 0.5], [0.65, 0.65], [0.35, 0.6]]) {
    const el = under(win.innerWidth * x, win.innerHeight * y);
    if (el && /^I?FRAME$/.test(el.tagName)) return { root, box: root, frame: el };
    const box = el && up(el);
    if (box) return { root, box };
  }
  let largest = null; let area = 0;
  for (const el of document.querySelectorAll('div,main,section,ul,ol,article,aside,nav')) if (el.clientHeight * el.clientWidth > area && scrolls(el)) { largest = el; area = el.clientHeight * el.clientWidth; }
  return { root, box: largest || root };
}`;
// The same, going into the frames of the same site: { win, root, box, frame } (`frame` is one of another site, whose document is asked for in its own session). `use` is a function of (win, root, box).
const withScroller = (use) => `(() => {
  const find = ${SCROLLER};
  let win = window; let found = find(win);
  for (let depth = 0; depth < 4 && found.frame && found.frame.contentDocument; depth += 1) { win = found.frame.contentWindow; found = find(win); }
  return (${use})(win, found.root, found.box, found.frame);
})()`;
/** The session whose document scrolls: the one of the tab, or of a frame of another site that fills the middle of the window. */
async function scrollSession(cdp, sessionId) {
  let session = sessionId;
  for (let depth = 0; depth < 3; depth += 1) {
    const found = await cdp.send('Runtime.evaluate', { expression: withScroller('(win, root, box, frame) => frame || null'), returnByValue: false }, session, 5000).catch(() => null);
    if (!found?.result?.objectId) break;
    const { node } = await cdp.send('DOM.describeNode', { objectId: found.result.objectId }, session).catch(() => ({ node: null }));
    const next = (await framesOf(cdp, sessionId)).find((frame) => frame.targetId === node?.frameId);
    if (!next) break;
    session = next.sessionId;
    await enableDom(cdp, session);
  }
  return session;
}

// The part of the page a thing is in, moved: the nearest box around it that scrolls that way, else its page.
async function scrollBox(cdp, sessionId, action, slides) {
  const place = await findRef(cdp, sessionId, checkRef(action.ref));
  const object = await objectOf(cdp, place);
  const answer = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: `function (direction, slides) {
    const win = this.ownerDocument.defaultView;
    const across = direction === 'left' || direction === 'right';
    let box = null;
    for (let at = this; at && !box; at = at.assignedSlot || at.parentElement || at.getRootNode().host) {
      const style = win.getComputedStyle(at);
      if (across ? at.scrollWidth > at.clientWidth + 4 && /auto|scroll|overlay|hidden/.test(style.overflowX) : at.scrollHeight > at.clientHeight + 4 && /auto|scroll|overlay/.test(style.overflowY)) box = at;
    }
    const root = this.ownerDocument.scrollingElement || this.ownerDocument.documentElement;
    if (!box || box === this.ownerDocument.body || box === this.ownerDocument.documentElement) box = root;
    const view = box === root ? { width: win.innerWidth, height: win.innerHeight } : { width: box.clientWidth, height: box.clientHeight };
    const from = [box.scrollLeft, box.scrollTop];
    box.scrollBy({ ...{ up: { top: -view.height * 0.8 }, down: { top: view.height * 0.8 }, left: { left: -view.width * 0.8 }, right: { left: view.width * 0.8 }, top: { top: -box.scrollHeight }, bottom: { top: box.scrollHeight } }[direction], behavior: slides ? 'smooth' : 'instant' });
    const moved = () => Math.abs(box.scrollLeft - from[0]) + Math.abs(box.scrollTop - from[1]) >= 1;
    return slides ? new Promise((resolve) => { let last = NaN; let still = 0; let left = 40; const look = () => { const here = box.scrollLeft + box.scrollTop; still = here === last ? still + 1 : 0; last = here; if (still > 3 || (left -= 1) < 0) resolve(moved()); else setTimeout(look, 30); }; look(); }) : moved();
  }`, arguments: [{ value: action.direction }, { value: slides }], awaitPromise: true, returnByValue: true }, place.sessionId);
  await cdp.send('Runtime.evaluate', { expression: QUIET_LIST_PROBE, awaitPromise: true, returnByValue: true }, place.sessionId, 4000).catch(() => null);
  return answer.result?.value === true;
}

async function lookInOrder(cdp, sessionId, action) {
  const where = await cdp.send('Runtime.evaluate', { expression: 'JSON.stringify({ url: location.href, title: document.title, text: (document.body ? document.body.innerText : "").slice(0, 12000), width: innerWidth, view: innerHeight })', returnByValue: true }, sessionId);
  const page = JSON.parse(where.result?.value || '{}');
  // The value of a field that holds a secret (and of one that cannot be checked) is not given: the page says of each field with a value what kind it is.
  const secretsOf = async (session, things) => {
    const fields = [...things].filter(([, thing]) => FIELD_ROLES.has(thing.role) && thing.value !== undefined);
    await Promise.all(fields.slice(0, 120).map(async ([node, thing]) => {
      const checked = await isPasswordField(cdp, session, node).catch(() => ({ password: true }));
      if (checked.password) { delete thing.value; thing.role = 'password field'; } else if (checked.kind) { delete thing.value; thing.filled = true; thing.secret = checked.kind; }
    }));
    for (const [, thing] of fields.slice(120)) delete thing.value;
  };
  const [look, scroll, tabs] = await Promise.all([
    lookAtPage(cdp, sessionId, { maxChars: action.maxChars, view: { width: page.width || 1280, height: page.view || 800 }, url: page.url, scrolled: action.scrolled === true, secretsOf }),
    scrollState(cdp, sessionId),
    pagesOf(cdp).then((pages) => pages.length, () => 1)
  ]);
  const text = String(page.text || '').replace(/\n{3,}/g, '\n\n');
  const { partial = false, ...part } = look.part;
  return { url: page.url, title: page.title, scroll, tabs, ...look, part: { ...part, above: partial && scroll.y > 4 }, text: text.slice(0, 4000), truncated: text.length > 4000 };
}

async function scrollState(cdp, sessionId) {
  const session = await scrollSession(cdp, sessionId);
  const state = await cdp.send('Runtime.evaluate', { expression: withScroller('(win, root, box) => JSON.stringify({ y: Math.round(box === root ? win.scrollY : box.scrollTop), height: box.scrollHeight, view: box === root ? win.innerHeight : box.clientHeight })'), returnByValue: true }, session, 5000).catch(() => null);
  return JSON.parse(state?.result?.value || '{}');
}

async function pageAction(cdp, action, targetId, sessionId) {
  cdp.mark = cdp.events.length;
  if (action.type === 'snapshot') {
    await maskForModel(cdp, sessionId);
    if (action.inOrder === true) return { ok: true, tabId: targetId, ...await lookInOrder(cdp, sessionId, action) };
    await cdp.send('Accessibility.enable', {}, sessionId).catch(() => {});
    const { nodes } = await cdp.send('Accessibility.getFullAXTree', {}, sessionId, 30_000);
    const elements = elementsOfTree(nodes);
    // The accessibility tree gives a password field as a plain text box whose value is one dot for each character (that already tells how long the password is), so the
    // DOM says which ones they are; a text box that cannot be checked is given without its value.
    // All of them are asked at once (the questions go to the browser together, not one after the other).
    await Promise.all(elements.filter((e) => TEXT_ROLES.has(e.role) && e.value !== undefined).slice(0, 80).map(async (element) => {
      const checked = await isPasswordField(cdp, sessionId, element.ref).catch(() => ({ password: true, kind: 'password' }));
      if (checked.password) { delete element.value; element.role = 'password field'; } else if (checked.kind) { delete element.value; element.filled = true; element.secret = checked.kind; }
    }));
    for (const element of elements.filter((e) => TEXT_ROLES.has(e.role) && e.value !== undefined).slice(80)) delete element.value;
    const limit = Math.min(20_000, Math.max(200, Math.floor(Number(action.maxChars)) || 4000));
    const here = await cdp.send('Runtime.evaluate', { expression: 'JSON.stringify({ url: location.href, title: document.title, text: document.body ? document.body.innerText : "", scrollY: Math.round(scrollY), height: document.documentElement.scrollHeight, view: innerHeight })', returnByValue: true }, sessionId);
    const page = JSON.parse(here.result?.value || '{}');
    const text = String(page.text || '').replace(/\n{3,}/g, '\n\n');
    return { ok: true, tabId: targetId, url: page.url, title: page.title, scroll: { y: page.scrollY, height: page.height, view: page.view }, elements: elements.slice(0, MAX_ELEMENTS), elementsCut: elements.length > MAX_ELEMENTS, text: text.slice(0, limit), truncated: text.length > limit };
  }
  if (action.type === 'fill-login') return fillLogin(cdp, action, targetId, sessionId);
  if (action.type === 'fill-code') return fillCode(cdp, action, targetId, sessionId);
  if (action.type === 'fill-card') return fillCard(cdp, action, targetId, sessionId);
  if (action.type === 'download') return downloadFile(cdp, action, targetId, sessionId);
  if (action.type === 'upload') return uploadFiles(cdp, action, targetId, sessionId);
  if (action.type === 'click') {
    const place = await findRef(cdp, sessionId, checkRef(action.ref));
    const before = await pagesOf(cdp);
    if (action.force === true) {
      const object = await objectOf(cdp, place);
      await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, functionDeclaration: 'function () { this.click(); }', userGesture: true }, place.sessionId);
      return { ok: true, tabId: targetId, ...(await settle(cdp, sessionId, { place, tab: { targetId, before } })) };
    }
    if (cdp.show) await cdp.show(place.sessionId, (await objectOf(cdp, place)).objectId);
    const { x, y } = await openPointOf(cdp, sessionId, place);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }, sessionId);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }, sessionId);
    const at = await screenPointOf(cdp, sessionId, x, y);
    return { ok: true, tabId: targetId, ...(at ? { at } : {}), ...(await settle(cdp, sessionId, { place, tab: { targetId, before } })) };
  }
  if (action.type === 'hover') {
    const place = await findRef(cdp, sessionId, checkRef(action.ref));
    const { x, y } = await pointOf(cdp, sessionId, place);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
    const at = await screenPointOf(cdp, sessionId, x, y);
    return { ok: true, tabId: targetId, ...(at ? { at } : {}), ...(await settle(cdp, sessionId, { place })) };
  }
  if (action.type === 'type') {
    const ref = checkRef(action.ref);
    if (typeof action.text !== 'string' || action.text.length > 2000) throw new Error('text must be a string of at most 2000 characters');
    const place = await findRef(cdp, sessionId, ref);
    if (place.frame) await enableDom(cdp, place.sessionId);
    const { objectId, password, kind } = await isPasswordField(cdp, place.sessionId, place.node);
    if (password) throw new Error('a password field is filled with the login tool, not typed into');
    if (['card', 'code', 'bank'].includes(kind)) throw new Error('a field for a card, a code or a bank number is filled by the user (browser_request_payment, browser_request_code, or taking over), not typed into');
    // Where the field is (the circle of the model goes there); a field that cannot be measured only has no circle.
    await cdp.show?.(place.sessionId, objectId);
    const point = await pointOf(cdp, sessionId, place).catch(() => null);
    const at = point && await screenPointOf(cdp, sessionId, point.x, point.y).catch(() => null);
    const before = action.submit ? await pagesOf(cdp) : null;
    const chosen = (await cdp.send('Runtime.callFunctionOn', { objectId, functionDeclaration: CHOOSE_FN, arguments: [{ value: action.text }], returnByValue: true }, place.sessionId)).result?.value;
    if (chosen?.disabled) throw new Error('that field is switched off');
    if (chosen?.options) throw new Error(`that list has no such choice, or more than one that fits; it has: ${chosen.options.map((option) => `"${clip(option, 40)}"`).join(', ')}`.slice(0, 280));
    if (chosen?.wants) throw new Error(`that field takes a value like ${chosen.wants}`);
    if (chosen) {
      if (action.submit) await pressKey(cdp, place.sessionId, 'Enter');
      return { ok: true, tabId: targetId, ...(at ? { at } : {}), value: clip(chosen.value, 80), ...(await settle(cdp, sessionId, { place, tab: before && { targetId, before } })) };
    }
    if (point) await cdp.reach?.(place.sessionId, objectId, point);
    const focused = await cdp.send('Runtime.callFunctionOn', { objectId, functionDeclaration: 'function () { this.focus(); if (typeof this.select === "function") this.select(); return this.getRootNode().activeElement !== this ? "" : this.isContentEditable && this.innerText.trim() ? "written" : "yes"; }', returnByValue: true }, place.sessionId);
    if (!focused.result?.value) throw new Error('that element cannot take text (if it is a list that opens, click it, then click the choice)');
    // An editor of the page (a post, a mail) has no text to select as a field has: everything in it is selected the way Ctrl+A does it, so that the new text takes its place.
    if (focused.result.value === 'written') {
      const all = { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65, modifiers: 2 };
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...all, commands: ['selectAll'] }, place.sessionId);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...all }, place.sessionId);
    }
    if (action.text) await cdp.send('Input.insertText', { text: action.text }, place.sessionId); else await pressKey(cdp, place.sessionId, 'Delete');
    if (action.submit) await pressKey(cdp, place.sessionId, 'Enter');
    return { ok: true, tabId: targetId, ...(at ? { at } : {}), ...(await settle(cdp, sessionId, { place, tab: before && { targetId, before } })) };
  }
  if (action.type === 'press') {
    const before = await pagesOf(cdp);
    await pressKey(cdp, sessionId, String(action.key));
    return { ok: true, tabId: targetId, ...(await settle(cdp, sessionId, { tab: { targetId, before } })) };
  }
  if (action.type === 'scroll') {
    if (!['up', 'down', 'left', 'right', 'top', 'bottom'].includes(action.direction)) throw new Error('direction is up, down, left, right, top or bottom');
    // `by`: how many pixels down the last look ended (page-look.mjs `part.to`): the scroll goes on there, at least a part of a window.
    const by = Number.isFinite(action.by) && action.by > 0 ? Math.floor(action.by) : 0;
    // (Where somebody looks at the page it slides; the answer waits until it stands still.)
    const slides = await cdp.slides?.(sessionId) === true;
    if (action.ref !== undefined) return { ok: true, tabId: targetId, moved: await scrollBox(cdp, sessionId, action, slides), scroll: await scrollState(cdp, sessionId) };
    const session = await scrollSession(cdp, sessionId);
    const moved = await cdp.send('Runtime.evaluate', { expression: withScroller(`(win, root, box) => {
      const y = () => Math.round(box === root ? win.scrollY : box.scrollTop);
      const view = box === root ? win.innerHeight : box.clientHeight;
      const width = box === root ? win.innerWidth : box.clientWidth;
      const from = [y(), box.scrollLeft];
      const go = { up: { top: -view * 0.8 }, down: { top: ${by} ? Math.min(view * ${MOST_WINDOWS}, Math.max(view * 0.3, ${by} - 40)) : view * 0.8 }, left: { left: -width * 0.8 }, right: { left: width * 0.8 }, top: { top: -box.scrollHeight }, bottom: { top: box.scrollHeight } }[${JSON.stringify(action.direction)}];
      (box === root ? win : box).scrollBy({ ...go, behavior: '${slides ? 'smooth' : 'instant'}' });
      const said = () => JSON.stringify([from, [y(), box.scrollLeft]]);
      return ${slides} ? new Promise((resolve) => { let last = ''; let still = 0; let left = 40; const look = () => { const here = said(); still = here === last ? still + 1 : 0; last = here; if (still > 3 || (left -= 1) < 0) resolve(here); else setTimeout(look, 30); }; look(); }) : said();
    }`), awaitPromise: true, returnByValue: true }, session);
    const [from, to] = JSON.parse(moved.result?.value || '[[0,0],[0,0]]');
    // A list that brings in more when its end is near is given a moment; a page that adds nothing is not waited for longer.
    await cdp.send('Runtime.evaluate', { expression: QUIET_LIST_PROBE, awaitPromise: true, returnByValue: true }, session, 4000).catch(() => null);
    return { ok: true, tabId: targetId, moved: from[0] !== to[0] || from[1] !== to[1], scroll: await scrollState(cdp, sessionId) };
  }
  if (action.type === 'back') {
    const history = await cdp.send('Page.getNavigationHistory', {}, sessionId);
    if (history.currentIndex < 1) {
      // A tab that a link opened has no page before it: back closes it, and the tab it came from is in front again (as a phone does it).
      const pages = await pagesOf(cdp);
      const from = pages.find((page) => page.targetId === pages.find((own) => own.targetId === targetId)?.openerId);
      if (!from) throw new Error('there is no page to go back to');
      await cdp.send('Target.closeTarget', { targetId });
      await toFront(cdp, from.targetId);
      return { ok: true, tabId: from.targetId, url: from.url, title: from.title, closedTab: true };
    }
    await cdp.send('Page.navigateToHistoryEntry', { entryId: history.entries[history.currentIndex - 1].id }, sessionId);
    return { ok: true, tabId: targetId, ...(await settle(cdp, sessionId)) };
  }
  return null;
}

// ---- Logging out of a site (the person logged out or deleted the password on the settings page): what the site keeps in the browser goes, nothing else ----
const SITE_NAME = /^[a-z0-9.-]{1,253}$/;
async function clearSites(cdp, action) {
  const sites = [...new Set((Array.isArray(action.sites) ? action.sites : []).map((site) => String(site).toLowerCase()).filter((site) => SITE_NAME.test(site)))].slice(0, 50);
  if (!sites.length) throw new Error('say which sites');
  const targetId = await pickTab(cdp);
  const sessionId = await attach(cdp, targetId);
  await cdp.send('Network.enable', {}, sessionId);
  const { cookies } = await cdp.send('Network.getAllCookies', {}, sessionId);
  const belongs = (domain) => { const d = String(domain).replace(/^\./, '').toLowerCase(); return sites.some((site) => d === site || d.endsWith(`.${site}`)); };
  let removed = 0;
  for (const cookie of cookies || []) {
    if (!belongs(cookie.domain)) continue;
    await cdp.send('Network.deleteCookies', { name: cookie.name, domain: cookie.domain, path: cookie.path }, sessionId).catch(() => {});
    removed += 1;
  }
  for (const site of sites) {
    for (const scheme of ['https', 'http']) await cdp.send('Storage.clearDataForOrigin', { origin: `${scheme}://${site}`, storageTypes: 'all' }, sessionId).catch(() => {});
  }
  return { ok: true, cookies: removed };
}

/** One action. `watched`: the windows of the page are answered by the watch of the sidecar (cdp-service.mjs); without it they are answered here. */
export async function runAction(action, devtools = 'http://127.0.0.1:9222', { watched = false } = {}) {
  const asked = [];
  const answering = [];
  const onDialog = watched ? null : (event, send) => { answering.push(answerDialog(event, send, action.dialog).then((told) => { asked.push(told); })); };
  const result = await perform(action, devtools, onDialog, watched);
  await Promise.all(answering);
  return asked.length ? { ...result, dialogs: asked } : result;
}
async function perform(action, devtools, onDialog, watched) {
  const cdp = await connect(devtools, { onDialog });
  try {
    if (action.type === 'clear-site') return await clearSites(cdp, action);
    if (action.type === 'tabs') {
      if (action.op === 'list') {
        const pages = (await inTabOrder(cdp, await pagesOf(cdp))).slice(0, 12);
        const front = await frontTab(cdp, pages);
        return { ok: true, tabs: pages.map((p) => ({ tabId: p.targetId, url: p.url, title: p.title, active: p.targetId === front?.targetId })) };
      }
      if (action.op === 'keep') {
        // The pages to open again next time, the one in front first: addresses only. A page that asks for a card is not kept.
        const pages = await inTabOrder(cdp, await pagesOf(cdp));
        const front = pages.length ? await frontTab(cdp, pages) : null;
        const urls = [];
        for (const page of front ? [front, ...pages.filter((p) => p.targetId !== front.targetId)] : pages) {
          if (keptAddress(page.url) && !urls.includes(page.url) && !(await asksForACard(cdp, page.targetId))) urls.push(page.url);
        }
        return { ok: true, urls };
      }
      if (action.op === 'tidy') {
        // Before the browser is put aside: a page that takes a card does not wait there with what was typed into it.
        const pages = await pagesOf(cdp);
        let left = pages.length;
        for (const page of pages) {
          if (!keptAddress(page.url) || !(await asksForACard(cdp, page.targetId))) continue;
          if (left > 1) { await cdp.send('Target.closeTarget', { targetId: page.targetId }).catch(() => {}); left -= 1; }
          else await cdp.send('Page.navigate', { url: 'about:blank' }, await attach(cdp, page.targetId));
        }
        return { ok: true };
      }
      if (action.op === 'restore') {
        const urls = (Array.isArray(action.urls) ? action.urls : []).filter(keptAddress);
        if (!urls.length) return { ok: true, opened: 0 };
        const empty = (await pagesOf(cdp)).filter((p) => EMPTY_PAGE.test(p.url));
        const made = [];
        for (const url of urls) made.push((await cdp.send('Target.createTarget', { url, background: true })).targetId);
        for (const page of empty) await cdp.send('Target.closeTarget', { targetId: page.targetId }).catch(() => {});
        await toFront(cdp, made[0]);
        return { ok: true, opened: made.length };
      }
      if (action.op === 'activate') {
        if (!action.tabId) throw new Error('tabId is needed');
        await toFront(cdp, await pickTab(cdp, action.tabId));
        return { ok: true };
      }
      if (action.op === 'reload') {
        const targetId = await pickTab(cdp, action.tabId);
        const session = await attach(cdp, targetId);
        await cdp.send('Page.enable', {}, session);
        await cdp.send('Page.reload', {}, session);
        return { ok: true, tabId: targetId };
      }
      if (action.op === 'new') {
        // `behind`: the page loads while another one stays in front.
        if (action.behind === true && action.url && cdp.front) {
          const { targetId } = await cdp.send('Target.createTarget', { url: checkNavigableUrl(action.url), background: true });
          await attach(cdp, targetId).catch(() => {});
          return { ok: true, tabId: targetId, behind: true };
        }
        if (action.behind === true && action.url && watched) return { ok: true, tabId: await loadBehind(devtools, checkNavigableUrl(action.url)), behind: true };
        const { targetId } = await cdp.send('Target.createTarget', { url: action.url ? checkNavigableUrl(action.url, { allowBlank: true }) : 'about:blank' });
        return { ok: true, tabId: targetId };
      }
      if (action.op === 'close') {
        if (!action.tabId) throw new Error('tabId is needed');
        await pickTab(cdp, action.tabId); // checks that it is a tab of this browser
        await cdp.send('Target.closeTarget', { targetId: action.tabId });
        inFront(action.tabId);
        // The browser closes a tab a moment after it says so: the answer waits until the tab is gone from the list (at most 3 s), or the next list the model asks for still holds it and it closes a tab that is already closed.
        for (let waited = 0; waited < 3000; waited += 50) {
          if (!(await pagesOf(cdp)).some((page) => page.targetId === action.tabId)) break;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        return { ok: true };
      }
      throw new Error('unknown tabs operation');
    }
    if (action.type === 'navigate') {
      const url = checkNavigableUrl(action.url);
      const targetId = await pickTab(cdp, action.tabId);
      const sessionId = await attach(cdp, targetId);
      await cdp.send('Page.enable', {}, sessionId);
      await toFront(cdp, targetId);
      const nav = await cdp.send('Page.navigate', { url }, sessionId);
      if (nav.errorText) throw new Error(`could not open the page: ${nav.errorText}`);
      for (let i = 0; i < 60; i += 1) { // up to 15 s for the load event
        if (cdp.events.some((e) => e.method === 'Page.loadEventFired' && e.sessionId === sessionId)) break;
        await wait(250);
      }
      const here = await cdp.send('Runtime.evaluate', { expression: 'JSON.stringify({ url: location.href, title: document.title })', returnByValue: true }, sessionId);
      return { ok: true, tabId: targetId, ...JSON.parse(here.result?.value || '{}') };
    }
    if (action.type === 'screenshot') {
      const targetId = await pickTab(cdp, action.tabId);
      const sessionId = await attach(cdp, targetId);
      // A tab that is not in front draws no frames, and a picture is a frame.
      await toFront(cdp, targetId).catch(() => {});
      await maskForModel(cdp, sessionId);
      const format = action.format === 'jpeg' ? 'jpeg' : 'png';
      const shot = await cdp.send('Page.captureScreenshot', { format, ...(format === 'jpeg' ? { quality: Math.min(95, Math.max(30, Number(action.quality) || 70)) } : {}) }, sessionId, 30_000);
      return { ok: true, tabId: targetId, mime: `image/${format}`, base64: shot.data };
    }
    if (action.type === 'text') {
      const targetId = await pickTab(cdp, action.tabId);
      const sessionId = await attach(cdp, targetId);
      const limit = Math.min(20_000, Math.max(100, Math.floor(Number(action.maxChars)) || 8000));
      const here = await cdp.send('Runtime.evaluate', { expression: 'JSON.stringify({ url: location.href, title: document.title, text: document.body ? document.body.innerText : "" })', returnByValue: true }, sessionId);
      const page = JSON.parse(here.result?.value || '{}');
      const text = String(page.text || '');
      return { ok: true, tabId: targetId, url: page.url, title: page.title, text: text.slice(0, limit), truncated: text.length > limit };
    }
    if (action.type === 'wait') {
      await wait(Math.min(10_000, Math.max(0, Math.floor(Number(action.ms)) || 1000)));
      return { ok: true };
    }
    // The guard of the long-lived sidecar (cdp-service.mjs) asks for this now and then: the fields that hold a secret of every tab are drawn as dots, also in what the person sees on the live screen.
    if (action.type === 'mask' || action.type === 'reveal') {
      // `reveal` is the eye of the live screen (the server asks only for the person who holds the browser): shown as typed until it is asked again or a look of the model puts the dots back.
      if (action.type === 'reveal') revealing = action.on === true;
      for (const page of (await pagesOf(cdp)).slice(0, 6)) {
        let session;
        try { session = await attach(cdp, page.targetId); await maskPage(cdp, session, { reveal: revealing }); } catch { /* a tab that cannot be reached is left */ } finally { if (session) await cdp.send('Target.detachFromTarget', { sessionId: session }).catch(() => {}); }
      }
      return { ok: true };
    }
    if (['snapshot', 'click', 'hover', 'type', 'press', 'scroll', 'back', 'fill-login', 'fill-code', 'fill-card', 'download', 'upload'].includes(action.type)) {
      const targetId = await pickTab(cdp, action.tabId);
      const sessionId = await attach(cdp, targetId);
      await cdp.send('Page.enable', {}, sessionId);
      await cdp.send('DOM.enable', {}, sessionId);
      await cdp.send('Runtime.enable', {}, sessionId);
      return await pageAction(cdp, action, targetId, sessionId);
    }
    throw new Error('unknown action');
  } finally { cdp.close(); }
}

// (Not awaited at the top: the background page of the extension, which has this file in it, is not loaded when anything is.)
async function main() {
  let result;
  const startedAt = Date.now();
  // Whatever happens, one line of JSON comes out within 50 s (the host gives up at 60 s and then knows nothing).
  const watchdog = new Promise((resolve) => { setTimeout(() => resolve({ ok: false, error: 'the action took more than 50 s' }), 50_000).unref?.(); });
  try {
    // A body with a secret in it (`--stdin`) is never an argument and never quoted in an error: a body that cannot be read is told as "unreadable", nothing more.
    let request;
    if (process.argv[2] === '--stdin') {
      const chunks = [];
      for await (const chunk of process.stdin) chunks.push(chunk);
      try { request = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new Error('the action could not be read'); }
    } else request = JSON.parse(process.argv[2] || '{}');
    result = await Promise.race([runAction(request, process.env.DEVTOOLS || 'http://127.0.0.1:9222'), watchdog]);
  } catch (error) { result = { ok: false, error: String(error?.message || error).slice(0, 300) }; }
  if (result && typeof result === 'object') result.scriptMs = Date.now() - startedAt;
  // The answer of a screenshot is large; leaving at once cut it off when stdout was a pipe (seen on the real machine: exit 0 and an answer that was not JSON).
  process.exitCode = result.ok ? 0 : 1;
  process.stdout.write(`${JSON.stringify(result)}\n`, () => process.exit());
}
if (globalThis.process?.argv?.[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
