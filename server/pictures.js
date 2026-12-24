// The pictures from the web in the interactive panels (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §8 and §23). The page looks for them with the person's own search key; this
// server only fetches the ones it is shown, so that the sites they are on see this server and not the person.
//
//   POST /v1/pictures  { candidates: [{ url, page, title }] }  the first of them that is really there, really a picture and large enough: { picture: { link, width, height, page, title } | null }
//   GET  <link>        that picture, made smaller. The link holds the address of the picture and a mark only this server can make: it is no way to fetch anything else.
//
// Nothing is kept: a picture that was just looked at waits a few minutes in memory for the page to come and get it. No account is asked for (accounts kept only on a device have panels
// too); what keeps it from being a proxy for anyone is what keeps the relay (relay.js): only pages of our own site may ask, a count per address, limits on size and time. Only public sites
// are reached, whatever an address resolves to (public-fetch.js).

import { createHmac, timingSafeEqual } from 'node:crypto';
import { createRateLimiter } from './rate-limit.js';
import { pictureSize } from './picture-size.js';
import { fetchPublic } from '../src/shared/net/public-fetch.js';

export const PICTURE_LIMITS = Object.freeze({
  asksPerMinute: 40,
  looksPerMinute: 400,
  candidates: 12,
  bodyBytes: 40_000,
  urlChars: 2000,
  maxBytes: 12 * 1024 * 1024,
  maxPixels: 50_000_000,
  /** Smaller than this it is a button or a logo, longer than this a banner. */
  minSide: 200,
  minLong: 320,
  longest: 3.2,
  oneMs: 6000,
  graceMs: 900,
  allMs: 14_000,
  atOnce: 8,
  waiting: 60,
  heldBytes: 40 * 1024 * 1024,
  heldMs: 5 * 60_000
});
const LONG_SIDE = 1200;
const QUALITY = 80;
const LINK = /^\/v1\/pictures\/([A-Za-z0-9_-]{27})\/([A-Za-z0-9_-]{8,2800})$/;

let canvasModule;
/** The picture at most 1200 pixels long, as WebP (which keeps clear places). */
async function shrink(bytes) {
  canvasModule ??= await import('@napi-rs/canvas');
  const picture = await canvasModule.loadImage(bytes);
  const scale = Math.min(1, LONG_SIDE / Math.max(picture.width, picture.height));
  const [width, height] = [picture.width, picture.height].map((side) => Math.max(1, Math.round(side * scale)));
  const surface = canvasModule.createCanvas(width, height);
  surface.getContext('2d').drawImage(picture, 0, 0, width, height);
  return { bytes: await surface.encode('webp', QUALITY), type: 'image/webp', width, height };
}

const isAddress = (value) => typeof value === 'string' && value.length <= PICTURE_LIMITS.urlChars && /^https?:\/\/[^\s]+$/i.test(value);

/** `secrets`: the server's own secrets, the newest first (links made with an older one stay good). Returns a handler of the same form as the relay's: resolves 0 when the address is not one of these. */
export function createPictures({ secrets = [], allowedOrigins = [], load = fetchPublic, reduce = shrink, limits = PICTURE_LIMITS, now = Date.now } = {}) {
  const keys = secrets.filter(Boolean).map((secret) => createHmac('sha256', secret).update('noureon picture links 1').digest());
  const mark = (key, address) => createHmac('sha256', key).update(address).digest().subarray(0, 20).toString('base64url');
  const linkTo = (address) => `/v1/pictures/${mark(keys[0], address)}/${Buffer.from(address).toString('base64url')}`;
  const asks = createRateLimiter({ limit: limits.asksPerMinute, windowMs: 60_000, now });
  const looks = createRateLimiter({ limit: limits.looksPerMinute, windowMs: 60_000, now });

  // ---- so many at a time: each one unpacks a picture ----
  let busy = 0;
  const line = [];
  const inTurn = async (work) => {
    if (busy >= limits.atOnce) {
      if (line.length >= limits.waiting) throw new Error('busy');
      await new Promise((go) => { line.push(go); });
    }
    busy += 1;
    try { return await work(); } finally { busy -= 1; line.shift()?.(); }
  };

  // ---- what was just looked at, until the page comes for it ----
  const held = new Map();
  let heldBytes = 0;
  const drop = (address) => { heldBytes -= held.get(address)?.picture.bytes.length || 0; held.delete(address); };
  const hold = (address, picture) => {
    drop(address);
    held.set(address, { picture, until: now() + limits.heldMs });
    heldBytes += picture.bytes.length;
    for (const [one, { until }] of held) { if (until > now() && heldBytes <= limits.heldBytes) break; drop(one); }
  };

  const get = (address, signal) => {
    const there = held.get(address);
    if (there && there.until > now()) return Promise.resolve(there.picture);
    return inTurn(async () => {
      const { bytes } = await load(address, { accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8', maxBytes: limits.maxBytes, signal: AbortSignal.any([signal, AbortSignal.timeout(limits.oneMs)]) });
      const size = pictureSize(bytes);
      if (!size) throw new Error('not a picture');
      const [short, long] = [Math.min(size.width, size.height), Math.max(size.width, size.height)];
      if (short < limits.minSide || long < limits.minLong || long / short > limits.longest || size.width * size.height > limits.maxPixels) throw new Error('size');
      const picture = await reduce(bytes);
      hold(address, picture);
      return picture;
    });
  };

  /** The first of the candidates, in their order, that can be had. Three at a time; when one is there the ones before it get a moment more, no longer. */
  async function choose(candidates, signal) {
    for (let start = 0; start < candidates.length && !signal.aborted; start += 3) {
      const group = candidates.slice(start, start + 3);
      const got = new Array(group.length);
      const best = await new Promise((resolve) => {
        let timer = null;
        const look = (enough = false) => {
          const at = got.findIndex((one) => one !== null && (one || !enough));
          if (at < 0) resolve(-1); else if (got[at]) resolve(at);
        };
        group.forEach((one, i) => get(one.url, signal).then((picture) => { got[i] = picture; }, () => { got[i] = null; }).then(() => { if (got[i]) timer ??= setTimeout(() => look(true), limits.graceMs); look(); }));
      });
      if (best >= 0) return { candidate: group[best], picture: got[best] };
    }
    return null;
  }

  return async function pictures(request, response, { url, address, origin, corsHeaders, securityHeaders }) {
    if (!keys.length || !url.pathname.startsWith('/v1/pictures')) return 0;
    const answer = (status, body) => {
      if (response.headersSent || response.destroyed) return status;
      const text = JSON.stringify(body);
      response.writeHead(status, { ...securityHeaders, ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text), ...(request.complete ? {} : { Connection: 'close' }) });
      response.end(text);
      return status;
    };
    const refuse = (status, message) => answer(status, { error: { code: 'pictures_refused', message } });
    const gone = new AbortController();
    response.on('close', () => { if (!response.writableFinished) gone.abort(); });

    if (request.method === 'POST' && url.pathname === '/v1/pictures') {
      if (!allowedOrigins.includes(origin)) return refuse(403, 'Not from this site.');
      if (!asks.take(address)) return refuse(429, 'Too many requests; wait a minute.');
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > limits.bodyBytes) return refuse(413, 'The request is too large.');
        chunks.push(chunk);
      }
      let body = null;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* below */ }
      const candidates = (Array.isArray(body?.candidates) ? body.candidates : []).filter((one) => isAddress(one?.url)).slice(0, limits.candidates);
      if (!candidates.length) return refuse(400, 'No addresses of pictures.');
      const chosen = await choose(candidates, AbortSignal.any([gone.signal, AbortSignal.timeout(limits.allMs)]));
      if (!chosen) return answer(200, { picture: null });
      const { candidate, picture } = chosen;
      return answer(200, { picture: { link: linkTo(candidate.url), width: picture.width, height: picture.height, page: isAddress(candidate.page) ? candidate.page : candidate.url, title: String(candidate.title || '').replace(/\s+/g, ' ').trim().slice(0, 200) } });
    }

    const link = LINK.exec(url.pathname);
    if (request.method !== 'GET' || !link) return refuse(404, 'Not found.');
    if (!looks.take(address)) return refuse(429, 'Too many requests; wait a minute.');
    const target = Buffer.from(link[2], 'base64url').toString('utf8');
    const given = Buffer.from(link[1]);
    if (!keys.some((key) => timingSafeEqual(given, Buffer.from(mark(key, target)))) || !isAddress(target)) return refuse(404, 'Not found.');
    let picture;
    try { picture = await get(target, gone.signal); } catch { return refuse(404, 'The picture is not there any more.'); }
    if (response.destroyed) return 200;
    response.writeHead(200, { ...securityHeaders, 'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Content-Type': picture.type, 'Content-Length': picture.bytes.length });
    response.end(picture.bytes);
    return 200;
  };
}
