// The routes of the extension (links.js).
//   POST /v1/computer/connect  { device, name?, session? }   with a sign-in made just now (src/app/auth/panel-login-page.js): this computer may be worked -> { ok }. `session`: the one of the website on this computer
//   POST /v1/computer/ticket   { device, name? }   signed in (the page in the panel of the extension) -> { ticket, expiresAt }, or { connect: true } when the person has to sign in to the extension first
//   GET  /v1/computer/list                          signed in -> { computers: [{ device, name, lastUsedAt }] } (store.js)
//   POST /v1/computer/disconnect { device }         signed in, from any device: what it does ends at once, and it needs a sign-in again -> { ok }
//   GET  /v1/computer/actions                       with the ticket: a stream of { id, action }, as server-sent events
//   POST /v1/computer/answer   { id, result }       with the ticket -> { ok, taken }
//   POST /v1/computer/end                           with the ticket: the person ended the work -> { ok }
// The last three come from the background page of the extension, which has the ticket and nothing else of the account.
import { bearerToken, signInOf } from '../auth.js';
import { ERROR_CODES } from '../protocol.js';

export const DEVICE = /^[0-9a-f-]{36}$/i;
// A picture of a page and its words, or a file the person wanted out of a page (reply-browser.js, `MAX_FILE`).
const MAX_ANSWER_BYTES = 15 * 1024 * 1024;
const BEAT_MS = 15_000;
// How long ago a sign-in may be for a computer to be connected with it.
const FRESH_MS = 10 * 60_000;
const ticketOf = (request) => /^Computer ([\w-]{20,100})$/.exec(String(request.headers.authorization || ''))?.[1] || '';

export function createComputerRoutes({ browser, limiter = null, beatMs = BEAT_MS, now = Date.now }) {
  const links = browser?.computers;
  const store = browser?.computerStore;
  return async function handle(request, { url, authenticate, readJson, send, fail, stream }) {
    if (!links || !url.pathname.startsWith('/v1/computer/')) return false;
    const route = `${request.method} ${url.pathname.slice('/v1/computer/'.length)}`;
    if (['POST connect', 'POST ticket', 'GET list', 'POST disconnect'].includes(route)) {
      const user = await authenticate(request);
      if (limiter && !limiter.take(user.id)) fail(ERROR_CODES.rateLimited, 'Too many requests.');
      if (route === 'GET list') { send(200, { computers: await store.list(user.id) }); return true; }
      const asked = await readJson(request, 1024);
      const device = String(asked.device).toLowerCase();
      if (!DEVICE.test(device)) fail(ERROR_CODES.badRequest, 'That is not a computer.');
      if (route === 'POST disconnect') {
        await store.disconnect(user.id, device);
        links.drop(user.id, device);
        send(200, { ok: true });
        return true;
      }
      const signIn = signInOf(bearerToken(request.headers.authorization));
      if (route === 'POST connect') {
        if (!(now() - signIn.at < FRESH_MS)) fail(ERROR_CODES.unauthorized, 'Sign in again.');
        await store.connect(user.id, device, { name: asked.name, session: DEVICE.test(asked.session) ? asked.session.toLowerCase() : signIn.session });
        send(200, { ok: true });
        return true;
      }
      const may = await store.admit(user.id, device, { name: asked.name, session: signIn.session });
      send(200, may ? links.admit(user.id, device) : { connect: true });
      return true;
    }
    const ticket = ticketOf(request);
    if (!['GET actions', 'POST answer', 'POST end'].includes(route)) return false;
    if (!links.knows(ticket)) fail(ERROR_CODES.unauthorized, 'The ticket is over.');
    if (route === 'POST answer') {
      const { id, result } = await readJson(request, MAX_ANSWER_BYTES);
      send(200, { ok: true, taken: links.answer(ticket, String(id || ''), result) });
      return true;
    }
    if (route === 'POST end') {
      links.endedByUser(ticket);
      send(200, { ok: true });
      return true;
    }
    const { write, end, onEnd } = stream();
    const leave = links.join(ticket, { send: (message) => write(`data: ${JSON.stringify(message)}\n\n`), close: end });
    write('data: {"hello":true}\n\n');
    const beat = setInterval(() => write('data: {"beat":true}\n\n'), beatMs);
    onEnd(() => { clearInterval(beat); leave?.(); });
    return true;
  };
}
