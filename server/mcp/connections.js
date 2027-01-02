// The connections of a person to the connectors (docs/superpowers/specs/2026-10-10-mcp-connectors-design.md, §5.3, §5.5): the login (begin it, finish it when the service sends the person back), the tokens
// (kept sealed with the master key, bound to the person and the connector, never given to the browser, the model or the logs), keeping them fresh (one refresh at a
// time for a connection: a service that rotates refresh tokens would otherwise lose the login), the list of tools with the fingerprint of each (a tool that
// is new or changed is switched off until the person has seen it) and what the person lets each tool do. One row of the table user_mcp_connections for each
// person and connector; only this server (the service key) can read it.

import { createHash } from 'node:crypto';
import { CONNECTORS, TOOL_STATES, defaultToolState, getConnector, isNativeConnector, loginScopes, toolKind } from '../../src/data/connector-catalog.js';
import { OAuthError, buildAuthorizationUrl, discover, exchangeCode, hashState, pkcePair, randomState, refreshTokens, resolveClient, revokeToken, staticMetadata } from './oauth.js';
import { McpError, createMcpClient } from './client.js';
import { createNativeClient } from './native/index.js';
import { createRateLimiter } from '../rate-limit.js';
import { noop } from '../../src/app/runtime/utils/noop.js';

const TABLE = 'user_mcp_connections';
const PENDING_MS = 10 * 60 * 1000;
const METADATA_KEEP_MS = 60 * 60 * 1000;
const TOOLS_KEEP_MS = 60 * 60 * 1000;
const REFRESH_AHEAD_MS = 60 * 1000;
// A person who asked for the waitlist of a connector is not asked again for this long, and all of them together may send so many requests an hour.
const WAITLIST_AGAIN_MS = 24 * 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const WAITLIST_PER_HOUR = 30;
const MAX_DESCRIPTION_CHARS = 2000;
const MAX_SCHEMA_CHARS = 20_000;

export class ConnectorError extends Error {
  /** `code`: 'unknown_connector', 'not_connected', 'login_needed' (the person must log in again), 'bad_state', 'denied', 'failed', 'bad_request'. */
  constructor(code, message, detail = '') {
    super(message);
    this.name = 'ConnectorError';
    this.code = code;
    // Why, in a few words that hold no secret (an error code of the login and the status the service answered): the page shows it, so that a service that refuses us can be told from one that is down.
    this.detail = detail;
  }
}

export const aadOf = (connectorId) => ({ messageId: `mcp:${connectorId}` });
const toolHash = (tool) => createHash('sha256').update(JSON.stringify([tool.name, tool.description, tool.inputSchema])).digest('hex').slice(0, 32);
const asArray = (value) => (Array.isArray(value) ? value : []);
const asObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});

/** The tools as they are kept: the service's text cut to a size, a hash of what it said, and whether the tool reads or writes (by the catalog, never by what the service says). */
export function keptTools(connector, tools) {
  return tools.map((tool) => {
    const description = String(tool.description || '').slice(0, MAX_DESCRIPTION_CHARS);
    let inputSchema = tool.inputSchema;
    try {
      if (JSON.stringify(inputSchema).length > MAX_SCHEMA_CHARS) inputSchema = { type: 'object' };
    } catch {
      inputSchema = { type: 'object' };
    }
    return { name: tool.name, description, inputSchema, kind: toolKind(connector, tool.name), hash: toolHash({ name: tool.name, description, inputSchema }) };
  });
}

/** What a tool may do now: 'allow', 'ask' or 'deny'. A tool that is new or changed since the person saw the list is 'deny' until they say otherwise. */
export function effectiveState(connector, row, toolName) {
  if (asArray(row.changed).includes(toolName)) return 'deny';
  // A native connector knows what a read-only login cannot do: its tools that change things are off until the person logs in with the other kind of login.
  if (isNativeConnector(connector) && row.mode === 'readonly' && toolKind(connector, toolName) === 'write') return 'deny';
  const set = asObject(row.permissions)[toolName];
  return TOOL_STATES.includes(set) ? set : defaultToolState(connector, toolName);
}

export function createConnectorService({ db, vault, fetchImpl = fetch, now = Date.now, config, log = noop }) {
  const locks = new Map();
  const metadataKept = new Map();

  // One at a time for a key (a refresh of a connection's tokens).
  async function exclusively(key, task) {
    const before = locks.get(key) || Promise.resolve();
    let release;
    const mine = new Promise((resolve) => { release = resolve; });
    const chain = before.then(() => mine);
    locks.set(key, chain);
    await before;
    try {
      return await task();
    } finally {
      release();
      if (locks.get(key) === chain) locks.delete(key);
    }
  }

  const connectorOf = (id) => {
    const connector = getConnector(id);
    if (!connector) throw new ConnectorError('unknown_connector', 'There is no such connector.');
    return connector;
  };
  const getRow = async (userId, connectorId, select = '*') => {
    const rows = await db.select(TABLE, { filters: { user_id: `eq.${userId}`, connector_id: `eq.${connectorId}` }, select, limit: 1 });
    return Array.isArray(rows) ? rows[0] || null : null;
  };
  const saveRow = (userId, connectorId, values) => db.upsert(TABLE, { user_id: userId, connector_id: connectorId, ...values, updated_at: new Date(now()).toISOString() }, { onConflict: 'user_id,connector_id' });
  const openTokens = (row, userId) => vault.open(row.envelope, row.key_version, { userId, ...aadOf(row.connector_id) });
  const sealTokens = (tokens, userId, connectorId) => {
    const { envelope, keyVersion } = vault.seal(tokens, { userId, ...aadOf(connectorId) });
    return { envelope, key_version: keyVersion };
  };

  async function metadataOf(connector) {
    const kept = metadataKept.get(connector.id);
    if (kept && now() - kept.at < METADATA_KEEP_MS) return kept.metadata;
    const found = connector.oauth ? staticMetadata(connector.oauth) : await discover(connector.endpoint, { fetchImpl });
    // A service whose login refuses the `resource` field (RFC 8707) is not sent it, at the login or for a token.
    const metadata = connector.noResource ? { ...found, resource: '' } : found;
    metadataKept.set(connector.id, { at: now(), metadata });
    return metadata;
  }
  // The client as the engine uses it: the pre-registered one has its secret from the environment (not the copy kept with the login, which a new secret would leave out of date), and
  // a service that wants the secret in the body (GitHub) is told so by the catalog.
  const oauthClientOf = (connector, kept) => {
    const hand = (config.preregistered || {})[connector.id];
    const clientSecret = hand?.clientId && hand.clientId === kept.clientId && hand.clientSecret ? hand.clientSecret : kept.clientSecret;
    return { clientId: kept.clientId, ...(clientSecret ? { clientSecret } : {}), ...(connector.clientAuth === 'post' || kept.auth === 'post' ? { auth: 'post' } : {}) };
  };
  const clientOf = (connector, metadata) => resolveClient({
    connectorId: connector.id,
    metadata,
    redirectUri: config.redirectUri,
    cimdUrl: config.cimdUrl,
    preregistered: config.preregistered || {},
    identity: config.identity || {},
    prefer: connector.registration === 'dcr' ? 'dcr' : '',
    scopes: loginScopes(connector, 'readwrite'),
    clientStore: config.clientStore || null,
    fetchImpl
  });

  // Some connectors are for some accounts only for now (the emails or the account ids of `config.allowed[id]`); a connector with no list is for everyone.
  const mayConnect = (connector, { email = '', userId = '' }) => {
    const list = config.allowed?.[connector.id];
    return !list || list.has(String(email).toLowerCase()) || list.has(String(userId).toLowerCase());
  };
  const waitlistSent = new Map();
  const waitlistLimiter = createRateLimiter({ limit: WAITLIST_PER_HOUR, windowMs: 60 * 60 * 1000, now });

  /** Connects a service that asks for no login: the row is the person's "I added this", and the list of tools is asked for at once. */
  async function connectOpen(userId, connectorId) {
    const row = await getRow(userId, connectorId);
    await saveRow(userId, connectorId, {
      status: 'connected', mode: 'readwrite', envelope: null, key_version: null, scope: null, state_hash: null, pending_envelope: null, pending_key_version: null, pending_at: null,
      last_error: null, tools: [], changed: [], tools_checked_at: null, created_at: row?.created_at || new Date(now()).toISOString()
    });
    try {
      await refreshTools(userId, connectorId, { first: true });
    } catch (error) {
      log('connector_tools_failed', { connector: connectorId, code: error?.code || error?.name || 'error', ...(error?.detail ? { detail: error.detail } : {}) });
    }
    return { connected: true };
  }

  /** Begins a login: the address to send the person to. `mode`: 'readonly' or 'readwrite'. `email`: the account's address (for the connectors that are not open to everyone). */
  async function startLogin(userId, connectorId, mode, { email = '' } = {}) {
    const connector = connectorOf(connectorId);
    if (!mayConnect(connector, { email, userId })) throw new ConnectorError('not_allowed', 'This connector is not open to your account yet.');
    // A service that asks for no login is connected at once: there is no page to send the person to, and no token to keep.
    if (connector.login === 'none') return connectOpen(userId, connectorId);
    const kind = mode === 'readonly' && connector.scopes.readonly ? 'readonly' : 'readwrite';
    let metadata;
    let client;
    try {
      metadata = await metadataOf(connector);
      client = await clientOf(connector, metadata);
    } catch (error) {
      if (error instanceof OAuthError) {
        log('connector_login_unavailable', { connector: connectorId, code: error.code });
        throw new ConnectorError('failed', 'This service cannot be logged in to right now.', `${error.code}${error.status ? ` ${error.status}` : ''}${error.info ? `: ${error.info}` : ''}`);
      }
      throw error;
    }
    const { verifier, challenge } = pkcePair();
    const state = randomState();
    const pending = vault.seal({ verifier, clientId: client.clientId, clientSecret: client.clientSecret || '', auth: client.auth || '', mode: kind, how: client.how }, { userId, ...aadOf(connectorId) });
    await saveRow(userId, connectorId, { state_hash: hashState(state), pending_envelope: pending.envelope, pending_key_version: pending.keyVersion, pending_at: new Date(now()).toISOString() });
    return { url: buildAuthorizationUrl({ metadata, clientId: client.clientId, redirectUri: config.redirectUri, scopes: loginScopes(connector, kind), state, challenge }) };
  }

  /**
   * The service sent the person back: `state` and `code` (or `error`) as they came. Returns { ok, connectorId, error? }; it says only what kind of failure it was.
   * Nothing is trusted but the state, which is found in what we kept when the login began.
   */
  async function completeLogin({ state, code, error: serviceError, errorDescription, iss }) {
    const stateText = typeof state === 'string' ? state : '';
    if (!/^[A-Za-z0-9_-]{20,200}$/.test(stateText)) return { ok: false, error: 'bad_state' };
    const rows = await db.select(TABLE, { filters: { state_hash: `eq.${hashState(stateText)}` }, limit: 1 });
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || !row.pending_envelope) return { ok: false, error: 'bad_state' };
    const { user_id: userId, connector_id: connectorId } = row;
    const connector = getConnector(connectorId);
    // The state is used once, whatever comes next.
    const clearPending = () => saveRow(userId, connectorId, { state_hash: null, pending_envelope: null, pending_key_version: null, pending_at: null });
    if (!connector || now() - Date.parse(row.pending_at || 0) > PENDING_MS) {
      await clearPending();
      return { ok: false, connectorId, error: 'expired' };
    }
    if (serviceError || typeof code !== 'string' || !code || code.length > 4096) {
      await clearPending();
      // The service's own words about why (plain characters only), to show to the person.
      const said = [serviceError, errorDescription].filter((word) => typeof word === 'string' && word).join(': ').replace(/[^A-Za-z0-9 _:.,'()/-]/g, '').slice(0, 200);
      return { ok: false, connectorId, error: serviceError === 'access_denied' ? 'denied' : 'failed', ...(said && serviceError !== 'access_denied' ? { detail: said } : {}) };
    }
    let pending;
    try {
      pending = vault.open(row.pending_envelope, row.pending_key_version, { userId, ...aadOf(connectorId) });
    } catch {
      await clearPending();
      return { ok: false, connectorId, error: 'failed' };
    }
    try {
      const metadata = await metadataOf(connector);
      // RFC 9207: a service that says it sends its issuer back must send ours (a login sent by another server is not accepted).
      if (metadata.issuerInResponse && String(iss || '').replace(/\/+$/, '') !== metadata.issuer) throw new OAuthError('bad_metadata', 'The login came from another server.');
      const client = oauthClientOf(connector, { clientId: pending.clientId, clientSecret: pending.clientSecret, auth: pending.auth });
      const tokens = await exchangeCode({ metadata, client, redirectUri: config.redirectUri, code, verifier: pending.verifier, fetchImpl });
      const sealed = sealTokens({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, expiresAt: tokens.expiresInSeconds ? now() + tokens.expiresInSeconds * 1000 : 0, clientId: client.clientId, clientSecret: client.clientSecret || '', auth: client.auth || '' }, userId, connectorId);
      await saveRow(userId, connectorId, {
        ...sealed,
        status: 'connected',
        mode: pending.mode,
        scope: tokens.scope,
        state_hash: null,
        pending_envelope: null,
        pending_key_version: null,
        pending_at: null,
        last_error: null,
        // A new login starts from the tools the service has now, seen by the person.
        tools: [],
        changed: [],
        tools_checked_at: null,
        created_at: row.created_at || new Date(now()).toISOString()
      });
    } catch (error) {
      await clearPending();
      log('connector_login_failed', { connector: connectorId, code: error?.code || error?.name || 'error', status: error?.status || 0, ...(error?.info ? { info: String(error.info).slice(0, 160) } : {}) });
      // What the service said, for the person to read (the same as when a login cannot begin): its code, the status and its few words.
      const detail = [error?.code || error?.name || 'error', error?.status ? String(error.status) : '', error?.info ? `: ${error.info}` : ''].filter(Boolean).join(' ').replace(' :', ':').slice(0, 200);
      return { ok: false, connectorId, error: 'failed', detail };
    }
    try {
      await refreshTools(userId, connectorId, { first: true });
    } catch (error) {
      // Connected, but the list of tools could not be had now: the page can ask again.
      log('connector_tools_failed', { connector: connectorId, code: error?.code || error?.name || 'error', ...(error?.detail ? { detail: error.detail } : {}) });
    }
    return { ok: true, connectorId };
  }

  /** The access token of a connection, refreshed when it is about to end (one refresh at a time). `force`: the service said it is no good. */
  async function accessToken(userId, connectorId, { force = false } = {}) {
    const connector = connectorOf(connectorId);
    if (connector.login === 'none') {
      const row = await getRow(userId, connectorId, 'status');
      if (row?.status !== 'connected') throw new ConnectorError('not_connected', 'This connector is not connected.');
      return '';
    }
    const load = async () => {
      // (Asked for before every request to the service, and the list of tools in this row is hundreds of kilobytes: only what the token needs.)
      const row = await getRow(userId, connectorId, 'connector_id,status,envelope,key_version');
      if (!row || row.status !== 'connected' || !row.envelope) throw new ConnectorError('not_connected', 'This connector is not connected.');
      let tokens;
      try {
        tokens = openTokens(row, userId);
      } catch {
        throw new ConnectorError('login_needed', 'The login cannot be opened: log in again.');
      }
      return { row, tokens };
    };
    const first = await load();
    const ending = first.tokens.expiresAt && first.tokens.expiresAt - now() < REFRESH_AHEAD_MS;
    if (!force && !ending) return first.tokens.accessToken;
    return exclusively(`${userId}|${connectorId}`, async () => {
      // Another reply may have refreshed while this one waited: if what is kept is not what was seen, it is used.
      const { tokens } = await load();
      if (tokens.accessToken !== first.tokens.accessToken || (!force && tokens.expiresAt && tokens.expiresAt - now() >= REFRESH_AHEAD_MS)) return tokens.accessToken;
      if (!tokens.refreshToken) {
        await saveRow(userId, connectorId, { status: 'needs_login', last_error: 'expired' });
        throw new ConnectorError('login_needed', 'The login has ended: log in again.');
      }
      try {
        const metadata = await metadataOf(connector);
        const next = await refreshTokens({ metadata, client: oauthClientOf(connector, tokens), refreshToken: tokens.refreshToken, fetchImpl });
        const sealed = sealTokens({ ...tokens, accessToken: next.accessToken, refreshToken: next.refreshToken || tokens.refreshToken, expiresAt: next.expiresInSeconds ? now() + next.expiresInSeconds * 1000 : 0 }, userId, connectorId);
        await saveRow(userId, connectorId, { ...sealed, ...(next.scope ? { scope: next.scope } : {}), last_error: null });
        return next.accessToken;
      } catch (error) {
        if (error instanceof OAuthError && (error.code === 'invalid_grant' || error.code === 'invalid_client' || error.code === 'unauthorized_client')) {
          await saveRow(userId, connectorId, { status: 'needs_login', last_error: 'expired' });
          throw new ConnectorError('login_needed', 'The login has ended: log in again.');
        }
        throw new ConnectorError('failed', 'The login could not be renewed now.');
      }
    });
  }

  /** A client of the service for one person (the token is fetched and renewed as it is needed). */
  function clientFor(userId, connectorId) {
    const connector = connectorOf(connectorId);
    const access = {
      fetchImpl,
      getToken: () => accessToken(userId, connectorId),
      onUnauthorized: () => accessToken(userId, connectorId, { force: true }).catch(() => null)
    };
    return isNativeConnector(connector) ? createNativeClient(connector.native, access) : createMcpClient({ endpoint: connector.endpoint, ...access });
  }

  /**
   * Asks the service for its tools and keeps the list. A tool that was not there, or whose text or inputs are not what the person last saw, is put in `changed`
   * (off until they confirm); `first` says this is the list the person is about to see for the first time.
   */
  // The lists being asked for again in the background (one for each person and service at a time).
  const refreshingTools = new Map();
  const refreshingLast = new Map();
  async function refreshTools(userId, connectorId, { first = false } = {}) {
    const connector = connectorOf(connectorId);
    const row = await getRow(userId, connectorId);
    if (!row || row.status !== 'connected') throw new ConnectorError('not_connected', 'This connector is not connected.');
    const client = clientFor(userId, connectorId);
    let listed;
    try {
      listed = await client.listTools();
    } catch (error) {
      if (error instanceof ConnectorError) throw error;
      if (error instanceof McpError && error.code === 'unauthorized' && connector.login !== 'none') {
        await saveRow(userId, connectorId, { status: 'needs_login', last_error: 'expired' });
        throw new ConnectorError('login_needed', 'The login has ended: log in again.');
      }
      // What went wrong, for the person to read and for the log: the kind, the status and the service's few words (printable characters only).
      const said = error instanceof McpError ? [error.code, error.status ? String(error.status) : '', error.message ? `: ${error.message}` : ''].filter(Boolean).join(' ').replace(' :', ':').replace(/[^\x20-\x7e]/g, ' ').slice(0, 200) : '';
      log('connector_tools_unavailable', { connector: connectorId, ...(said ? { detail: said } : {}) });
      throw new ConnectorError('failed', 'The tools could not be listed now.', said);
    } finally {
      void client.close();
    }
    const fresh = keptTools(connector, listed);
    const before = asArray(row.tools);
    const known = new Map(before.map((tool) => [tool.name, tool]));
    const changed = new Set(asArray(row.changed).filter((name) => fresh.some((tool) => tool.name === name)));
    // The tools of a native connector are our own code: a change in their text is ours, not a service changing what a tool does, so nothing is switched off for it.
    if (!first && before.length && !isNativeConnector(connector)) {
      for (const tool of fresh) {
        const was = known.get(tool.name);
        if (!was || was.hash !== tool.hash) changed.add(tool.name);
      }
    }
    const permissions = Object.fromEntries(Object.entries(asObject(row.permissions)).filter(([name]) => fresh.some((tool) => tool.name === name)));
    await saveRow(userId, connectorId, { tools: fresh, changed: [...changed], permissions, tools_checked_at: new Date(now()).toISOString(), last_error: null });
    return { tools: fresh, changed: [...changed] };
  }

  /** What a person sees of a connection (never a token). `access`: 'open', or 'waitlist' when the connector is only for some accounts and this one is not (yet) among them. */
  function summarize(connector, row, access = 'open') {
    const tools = asArray(row?.tools).map((tool) => ({
      name: tool.name,
      description: String(tool.description || '').slice(0, 300),
      kind: tool.kind === 'read' ? 'read' : 'write',
      state: effectiveState(connector, row, tool.name),
      changed: asArray(row.changed).includes(tool.name)
    }));
    return { id: connector.id, status: row?.status === 'connected' || row?.status === 'needs_login' ? row.status : 'none', mode: row?.mode === 'readonly' ? 'readonly' : 'readwrite', tools, error: row?.last_error || '', connectedAt: row?.created_at || '', access };
  }

  const service = {
    startLogin,
    completeLogin,
    accessToken,
    refreshTools,
    clientFor,
    /** The person's connections: one entry for every connector of the catalog (status 'none' when not connected). */
    async list(userId, { email = '' } = {}) {
      const rows = asArray(await db.select(TABLE, { filters: { user_id: `eq.${userId}` }, limit: CONNECTORS.length + 5 }));
      return CONNECTORS.map((connector) => {
        const row = rows.find((entry) => entry.connector_id === connector.id) || null;
        // A connection that exists stays as it is; the waitlist is for those who have none.
        return summarize(connector, row, row?.status === 'connected' || mayConnect(connector, { email, userId }) ? 'open' : 'waitlist');
      });
    },
    /**
     * A person asks to be let in to a connector that is not open to their account: a mail goes to us (the settings' address) that answers to the person. The person says which account of the
     * service they will log in with (`serviceEmail`: for Google it goes into the test users of the application, and it need not be the address they sign in to Noureon with); the list itself
     * stays by account id. Asking again within a day with the same address does nothing more. Returns { ok: true } (or { ok: true, already: true }); throws a ConnectorError when it cannot be sent now.
     */
    async requestAccess({ id: userId, email = '' }, connectorId, { serviceEmail = '' } = {}) {
      const connector = connectorOf(connectorId);
      if (!connector.waitlist || !config.allowed?.[connector.id]) throw new ConnectorError('bad_request', 'This connector has no waitlist.');
      if (mayConnect(connector, { email, userId })) return { ok: true, open: true };
      const contact = String(serviceEmail || '').trim().toLowerCase();
      if (!contact || contact.length > 254 || !EMAIL_PATTERN.test(contact)) throw new ConnectorError('bad_request', 'An email address of the account to log in with is needed.', 'invalid_email');
      const key = `${userId}|${connector.id}|${contact}`;
      const before = waitlistSent.get(key);
      if (before && now() - before < WAITLIST_AGAIN_MS) return { ok: true, already: true };
      if (!config.mailer?.configured) throw new ConnectorError('failed', 'Requests cannot be sent right now.', 'mail_not_configured');
      if (!waitlistLimiter.take('all')) throw new ConnectorError('failed', 'Too many requests right now: try again later.', 'busy');
      try {
        await config.mailer.send({
          to: config.waitlistTo,
          replyTo: contact,
          subject: `Noureon 候補申請：${connector.name}`,
          text: [
            `有人申請候補「${connector.name}」連接器。`,
            '',
            `要登入${connector.name}的帳號信箱：${contact}`,
            `Noureon 帳號信箱：${email || '（沒有）'}`,
            `帳號 ID：${userId}`,
            `時間：${new Date(now()).toISOString()}`,
            '',
            `開放方式：把申請人的帳號 ID（UID）加進伺服器的 CONNECTOR_${connector.id.toUpperCase()}_ALLOWED（Coolify，用逗號分隔，改完要重新部署）；如果該服務的應用程式還在測試中，也要把「要登入的帳號信箱」（不是 Noureon 帳號信箱）加進它的測試使用者。直接回覆這封信就會寄給「要登入的帳號信箱」。`
          ].join('\n')
        });
      } catch (error) {
        log('connector_waitlist_failed', { connector: connector.id, code: error?.code || error?.name || 'error', ...(error?.status ? { status: error.status } : {}) });
        throw new ConnectorError('failed', 'The request could not be sent now.', error?.code || '');
      }
      if (waitlistSent.size > 2000) for (const [name, at] of waitlistSent) if (now() - at >= WAITLIST_AGAIN_MS) waitlistSent.delete(name);
      waitlistSent.set(key, now());
      log('connector_waitlist_sent', { connector: connector.id });
      return { ok: true };
    },
    /** One connection of the person's, as it is kept (for a reply: the tools with their states), or null when it is not connected. */
    async connection(userId, connectorId) {
      const connector = connectorOf(connectorId);
      const row = await getRow(userId, connectorId);
      return row?.status === 'connected' ? { connector, row } : null;
    },
    /**
     * What a reply is given: the person's connected connectors with their tools and the states the person set, [{ id, name, tools: [{ name, description, inputSchema, kind,
     * state }] }]. A connector with no tool is left out. Never throws (a connector that cannot be read now is left out and the reply goes on without it).
     */
    async forRun(userId) {
      // One read for the person, whether they connected nothing or everything: the model is not asked before it is back (one for each connector took a second with ten of them).
      let rows;
      try {
        rows = new Map(asArray(await db.select(TABLE, { filters: { user_id: `eq.${userId}`, status: 'eq.connected' }, limit: CONNECTORS.length + 5 })).map((row) => [row.connector_id, row]));
      } catch (error) {
        log('connector_for_run_failed', { code: error?.code || error?.name || 'error' });
        return [];
      }
      const found = await Promise.all(CONNECTORS.filter((connector) => rows.has(connector.id)).map(async (connector) => {
        try {
          const connection = await service.connectionForRun(userId, connector.id, { connector, row: rows.get(connector.id) });
          if (!connection) return null;
          const tools = asArray(connection.row.tools).map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema, kind: tool.kind === 'read' ? 'read' : 'write', state: effectiveState(connector, connection.row, tool.name) }));
          return tools.length ? { id: connector.id, name: connector.name, tools } : null;
        } catch (error) {
          log('connector_for_run_failed', { connector: connector.id, code: error?.code || error?.name || 'error' });
          return null;
        }
      }));
      return found.filter(Boolean);
    },
    /**
     * The connection a reply starts with. A list of tools that is more than an hour old is still given at once and asked for again in the background (a reply used to wait
     * for every service to answer, ten seconds or more after a quiet hour, before the model was even asked); only a connection with no list at all is waited for.
     * (`known`: the connection as it was just read. The lists of one person are asked for one after the other: the reply that is beginning needs the line more than they do.)
     */
    async connectionForRun(userId, connectorId, known = null) {
      const found = known || await service.connection(userId, connectorId);
      if (!found) return null;
      const checked = Date.parse(found.row.tools_checked_at || 0);
      if (found.row.tools_checked_at && now() - checked < TOOLS_KEEP_MS) return found;
      if (!asArray(found.row.tools).length) return service.freshConnection(userId, connectorId);
      const key = `${userId}:${connectorId}`;
      if (!refreshingTools.has(key)) {
        const before = refreshingLast.get(userId) || Promise.resolve();
        const mine = before.then(() => refreshTools(userId, connectorId));
        const last = mine.catch(() => {});
        refreshingLast.set(userId, last);
        void last.then(() => { if (refreshingLast.get(userId) === last) refreshingLast.delete(userId); });
        refreshingTools.set(key, mine
          .catch((error) => { log('connector_tools_failed', { connector: connectorId, code: error?.code || error?.name || 'error' }); })
          .finally(() => { refreshingTools.delete(key); }));
      }
      return found;
    },
    /** The tools list is asked for again when it is an hour old (or never asked). */
    async freshConnection(userId, connectorId) {
      const found = await service.connection(userId, connectorId);
      if (!found) return null;
      const checked = Date.parse(found.row.tools_checked_at || 0);
      if (found.row.tools_checked_at && now() - checked < TOOLS_KEEP_MS) return found;
      try {
        await refreshTools(userId, connectorId);
      } catch (error) {
        log('connector_tools_failed', { connector: connectorId, code: error?.code || error?.name || 'error' });
      }
      return service.connection(userId, connectorId);
    },
    /** Cuts the connection: the token is revoked at the service when it can be, and everything kept is deleted. */
    async disconnect(userId, connectorId) {
      const connector = connectorOf(connectorId);
      const row = await getRow(userId, connectorId);
      let revoked = false;
      if (row?.envelope) {
        try {
          const tokens = openTokens(row, userId);
          const metadata = await metadataOf(connector);
          const client = oauthClientOf(connector, tokens);
          revoked = tokens.refreshToken
            ? await revokeToken({ metadata, client, token: tokens.refreshToken, fetchImpl })
            : await revokeToken({ metadata, client, token: tokens.accessToken, hint: 'access_token', fetchImpl });
        } catch {
          // The service could not be told; what we keep is deleted all the same.
        }
      }
      await db.remove(TABLE, { user_id: `eq.${userId}`, connector_id: `eq.${connectorId}` });
      return { revoked };
    },
    /** `states`: { toolName: 'allow' | 'ask' | 'deny' }. A tool the person sets is one they have seen, so it is no longer "changed". */
    async setPermissions(userId, connectorId, states) {
      const connector = connectorOf(connectorId);
      const row = await getRow(userId, connectorId);
      if (!row || row.status !== 'connected') throw new ConnectorError('not_connected', 'This connector is not connected.');
      const names = new Set(asArray(row.tools).map((tool) => tool.name));
      const permissions = { ...asObject(row.permissions) };
      const changed = new Set(asArray(row.changed));
      for (const [name, state] of Object.entries(asObject(states))) {
        if (!names.has(name) || !TOOL_STATES.includes(state)) throw new ConnectorError('bad_request', 'That is not a tool or a state.');
        // A state equal to the default is not kept, so a change in the catalog's default reaches the person who never changed it.
        if (state === defaultToolState(connector, name)) delete permissions[name];
        else permissions[name] = state;
        changed.delete(name);
      }
      await saveRow(userId, connectorId, { permissions, changed: [...changed] });
    }
  };
  return service;
}

/**
 * Keeps the clients that dynamic registration gave (the table mcp_oauth_clients), for server/mcp/oauth.js `resolveClient`. The secret that a registration may give is kept sealed
 * (the vault, bound to the key of the row); a row whose secret cannot be opened (the master key was replaced without the old one) is as if there were none, and the client is registered again.
 */
export const clientAad = (key) => ({ userId: 'mcp-oauth-clients', messageId: `client:${key}` });
export function createDbClientStore(db, vault = null) {
  const aad = clientAad;
  return {
    async get(key) {
      const rows = await db.select('mcp_oauth_clients', { filters: { key: `eq.${key}` }, limit: 1 });
      const row = Array.isArray(rows) ? rows[0] : null;
      if (!row) return null;
      if (!row.secret_envelope) return { clientId: row.client_id };
      if (!vault) return null;
      try {
        const kept = vault.open(row.secret_envelope, row.secret_key_version, aad(key));
        return { clientId: row.client_id, clientSecret: String(kept.clientSecret || ''), ...(kept.auth === 'post' ? { auth: 'post' } : {}) };
      } catch {
        return null;
      }
    },
    async set(key, value) {
      const row = { key, client_id: value.clientId };
      // The columns of the secret are written only for a client that has one (a database that is not yet migrated still keeps the public ones).
      if (value.clientSecret && vault) {
        const sealed = vault.seal({ clientSecret: value.clientSecret, auth: value.auth || '' }, aad(key));
        row.secret_envelope = sealed.envelope;
        row.secret_key_version = sealed.keyVersion;
      }
      await db.upsert('mcp_oauth_clients', row, { onConflict: 'key' });
    }
  };
}
