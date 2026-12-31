// The pictures from the web in the interactive panels (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §8 and §23). The page looks for them with the person's own search key; this
// server only fetches the ones it is shown, so that the sites they are on see this server and not the person.
//
//   POST /v1/pictures  { words, candidates: [{ url, page, title }], most, sheet }  those of them that are really there, really pictures and large enough, the likeliest first and `most`
//                      at most: { pictures: [{ link, width, height, page, title }], picture: the first | null }. One without `url` is a page: a picture of it is looked for
//                      (page-pictures.js), with the `words` that are looked for. The sign of a site is none (picture-look.js). With `sheet: true` small copies of them on one picture
//                      (`sheet`, base64), numbered, for a model that chooses. `without`: links of pictures it has seen already; the slower pages are then given more time.
//   GET  <link>        that picture, made smaller. The link holds the address of the picture and a mark only this server can make: it is no way to fetch anything else. The page may read its
//                      bytes, to save it or to show it to a model.
//
// Nothing is kept: a picture that was just looked at waits a few minutes in memory for the page to come and get it. No account is asked for (accounts kept only on a device have panels
// too); what keeps it from being a proxy for anyone is what keeps the relay (relay.js): only pages of our own site may ask, a count per address, limits on size and time. Only public sites
// are reached, whatever an address resolves to (public-fetch.js).

import { createHmac, timingSafeEqual } from 'node:crypto';
import { createRateLimiter } from './rate-limit.js';
import { judge, picturesInPage } from './page-pictures.js';
import { SHEET_MOST, glance, sheetOf, shrink } from './picture-look.js';
import { pictureSize } from './picture-size.js';
import { wantsSign } from '../src/shared/apps/picture-choice.js';
import { fetchPublic, isWikimedia } from '../src/shared/net/public-fetch.js';

export const PICTURE_LIMITS = Object.freeze({
  asksPerMinute: 60,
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
  pageMs: 3500,
  /** The head of a page and what comes first in it. */
  pageBytes: 400_000,
  graceMs: 900,
  /** The same when a model chooses: it is to have something to choose from. */
  sheetGraceMs: 1500,
  /** ... and when none of the first ones was right. */
  patientMs: 4500,
  /** So many are enough to choose from: the others are not waited for. */
  sheetEnough: 4,
  /** So many are looked at from the beginning when there is to be something to choose from: a page and its picture on the other side of the world take two seconds. */
  sheetAtOnce: 6,
  allMs: 14_000,
  /** So long after the last ones three more are tried, whether those have answered or not. */
  moreMs: 1100,
  /** What is fetched and what is unpacked at the same time, for everybody together: pictures are large, pages are not. (Pages have a line of their own: a site that never answers holds its place
      until the time is up, and six searches at once stood behind those.) */
  loads: 32,
  pages: 120,
  /** What Wikipedia and its sisters ask for (wikitech.wikimedia.org/wiki/Robot_policy, read on 2026-12-25): two pictures at a time; pages are counted apart, fewer than ten of all kinds. */
  wikiPictures: 2,
  wikiPages: 3,
  unpacks: 3,
  waiting: 200,
  heldBytes: 40 * 1024 * 1024,
  heldMs: 5 * 60_000
});
const LINK = /^\/v1\/pictures\/([A-Za-z0-9_-]{27})\/([A-Za-z0-9_-]{8,2800})$/;

const isAddress = (value) => typeof value === 'string' && value.length <= PICTURE_LIMITS.urlChars && /^https?:\/\/[^\s]+$/i.test(value);

/** The key links are signed with, made from one of the server's own secrets. */
export const pictureLinkKey = (secret) => createHmac('sha256', secret).update('noureon picture links 1').digest();

/** `keys()`: the keys of the links (`pictureLinkKey`), the one that signs first; links made with the others stay good, as a chat keeps them. Returns a handler of the same form as the relay's: resolves 0 when the address is not one of these. */
export function createPictures({ keys: linkKeys = () => [], allowedOrigins = [], load = fetchPublic, limits = PICTURE_LIMITS, now = Date.now } = {}) {
  const mark = (key, address) => createHmac('sha256', key).update(address).digest().subarray(0, 20).toString('base64url');
  const linkTo = (address) => `/v1/pictures/${mark(linkKeys()[0], address)}/${Buffer.from(address).toString('base64url')}`;
  const asks = createRateLimiter({ limit: limits.asksPerMinute, windowMs: 60_000, now });
  const looks = createRateLimiter({ limit: limits.looksPerMinute, windowMs: 60_000, now });

  /** So many at a time, the others in a line. */
  const turns = (most) => {
    let busy = 0;
    const line = [];
    return async (work) => {
      if (busy >= most) {
        if (line.length >= limits.waiting) throw new Error('busy');
        await new Promise((go) => { line.push(go); });
      }
      busy += 1;
      try { return await work(); } finally { busy -= 1; line.shift()?.(); }
    };
  };
  const [others, pages, wikiPictures, wikiPages, toUnpack] = [limits.loads, limits.pages, limits.wikiPictures, limits.wikiPages, limits.unpacks].map(turns);
  const lineOf = (address, isPage) => (isWikimedia(address) ? (/^https?:\/\/(?:upload|thumb)\./i.test(address) ? wikiPictures : wikiPages) : isPage ? pages : others);
  const fetched = (address, options, isPage = false) => lineOf(address, isPage)(() => load(address, options()));

  // ---- what was just looked at, until the page comes for it: as it came, only the ones that are shown are made smaller ----
  const held = new Map();
  let heldBytes = 0;
  const drop = (address) => { heldBytes -= held.get(address)?.bytes.length || 0; held.delete(address); };
  const hold = (address, bytes) => {
    drop(address);
    held.set(address, { bytes, until: now() + limits.heldMs });
    heldBytes += bytes.length;
    for (const [one, { until }] of held) { if (until > now() && heldBytes <= limits.heldBytes) break; drop(one); }
  };

  /** The bytes of a picture, as it came; an error when it is none, or a button, a banner, or too large to unpack. */
  const get = async (address, signal) => {
    const there = held.get(address);
    if (there && there.until > now()) return there.bytes;
    const { bytes } = await fetched(address, () => ({ accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8', maxBytes: limits.maxBytes, signal: AbortSignal.any([signal, AbortSignal.timeout(limits.oneMs)]) }));
    const size = pictureSize(bytes);
    if (!size) throw new Error('not a picture');
    const [short, long] = [Math.min(size.width, size.height), Math.max(size.width, size.height)];
    if (short < limits.minSide || long < limits.minLong || long / short > limits.longest || size.width * size.height > limits.maxPixels) throw new Error('size');
    hold(address, bytes);
    return bytes;
  };
  const unpacked = (work, signal) => toUnpack(() => { signal.throwIfAborted(); return work(); });

  /** A candidate as `{ address, seen, page, good }`, `seen` as picture-look.js tells it; an error when there is none. */
  const look = async (one, words, without, signal) => {
    const wanted = wantsSign(words);
    let page = isAddress(one.page) ? one.page : one.url;
    let pictures = [{ address: one.url, alone: false }];
    if (!one.url) {
      const { bytes, url } = await fetched(one.page, () => ({ accept: 'text/html,application/xhtml+xml', maxBytes: limits.pageBytes, signal: AbortSignal.any([signal, AbortSignal.timeout(limits.pageMs)]) }), true);
      page = one.page;
      pictures = picturesInPage(bytes.toString('utf8'), url || one.page, words);
    }
    let spare = null;
    for (const { address, alone } of pictures) {
      if (!isAddress(address) || without.has(address)) continue;
      try {
        const bytes = await get(address, signal);
        const seen = await unpacked(() => glance(bytes), signal);
        const worth = judge({ address, plain: seen.plain, alone, wanted });
        if (worth === 'good') return { address, seen, page, good: true };
        if (worth) spare ||= { address, seen, page, good: false };
      } catch { signal.throwIfAborted(); /* the next one */ }
    }
    if (!spare) throw new Error('no picture');
    return spare;
  };

  /**
   * The candidates that can be had, in their order, `most` at most, those that are only cards last. Three are tried at once (six for a sheet), another as soon as one of them has nothing, three
   * more when they are slow. When one is there the ones before it (and with a sheet the others too) get a moment more, no longer.
   */
  const choose = (candidates, words, { most, sheet, without }, signal) => new Promise((resolve) => {
    const stop = new AbortController();
    const either = AbortSignal.any([signal, stop.signal]);
    const got = new Array(candidates.length);
    let next = 0;
    let running = 0;
    let grace = null;
    const good = () => got.filter((one) => one?.good);
    const end = () => {
      clearTimeout(grace);
      clearInterval(more);
      const had = new Set();
      resolve([...good(), ...got.filter((one) => one && !one.good)].filter(({ address }) => !had.has(address) && had.add(address)).slice(0, most));
      stop.abort();
    };
    const settle = () => {
      const at = got.findIndex((one) => one?.good);
      if (sheet ? good().length >= Math.min(most, limits.sheetEnough) : at >= 0 && !got.slice(0, at).includes(undefined)) end();
      else if (!running && (next >= candidates.length || signal.aborted)) end();
    };
    const start = () => {
      if (next >= candidates.length || either.aborted) return;
      const i = next;
      next += 1;
      running += 1;
      look(candidates[i], words, without, either).then((found) => {
        got[i] = { ...found, title: candidates[i].title };
        if (found.good) grace ??= setTimeout(end, !sheet ? limits.graceMs : without.size ? limits.patientMs : limits.sheetGraceMs);
      }, () => { got[i] = null; }).then(() => { running -= 1; if (sheet || !grace) start(); settle(); });
    };
    const some = (count) => { if (sheet || !grace) for (let i = 0; i < count; i += 1) start(); };
    const more = setInterval(some, limits.moreMs, 3);
    some(sheet ? limits.sheetAtOnce : 3);
  });

  return async function pictures(request, response, { url, address, origin, corsHeaders, securityHeaders }) {
    if (!linkKeys().length || !url.pathname.startsWith('/v1/pictures')) return 0;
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
      const candidates = (Array.isArray(body?.candidates) ? body.candidates : []).filter((one) => (one?.url ? isAddress(one.url) : isAddress(one?.page))).slice(0, limits.candidates);
      if (!candidates.length) return refuse(400, 'No addresses of pictures.');
      const sheet = body.sheet === true;
      const most = Math.min(SHEET_MOST, Math.max(1, Number(body.most) || 1));
      const without = new Set((Array.isArray(body.without) ? body.without : []).slice(0, limits.candidates).map((link) => Buffer.from(LINK.exec(String(link))?.[2] || '', 'base64url').toString('utf8')).filter(Boolean));
      const chosen = await choose(candidates, String(body.words || '').slice(0, 200), { most, sheet, without }, AbortSignal.any([gone.signal, AbortSignal.timeout(limits.allMs)]));
      const found = chosen.map(({ address: from, seen, page, title }) => ({ link: linkTo(from), width: seen.width, height: seen.height, page, title: String(title || '').replace(/\s+/g, ' ').trim().slice(0, 200) }));
      return answer(200, { picture: found[0] || null, pictures: found, ...(sheet && found.length ? { sheet: await sheetOf(chosen.map(({ seen }) => seen.small)) } : {}) });
    }

    const link = LINK.exec(url.pathname);
    if (request.method !== 'GET' || !link) return refuse(404, 'Not found.');
    if (!looks.take(address)) return refuse(429, 'Too many requests; wait a minute.');
    const target = Buffer.from(link[2], 'base64url').toString('utf8');
    const given = Buffer.from(link[1]);
    if (!linkKeys().some((key) => timingSafeEqual(given, Buffer.from(mark(key, target)))) || !isAddress(target)) return refuse(404, 'Not found.');
    let picture;
    try {
      const bytes = await get(target, gone.signal);
      picture = await unpacked(() => shrink(bytes), gone.signal);
    } catch { return refuse(404, 'The picture is not there any more.'); }
    if (response.destroyed) return 200;
    response.writeHead(200, { ...securityHeaders, 'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Access-Control-Allow-Origin': '*', 'Content-Type': picture.type, 'Content-Length': picture.bytes.length });
    response.end(picture.bytes);
    return 200;
  };
}
