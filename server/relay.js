// The relay to the two services that do not answer a browser's cross-site request (OpenCode Go and NVIDIA): a page that makes a reply itself sends the request here, and the server sends it on and passes
// the answer back as it comes (docs/superpowers/specs/2026-12-23-bug-fix-and-relay-plan.md, §3). It took the place of the web host's own functions, whose limit on a request (4.5 MB) refused most pictures
// and every video; those stay as the way out when this server cannot be reached.
//
// A signed-in account is not asked for: accounts kept only on a device use it too. What keeps it from being a proxy for anyone: two fixed services and nothing else, only pages of our own site, a count per
// address (how many a minute, how many at once), a limit on the size and on the time. The key and the words are only passed on: nothing is stored, and the log has the service and the status alone.

import { createRateLimiter } from './rate-limit.js';
import { createUpstreamFetch } from './upstream-fetch.js';
import { RELAY_HEADER } from '../src/shared/run-record/relay.js';

export const RELAY_LIMITS = Object.freeze({
  perMinute: 120,
  // Requests one address may have open at once (a council of five, two chats and the small background requests), and all of them together (each may hold a video of 25 MB while it is sent on).
  openPerAddress: 16,
  open: 80,
  maxBytes: 25 * 1024 * 1024,
  // One answer in all, and the longest silence in it (a model may think for minutes before its first word).
  totalMs: 30 * 60 * 1000,
  silentMs: 10 * 60 * 1000
});
const SERVICES = Object.freeze({ '/v1/relay/nvidia': '/api/nvidia-chat', '/v1/relay/opencode': '/api/opencode-chat' });

/** Returns `(request, response, { url, address, origin, corsHeaders, securityHeaders }) => Promise<number>`: 0 when the address is not one of the relay's, else the status it answered with. */
export function createRelay({ fetchImpl = fetch, allowedOrigins = [], limits = RELAY_LIMITS, now = Date.now } = {}) {
  const upstream = createUpstreamFetch({ fetchImpl });
  const limiter = createRateLimiter({ limit: limits.perMinute, windowMs: 60_000, now });
  const open = new Map();
  let total = 0;

  return async function relay(request, response, { url, address, origin, corsHeaders, securityHeaders }) {
    const service = Object.hasOwn(SERVICES, url.pathname) ? SERVICES[url.pathname] : '';
    if (!service || request.method !== 'POST') return 0;
    const refuse = (status, message) => {
      if (response.headersSent || response.destroyed) return status;
      const text = JSON.stringify({ error: { code: 'relay_refused', message } });
      // The rest of a request that is refused is not read.
      response.writeHead(status, { ...securityHeaders, ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text), ...(request.complete ? {} : { Connection: 'close' }) });
      response.end(text);
      return status;
    };
    if (!allowedOrigins.includes(origin)) return refuse(403, 'Not from this site.');
    if (!request.headers.authorization) return refuse(401, 'Missing key.');
    if (Number(request.headers['content-length'] || 0) > limits.maxBytes) return refuse(413, 'The request is too large.');
    if (!limiter.take(address)) return refuse(429, 'Too many requests; wait a minute.');
    if (total >= limits.open || (open.get(address) || 0) >= limits.openPerAddress) return refuse(429, 'Too many requests at once.');

    total += 1;
    open.set(address, (open.get(address) || 0) + 1);
    const controller = new AbortController();
    // The page closing the connection stops what is asked of the service too.
    const gone = () => { if (!response.writableFinished) controller.abort(); };
    response.on('close', gone);
    response.on('error', gone);
    const limit = setTimeout(() => controller.abort(), limits.totalMs);
    let silence = null;
    const heard = () => {
      clearTimeout(silence);
      silence = setTimeout(() => controller.abort(), limits.silentMs);
    };
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > limits.maxBytes) return refuse(413, 'The request is too large.');
        chunks.push(chunk);
      }
      heard();
      const session = request.headers['x-opencode-session'];
      const answer = await upstream(`${service}${url.search}`, {
        method: 'POST',
        headers: { Authorization: String(request.headers.authorization), ...(session ? { 'x-opencode-session': String(session) } : {}) },
        body: Buffer.concat(chunks).toString('utf8'),
        signal: controller.signal
      });
      chunks.length = 0;
      response.writeHead(answer.status, {
        ...securityHeaders,
        ...corsHeaders,
        'Cache-Control': 'no-store, no-transform',
        'Content-Type': answer.headers.get('content-type') || 'text/event-stream; charset=utf-8',
        'X-Accel-Buffering': 'no',
        // Tells the page that this is the service's own answer and not a refusal of ours (it asks the other way then).
        [RELAY_HEADER]: '1',
        'Access-Control-Expose-Headers': RELAY_HEADER
      });
      response.flushHeaders();
      for await (const chunk of answer.body || []) {
        heard();
        if (response.destroyed) break;
        // A page that reads slowly slows the service down, instead of the answer piling up here.
        if (!response.write(chunk)) await new Promise((resolve) => { response.once('drain', resolve); response.once('close', resolve); });
      }
      response.end();
      return answer.status;
    } catch {
      // Broken off in the middle: the connection is cut, so the page sees an answer that did not end and not one that did.
      if (response.headersSent) {
        response.destroy();
        return 502;
      }
      return refuse(502, 'The service could not be reached.');
    } finally {
      clearTimeout(limit);
      clearTimeout(silence);
      total -= 1;
      const left = (open.get(address) || 1) - 1;
      if (left > 0) open.set(address, left);
      else open.delete(address);
    }
  };
}
