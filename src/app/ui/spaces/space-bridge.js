// What is put into the page of a space before its own code runs (docs/superpowers/specs/2026-12-27-spaces-design.md, §5): the object `space` (shared/spaces/space-client.js), whose calls go to the app as
// messages, and what the closed frame does not have by itself (fetch of a public address, localStorage, links that open in a new tab; the camera, the microphone and the place: space-devices-bridge.js). It also tells the app when the page is ready and what went wrong in it.
// Kept as text: it runs in the frame of the space, which loads no modules.
//
// Messages of the page: { space: token, i, name, args } (a call, answered with { space, i, value } or { space, i, error }) and { space: token, say: 'ready' | 'error' | 'picture' | 'device', … }.
// Messages of the app: the answers, and { space: token, on: 'show' | 'hide' | 'data' | 'edges' | 'picture' | 'device', … }.

import { SPACE_CLIENT } from '../../../shared/spaces/space-client.js';
import { SPACE_DEVICES } from './space-devices-bridge.js';
import { SPACE_PICTURE } from './space-picture.js';

const BRIDGE = String.raw`(function () {
var boot = __BOOT__;
__CLIENT__
var P = window.parent, waiting = new Map(), count = 0, held = boot.preview;
var post = function (message, more) { message.space = boot.token; P.postMessage(message, '*', more || []); };
var ask = function (name, args) { return new Promise(function (done, no) { var i = ++count; waiting.set(i, [done, no]); post({ i: i, name: name, args: args }); }); };
// (Asking a model costs the person something, and a message in the chat is theirs to send: neither happens by itself in the small one of a card.)
var never = function () { return new Promise(function () {}); };
var call = function (name, args) {
  if (held && (name === 'ask' || name === 'files.find' || name === 'tell' || name === 'connectors.call')) return never();
  if (name !== 'files.add') return ask(name, args);
  var file = args && args.file instanceof Blob ? args.file : args;
  if (!(file instanceof Blob)) return ask(name, JSON.parse(JSON.stringify(args || {})));
  return file.arrayBuffer().then(function (bytes) { return ask(name, { name: file.name || args.name || '', type: file.type || args.type || '', note: args.note || '', bytes: bytes }); });
};
boot.address = function (got) { return URL.createObjectURL(new Blob([got.bytes], { type: got.type || '' })); };
var space = window.space = makeSpace(boot, call);
space.transcribe = function (sound, options) {
  if (held) return never();
  if (!(sound instanceof Blob)) return Promise.reject(new TypeError('space.transcribe takes a Blob or a File'));
  return sound.arrayBuffer().then(function (bytes) { return ask('transcribe', { bytes: bytes, language: options && options.language || '' }); });
};
var root = document.documentElement;
var edges = function (one) { root.style.setProperty('--space-top', (one.top || 0) + 'px'); root.style.setProperty('--space-bottom', (one.bottom || 0) + 'px'); };
edges(boot.edges);
var said = 0;
var wrong = function (message, line) {
  message = String(message || '').slice(0, 300);
  if (!message || said > 20 || /^ResizeObserver loop/.test(message)) return;
  said += 1;
  post({ say: 'error', message: message, line: line || 0 });
};
addEventListener('error', function (event) { if (event.message) wrong(event.message, event.lineno); });
addEventListener('unhandledrejection', function (event) { wrong('Nobody handled a failed promise: ' + (event.reason && event.reason.message || event.reason)); });
var blocked = {};
addEventListener('securitypolicyviolation', function (event) {
  var key = event.effectiveDirective + event.blockedURI;
  if (blocked[key]) return;
  blocked[key] = 1;
  wrong('The page may not load ' + String(event.blockedURI).slice(0, 160) + ' (' + event.effectiveDirective + ')' + (/^img/.test(event.effectiveDirective) ? ': use space.image' : ''));
});

var ownFetch = window.fetch.bind(window);
window.fetch = function (what, options) {
  var url = String(what && what.url || what);
  if (!/^https?:/i.test(url)) return ownFetch(what, options);
  var from = what instanceof Request ? what : null, more = options || {}, method = String(more.method || from && from.method || 'GET').toUpperCase(), headers = {};
  new Headers(more.headers || from && from.headers || {}).forEach(function (value, name) { headers[name] = value; });
  var body = more.body !== undefined && more.body !== null ? more.body : from && !/^(?:GET|HEAD)$/.test(method) ? from.clone() : null;
  return (body === null || typeof body === 'string' ? Promise.resolve(body) : (body instanceof Request ? body : new Response(body)).text()).then(function (text) {
    if (body instanceof URLSearchParams && !headers['content-type']) headers['content-type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
    var asked = { url: url };
    if (method !== 'GET' || text) asked.method = method;
    if (Object.keys(headers).length) asked.headers = headers;
    if (text) asked.body = text;
    return ask('fetch', asked);
  }).then(function (got) {
    var status = got.status || 200, answer = new Response(/^(?:204|205|304)$/.test(status) ? null : got.text || '', { status: status, headers: { 'content-type': got.type || 'text/plain' } });
    Object.defineProperty(answer, 'url', { value: got.url || url });
    return answer;
  });
};
var box = {
  getItem: function (key) { var value = space.load('ls:' + key, null); return value === null || value === undefined ? null : String(value); },
  setItem: function (key, value) { space.save('ls:' + key, String(value)).catch(function () {}); },
  removeItem: function (key) { space.remove('ls:' + key).catch(function () {}); },
  clear: function () { space.keys().forEach(function (key) { if (key.indexOf('ls:') === 0) box.removeItem(key.slice(3)); }); },
  key: function (n) { var keys = space.keys().filter(function (key) { return key.indexOf('ls:') === 0; }); return keys[n] ? keys[n].slice(3) : null; },
  get length() { return space.keys().filter(function (key) { return key.indexOf('ls:') === 0; }).length; }
};
['localStorage', 'sessionStorage'].forEach(function (name) { try { Object.defineProperty(window, name, { value: box, configurable: true }); } catch (error) {} });
document.addEventListener('click', function (event) {
  var link = event.target && event.target.closest && event.target.closest('a[href]');
  if (!link) return;
  var to = link.getAttribute('href');
  if (to.charAt(0) === '#') {
    event.preventDefault();
    var there = to.length > 1 && document.getElementById(decodeURIComponent(to.slice(1)));
    if (there) there.scrollIntoView({ behavior: 'smooth' });
  } else if (!link.hasAttribute('download') && !/^(?:javascript|blob|data):/i.test(to)) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
}, true);

__PICTURE__
__DEVICES__
addEventListener('message', function (event) {
  var message = event.data;
  if (event.source !== P || !message || message.space !== boot.token) return;
  if (message.on === 'edges') return edges(message);
  if (message.on === 'device') return onDevice(message);
  if (message.on === 'picture') { takePicture(message).then(function (data) { post({ say: 'picture', data: data }); }, function (error) { post({ say: 'picture', data: null, message: String(error && error.message || error) }); }); return; }
  if (message.on) return space.$hear(message);
  var one = waiting.get(message.i);
  if (!one) return;
  waiting.delete(message.i);
  if (message.error) one[1](new Error(message.error)); else one[0](message.value);
});
var ground = function () { var seen = function (one) { var color = one && getComputedStyle(one).backgroundColor; return color && !/^(?:rgba\(0, 0, 0, 0\)|transparent)$/.test(color) ? color : ''; }; return seen(root) || seen(document.body); };
// (The keyboard of a phone takes room from the frame: what is typed in stays in sight.)
addEventListener('resize', function () { var one = document.activeElement; if (one && /^(?:INPUT|TEXTAREA)$/.test(one.tagName) || one && one.isContentEditable) one.scrollIntoView({ block: 'nearest' }); });
addEventListener('DOMContentLoaded', function () { post({ say: 'ready', ground: ground() }); });
if (boot.preview) addEventListener('scroll', function () { if (window.scrollX || window.scrollY) window.scrollTo(0, 0); });
// (Nobody touches the small one, and with a listener in it that may stop a finger the phone asks the page before it scrolls the chat, or the menu that lies over it.)
if (boot.preview) (function () { var add = EventTarget.prototype.addEventListener; EventTarget.prototype.addEventListener = function (type) { if (!/^(?:touchstart|touchmove|wheel|mousewheel)$/.test(type)) return add.apply(this, arguments); }; })();
})();`;

// Plain manners every page of a space has unless it says otherwise.
const BASE = '<style>:where(html){-webkit-text-size-adjust:100%;text-size-adjust:100%;-webkit-tap-highlight-color:transparent}:where(button,a,input,select,textarea){touch-action:manipulation}</style>';

// The small one in a card shows the top of the page and stays there: neither a finger nor the page itself scrolls it.
const STILL = '<style>html,body{overflow:hidden!important;overscroll-behavior:none!important}*{scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}</style>';

const inScript = (value) => JSON.stringify(value).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (mark) => (mark === '\u2028' ? '\\u2028' : '\\u2029'));

/**
 * The page of a space with its bridge in front. `boot`: { token, id, name, language, timeZone, data, preview (true: the small one in a card), edges: { top, bottom } (what the app's buttons and the phone cover, in px),
 * check (true: it may be asked for a picture of itself) }.
 */
export function spaceDocument(source, boot) {
  const html = String(source || '');
  const at = /<head[^>]*>/i.exec(html) || /<html[^>]*>/i.exec(html) || /<!doctype[^>]*>/i.exec(html);
  const end = at ? at.index + at[0].length : 0;
  const filled = BRIDGE.replace('__CLIENT__', () => SPACE_CLIENT.trim()).replace('__DEVICES__', () => SPACE_DEVICES.trim()).replace('__PICTURE__', () => (boot.check ? SPACE_PICTURE.trim() : 'var takePicture = function () { return Promise.resolve(null); };'));
  const { check: _check, ...given } = boot;
  const script = filled.replace('__BOOT__', () => inScript(given));
  return `${html.slice(0, end)}${at ? '' : '<!doctype html>'}${BASE}${boot.preview ? STILL : ''}<script>${script}</script>${html.slice(end)}`;
}
