import { createRuntimeStorageAdapter } from '../runtime/kernel/storage-adapter.js';

const CLOUD_USER_PREFIX = 'supabase:';

const loadDefaultSupabaseClientModule = () => import('./supabase-client.js');

async function readSessionWithTimeout(auth, {
  timeoutMs,
  scheduleTimeout,
  clearScheduledTimeout
}) {
  let timeoutId;
  const timeout = new Promise(resolve => {
    timeoutId = scheduleTimeout(() => resolve({
      data: { session: null },
      error: new Error('Cloud session lookup timed out.')
    }), timeoutMs);
  });
  try {
    return await Promise.race([auth.getSession(), timeout]);
  } finally {
    clearScheduledTimeout(timeoutId);
  }
}

// supabase-js asks for a new token when less than this is left of the one it has.
const TOKEN_MARGIN_MS = 90_000;

/** The session that the browser keeps (supabase-js writes it as `sb-<project>-auth-token`) of this account, or of whoever is signed in when no name is given; or null. */
export function keptSessionOf(username, storage = globalThis.localStorage) {
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!/^sb-.+-auth-token$/.test(key || '')) continue;
      const session = JSON.parse(storage.getItem(key));
      if (session?.user?.id && session.refresh_token && session.access_token && (!username || `${CLOUD_USER_PREFIX}${session.user.id}` === username)) return session;
    }
  } catch {
    // Not readable: the session is asked for the ordinary way.
  }
  return null;
}

const needsNewToken = (session, now) => !(Number(session.expires_at) * 1000 - now > TOKEN_MARGIN_MS);

/**
 * What became of a session whose token was being renewed while the page opened (`renewal` of the identity): { session } the one to go on with (the renewed one, or the old one when the network was not there:
 * supabase-js tries again by itself), or { signedOut: true } when the service says that it is over.
 */
export async function settleStartupSession(identity) {
  if (!identity?.renewal) return { session: identity?.session || null };
  let answer = null;
  try { answer = await identity.renewal; } catch (error) { answer = { data: { session: null }, error }; }
  const session = answer?.data?.session || null;
  if (session?.user?.id === identity.session?.user?.id && session) return { session };
  const unreachable = answer?.error && (answer.error.name === 'AuthRetryableFetchError' || !(answer.error.status >= 400 && answer.error.status < 500));
  return unreachable ? { session: identity.session } : { signedOut: true };
}

export function isCloudUsername(username) {
  return typeof username === 'string' && username.startsWith(CLOUD_USER_PREFIX);
}

function parseLocalUserRecord(value, expectedUsername) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const record = JSON.parse(value);
    if (
      !record
      || typeof record !== 'object'
      || Array.isArray(record)
      || record.username !== expectedUsername
      || record.authProvider === 'supabase'
      || typeof record.passwordHash !== 'string'
      || !record.passwordHash
    ) return null;
    return record;
  } catch {
    return null;
  }
}

export async function resolveStartupIdentity({
  storage = createRuntimeStorageAdapter(),
  supabase,
  configured,
  loadSupabaseClientModule = loadDefaultSupabaseClientModule,
  sessionTimeoutMs = 5000,
  keptSession = keptSessionOf,
  now = Date.now,
  scheduleTimeout = globalThis.setTimeout,
  clearScheduledTimeout = globalThis.clearTimeout
} = {}) {
  let lastUsername = await storage.getItem('chat_lastUser');

  if (lastUsername && !isCloudUsername(lastUsername)) {
    const savedUser = await storage.getItem(`chatUser_${lastUsername}`);
    if (parseLocalUserRecord(savedUser, lastUsername)) {
      return Object.freeze({
        mode: 'local',
        lastUsername,
        session: null,
        sessionError: null,
        sessionChecked: false,
        safeToReadWorkspace: true
      });
    }
    if (typeof storage.removeItem === 'function') {
      await storage.removeItem('chat_lastUser');
      lastUsername = null;
    } else {
      return Object.freeze({
        mode: 'auth-required',
        lastUsername,
        session: null,
        sessionError: new Error('Cached local identity is incomplete.'),
        sessionChecked: false,
        safeToReadWorkspace: false
      });
    }
  }

  let resolvedSupabase = supabase;
  let resolvedConfigured = configured;
  if (
    typeof resolvedConfigured !== 'boolean'
    || (resolvedConfigured && resolvedSupabase === undefined)
  ) {
    const supabaseClientModule = await loadSupabaseClientModule();
    if (typeof resolvedConfigured !== 'boolean') {
      resolvedConfigured = supabaseClientModule.isSupabaseConfigured();
    }
    if (resolvedConfigured && resolvedSupabase === undefined) {
      resolvedSupabase = supabaseClientModule.getSupabaseClient();
    }
  }

  if (!resolvedConfigured || !resolvedSupabase) {
    return Object.freeze({
      mode: lastUsername ? 'auth-required' : 'anonymous',
      lastUsername: lastUsername || null,
      session: null,
      sessionError: null,
      sessionChecked: false,
      safeToReadWorkspace: !lastUsername
    });
  }

  // A person who comes back after an hour has a token that ran out: renewing it is a question to the network (up to five seconds), and the workspace on this device is theirs whatever the answer is. The page
  // opens with the session it knows, and the renewal goes on behind it (settleStartupSession tells how it ended, before anything is synced).
  const kept = isCloudUsername(lastUsername) ? keptSession(lastUsername) : null;
  if (kept && needsNewToken(kept, now())) {
    const renewal = resolvedSupabase.auth.getSession();
    Promise.resolve(renewal).catch(() => {});
    return Object.freeze({
      mode: 'cloud',
      lastUsername,
      session: kept,
      sessionError: null,
      sessionChecked: true,
      safeToReadWorkspace: true,
      renewal
    });
  }

  const { data, error } = await readSessionWithTimeout(resolvedSupabase.auth, {
    timeoutMs: sessionTimeoutMs,
    scheduleTimeout,
    clearScheduledTimeout
  });
  const session = data?.session || null;
  const sessionUsername = session?.user?.id ? `${CLOUD_USER_PREFIX}${session.user.id}` : null;
  const matchesCachedCloudUser = Boolean(sessionUsername && sessionUsername === lastUsername);

  return Object.freeze({
    mode: matchesCachedCloudUser
      ? 'cloud'
      : sessionUsername
        ? 'cloud-pending'
        : lastUsername
          ? 'auth-required'
          : 'anonymous',
    lastUsername: lastUsername || null,
    session,
    sessionError: error || null,
    sessionChecked: true,
    safeToReadWorkspace: matchesCachedCloudUser || !lastUsername
  });
}
