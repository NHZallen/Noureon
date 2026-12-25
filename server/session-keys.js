// The sign-in service signs each session token with its own key and publishes the public half (`/.well-known/jwks.json`). With that half this server can tell by itself, in under a
// millisecond, that a token is genuine, whose it is and that it has not run out: asking the service took 0.4 s before each reply (2026-12-25). What a signature cannot tell is that the
// person signed out in the meantime, so the service is still asked, beside the work (server/auth.js `quick`). A token this module cannot vouch for is not refused here: `read` answers
// null and the service is asked as before.

import { createPublicKey, verify as verifySignature } from 'node:crypto';

const READ_EVERY_MS = 10 * 60_000;
// Keys not read again for this long (the service could not be reached) are no longer used.
const KEPT_MS = 30 * 60_000;
const CLOCK_MS = 60_000;

const partOf = (text) => {
  const value = JSON.parse(Buffer.from(text, 'base64url').toString('utf8'));
  return value && typeof value === 'object' ? value : {};
};

export function createSessionKeys({ supabaseUrl, fetchImpl = fetch, now = Date.now, log = (..._said) => {}, setRepeating = (work, ms) => setInterval(work, ms), clearRepeating = (timer) => clearInterval(timer) }) {
  const issuer = `${String(supabaseUrl || '').replace(/\/+$/, '')}/auth/v1`;
  let keys = new Map();
  let readAt = -Infinity;
  let timer = null;

  async function refresh() {
    try {
      const response = await fetchImpl(`${issuer}/.well-known/jwks.json`, { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`answered ${response.status}`);
      const body = await response.json();
      const found = new Map();
      for (const key of Array.isArray(body?.keys) ? body.keys : []) {
        if (key?.kty === 'EC' && key.crv === 'P-256' && typeof key.kid === 'string' && (!key.alg || key.alg === 'ES256')) found.set(key.kid, createPublicKey({ key: { kty: 'EC', crv: key.crv, x: key.x, y: key.y }, format: 'jwk' }));
      }
      keys = found;
      readAt = now();
    } catch (error) {
      log('session_keys_failed', { message: String(error?.message || '').slice(0, 120) });
    }
  }

  return {
    refresh,
    /** Whose token this is, { id, email }, when its signature, its times and its issuer are right; else null (which only means: ask the service). */
    read(token) {
      if (now() - readAt > KEPT_MS) return null;
      try {
        const [head, body, signature, ...more] = String(token || '').split('.');
        if (!signature || more.length) return null;
        const header = partOf(head);
        const key = header.alg === 'ES256' && typeof header.kid === 'string' ? keys.get(header.kid) : null;
        if (!key || !verifySignature('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))) return null;
        const claims = partOf(body);
        const audience = [].concat(claims.aud);
        const right = claims.iss === issuer && audience.includes('authenticated') && claims.role === 'authenticated'
          && Number.isFinite(claims.exp) && claims.exp * 1000 > now()
          && (claims.nbf === undefined || claims.nbf * 1000 <= now() + CLOCK_MS) && (claims.iat === undefined || claims.iat * 1000 <= now() + CLOCK_MS);
        return right && typeof claims.sub === 'string' ? { id: claims.sub, email: claims.email } : null;
      } catch {
        return null;
      }
    },
    start() {
      void refresh();
      timer = setRepeating(() => { void refresh(); }, READ_EVERY_MS);
      timer?.unref?.();
    },
    stop() {
      if (timer) clearRepeating(timer);
      timer = null;
    }
  };
}
