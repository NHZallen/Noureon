// The routes of the scheduled tasks (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md). Only the person who owns a task reaches it. `request` is the request of a reply as the page would send it
// ({ clientVersion, model, request, tools, secrets, search, keep? }, service.js `made`): the server keeps it (the keys sealed) so that the task can run when the page is closed. No answer ever holds a key or the request.
//   GET    /v1/schedules               -> { tasks }
//   POST   /v1/schedules               { title, emoji, prompt, schedule, timeZone, newChat?, conversationId?, sharedFrom?, request } -> 201 { task }
//   GET    /v1/schedules/:id           -> { task }
//   GET    /v1/schedules/:id/chat      -> { conversationId, exists } (whether the chat of its results is still there)
//   PUT    /v1/schedules/:id           { any of title, emoji, prompt, schedule, timeZone, newChat, effort, request } -> { task }
//   DELETE /v1/schedules/:id           -> { ok }
//   POST   /v1/schedules/:id/pause     -> { task }
//   POST   /v1/schedules/:id/resume    { request } -> { task }
//   POST   /v1/schedules/:id/run       { request? } -> 202 { task }
//   POST   /v1/schedules/:id/share     -> 201 { code }
//   GET    /v1/shared-schedules/:code  -> { task: { title, emoji, prompt, schedule }, name, owned?, mine?, taskId? } (for anyone who has the link, signed in or not; `owned`: they have it already, `mine`: they shared it)
//   DELETE /v1/shared-schedules/:code  -> { ok }
import { ERROR_CODES, LIMITS } from '../protocol.js';
import { RunError } from '../runs.js';
import { ScheduleError } from './service.js';

const ID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const one = (rest = '') => new RegExp(`^/v1/schedules/${ID}${rest}$`);
// The instructions of a reply may be long; nothing else in these bodies is.
const REQUEST_BYTES = LIMITS.maxSystemInstructionChars * 4 + 512 * 1024;
const CODES = { not_found: ERROR_CODES.notFound, bad_task: ERROR_CODES.badRequest, past: ERROR_CODES.badRequest, bad_template: ERROR_CODES.invalidRunSpec, too_many: ERROR_CODES.wrongPhase, no_key: ERROR_CODES.wrongPhase, owned: ERROR_CODES.wrongPhase, busy: ERROR_CODES.wrongPhase };
const UUID = new RegExp(`^${ID}$`, 'i');

/** `limiter` counts what one person asks for; `visitors` what one address does (a shared task is read without signing in: `addressOf(request)`). */
export function createScheduleRoutes({ schedules, limiter = null, visitors = null, addressOf = (_request) => 'unknown' }) {
  const wordsOf = (body) => Object.fromEntries(['title', 'emoji', 'prompt', 'schedule', 'timeZone', 'newChat', 'effort'].filter((name) => body?.[name] !== undefined).map((name) => [name, body[name]]));
  const requestOf = (body) => (body?.request && typeof body.request === 'object' ? body.request : null);
  const routes = [
    { method: 'GET', re: /^\/v1\/schedules$/, run: async ({ user }) => [200, { tasks: await schedules.list(user.id) }] },
    { method: 'POST', re: /^\/v1\/schedules$/, body: true, run: async ({ user, body }) => [201, { task: await schedules.create(user.id, { ...wordsOf(body), conversationId: UUID.test(String(body?.conversationId || '')) ? body.conversationId : null, sharedFrom: String(body?.sharedFrom || '') }, requestOf(body)) }] },
    { method: 'GET', re: one(), run: async ({ user, id }) => [200, { task: await schedules.get(user.id, id) }] },
    { method: 'GET', re: one('/chat'), run: async ({ user, id }) => [200, await schedules.chatOf(user.id, id)] },
    { method: 'PUT', re: one(), body: true, run: async ({ user, id, body }) => [200, { task: await schedules.update(user.id, id, wordsOf(body), requestOf(body)) }] },
    { method: 'DELETE', re: one(), run: async ({ user, id }) => { await schedules.remove(user.id, id); return [200, { ok: true }]; } },
    { method: 'POST', re: one('/pause'), run: async ({ user, id }) => [200, { task: await schedules.pause(user.id, id) }] },
    { method: 'POST', re: one('/resume'), body: true, run: async ({ user, id, body }) => [200, { task: await schedules.resume(user.id, id, requestOf(body)) }] },
    { method: 'POST', re: one('/run'), body: true, run: async ({ user, id, body }) => [202, { task: await schedules.runNow(user.id, id, requestOf(body)) }] },
    { method: 'POST', re: one('/share'), run: async ({ user, id }) => [201, await schedules.share(user.id, id)] },
    { method: 'GET', re: /^\/v1\/shared-schedules\/([A-Za-z0-9_-]{16,40})$/, open: true, run: async ({ user, id }) => [200, await schedules.shared(id, user?.id || null)] },
    { method: 'DELETE', re: /^\/v1\/shared-schedules\/([A-Za-z0-9_-]{16,40})$/, run: async ({ user, id }) => { await schedules.unshare(user.id, id); return [200, { ok: true }]; } }
  ];
  return async function handle(request, { url, authenticate, readJson, send, fail }) {
    if (!schedules || !/^\/v1\/(?:schedules|shared-schedules)(?:\/|$)/.test(url.pathname)) return false;
    const route = routes.find((entry) => entry.method === request.method && entry.re.test(url.pathname));
    if (!route) return false;
    if (route.open && visitors && !visitors.take(addressOf(request))) fail(ERROR_CODES.rateLimited, 'Too many requests.');
    // (A reader whose sign-in is over still reads what the link shows.)
    const user = route.open ? (request.headers?.authorization ? await authenticate(request).catch(() => null) : null) : await authenticate(request);
    if (!route.open && limiter && !limiter.take(user.id)) fail(ERROR_CODES.rateLimited, 'Too many requests.');
    const body = route.body ? await readJson(request, REQUEST_BYTES, { optional: true }) : null;
    try {
      const [status, payload] = await route.run({ user, id: route.re.exec(url.pathname)[1], body });
      send(status, payload);
    } catch (error) {
      if (error instanceof ScheduleError) fail(CODES[error.code] || ERROR_CODES.badRequest, error.message, { reason: error.code });
      if (error instanceof RunError) fail(error.code, error.message, { reason: error.code });
      throw error;
    }
    return true;
  };
}
