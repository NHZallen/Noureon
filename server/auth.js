// Who is asking. The browser's sign-in token is checked by asking the sign-in service itself (it knows when a token was revoked), and the
// answer is kept for a minute so a burst of requests does not become a burst of questions. Only the person's id is kept, under a
// hash of the token, never the token.
// Before a reply is started nobody waits for that answer: `verify.quick` reads the signature of the token here (server/session-keys.js) and asks the service beside it.

import { createHash } from 'node:crypto';

const CACHE_MS = 60_000;
const MAX_CACHE = 2000;

export const bearerToken = (header) => {
  const match = /^Bearer\s+([A-Za-z0-9._~+/=-]{20,4096})$/.exec(String(header || '').trim());
  return match ? match[1] : '';
};

/** The person of an answer or of a token: { id, email }, or null when it names nobody. */
function personOf(body) {
  const id = typeof body?.id === 'string' && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : '';
  if (!id) return null;
  // The address of the account (the connectors that are open to some accounts only, and the waitlist, need it): lower case, or empty when the sign-in service gives none that can be used.
  const email = typeof body?.email === 'string' && /^[^\s<>,;"]{1,64}@[^\s<>,;"]{1,255}$/.test(body.email) ? body.email.toLowerCase() : '';
  return Object.freeze({ id, email });
}

// The ways of signing in that a person does themselves, as the sign-in service names them in a token (`amr`). A renewed token keeps the time of the sign-in.
const SIGN_INS = new Set(['password', 'oauth', 'otp', 'magiclink', 'sso/saml', 'web3', 'passkey', 'totp']);
/** When the person of a token signed in (ms, 0 when it does not say), and in which session. Only for a token that was checked already: nothing is checked here. */
export function signInOf(token) {
  let claims = null;
  try { claims = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8')); } catch { /* not a token of ours */ }
  const times = (Array.isArray(claims?.amr) ? claims.amr : []).filter((one) => SIGN_INS.has(one?.method) && Number.isFinite(one.timestamp)).map((one) => one.timestamp * 1000);
  const session = typeof claims?.session_id === 'string' && /^[0-9a-f-]{36}$/i.test(claims.session_id) ? claims.session_id.toLowerCase() : '';
  return { at: Math.max(0, ...times), session };
}

const keep = (map, key, value) => {
  if (map.size >= MAX_CACHE) map.delete(map.keys().next().value);
  map.set(key, value);
};

export function createTokenVerifier({ supabaseUrl, anonKey, fetchImpl = fetch, now = Date.now, sessionKeys = null }) {
  const known = new Map();
  // Tokens the service said no to: their signature may still be right (the person signed out), and counts for nothing.
  const refused = new Map();
  const keyOf = (token) => createHash('sha256').update(token).digest('hex');
  async function verify(token) {
    if (!token) return null;
    const key = keyOf(token);
    const hit = known.get(key);
    if (hit && hit.until > now()) return hit.user;
    let response;
    try {
      response = await fetchImpl(`${supabaseUrl}/auth/v1/user`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000)
      });
    } catch {
      // The sign-in service could not be reached: nobody is let in on a guess.
      const error = new Error('auth service unreachable');
      error.code = 'auth_unreachable';
      throw error;
    }
    if (response.status === 401 || response.status === 403) {
      keep(refused, key, true);
      return null;
    }
    if (!response.ok) {
      const error = new Error(`auth service answered ${response.status}`);
      error.code = 'auth_unreachable';
      throw error;
    }
    const body = await response.json().catch(() => null);
    const user = personOf(body);
    if (!user) return null;
    keep(known, key, { user, until: now() + CACHE_MS });
    return user;
  }
  /**
   * Who is asking, without waiting for the sign-in service when the signature of the token already says it: { user, confirmed }. `confirmed` is the service's own word, a moment later
   * (false: the token was revoked, and what was begun for it is to be stopped). When the service cannot be reached the signature stands: the token is genuine and has not run out.
   */
  verify.quick = async (token) => {
    const key = token ? keyOf(token) : '';
    const hit = known.get(key);
    const user = !token || refused.has(key) || (hit && hit.until > now()) ? null : personOf(sessionKeys?.read(token));
    if (!user) return { user: await verify(token), confirmed: Promise.resolve(true) };
    return { user, confirmed: verify(token).then((asked) => asked?.id === user.id, () => true) };
  };
  return verify;
}
