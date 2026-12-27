// The closed frame a space runs in (docs/superpowers/specs/2026-12-27-spaces-design.md, §5). Its page is written by a model, so it never runs in the app: it is written into an empty page (public/space-frame.html)
// that is always a sandbox, by the frame here and by its own policy (vercel.json). It has no origin, so nothing of Noureon is in its reach, and no way to the network. All it can do is ask the app (`serve`), which
// asks the server; the server decides what a space may have.

import { spaceDocument } from './space-bridge.js';
import { createSpaceDevices } from './space-devices.js';

const PAGE = '/space-frame.html';
const TYPE = 'noureon-space';
const CLOSED = 'allow-scripts allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox';
const MAY = 'autoplay; fullscreen; clipboard-write';

const bytesOf = (base64) => { const words = atob(base64); const bytes = new Uint8Array(words.length); for (let at = 0; at < words.length; at += 1) bytes[at] = words.charCodeAt(at); return bytes.buffer; };

/** The line of the page for a line in its script (a browser counts from the beginning of the script): 0 when it is not known, as with two scripts of which either could be meant. */
export function pageLine(source, line) {
  if (!line) return 0;
  const scripts = [...String(source).matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script\s*>/gi)].filter((one) => one[1].split('\n').length >= line);
  return scripts.length === 1 ? source.slice(0, scripts[0].index).split('\n').length + scripts[0][0].slice(0, scripts[0][0].indexOf('>')).split('\n').length - 1 + line - 1 : 0;
}

/**
 * `opened`: { space: { id, name }, source, language, timeZone, data }. `serve(name, args)` answers what the page asks for. `preview`: a picture of the space (nothing is asked of a model, and it can be made to stand
 * still); `check`: it may take a picture of itself. `edges`: { top, bottom } in px. `onReady({ ground })` (the colour its page lies on), `onError({ message, line })`.
 * `may(name)`: whether it may use the 'camera', the 'microphone' or the 'location' of the person (space-devices.js); left out, it is told that it cannot.
 * Returns { element, tell(on, more), rest(), wake() (it is left, and opened again), waiting (how many calls are not answered), isReady, picture(options), dispose() }.
 */
export function createSpaceFrame({ document, opened, serve, preview = false, check = false, edges = { top: 0, bottom: 0 }, may = null, onReady = () => {}, onError = () => {} }) {
  const view = document.defaultView || globalThis;
  const token = view.crypto.randomUUID();
  const element = document.createElement('iframe');
  element.className = 'sp-frame';
  element.title = opened.space.name;
  element.setAttribute('referrerpolicy', 'no-referrer');
  element.setAttribute('allow', MAY);
  element.setAttribute('sandbox', CLOSED);
  if (preview) { element.tabIndex = -1; element.setAttribute('aria-hidden', 'true'); }
  const html = spaceDocument(opened.source, { token, id: opened.space.id, name: opened.space.name, language: opened.language, timeZone: opened.timeZone, data: opened.data || {}, preview, check, edges });
  element.src = PAGE;

  // (The page is an origin of its own that has no name, so no address can be given; the frame is the app's own.)
  const post = (message, moved = []) => element.contentWindow?.postMessage({ space: token, ...message }, '*', moved);
  const devices = may && !preview ? createSpaceDevices({ window: view, may, push: (message, moved) => post({ on: 'device', ...message }, moved) }) : null;
  const frame = {
    element, waiting: 0, isReady: false,
    tell: (on, more = {}) => post({ on, ...more }),
    /** The page as it looks now (`height`: only its top): a JPEG as { mimeType, data }, or null when it could not be taken. */
    picture({ quality = 0.82, scale = 1, height = 0, waitMs = 5000 } = {}) {
      return new Promise((resolve) => {
        const timer = view.setTimeout(() => { pictured = null; resolve(null); }, waitMs);
        pictured = (data) => { view.clearTimeout(timer); pictured = null; const found = /^data:(image\/jpeg);base64,(.+)$/.exec(data || ''); resolve(found ? { mimeType: found[1], data: found[2] } : null); };
        post({ on: 'picture', quality, scale, height });
      });
    },
    rest() { post({ on: 'hide' }); devices?.pause(); },
    wake() { devices?.resume(); post({ on: 'show' }); },
    dispose() {
      devices?.stop();
      view.removeEventListener('message', hear);
      element.removeAttribute('src');
      element.remove();
    }
  };
  let pictured = null;
  async function answer({ i, name, args }) {
    frame.waiting += 1;
    try {
      const given = args && typeof args === 'object' ? args : {};
      const value = devices && /^device\./.test(name) ? await devices.call(name.slice(7), given) : await serve(String(name), given);
      // (A file comes as text from the server; its page gets the bytes and makes an address of them.)
      if (value && typeof value === 'object' && typeof value.base64 === 'string') { const bytes = bytesOf(value.base64); post({ i, value: { type: value.type, name: value.name, bytes } }); }
      else post({ i, value });
    } catch (error) {
      post({ i, error: String(error?.message || 'It could not be done.').slice(0, 300) });
    } finally { frame.waiting -= 1; }
  }
  function hear(event) {
    const message = event.data;
    if (event.source !== element.contentWindow || !message) return;
    // (The empty page is there: it is given what it is to show. After a reload of its own it asks again.)
    if (message.type === `${TYPE}-frame`) { element.contentWindow.postMessage({ type: TYPE, html }, '*'); return; }
    if (message.space !== token) return;
    if (message.i) void answer(message);
    else if (message.say === 'ready') { frame.isReady = true; onReady({ ground: /^rgba?\([\d., /]+\)$/.test(message.ground || '') ? message.ground : '' }); }
    else if (message.say === 'error') onError({ message: String(message.message || ''), line: pageLine(opened.source, Number(message.line) || 0) });
    else if (message.say === 'device') devices?.hear(message);
    else if (message.say === 'picture') pictured?.(message.data);
  }
  view.addEventListener('message', hear);
  return frame;
}

/** Resolves when the page has settled: it is ready, and for a while asks for nothing any more. */
export async function whenSettled(frame, { view = globalThis, quietMs = 700, leastMs = 1200, mostMs = 7000 } = {}) {
  const began = Date.now();
  let quiet = Date.now();
  while (Date.now() - began < mostMs) {
    await new Promise((resolve) => view.setTimeout(resolve, 80));
    if (!frame.isReady || frame.waiting) quiet = Date.now();
    else if (Date.now() - quiet >= quietMs && Date.now() - began >= leastMs) return true;
  }
  return frame.isReady;
}

/** The part of a page that can be shown while it is still being written: without its scripts, and without a tag that has only begun. What was given before is always the beginning of what is given later. */
export function shownSoFar(html) {
  const source = String(html || '');
  let out = '';
  let at = 0;
  const script = /<script\b[^>]*>/gi;
  for (;;) {
    script.lastIndex = at;
    const next = script.exec(source);
    if (!next) break;
    out += source.slice(at, next.index);
    const end = /<\/script\s*>/gi;
    end.lastIndex = script.lastIndex;
    const over = end.exec(source);
    if (!over) return out;
    at = end.lastIndex;
  }
  const rest = source.slice(at);
  // (A tag that is not closed yet may become a script, and half a tag is nothing to show.)
  const open = rest.lastIndexOf('<');
  return out + (open >= 0 && !rest.includes('>', open) ? rest.slice(0, open) : rest);
}

// (The first thing that is seen in a page: an element or words in its body.)
const SEEN = /<body[^>]*>(?:\s|<!--[\s\S]*?-->)*(?:<(?!\/|style|!)[a-z]|[^\s<])/i;

/** The page of a space as it grows: `grow(html)` with all that is written so far. Nothing of it runs. `onContent()`: there is something to see in it. Returns { element, grow, dispose }. */
export function createDraftFrame({ document, edges = { top: 0, bottom: 0 }, onContent = () => {} }) {
  const view = document.defaultView || globalThis;
  const element = document.createElement('iframe');
  element.className = 'sp-frame';
  element.title = '';
  element.tabIndex = -1;
  element.setAttribute('aria-hidden', 'true');
  element.setAttribute('sandbox', CLOSED);
  element.src = PAGE;
  let ready = false;
  let wanted = '';
  let sent = 0;
  let seen = false;
  const send = () => {
    if (!ready || wanted.length <= sent) return;
    const first = !sent;
    let add = wanted.slice(sent);
    sent = wanted.length;
    // (The room under the buttons of the app, as the finished page has it.)
    if (first) add = add.replace(/<head[^>]*>|$/i, (tag) => `${tag}<style>:root{--space-top:${edges.top}px;--space-bottom:${edges.bottom}px}</style>`);
    element.contentWindow?.postMessage({ type: TYPE, add }, '*');
    if (!seen && SEEN.test(wanted)) { seen = true; onContent(); }
  };
  const hear = (event) => { if (event.source === element.contentWindow && event.data?.type === `${TYPE}-frame` && !ready) { ready = true; send(); } };
  view.addEventListener('message', hear);
  return {
    element,
    grow(html) {
      const shown = shownSoFar(html);
      // (The first piece holds the head: its style goes in with it.)
      if (!shown.startsWith(wanted) || (!sent && !/<head[^>]*>/i.test(shown))) return;
      wanted = shown;
      send();
    },
    dispose() { view.removeEventListener('message', hear); element.remove(); }
  };
}
