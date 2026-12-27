import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { Readable, pipeline } from 'node:stream';
import zlib from 'node:zlib';

// How a server of ours looks at another site on a visitor's behalf (its icon, its name, a picture): only public sites, with every stop
// of a redirect checked, a small time and size, and nothing sent from the visitor to a third party. Shared by the web host's
// site-icon.js and site-info.js (through api/_site-fetch.js) and the server's pictures.js. Runs in Node only, never in a page.

// What the work calls out to; the tests replace them.
export const siteIconDeps = { lookup, fetch: (url, options) => fetchPinned(url, options) };

export const PAGE_BYTES = 200_000;
export const ICON_BYTES = 150_000;
export const TIMEOUT_MS = 3500;
const MAX_REDIRECTS = 4;

const HOST_PATTERN = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/;
const BLOCKED_SUFFIXES = ['.local', '.localhost', '.internal', '.lan', '.home', '.corp', '.intranet'];

/** The host as a plain public domain name, or '' (addresses, local names and anything with a port or path are refused). */
export function cleanHost(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw || /[\s/?#@\\]/.test(raw) || raw.includes(':')) return '';
  let host = '';
  try {
    host = new URL(`https://${raw}`).hostname;
  } catch {
    return '';
  }
  if (net.isIP(host) || !HOST_PATTERN.test(host)) return '';
  if (host === 'localhost' || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return '';
  return host;
}

const ipv4Private = (parts) => {
  const [a, b, c] = parts;
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 192 && b === 0)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100)
    || (a === 203 && b === 0 && c === 113);
};

// IPv6 is let through only from the global unicast range (2000::/3), less the parts of it that carry an IPv4 address inside or are not
// on the internet (Teredo and the other protocol ones, documentation, 6to4). Everything else (loopback, local, multicast, and the forms
// with an IPv4 address inside: ::ffff:7f00:1, ::127.0.0.1, 64:ff9b::7f00:1) is refused, whichever way it is written.
const ipv6Public = new net.BlockList();
ipv6Public.addSubnet('2000::', 3, 'ipv6');
const ipv6Refused = new net.BlockList();
ipv6Refused.addSubnet('2001::', 23, 'ipv6');
ipv6Refused.addSubnet('2001:db8::', 32, 'ipv6');
ipv6Refused.addSubnet('2002::', 16, 'ipv6');

/** True for an address that is not on the public internet. */
export function isPrivateAddress(address) {
  const value = String(address || '').toLowerCase();
  if (net.isIPv4(value)) return ipv4Private(value.split('.').map(Number));
  if (!net.isIPv6(value)) return true;
  return !ipv6Public.check(value, 'ipv6') || ipv6Refused.check(value, 'ipv6');
}

/** What was looked up and found public, for a minute: a page and its pictures are often on one host, and each lookup takes one of the few threads that pictures are unpacked on too. */
const known = new Map();
const KNOWN_MS = 60_000;
const KNOWN_HOSTS = 500;
/** The addresses of a host, all of them public, or an error: what is connected to is one of these (see fetchPinned). */
const publicAddresses = async (hostname) => {
  if (net.isIP(hostname)) throw new Error('address');
  const { lookup } = siteIconDeps;
  const kept = known.get(hostname);
  if (kept && kept.until > Date.now() && kept.lookup === lookup) return kept.found;
  const found = await lookup(hostname, { all: true });
  if (!found.length || found.some((entry) => isPrivateAddress(entry.address))) throw new Error('private');
  known.delete(hostname);
  known.set(hostname, { found, lookup, until: Date.now() + KNOWN_MS });
  if (known.size > KNOWN_HOSTS) known.delete(known.keys().next().value);
  return found;
};

const DECODERS = { gzip: () => zlib.createGunzip(), 'x-gzip': () => zlib.createGunzip(), deflate: () => zlib.createInflate(), br: () => zlib.createBrotliDecompress() };

/**
 * The body of an answer, unpacked. `pipeline` and not `pipe`: a connection that breaks off, or damaged data, ends the reading with an error; with `pipe` the reader waited until
 * the function's own limit.
 */
export function decodedBody(response) {
  const decode = DECODERS[String(response.headers['content-encoding'] || '').trim().toLowerCase()];
  return decode ? pipeline(response, decode(), () => {}) : response;
}

/**
 * A request (a GET unless said otherwise) to the address that was checked, never to one the name resolves to later: the name is not looked up again (a name that answers a
 * public address to the check and an inside one to the connection is the trick this stops). The name still goes in the Host header and
 * in the TLS server name, so the site and its certificate are the same. Answers like fetch with redirect 'manual'.
 * @param {string | URL} url
 * @param {{ pinned?: { address: string, family?: number }, headers?: Record<string, string>, signal?: AbortSignal, method?: string, body?: string | null }} [options]
 */
export function fetchPinned(url, { pinned, headers = {}, signal, method = 'GET', body = null } = {}) {
  const target = new URL(url);
  if (!pinned?.address) return Promise.reject(new Error('address'));
  const family = pinned.family || net.isIP(pinned.address);
  const pinnedLookup = (_host, options, callback) => {
    const done = typeof options === 'function' ? options : callback;
    if (options?.all) done(null, [{ address: pinned.address, family }]);
    else done(null, pinned.address, family);
  };
  const client = target.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const request = client.request(target, { method, headers, signal, lookup: pinnedLookup, agent: false }, (response) => {
      const unpacked = decodedBody(response);
      const status = response.statusCode || 502;
      const bodyless = status === 204 || status === 304 || (status >= 300 && status < 400);
      if (bodyless) response.resume();
      const answerHeaders = new Headers();
      for (const [name, value] of Object.entries(response.headers)) {
        if (name === 'content-encoding' || name === 'content-length') continue;
        for (const one of [].concat(value)) answerHeaders.append(name, String(one));
      }
      resolve(new Response(bodyless ? null : /** @type {any} */ (Readable.toWeb(unpacked)), { status, headers: answerHeaders }));
    });
    // What was connected to is checked once more: nothing but the checked address is ever spoken to.
    request.on('socket', (socket) => socket.once('connect', () => {
      if (isPrivateAddress(socket.remoteAddress)) request.destroy(new Error('private'));
    }));
    request.on('error', reject);
    request.end(body ?? undefined);
  });
}

const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
/** Wikipedia and its sisters ask a server to say who it is and turn away one that speaks like a browser (their User-Agent policy). */
const OURSELVES = 'NoureonBot/1.0 (+https://noureon.com)';
const WIKIMEDIA = /(?:^|\.)(?:wikipedia|wikimedia|wiktionary|wikivoyage|wikidata|wikisource|mediawiki)\.org$/i;
export const isWikimedia = (address) => { try { return WIKIMEDIA.test(new URL(address).hostname); } catch { return false; } };

/**
 * One fetch that follows redirects itself, so every stop is checked: a public site cannot send this server inward. `method`, `headers`, `body`: another request than a plain GET (server/spaces/abilities.js); what
 * goes with it is for the site that was named, so another site it is sent on to gets a GET without them. `anyStatus`: the answer is given whatever its status.
 * @param {string | URL} url
 * @param {{ accept: string, maxBytes: number, signal?: AbortSignal, method?: string, headers?: Record<string, string>, body?: string | null, anyStatus?: boolean }} options
 */
export async function fetchPublic(url, { accept, maxBytes, signal, method = 'GET', headers = {}, body = null, anyStatus = false }) {
  let current = new URL(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!/^https?:$/.test(current.protocol) || (current.port && current.port !== '80' && current.port !== '443')) throw new Error('address');
    if (current.username || current.password) throw new Error('address');
    const [pinned] = await publicAddresses(current.hostname);
    const response = await siteIconDeps.fetch(current, {
      pinned,
      redirect: 'manual',
      signal,
      ...(method === 'GET' ? {} : { method, body }),
      headers: { Accept: accept, 'User-Agent': isWikimedia(current) ? OURSELVES : BROWSER, ...(accept.startsWith('image/') ? {} : { 'Accept-Encoding': 'gzip, br' }), ...headers }
    });
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      const next = new URL(response.headers.get('location'), current);
      if (next.host !== current.host) { headers = {}; method = 'GET'; body = null; } else if (response.status < 307 && method !== 'GET') { method = 'GET'; body = null; }
      current = next;
      continue;
    }
    if ((!response.ok && !anyStatus) || (!response.body && !anyStatus)) throw new Error('status');
    const type = response.headers.get('content-type') || '';
    if (!response.body) return { url: current, bytes: Buffer.alloc(0), status: response.status, type };
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      chunks.push(value);
      if (size > maxBytes) {
        // A page's icons are in its head: what was read is enough. An icon that is too big is not one.
        await reader.cancel().catch(() => {});
        if (accept.startsWith('image/')) throw new Error('size');
        break;
      }
    }
    return { url: current, bytes: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))), status: response.status, type };
  }
  throw new Error('redirects');
}

/** The attributes of one tag, by lower-case name. */
export const attributes = (tag) => {
  const found = {};
  for (const match of tag.matchAll(/([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    found[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }
  return found;
};

