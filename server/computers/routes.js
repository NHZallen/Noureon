// The routes of the extension (links.js).
//   POST /v1/computer/ticket   { device }          signed in (the page in the panel of the extension) -> { ticket, expiresAt }
//   GET  /v1/computer/actions                       with the ticket: a stream of { id, action }, as server-sent events
//   POST /v1/computer/answer   { id, result }       with the ticket -> { ok, taken }
//   POST /v1/computer/end                           with the ticket: the person ended the work -> { ok }
// The last three come from the background page of the extension, which has the ticket and nothing else of the account.
import { ERROR_CODES } from '../protocol.js';

export const DEVICE = /^[0-9a-f-]{36}$/i;
// A picture of a page and its words.
const MAX_ANSWER_BYTES = 8 * 1024 * 1024;
const BEAT_MS = 15_000;
const ticketOf = (request) => /^Computer ([\w-]{20,100})$/.exec(String(request.headers.authorization || ''))?.[1] || '';

export function createComputerRoutes({ browser, limiter = null, beatMs = BEAT_MS }) {
  const links = browser?.computers;
  return async function handle(request, { url, authenticate, readJson, send, fail, stream }) {
    if (!links || !url.pathname.startsWith('/v1/computer/')) return false;
    const route = `${request.method} ${url.pathname.slice('/v1/computer/'.length)}`;
    if (route === 'POST ticket') {
      const user = await authenticate(request);
      if (limiter && !limiter.take(user.id)) fail(ERROR_CODES.rateLimited, 'Too many requests.');
      if (!(await browser.mayUse(user.id))) fail(ERROR_CODES.notFound, 'There is no such address.');
      const { device } = await readJson(request, 1024);
      if (!DEVICE.test(String(device))) fail(ERROR_CODES.badRequest, 'That is not a computer.');
      send(200, links.admit(user.id, String(device).toLowerCase()));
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
