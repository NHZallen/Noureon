// The server's request handling, kept apart from listening on a port so it can be tested with plain requests.

import { bearerToken, createTokenVerifier } from './auth.js';
import { createLogger } from './log.js';
import { ERROR_CODES, LIMITS, PROTOCOL_VERSION } from './protocol.js';
import { createRateLimiter } from './rate-limit.js';
import { createPictureLinkKeys } from './picture-link-keys.js';
import { createPictures } from './pictures.js';
import { createRelay } from './relay.js';
import { createMetrics, routeLabel } from './metrics.js';
import { BODIES } from './route-bodies.js';
import { parse } from '../src/app/runtime/utils/schema.js';
import { timingSafeEqual } from 'node:crypto';
import { validateRunSpec } from './run-spec.js';
import { CREDENTIAL_NAME, CredentialError } from './cli-credentials.js';
import { ConnectorError } from './mcp/connections.js';
import { TOOL_STATES } from '../src/data/connector-catalog.js';
import { ShareError } from './shares.js';
import { ProjectReadError } from './project-reader.js';
import { InviteError } from './project-invites.js';
import { SecurityNoticeError } from './security-notices.js';
import { deviceName } from '../src/app/runtime/security/device-name.js';
import { createBrowserLiveRoutes } from './browser-live-routes.js';
import { createBrowserLoginRoutes } from './browser-login-routes.js';
import { createBrowserAccountRoutes } from './browser-account-routes.js';
import { openStream } from './computers/stream.js';
import { createComputerRoutes } from './computers/routes.js';
import { createScheduleRoutes } from './schedules/routes.js';
import { createSpaceRoutes } from './spaces/routes.js';

const STATUS_FOR = {
  [ERROR_CODES.unauthorized]: 401,
  [ERROR_CODES.tooManyRuns]: 429,
  [ERROR_CODES.conversationNotFound]: 404,
  [ERROR_CODES.runExists]: 409,
  [ERROR_CODES.runsUnavailable]: 503,
  [ERROR_CODES.unsupportedMode]: 422,
  [ERROR_CODES.badRequest]: 400,
  [ERROR_CODES.invalidRunSpec]: 422,
  [ERROR_CODES.rateLimited]: 429,
  [ERROR_CODES.requestTooLarge]: 413,
  [ERROR_CODES.protocolUnsupported]: 426,
  [ERROR_CODES.notFound]: 404,
  [ERROR_CODES.wrongPhase]: 409,
  [ERROR_CODES.internal]: 500
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'"
};

class RequestError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

/** The body as the schema reads it, or a bad request with `message`. */
function take(schema, body, message) {
  const result = parse(schema, body);
  if (!result.ok) throw new RequestError(ERROR_CODES.badRequest, message);
  return result.value;
}

// `optional`: a request with no body at all is an empty object (a stop or a start that has nothing to add).
async function readJson(request, maxBytes, { optional = false } = {}) {
  if (optional && !Number(request.headers['content-length'] || 0) && !request.headers['transfer-encoding']) return {};
  if (!/^application\/json\b/i.test(String(request.headers['content-type'] || ''))) throw new RequestError(ERROR_CODES.badRequest, 'The body must be application/json.');
  const declared = Number(request.headers['content-length'] || 0);
  if (declared > maxBytes) throw new RequestError(ERROR_CODES.requestTooLarge, 'The request is too large.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw new RequestError(ERROR_CODES.requestTooLarge, 'The request is too large.');
    chunks.push(chunk);
  }
  if (optional && size === 0) return {};
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(ERROR_CODES.badRequest, 'The body is not valid JSON.');
  }
  // Every route reads fields of an object: `null`, a number or a list is a bad request here, not a crash further down.
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new RequestError(ERROR_CODES.badRequest, 'The body must be a JSON object.');
  return body;
}

/**
 * Who sent a request, for the mail about a change of the account: the kind of device and browser (from the User-Agent), the address, and the city and country when the host's
 * proxy gives them (Cloudflare's `CF-IPCity` and `CF-IPCountry`; with no proxy that says so, the mail has the address alone).
 */
export function requestOrigin(request) {
  const header = (name) => String(request.headers?.[name] || '');
  const country = /^[A-Za-z]{2}$/.test(header('cf-ipcountry')) && !['XX', 'T1'].includes(header('cf-ipcountry').toUpperCase()) ? header('cf-ipcountry').toUpperCase() : '';
  let city = '';
  try { city = decodeURIComponent(header('cf-ipcity')); } catch { city = header('cf-ipcity'); }
  return { device: deviceName(header('user-agent')), ip: clientAddress(request), location: [city, country].filter(Boolean).join(', ') };
}

/**
 * Where a request comes from, for counting what one place may do: the last address of X-Forwarded-For, which is the one the host's own
 * proxy wrote (the ones before it are whatever the sender put there), else the connection's own address.
 */
export function clientAddress(request) {
  const forwarded = String(request.headers?.['x-forwarded-for'] || '').split(',').map((part) => part.trim()).filter(Boolean);
  return forwarded.at(-1) || request.socket?.remoteAddress || 'unknown';
}

/** Returns the function that answers one request: `(request, response) => Promise<void>`. */
export function createApp({ config, fetchImpl = fetch, log = createLogger(), metrics = createMetrics(), instance = '', now = Date.now, runs = null, credentials = null, files = null, connectors = null, memoryRebuild = null, shares = null, projectReader = null, projectInvites = null, securityNotices = null, browser = null, schedules = null, spaceParts = {}, sessionKeys = null, pictureKeys = createPictureLinkKeys({ secrets: (config.encryptionKeys || []).map((one) => one.key) }), keyReseal = null } = {}) {
  const verify = createTokenVerifier({ supabaseUrl: config.supabaseUrl, anonKey: config.supabaseAnonKey, fetchImpl, now, sessionKeys });
  const startLimiter = createRateLimiter({ limit: LIMITS.createPerMinute, windowMs: 60_000, now });
  const credentialLimiter = createRateLimiter({ limit: 30, windowMs: 60_000, now });
  const connectorLimiter = createRateLimiter({ limit: 30, windowMs: 60_000, now });
  const callbackLimiter = createRateLimiter({ limit: 30, windowMs: 60_000, now });
  const memoryLimiter = createRateLimiter({ limit: 10, windowMs: 60_000, now });
  const shareLimiter = createRateLimiter({ limit: 20, windowMs: 60_000, now });
  const projectLimiter = createRateLimiter({ limit: 120, windowMs: 60_000, now });
  const startedAt = now();
  const browserLive = createBrowserLiveRoutes({ browser, log, limiter: createRateLimiter({ limit: 120, windowMs: 60_000, now }) });
  const browserAccount = createBrowserAccountRoutes({ browser, limiter: createRateLimiter({ limit: 30, windowMs: 60_000, now }) });
  const computerRoutes = createComputerRoutes({ browser, limiter: createRateLimiter({ limit: 30, windowMs: 60_000, now }) , now });
  const spaceRoutes = createSpaceRoutes({ ...spaceParts, making: (userId) => runs?.spacesBeingMade?.(userId) || [], limiter: createRateLimiter({ limit: 120, windowMs: 60_000, now }), calls: createRateLimiter({ limit: 900, windowMs: 60_000, now }), visitors: createRateLimiter({ limit: 120, windowMs: 60_000, now }), addressOf: clientAddress });
  const scheduleRoutes = createScheduleRoutes({ schedules, limiter: createRateLimiter({ limit: 120, windowMs: 60_000, now }), visitors: createRateLimiter({ limit: 60, windowMs: 60_000, now }), addressOf: clientAddress });
  const browserLogins = createBrowserLoginRoutes({ browser, limiter: createRateLimiter({ limit: 30, windowMs: 60_000, now }) });

  const relay = createRelay({ fetchImpl, allowedOrigins: config.allowedOrigins, now });
  const pictures = createPictures({ keys: pictureKeys.keys, allowedOrigins: config.allowedOrigins, now });

  const corsHeaders = (origin) => (origin && config.allowedOrigins.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-opencode-session', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Expose-Headers': 'X-File-Type', 'Access-Control-Max-Age': '600' }
    : { Vary: 'Origin' });

  const send = (response, status, body, origin) => {
    const text = JSON.stringify(body);
    response.writeHead(status, { ...SECURITY_HEADERS, ...corsHeaders(origin), 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(text) });
    response.end(text);
  };
  const fail = (response, code, message, origin, extra = {}) => send(response, STATUS_FOR[code] || 400, { error: { code, message, ...extra } }, origin);

  const signedIn = async (check) => {
    let user;
    try {
      user = await check;
    } catch {
      throw new RequestError(ERROR_CODES.internal, 'Sign-in could not be checked right now.');
    }
    if (!user) throw new RequestError(ERROR_CODES.unauthorized, 'Sign in again.');
    return user;
  };
  const authenticate = (request) => signedIn(verify(bearerToken(request.headers.authorization)));
  // Only for the start and the stop of a reply (server/auth.js `quick`): everything else waits for the word of the sign-in service.
  const authenticateQuick = async (request) => {
    const asking = verify.quick(bearerToken(request.headers.authorization));
    return { user: await signedIn(asking.then((found) => found.user)), confirmed: (await asking).confirmed };
  };

  return async function handle(request, response) {
    const origin = String(request.headers.origin || '');
    const began = now();
    // A request line the URL parser cannot read (`GET // HTTP/1.1`) is answered, never thrown: a throw out of here is a rejection nobody catches, which stops the whole server.
    let url;
    try {
      url = new URL(request.url || '/', 'http://local');
    } catch {
      send(response, 400, { error: { code: ERROR_CODES.badRequest, message: 'The address is not valid.' } }, origin);
      metrics.recordRequest({ route: `${request.method} (invalid address)`, status: 400, ms: now() - began });
      log('request', { route: `${request.method} (invalid address)`, status: 400, ms: now() - began });
      return;
    }
    const route = `${request.method} ${url.pathname}`;
    let status = 0;
    try {
      if (request.method === 'OPTIONS') {
        response.writeHead(204, { ...SECURITY_HEADERS, ...corsHeaders(origin) });
        response.end();
        status = 204;
        return;
      }
      const passing = { url, address: clientAddress(request), origin, corsHeaders: corsHeaders(origin), securityHeaders: SECURITY_HEADERS };
      status = await relay(request, response, passing) || await pictures(request, response, passing);
      if (status) return;
      const browserContext = { url, authenticate, readJson, send: (code, body) => { status = code; send(response, code, body, origin); }, raw: (code, headers, bytes) => { status = code; response.writeHead(code, { ...SECURITY_HEADERS, ...corsHeaders(origin), ...headers }); response.end(bytes); }, fail: (code, message, extra) => { throw new RequestError(code, message, extra); }, stream: () => { status = 200; return openStream(request, response, { ...SECURITY_HEADERS, ...corsHeaders(origin) }); } };
      if (await browserLive(request, browserContext) || await computerRoutes(request, browserContext) || await browserLogins(request, browserContext) || await browserAccount(request, browserContext) || await scheduleRoutes(request, browserContext) || await spaceRoutes(request, browserContext)) return;
      if (route === 'GET /metricsz' && config.metricsToken) {
        const given = Buffer.from(String(request.headers.authorization || '').replace(/^Bearer\s+/i, ''));
        const expected = Buffer.from(config.metricsToken);
        if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new RequestError(ERROR_CODES.unauthorized, 'Not allowed.');
        response.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
        response.end(metrics.render());
        status = 200;
        return;
      }
      if (route === 'GET /healthz') {
        send(response, 200, { ok: true, protocol: PROTOCOL_VERSION, build: config.build, ...(instance ? { instance } : {}), runs: Boolean(runs), sandbox: runs?.sandboxState?.() || 'off', ...(runs?.sandboxCheckMs?.() != null ? { sandboxMs: runs.sandboxCheckMs() } : {}), ...(keyReseal?.state() ? { keys: keyReseal.state() } : {}), uptimeSeconds: Math.round((now() - startedAt) / 1000) }, origin);
        status = 200;
        return;
      }
      if (route === 'GET /.well-known/oauth-client.json') {
        // The client description document for a test site: the web host of a test site is behind a login, so the services that read this document (CIMD) read it from the server instead. On the real site the document is the static file of the web host.
        const appUrl = config.appUrl || 'https://noureon.com';
        send(response, 200, {
          client_id: config.connectorClientId,
          client_name: appUrl === 'https://noureon.com' ? 'Noureon' : 'Noureon (test)',
          client_uri: config.siteUrl,
          logo_uri: `${config.siteUrl}/logo-small.png`,
          tos_uri: `${config.siteUrl}/terms`,
          policy_uri: `${config.siteUrl}/privacy`,
          redirect_uris: [config.connectorRedirectUri],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none'
        }, origin);
        status = 200;
        return;
      }
      if (route === 'GET /v1/whoami') {
        const user = await authenticate(request);
        send(response, 200, { userId: user.id, protocol: PROTOCOL_VERSION }, origin);
        status = 200;
        return;
      }
      if (route === 'POST /v1/runs/validate') {
        // Checks a request's shape without starting anything: for the browser to test what it packs.
        const user = await authenticate(request);
        if (!startLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests; wait a minute.');
        const result = validateRunSpec(await readJson(request, LIMITS.maxRequestBytes));
        if (result.unsupportedProtocol) throw new RequestError(ERROR_CODES.protocolUnsupported, 'This server speaks another protocol version.', { protocol: PROTOCOL_VERSION });
        if (!result.ok) throw new RequestError(ERROR_CODES.invalidRunSpec, 'The request is not in the right shape.', { details: result.errors });
        send(response, 200, { ok: true }, origin);
        status = 200;
        return;
      }
      const runPath = /^\/v1\/runs\/([0-9a-f-]{36})(\/stop|\/stream|\/start|\/hold|\/release|\/plan|\/steer|\/pause|\/resume|\/net|\/credential|\/connector|\/image|\/browser|\/space|\/naming|\/member)?$/i.exec(url.pathname);
      if (route === 'POST /v1/runs' || route === 'POST /v1/research') {
        const deep = route === 'POST /v1/research';
        const { user, confirmed } = await authenticateQuick(request);
        let signedOut = false;
        void confirmed.then((stands) => { signedOut = !stands; });
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        if (!startLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests; wait a minute.');
        const result = validateRunSpec(await readJson(request, LIMITS.maxRequestBytes));
        if (result.unsupportedProtocol) throw new RequestError(ERROR_CODES.protocolUnsupported, 'This server speaks another protocol version.', { protocol: PROTOCOL_VERSION });
        if (!result.ok) throw new RequestError(ERROR_CODES.invalidRunSpec, 'The request is not in the right shape.', { details: result.errors });
        // A deep research comes only to its own address, and that address takes nothing else.
        if (deep !== (result.spec.kind === 'research')) throw new RequestError(ERROR_CODES.invalidRunSpec, deep ? 'This address is for a deep research.' : 'A deep research is started at /v1/research.');
        // Python needs the sandbox host, and it has to answer now (when it does not, the browser makes the reply with its own Python); the provider's own web search does not go with tools (the briefing is how it is done instead).
        if (result.spec.tools.advanced && (result.spec.tools.webSearch === 'grounding' || !(await runs.advancedAvailable?.()))) throw new RequestError(ERROR_CODES.unsupportedMode, 'Advanced mode is not run on the server.');
        // An image needs the store that keeps the pictures; without it the browser makes the image itself.
        if (result.spec.kind === 'image' && !runs.imageAvailable?.()) throw new RequestError(ERROR_CODES.unsupportedMode, 'Images are not made on the server.');
        // A visual check asked for again needs the server to draw slides; without it the browser makes the check itself.
        if (result.spec.kind === 'vision' && !(await runs.visionAvailable?.())) throw new RequestError(ERROR_CODES.unsupportedMode, 'Visual checks are not made on the server.');
        if (signedOut) throw new RequestError(ERROR_CODES.unauthorized, 'Sign in again.');
        try {
          const runId = await runs.start({ userId: user.id, spec: result.spec });
          void confirmed.then((stands) => (stands ? null : runs.stop({ userId: user.id, runId }))).catch(() => {});
          // Whether the check of a presentation it writes is made here too (otherwise the page makes it, as it always did).
          // (A council's: its synthesizer's, made as a reply.)
          const vision = result.spec.kind !== 'vision' && Boolean(result.spec.tools.visionCheck || result.spec.tools.synthesis?.visionCheck) && Boolean(await runs.visionAvailable?.());
          send(response, 202, { runId, vision }, origin);
          status = 202;
        } catch (error) {
          if (error?.name === 'RunError') throw new RequestError(error.code, error.message);
          throw error;
        }
        return;
      }
      if (runPath && request.method === 'GET' && runPath[2] === '/stream') {
        // The reply as it is written, pushed as it comes (server-sent events): any page may join at any moment and sees what is there now.
        const user = await authenticate(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        if (!runs.isLive({ userId: user.id, runId: runPath[1] })) throw new RequestError(ERROR_CODES.notFound, 'This reply is not being made here.');
        response.writeHead(200, { ...SECURITY_HEADERS, ...corsHeaders(origin), 'Cache-Control': 'no-store, no-transform', 'Content-Type': 'text/event-stream; charset=utf-8', 'X-Accel-Buffering': 'no' });
        status = 200;
        let unwatch = null;
        let over = false;
        // Nothing is written after the end: a write to an answer that is over is an error nobody catches, and that stops the whole server.
        const write = (text) => { if (!over && !response.destroyed && !response.writableEnded) response.write(text); };
        const beat = setInterval(() => write(': keep-alive\n\n'), 15_000);
        const end = () => {
          over = true;
          clearInterval(beat);
          unwatch?.();
          if (!response.writableEnded) response.end();
        };
        request.on('close', end);
        response.on('error', end);
        unwatch = runs.watch({
          userId: user.id,
          runId: runPath[1],
          send: (event) => {
            write(`data: ${JSON.stringify(event)}\n\n`);
            // A page that cannot keep up is let go (it reads the rest from the message).
            if (response.writableLength > 2 * 1024 * 1024) end();
          },
          close: end
        });
        if (!unwatch) {
          write(`data: ${JSON.stringify({ done: 'gone' })}\n\n`);
          end();
        } else if (over) unwatch(); // The first thing it was sent (all that is written so far) already ended it.
        return;
      }
      if (runPath && request.method === 'POST' && runPath[2] === '/stop') {
        // (Not waited for either: it only ends a reply of the person's own.)
        const { user } = await authenticateQuick(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        // A deep research may be asked to write its report from what it has found: { mode: 'report' } (otherwise it is ended).
        const body = await readJson(request, 4096, { optional: true });
        const mode = body?.mode === 'report' ? 'report' : null;
        const shown = Number.isInteger(body?.shown) && body.shown >= 0 ? body.shown : null;
        const found = await runs.stop({ userId: user.id, runId: runPath[1], mode, shown });
        if (!found) throw new RequestError(ERROR_CODES.notFound, 'No such reply is running.');
        send(response, 200, { ok: true }, origin);
        status = 200;
        return;
      }
      if (runPath && request.method === 'POST' && runPath[2] === '/net') {
        // The person's answer to a question a tool's command put about a site: { askId, decision: 'once' | 'always' | 'deny' }.
        const user = await authenticate(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        const body = take(BODIES.permissionAnswer, await readJson(request, 4096), 'That is not an answer.');
        const result = await runs.answerNet({ userId: user.id, runId: runPath[1], askId: body.askId, decision: body.decision });
        if (!result.ok) throw new RequestError(ERROR_CODES.notFound, 'No such reply is running here.');
        send(response, 200, { ok: true, answered: result.answered }, origin);
        status = 200;
        return;
      }
      if (runPath && request.method === 'POST' && runPath[2] === '/member') {
        // A person lets one model of their council leave it: { modelId }.
        const user = await authenticate(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        const body = take(BODIES.councilMember, await readJson(request, 4096), 'That is not a model.');
        const result = await runs.exitCouncilMember({ userId: user.id, runId: runPath[1], modelId: body.modelId });
        if (!result.ok) throw new RequestError(ERROR_CODES.notFound, 'No such council is running here.');
        send(response, 200, { ok: true, exited: result.exited }, origin);
        status = 200;
        return;
      }
      if (runPath && request.method === 'POST' && runPath[2] === '/credential') {
        // The person's answer to the window that asked for a login a tool needs: { askId, decision: 'saved' | 'cancel' } (the values are saved
        // through /v1/credentials, never sent here).
        const user = await authenticate(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        const body = take(BODIES.credentialAnswer, await readJson(request, 4096), 'That is not an answer.');
        const result = await runs.answerCredential({ userId: user.id, runId: runPath[1], askId: body.askId, decision: body.decision });
        if (!result.ok) throw new RequestError(ERROR_CODES.notFound, 'No such reply is running here.');
        send(response, 200, { ok: true, answered: result.answered }, origin);
        status = 200;
        return;
      }
      if (runPath && request.method === 'POST' && runPath[2] === '/connector') {
        // The person's answer to the card that asks whether a tool of a connector may run: { askId, decision: 'once' | 'always' | 'deny' }.
        const user = await authenticate(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        const body = take(BODIES.permissionAnswer, await readJson(request, 4096), 'That is not an answer.');
        const result = await runs.answerConnector({ userId: user.id, runId: runPath[1], askId: body.askId, decision: body.decision });
        if (!result.ok) throw new RequestError(ERROR_CODES.notFound, 'No such reply is running here.');
        send(response, 200, { ok: true, answered: result.answered }, origin);
        status = 200;
        return;
      }
      if (runPath && request.method === 'POST' && runPath[2] === '/space') {
        // The page ran a space the reply has just made and says how it went: { checkId, report: { errors, picture } }.
        const user = await authenticate(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        const body = await readJson(request, 1024 * 1024);
        if (!/^[0-9a-f-]{36}$/.test(String(body?.checkId || ''))) throw new RequestError(ERROR_CODES.badRequest, 'That is not an answer.');
        const result = await runs.answerSpace({ userId: user.id, runId: runPath[1], checkId: body.checkId, report: body.report });
        if (!result.ok) throw new RequestError(ERROR_CODES.notFound, 'No such reply is running here.');
        send(response, 200, { ok: true, answered: result.answered }, origin);
        status = 200;
        return;
      }
      if (runPath && request.method === 'POST' && runPath[2] === '/browser') {
        // The person's answer to what the browser agent asks: { askId, answer } (a confirmation, how to log in, a code; the answer may hold a password, which is never logged).
        const user = await authenticate(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        const body = await readJson(request, 8192);
        // The cross of the browser card: { end: true } ends the browser of the reply, not the reply.
        if (body?.end === true) {
          const ending = await runs.endBrowser({ userId: user.id, runId: runPath[1] });
          if (!ending.ok) throw new RequestError(ERROR_CODES.notFound, 'No such reply is running here.');
          send(response, 200, { ok: true, ended: ending.ended }, origin);
          status = 200;
          return;
        }
        if (!/^[A-Za-z0-9-]{8,64}$/.test(String(body?.askId || '')) || !body?.answer || typeof body.answer !== 'object') throw new RequestError(ERROR_CODES.badRequest, 'That is not an answer.');
        const result = await runs.answerBrowser({ userId: user.id, runId: runPath[1], askId: body.askId, answer: body.answer });
        if (!result.ok) throw new RequestError(ERROR_CODES.notFound, 'No such reply is running here.');
        send(response, 200, { ok: true, answered: result.answered }, origin);
        status = 200;
        return;
      }
      if (runPath && request.method === 'POST' && runPath[2] === '/image') {
        // The person's answer to a question a text model's picture tool asks: { askId, answer } ('once', 'always' or 'deny' to whether it may draw).
        const user = await authenticate(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        const body = take(BODIES.imageAnswer, await readJson(request, 4096), 'That is not an answer.');
        const result = await runs.answerImage({ userId: user.id, runId: runPath[1], askId: body.askId, answer: body.answer });
        if (!result.ok) throw new RequestError(ERROR_CODES.notFound, 'No such reply is running here.');
        send(response, 200, { ok: true, answered: result.answered }, origin);
        status = 200;
        return;
      }
      if (runPath && request.method === 'POST' && runPath[2] === '/naming') {
        // The page's request that the conversation of this reply be named, if it is still called `placeholder` in a little while: { prompt, placeholder } (server/conversation-naming.js).
        const user = await authenticate(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        const body = await readJson(request, 16_384);
        const result = await runs.name({ userId: user.id, runId: runPath[1], prompt: body?.prompt, placeholder: body?.placeholder });
        if (!result.ok) throw new RequestError(result.reason === 'not_running' ? ERROR_CODES.notFound : ERROR_CODES.badRequest, result.reason === 'not_running' ? 'No such reply is running here.' : 'That is not a request for a title.');
        send(response, 202, { ok: true }, origin);
        status = 202;
        return;
      }
      if (runPath && request.method === 'POST' && ['/start', '/hold', '/release', '/plan', '/steer', '/pause', '/resume'].includes(runPath[2])) {
        // What a person does to a deep research: start it now, hold the countdown (they are editing the plan), let it run again, change the
        // plan in their own words, pause it or let it go on.
        const user = await authenticate(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        // (A message added to a reply may be long, and may name files: `message`, server/steer-message.js.)
        const body = await readJson(request, runPath[2] === '/steer' ? 2 * 1024 * 1024 : 16 * 1024, { optional: true });
        const result = await runs.control({ userId: user.id, runId: runPath[1], action: runPath[2].slice(1), payload: { instruction: typeof body?.instruction === 'string' ? body.instruction : (typeof body?.text === 'string' ? body.text : ''), id: typeof body?.id === 'string' ? body.id.slice(0, 64) : '', ...(runPath[2] === '/steer' && body?.message ? { message: body.message } : {}) } });
        if (!result.ok) {
          if (result.reason === 'wrong_phase') throw new RequestError(ERROR_CODES.wrongPhase, 'The research is not at a stage where that can be done.');
          if (result.reason === 'unsupported') throw new RequestError(ERROR_CODES.wrongPhase, 'This reply cannot take a message while it is made.');
          const refused = { empty: 'Say what to add.', too_many: 'That is enough messages for one reply, or the message is too long.', bad_message: 'That is not a message that can be added.', too_large: 'The files of the message are too large.', no_file: 'A file of the message could not be read.' }[result.reason];
          if (refused) throw new RequestError(ERROR_CODES.badRequest, refused);
          throw new RequestError(ERROR_CODES.notFound, 'No such reply is running here.');
        }
        send(response, 200, { ok: true }, origin);
        status = 200;
        return;
      }
      if (runPath && request.method === 'GET' && !runPath[2]) {
        const user = await authenticate(request);
        if (!runs) throw new RequestError(ERROR_CODES.runsUnavailable, 'Replies on the server are not set up yet.');
        const run = await runs.get({ userId: user.id, runId: runPath[1] });
        if (!run) throw new RequestError(ERROR_CODES.notFound, 'No such reply.');
        send(response, 200, { run }, origin);
        status = 200;
        return;
      }
      // The secure credentials of the person's CLI tools: all of them (a person may look at their own), one set, one removed.
      const credentialPath = /^\/v1\/credentials(?:\/([A-Za-z0-9_]{1,64}))?$/.exec(url.pathname);
      if (credentialPath) {
        const user = await authenticate(request);
        if (!credentials) throw new RequestError(ERROR_CODES.runsUnavailable, 'Secure credentials are not set up yet.');
        const name = credentialPath[1] || '';
        try {
          if (request.method === 'GET' && !name) {
            send(response, 200, { credentials: await credentials.list(user.id) }, origin);
          } else if (request.method === 'PUT' && name) {
            if (!credentialLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests; wait a minute.');
            const body = await readJson(request, 16 * 1024);
            await credentials.set(user.id, name, body?.value);
            send(response, 200, { ok: true, name }, origin);
          } else if (request.method === 'DELETE' && name) {
            if (!CREDENTIAL_NAME.test(name)) throw new RequestError(ERROR_CODES.badRequest, 'Not a credential name.');
            await credentials.remove(user.id, name);
            send(response, 200, { ok: true }, origin);
          } else throw new RequestError(ERROR_CODES.notFound, 'Not found.');
          status = 200;
        } catch (error) {
          if (error instanceof CredentialError) throw new RequestError(ERROR_CODES.badRequest, error.message, { reason: error.code });
          throw error;
        }
        return;
      }
      // Where the service sends the person back after they logged in to a connector (a page navigation, with no sign-in header: the state in the address is what
      // says who began it). The person is sent on to the app with the result, and nothing of the login is in what is sent.
      if (route === 'GET /mcp/callback') {
        if (!connectors) throw new RequestError(ERROR_CODES.runsUnavailable, 'Connectors are not set up yet.');
        const back = (params) => {
          const target = new URL('/connectors', config.appUrl || 'https://noureon.com');
          for (const [name, value] of Object.entries(params)) target.searchParams.set(name, value);
          response.writeHead(302, { ...SECURITY_HEADERS, Location: target.toString() });
          response.end();
          status = 302;
        };
        if (!callbackLimiter.take(`callback:${clientAddress(request)}`)) {
          back({ connector_error: 'busy' });
          return;
        }
        const pick = (name) => {
          const value = url.searchParams.get(name);
          return typeof value === 'string' ? value : undefined;
        };
        const outcome = await connectors.completeLogin({ state: pick('state'), code: pick('code'), error: pick('error'), errorDescription: pick('error_description'), iss: pick('iss') });
        back(outcome.ok ? { connector: outcome.connectorId, connected: '1' } : { ...(outcome.connectorId ? { connector: outcome.connectorId } : {}), connector_error: outcome.error, ...(outcome.detail ? { connector_detail: String(outcome.detail).slice(0, 200) } : {}) });
        return;
      }
      // The person's connectors: the state of each, and what they do about it.
      const connectorPath = /^\/v1\/connectors(?:\/([a-z][a-z0-9-]{1,31})(?:\/(connect|disconnect|permissions|refresh|waitlist))?)?$/.exec(url.pathname);
      if (connectorPath) {
        const user = await authenticate(request);
        if (!connectors) throw new RequestError(ERROR_CODES.runsUnavailable, 'Connectors are not set up yet.');
        const [, id, action] = connectorPath;
        try {
          if (request.method === 'GET' && !id) {
            send(response, 200, { connectors: await connectors.list(user.id, { email: user.email }) }, origin);
          } else if (request.method === 'POST' && id && action === 'connect') {
            if (!connectorLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests; wait a minute.');
            const body = await readJson(request, 2048, { optional: true });
            send(response, 200, await connectors.startLogin(user.id, id, body?.mode === 'readonly' ? 'readonly' : 'readwrite', { email: user.email }), origin);
          } else if (request.method === 'POST' && id && action === 'waitlist') {
            if (!connectorLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests; wait a minute.');
            const body = await readJson(request, 2048, { optional: true });
            send(response, 200, await connectors.requestAccess(user, id, { serviceEmail: typeof body?.email === 'string' ? body.email : '' }), origin);
          } else if (request.method === 'POST' && id && action === 'disconnect') {
            send(response, 200, { ok: true, ...(await connectors.disconnect(user.id, id)) }, origin);
          } else if (request.method === 'POST' && id && action === 'refresh') {
            if (!connectorLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests; wait a minute.');
            await connectors.refreshTools(user.id, id);
            send(response, 200, { ok: true, connectors: (await connectors.list(user.id, { email: user.email })).filter((entry) => entry.id === id) }, origin);
          } else if (request.method === 'PUT' && id && action === 'permissions') {
            const body = await readJson(request, 32 * 1024);
            const states = body?.tools;
            if (!states || typeof states !== 'object' || Array.isArray(states) || Object.keys(states).length > 400 || Object.values(states).some((state) => !TOOL_STATES.includes(state))) throw new RequestError(ERROR_CODES.badRequest, 'That is not a list of tools with states.');
            await connectors.setPermissions(user.id, id, states);
            send(response, 200, { ok: true }, origin);
          } else throw new RequestError(ERROR_CODES.notFound, 'Not found.');
          status = 200;
        } catch (error) {
          if (error instanceof ConnectorError) {
            const known = { unknown_connector: ERROR_CODES.notFound, not_connected: 409, bad_request: ERROR_CODES.badRequest };
            throw new RequestError(known[error.code] === 409 ? ERROR_CODES.wrongPhase : known[error.code] || ERROR_CODES.badRequest, error.message, { reason: error.code, ...(error.detail ? { detail: error.detail } : {}) });
          }
          throw error;
        }
        return;
      }
      // Building the memory from the past conversations here (server/memory-rebuild.js): the page sends the key of the model that reads, which the job keeps only until it ends.
      if (route === 'POST /v1/memory/rebuild' || route === 'POST /v1/memory/rebuild/stop') {
        const user = await authenticate(request);
        if (!memoryRebuild) throw new RequestError(ERROR_CODES.runsUnavailable, 'The memory is not set up on the server.');
        if (!memoryLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests.');
        if (route.endsWith('/stop')) {
          send(response, 200, { stopped: memoryRebuild.stop(user.id) }, origin);
          status = 200;
          return;
        }
        const body = await readJson(request, 4096);
        const started = await memoryRebuild.start({ userId: user.id, modelId: String(body?.modelId || ''), key: typeof body?.key === 'string' && body.key.length <= 600 ? body.key : '', language: String(body?.language || 'en').slice(0, 10) });
        if (!started.ok) throw new RequestError(started.code === 'already_running' || started.code === 'memory_off' ? ERROR_CODES.wrongPhase : ERROR_CODES.badRequest, 'The memory could not be rebuilt now.', { reason: started.code });
        send(response, 202, { started: true }, origin);
        status = 202;
        return;
      }
      // Sharing a conversation (server/shares.js): make a share of a conversation, or make the snapshot of one again. The page of the share reads it from the database, not from here.
      const shareRefresh = /^\/v1\/shares\/([0-9a-f-]{36})\/refresh$/i.exec(url.pathname);
      if (route === 'POST /v1/shares' || (request.method === 'POST' && shareRefresh)) {
        const user = await authenticate(request);
        if (!shares) throw new RequestError(ERROR_CODES.runsUnavailable, 'Sharing is not set up on the server.');
        if (!shareLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests.');
        try {
          if (shareRefresh) {
            send(response, 200, { share: await shares.refresh({ userId: user.id, shareId: shareRefresh[1].toLowerCase() }) }, origin);
            status = 200;
            return;
          }
          const body = await readJson(request, 2048);
          const conversationId = String(body?.conversationId || '').toLowerCase();
          if (!/^[0-9a-f-]{36}$/.test(conversationId)) throw new RequestError(ERROR_CODES.badRequest, 'The conversation is not named right.');
          send(response, 201, { share: await shares.create({ userId: user.id, conversationId, mode: String(body?.mode || ''), showName: body?.showName === true, ownerName: String(body?.ownerName || '').slice(0, 200) }) }, origin);
          status = 201;
          return;
        } catch (error) {
          if (!(error instanceof ShareError)) throw error;
          if (error.code === 'not_found') throw new RequestError(ERROR_CODES.conversationNotFound, error.message);
          if (error.code === 'bad_request') throw new RequestError(ERROR_CODES.badRequest, error.message);
          if (error.code === 'limit' || error.code === 'not_active' || error.code === 'removed') throw new RequestError(ERROR_CODES.wrongPhase, error.message, { reason: error.code, ...error.extra });
          if (error.code === 'too_large' || error.code === 'quota') throw new RequestError(ERROR_CODES.requestTooLarge, error.message, { reason: error.code, ...error.extra });
          throw new RequestError(ERROR_CODES.runsUnavailable, error.message, { reason: error.code });
        }
      }
      // A member reads a shared project (server/project-reader.js): the project and the conversations of everyone in it, a page at a time (`since` is the `next` of the page before).
      const projectRead = /^\/v1\/projects\/([0-9a-f-]{36})\/read$/i.exec(url.pathname);
      if (request.method === 'POST' && projectRead) {
        const user = await authenticate(request);
        if (!projectReader) throw new RequestError(ERROR_CODES.runsUnavailable, 'Shared projects are not set up on the server.');
        if (!projectLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests.');
        const body = await readJson(request, 1024);
        const since = body?.since ? String(body.since) : null;
        const conversationId = body?.conversationId ? String(body.conversationId).toLowerCase() : null;
        if (conversationId !== null && !/^[0-9a-f-]{36}$/.test(conversationId)) throw new RequestError(ERROR_CODES.badRequest, 'The conversation is not named right.');
        if (since !== null && Number.isNaN(Date.parse(since))) throw new RequestError(ERROR_CODES.badRequest, 'The time is not right.');
        const afterId = body?.afterId ? String(body.afterId).toLowerCase() : null;
        if (afterId !== null && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(afterId)) throw new RequestError(ERROR_CODES.badRequest, 'The place in the list is not right.');
        try {
          send(response, 200, await projectReader.read({ userId: user.id, projectId: projectRead[1].toLowerCase(), since, afterId, conversationId }), origin);
          status = 200;
          return;
        } catch (error) {
          if (!(error instanceof ProjectReadError)) throw error;
          if (error.code === 'not_found') throw new RequestError(ERROR_CODES.conversationNotFound, error.message);
          throw new RequestError(ERROR_CODES.runsUnavailable, error.message, { reason: error.code });
        }
      }
      // A file of a shared project for a member (server/project-reader.js `asset`): a picture or a file in a conversation of the project or in its sources, as base64.
      const projectAsset = /^\/v1\/projects\/([0-9a-f-]{36})\/asset$/i.exec(url.pathname);
      if (request.method === 'POST' && projectAsset) {
        const user = await authenticate(request);
        if (!projectReader) throw new RequestError(ERROR_CODES.runsUnavailable, 'Shared projects are not set up on the server.');
        if (!projectLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests.');
        const body = await readJson(request, 1024);
        const path = String(body?.path || '').toLowerCase();
        const hash = String(body?.hash || '').toLowerCase();
        if (!(/^[0-9a-f-]{36}\/[0-9a-f]{64}$/.test(path) || (!path && /^[0-9a-f]{64}$/.test(hash)))) throw new RequestError(ERROR_CODES.badRequest, 'The file is not named right.');
        try {
          send(response, 200, await projectReader.asset({ userId: user.id, projectId: projectAsset[1].toLowerCase(), path, hash }), origin);
          status = 200;
          return;
        } catch (error) {
          if (!(error instanceof ProjectReadError)) throw error;
          if (error.code === 'not_found') throw new RequestError(ERROR_CODES.conversationNotFound, error.message);
          if (error.code === 'too_large') throw new RequestError(ERROR_CODES.requestTooLarge, error.message, { reason: 'too_large' });
          throw new RequestError(ERROR_CODES.runsUnavailable, error.message, { reason: error.code });
        }
      }
      // An editor adds a file to a shared project (server/project-reader.js `upload`): kept in the owner's cloud folder, the owner's space pays. { mimeType, data (base64) } up to 30 MB of file.
      const projectUpload = /^\/v1\/projects\/([0-9a-f-]{36})\/upload$/i.exec(url.pathname);
      if (request.method === 'POST' && projectUpload) {
        const user = await authenticate(request);
        if (!projectReader) throw new RequestError(ERROR_CODES.runsUnavailable, 'Shared projects are not set up on the server.');
        if (!projectLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests.');
        const body = await readJson(request, 42 * 1024 * 1024);
        const mimeType = String(body?.mimeType || 'application/octet-stream').slice(0, 120);
        if (typeof body?.data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.data) || !/^[\w.+-]+\/[\w.+-]+$/.test(mimeType)) throw new RequestError(ERROR_CODES.badRequest, 'The file is not sent right.');
        const bytes = Buffer.from(body.data, 'base64');
        if (!bytes.length || bytes.length > LIMITS.maxSharedFileBytes) throw new RequestError(ERROR_CODES.requestTooLarge, 'The file must be at most 30 MB.', { reason: 'too_large' });
        try {
          send(response, 200, await projectReader.upload({ userId: user.id, projectId: projectUpload[1].toLowerCase(), bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), mimeType }), origin);
          status = 200;
          return;
        } catch (error) {
          if (!(error instanceof ProjectReadError)) throw error;
          if (error.code === 'not_found' || error.code === 'forbidden') throw new RequestError(ERROR_CODES.conversationNotFound, error.message, { reason: error.code });
          if (error.code === 'quota') throw new RequestError(ERROR_CODES.requestTooLarge, error.message, { reason: 'quota' });
          throw new RequestError(ERROR_CODES.runsUnavailable, error.message, { reason: error.code });
        }
      }
      // A member leaves, or the owner takes a member out, and the project keeps what the member made in it (server/project-reader.js `keepConversations`): { memberId } (the person themselves when none).
      const projectKeep = /^\/v1\/projects\/([0-9a-f-]{36})\/keep-conversations$/i.exec(url.pathname);
      if (request.method === 'POST' && projectKeep) {
        const user = await authenticate(request);
        if (!projectReader) throw new RequestError(ERROR_CODES.runsUnavailable, 'Shared projects are not set up on the server.');
        if (!projectLimiter.take(user.id)) throw new RequestError(ERROR_CODES.rateLimited, 'Too many requests.');
        const body = await readJson(request, 4096, { optional: true });
        const memberId = String(body?.memberId || user.id).toLowerCase();
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(memberId)) throw new RequestError(ERROR_CODES.badRequest, 'The member is not sent right.');
        try {
          send(response, 200, await projectReader.keepConversations({ userId: user.id, projectId: projectKeep[1].toLowerCase(), memberId }), origin);
          status = 200;
          return;
        } catch (error) {
          if (!(error instanceof ProjectReadError)) throw error;
          if (error.code === 'not_found' || error.code === 'forbidden') throw new RequestError(ERROR_CODES.conversationNotFound, error.message, { reason: error.code });
          throw new RequestError(ERROR_CODES.runsUnavailable, error.message, { reason: error.code });
        }
      }
      // An invitation to a shared project by mail (server/project-invites.js): the mail is sent here, 20 an hour for each person; the quota says how many are left.
      if (route === 'GET /v1/project-invite-quota') {
        const user = await authenticate(request);
        if (!projectInvites) throw new RequestError(ERROR_CODES.runsUnavailable, 'Invitations are not set up on the server.');
        send(response, 200, { remaining: projectInvites.remaining(user.id), limit: projectInvites.limit }, origin);
        status = 200;
        return;
      }
      const inviteMail = /^\/v1\/projects\/([0-9a-f-]{36})\/invite-email$/i.exec(url.pathname);
      if (request.method === 'POST' && inviteMail) {
        const user = await authenticate(request);
        if (!projectInvites) throw new RequestError(ERROR_CODES.runsUnavailable, 'Invitations are not set up on the server.');
        const body = await readJson(request, 2048);
        try {
          send(response, 201, { invite: await projectInvites.send({ userId: user.id, projectId: inviteMail[1].toLowerCase(), email: String(body?.email || ''), role: String(body?.role || ''), inviterName: String(body?.inviterName || '') }) }, origin);
          status = 201;
          return;
        } catch (error) {
          if (!(error instanceof InviteError)) throw error;
          if (error.code === 'rate_limited') throw new RequestError(ERROR_CODES.rateLimited, error.message, { reason: error.code, remaining: 0, limit: error.extra.limit });
          if (error.code === 'invalid_email' || error.code === 'invalid_role') throw new RequestError(ERROR_CODES.badRequest, error.message, { reason: error.code });
          if (error.code === 'not_allowed' || error.code === 'not_shared' || error.code === 'invite_full') throw new RequestError(ERROR_CODES.wrongPhase, error.message, { reason: error.code });
          throw new RequestError(ERROR_CODES.runsUnavailable, error.message, { reason: error.code });
        }
      }
      // A mail to the address of the account when something that protects it changed (server/security-notices.js): the page says what happened, the address is never taken from the request.
      if (route === 'POST /v1/security-notice') {
        const user = await authenticate(request);
        if (!securityNotices) throw new RequestError(ERROR_CODES.runsUnavailable, 'Security notices are not set up on the server.');
        const body = await readJson(request, 512);
        try {
          send(response, 202, await securityNotices.send({ userId: user.id, email: user.email, event: String(body?.event || ''), origin: requestOrigin(request), target: { device: String(body?.target?.device || ''), ip: String(body?.target?.ip || '') } }), origin);
          status = 202;
          return;
        } catch (error) {
          if (!(error instanceof SecurityNoticeError)) throw error;
          if (error.code === 'invalid_event') throw new RequestError(ERROR_CODES.badRequest, error.message, { reason: error.code });
          if (error.code === 'rate_limited') throw new RequestError(ERROR_CODES.rateLimited, error.message, { reason: error.code });
          throw new RequestError(ERROR_CODES.runsUnavailable, error.message, { reason: error.code });
        }
      }
      // How much of the person's space in the cloud is used: { usedBytes, quotaBytes } (usedBytes is null when it cannot be known).
      if (route === 'GET /v1/storage') {
        const user = await authenticate(request);
        if (!files) throw new RequestError(ERROR_CODES.runsUnavailable, 'Storage is not set up yet.');
        send(response, 200, { usedBytes: await files.usage(user.id), quotaBytes: files.quotaBytes }, origin);
        status = 200;
        return;
      }
      throw new RequestError(ERROR_CODES.notFound, 'Not found.');
    } catch (error) {
      if (error instanceof RequestError) {
        status = STATUS_FOR[error.code] || 400;
        if (!response.headersSent) fail(response, error.code, error.message, origin, error.extra);
      } else {
        status = 500;
        metrics.recordError('request_failed');
        log('request_failed', { route, name: error?.name || 'Error' });
        if (!response.headersSent) fail(response, ERROR_CODES.internal, 'Something went wrong.', origin);
      }
    } finally {
      metrics.recordRequest({ route: routeLabel(request.method, url.pathname), status, ms: now() - began });
      log('request', { route: url.pathname.startsWith('/v1/pictures/') ? routeLabel(request.method, url.pathname) : route, status, ms: now() - began });
    }
  };
}
