// The routes of the spaces (docs/superpowers/specs/2026-12-27-spaces-design.md). Only the person who owns a space reaches it; a shared copy is read by whoever has its code. Keys come with a call
// (`secrets`) and are used for it alone, or with /keys for the background program, where they are sealed. No answer ever holds a key.
//   GET    /v1/spaces                        -> { spaces }
//   GET    /v1/spaces/making                 -> { making }: those a reply is making now (runs.js)
//   GET    /v1/spaces/:id                    -> { space, source, language, timeZone, data }
//   GET    /v1/spaces/:id/data               -> { space, data }
//   PUT    /v1/spaces/:id                    { any of name, icon, pinned } -> { space }
//   DELETE /v1/spaces/:id                    -> { ok }
//   POST   /v1/spaces/:id/call               { name, args, secrets? } -> { value } (what its page asks for, abilities.js)
//   GET    /v1/spaces/:id/files/:hash[?side] -> the bytes of a file (with side: a small copy of a picture)
//   POST   /v1/spaces/:id/keys               { secrets, only? } -> { space }
//   POST   /v1/spaces/:id/grant              -> { space } (a space that came from somebody else may use what is the person's)
//   POST   /v1/spaces/:id/tell               { data } -> { ok }
//   GET    /v1/spaces/:id/share              -> { data, files, uses, isPrivate, links }
//   POST   /v1/spaces/:id/share              { withPrivate } -> 201 { code, files, left }
//   GET    /v1/shared-spaces/:code           -> the copy (signed in or not)
//   POST   /v1/shared-spaces/:code/call      { name: 'fetch' | 'image', args } -> { value }
//   POST   /v1/shared-spaces/:code/add       { model, request, tools, timeZone } -> 201 { space }
//   DELETE /v1/shared-spaces/:code           -> { ok }
import { ERROR_CODES } from '../protocol.js';
import { makeThumbnail } from '../picture-thumb.js';
import { USAGE_NAMES } from '../../src/shared/spaces/usage-keys.js';
import { SpaceError } from './service.js';

const ID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const CODE = '([A-Za-z0-9_-]{16,40})';
const one = (rest = '') => new RegExp(`^/v1/spaces/${ID}${rest}$`);
const shared = (rest = '') => new RegExp(`^/v1/shared-spaces/${CODE}${rest}$`);
const CALL_BYTES = 28 * 1024 * 1024;
const SMALL_BYTES = 256 * 1024;
const CODES = { not_found: ERROR_CODES.notFound, bad_space: ERROR_CODES.badRequest, too_many: ERROR_CODES.wrongPhase, owned: ERROR_CODES.wrongPhase, busy: ERROR_CODES.wrongPhase, quota: ERROR_CODES.requestTooLarge };
/** What a browser may show of a file by its own address; anything else is only ever a download. */
const SHOWN = /^(?:image\/(?:png|jpeg|gif|webp|avif)|video\/[\w.+-]+|audio\/[\w.+-]+|application\/pdf)$/;

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const words = (value, most) => (typeof value === 'string' && value.length <= most ? value : undefined);
function secretsOf(value) {
  if (!isObject(value)) return {};
  const keys = Object.fromEntries(['providerKey', 'searchKey', 'searchKeyAlt'].map((name) => [name, words(value[name], 4000)]).filter(([, key]) => key));
  const usageKeys = isObject(value.usageKeys) ? Object.fromEntries(USAGE_NAMES.map((name) => [name, words(value.usageKeys[name], 4000)]).filter(([, key]) => key)) : {};
  return { ...keys, usageKeys };
}
const modelOf = (body) => (isObject(body?.model) && isObject(body.model.info) && words(body.model.provider, 60) && words(body.model.id, 200) && JSON.stringify(body.model).length < 20_000 ? { model: body.model, request: { language: words(body.request?.language, 20) }, tools: { searchProvider: words(body.tools?.searchProvider, 20), searchDepth: words(body.tools?.searchDepth, 20) } } : null);

/** `limiter` counts what one person asks for, `calls` what their spaces do; `visitors` what one address does (a shared space is looked at without signing in). */
export function createSpaceRoutes({ spaces = null, making = (_userId) => [], sharing = null, abilities = null, limiter = null, calls = null, visitors = null, addressOf = (_request) => 'unknown' }) {
  const routes = [
    { method: 'GET', re: /^\/v1\/spaces$/, run: async ({ user }) => [200, { spaces: await spaces.list(user.id) }] },
    { method: 'GET', re: /^\/v1\/spaces\/making$/, run: async ({ user }) => [200, { making: making(user.id) }] },
    { method: 'GET', re: one(), run: async ({ user, id }) => [200, await spaces.open(user.id, id)] },
    { method: 'GET', re: one('/data'), run: async ({ user, id }) => [200, await spaces.dataOf(user.id, id)] },
    { method: 'PUT', re: one(), body: SMALL_BYTES, run: async ({ user, id, body }) => [200, { space: await spaces.set(user.id, id, Object.fromEntries(['name', 'icon', 'pinned'].filter((name) => body?.[name] !== undefined).map((name) => [name, body[name]]))) }] },
    { method: 'DELETE', re: one(), run: async ({ user, id }) => { await sharing.dropAll(user.id, id); await spaces.remove(user.id, id); return [200, { ok: true }]; } },
    { method: 'POST', re: one('/call'), body: CALL_BYTES, busy: true, run: async ({ user, id, body, signal }) => [200, { value: await spaces.call(user.id, id, String(body?.name || ''), body?.args, secretsOf(body?.secrets), signal) }] },
    { method: 'POST', re: one('/keys'), body: SMALL_BYTES, run: async ({ user, id, body }) => [200, { space: await spaces.giveKeys(user.id, id, secretsOf(body?.secrets), { only: body?.only === true }) }] },
    { method: 'POST', re: one('/grant'), run: async ({ user, id }) => [200, { space: await spaces.grant(user.id, id) }] },
    { method: 'POST', re: one('/tell'), body: SMALL_BYTES, run: async ({ user, id, body }) => { await spaces.tell(user.id, id, body?.data); return [200, { ok: true }]; } },
    { method: 'GET', re: one('/share'), run: async ({ user, id }) => [200, await sharing.about(user.id, id)] },
    { method: 'POST', re: one('/share'), body: SMALL_BYTES, run: async ({ user, id, body }) => [201, await sharing.share(user.id, id, { withPrivate: body?.withPrivate === true })] },
    { method: 'GET', re: shared(), open: true, run: async ({ user, id }) => [200, await sharing.shared(id, user?.id || null)] },
    {
      method: 'POST', re: shared('/call'), open: true, body: SMALL_BYTES,
      run: async ({ id, body, signal }) => {
        // (A visitor's page only reads: a request of another kind through this server is for the person's own spaces.)
        if (!['fetch', 'image'].includes(body?.name) || body?.args?.method || body?.args?.body || body?.args?.headers) throw new SpaceError('bad_space', 'That works once the space is added.');
        return [200, { value: await abilities.call({ space: await sharing.sitesOfShared(id), name: body.name, args: { url: body.args?.url }, signal }) }];
      }
    },
    {
      method: 'POST', re: shared('/add'), body: SMALL_BYTES,
      run: async ({ user, id, body }) => {
        const given = modelOf(body);
        if (!given) throw new SpaceError('bad_space', 'A model is needed.');
        return [201, { space: await sharing.add(user.id, id, { given, timeZone: words(body.timeZone, 80) }) }];
      }
    },
    { method: 'DELETE', re: shared(), run: async ({ user, id }) => { await sharing.unshare(user.id, id); return [200, { ok: true }]; } }
  ];
  const fileOf = one('/files/([0-9a-f]{64})');

  return async function handle(request, { url, authenticate, readJson, send, raw, fail }) {
    if (!spaces || !/^\/v1\/(?:spaces|shared-spaces)(?:\/|$)/.test(url.pathname)) return false;
    const guarded = async (work) => {
      try {
        await work();
      } catch (error) {
        if (error instanceof SpaceError) fail(CODES[error.code] || ERROR_CODES.badRequest, error.message, { reason: error.code });
        if (error?.name === 'DatabaseError' || error?.name === 'RequestError') throw error;
        // (What a space asked for and did not get: its page is told in these words.)
        fail(ERROR_CODES.badRequest, String(error?.message || 'It could not be done.').slice(0, 300), { reason: 'refused' });
      }
    };
    const file = request.method === 'GET' && fileOf.exec(url.pathname);
    if (file) {
      const user = await authenticate(request);
      if (calls && !calls.take(user.id)) fail(ERROR_CODES.rateLimited, 'Too many requests.');
      await guarded(async () => {
        const space = await spaces.working(user.id, file[1]);
        const found = await abilities.fileOf(space, file[2]);
        const bytes = await abilities.bytesOf(found);
        const side = Number(url.searchParams.get('side')) || 0;
        const small = side ? await makeThumbnail(bytes, found.mime, { side: Math.min(2000, Math.max(40, side)) }) : null;
        const type = small ? small.mimeType : found.mime || 'application/octet-stream';
        raw(200, { 'Content-Type': SHOWN.test(type) ? type : 'application/octet-stream', 'X-File-Type': type.replace(/[^\w.+/-]/g, ''), 'Cache-Control': 'private, max-age=86400' }, small ? Buffer.from(small.data, 'base64') : Buffer.from(bytes));
      });
      return true;
    }
    const route = routes.find((entry) => entry.method === request.method && entry.re.test(url.pathname));
    if (!route) return false;
    if (route.open && visitors && !visitors.take(addressOf(request))) fail(ERROR_CODES.rateLimited, 'Too many requests.');
    // (A reader whose sign-in is over still sees what the link shows.)
    const user = route.open ? (request.headers?.authorization ? await authenticate(request).catch(() => null) : null) : await authenticate(request);
    if (!route.open && (route.busy ? calls : limiter) && !(route.busy ? calls : limiter).take(user.id)) fail(ERROR_CODES.rateLimited, 'Too many requests.');
    const body = route.body ? await readJson(request, route.body, { optional: true }) : null;
    // (The page was left: what it asked for is not wanted any more.)
    const gone = new AbortController();
    request.on?.('close', () => { if (!request.complete || request.destroyed) gone.abort(); });
    await guarded(async () => { const [status, payload] = await route.run({ user, id: route.re.exec(url.pathname)[1], body, signal: gone.signal }); send(status, payload); });
    return true;
  };
}
