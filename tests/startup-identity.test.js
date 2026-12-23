import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isCloudUsername,
  keptSessionOf,
  resolveStartupIdentity,
  settleStartupSession
} from '../src/app/auth/startup-identity.js';

const storageWith = (value, { userRecord, removeItem } = {}) => ({
  getItem: async key => {
    if (key === 'chat_lastUser') return value;
    if (key === `chatUser_${value}`) {
      return userRecord === undefined && value && !isCloudUsername(value)
        ? JSON.stringify({ username: value, passwordHash: 'local-password-hash' })
        : userRecord ?? null;
    }
    return null;
  },
  ...(removeItem ? { removeItem } : {})
});

test('local startup identity never asks Supabase for a session', async () => {
  let supabaseModuleLoads = 0;
  const identity = await resolveStartupIdentity({
    storage: storageWith('alice'),
    loadSupabaseClientModule: async () => {
      supabaseModuleLoads += 1;
      throw new Error('local startup must not load Supabase');
    }
  });

  assert.equal(identity.mode, 'local');
  assert.equal(identity.safeToReadWorkspace, true);
  assert.equal(identity.sessionChecked, false);
  assert.equal(supabaseModuleLoads, 0);
});

test('cloud startup identity exposes cached data only after the Supabase user matches', async () => {
  let supabaseModuleLoads = 0;
  let sessionReads = 0;
  const loadSupabaseClientModule = sessionUserId => async () => {
    supabaseModuleLoads += 1;
    return {
      isSupabaseConfigured: () => true,
      getSupabaseClient: () => ({
        auth: {
          getSession: async () => {
            sessionReads += 1;
            return {
              data: { session: { user: { id: sessionUserId } } },
              error: null
            };
          }
        }
      })
    };
  };
  const matching = await resolveStartupIdentity({
    storage: storageWith('supabase:user-1'),
    loadSupabaseClientModule: loadSupabaseClientModule('user-1')
  });
  const mismatch = await resolveStartupIdentity({
    storage: storageWith('supabase:user-1'),
    loadSupabaseClientModule: loadSupabaseClientModule('user-2')
  });

  assert.equal(matching.mode, 'cloud');
  assert.equal(matching.safeToReadWorkspace, true);
  assert.equal(mismatch.mode, 'cloud-pending');
  assert.equal(mismatch.safeToReadWorkspace, false);
  assert.equal(supabaseModuleLoads, 2);
  assert.equal(sessionReads, 2);
});

test('anonymous startup dynamically loads Supabase before deciding whether a session exists', async () => {
  let supabaseModuleLoads = 0;
  let sessionReads = 0;
  const identity = await resolveStartupIdentity({
    storage: storageWith(null),
    loadSupabaseClientModule: async () => {
      supabaseModuleLoads += 1;
      return {
        isSupabaseConfigured: () => true,
        getSupabaseClient: () => ({
          auth: {
            getSession: async () => {
              sessionReads += 1;
              return { data: { session: null }, error: null };
            }
          }
        })
      };
    }
  });

  assert.equal(identity.mode, 'anonymous');
  assert.equal(identity.sessionChecked, true);
  assert.equal(supabaseModuleLoads, 1);
  assert.equal(sessionReads, 1);
});

test('expired cloud session keeps cached cloud data behind the auth boundary', async () => {
  const sessionError = new Error('expired');
  const identity = await resolveStartupIdentity({
    storage: storageWith('supabase:user-1'),
    configured: true,
    supabase: { auth: { getSession: async () => ({ data: { session: null }, error: sessionError }) } }
  });

  assert.equal(identity.mode, 'auth-required');
  assert.equal(identity.safeToReadWorkspace, false);
  assert.equal(identity.sessionError, sessionError);
});

test('dangling local marker is removed before auth and never bypasses Turnstile setup', async () => {
  const removed = [];
  let supabaseModuleLoads = 0;
  const identity = await resolveStartupIdentity({
    storage: storageWith('alice', {
      userRecord: null,
      removeItem: async key => removed.push(key)
    }),
    loadSupabaseClientModule: async () => {
      supabaseModuleLoads += 1;
      return {
        isSupabaseConfigured: () => false,
        getSupabaseClient: () => null
      };
    }
  });

  assert.deepEqual(removed, ['chat_lastUser']);
  assert.equal(identity.mode, 'anonymous');
  assert.equal(identity.safeToReadWorkspace, true);
  assert.equal(supabaseModuleLoads, 1);
});

test('an incomplete local marker cannot be treated as safe when storage cannot clear it', async () => {
  const identity = await resolveStartupIdentity({
    storage: storageWith('alice', { userRecord: '{broken' }),
    loadSupabaseClientModule: async () => assert.fail('unsafe local marker must stop before cloud loading')
  });

  assert.equal(identity.mode, 'auth-required');
  assert.equal(identity.safeToReadWorkspace, false);
  assert.match(identity.sessionError.message, /incomplete/i);
});

test('cloud username classification is strict', () => {
  assert.equal(isCloudUsername('supabase:user-1'), true);
  assert.equal(isCloudUsername('alice'), false);
  assert.equal(isCloudUsername(null), false);
});

test('cloud session lookup has a bounded timeout instead of blocking startup forever', async () => {
  let triggerTimeout;
  const identityPromise = resolveStartupIdentity({
    storage: storageWith(null),
    configured: true,
    supabase: { auth: { getSession: () => new Promise(() => {}) } },
    sessionTimeoutMs: 25,
    scheduleTimeout(callback) {
      triggerTimeout = callback;
      return 1;
    },
    clearScheduledTimeout() {}
  });

  while (!triggerTimeout) await Promise.resolve();
  triggerTimeout();
  const identity = await identityPromise;

  assert.equal(identity.mode, 'anonymous');
  assert.equal(identity.safeToReadWorkspace, true);
  assert.match(identity.sessionError.message, /timed out/i);
});

const NOW = 1_800_000_000_000;
const sessionOf = (id, leftMs) => ({ access_token: 'a', refresh_token: 'r', expires_at: Math.round((NOW + leftMs) / 1000), user: { id } });
const resolveWith = (kept, getSession) => resolveStartupIdentity({
  storage: storageWith('supabase:u1'), configured: true, supabase: { auth: { getSession } }, keptSession: () => kept, now: () => NOW
});

test('a token that ran out is renewed behind the page: the workspace of its owner opens without waiting for the network', async () => {
  let answer;
  const identity = await resolveWith(sessionOf('u1', -1_000), () => new Promise((resolve) => { answer = resolve; }));
  assert.equal(identity.mode, 'cloud');
  assert.equal(identity.safeToReadWorkspace, true);
  assert.equal(identity.session.user.id, 'u1');
  const fresh = sessionOf('u1', 3_600_000);
  answer({ data: { session: fresh }, error: null });
  assert.deepEqual(await settleStartupSession(identity), { session: fresh }, 'what is synced uses the renewed one');
});

test('a token that is still good, and one that is not kept, are asked for the ordinary way', async () => {
  const good = sessionOf('u1', 3_000_000);
  const identity = await resolveWith(good, async () => ({ data: { session: good }, error: null }));
  assert.equal(identity.renewal, undefined);
  assert.deepEqual(await settleStartupSession(identity), { session: good });
  const none = await resolveWith(null, async () => ({ data: { session: null }, error: null }));
  assert.equal(none.mode, 'auth-required');
  assert.equal(none.safeToReadWorkspace, false);
});

test('a session that is over sends the person to the sign-in page; a network that is away does not', async () => {
  const old = sessionOf('u1', -1_000);
  const ended = async (answer) => settleStartupSession(await resolveWith(old, answer));
  assert.deepEqual(await ended(async () => ({ data: { session: null }, error: Object.assign(new Error('Invalid Refresh Token'), { name: 'AuthApiError', status: 400 }) })), { signedOut: true });
  assert.deepEqual(await ended(async () => ({ data: { session: null }, error: null })), { signedOut: true });
  assert.deepEqual(await ended(async () => ({ data: { session: null }, error: Object.assign(new Error('fetch failed'), { name: 'AuthRetryableFetchError', status: 0 }) })), { session: old });
  assert.deepEqual(await ended(async () => { throw new TypeError('Failed to fetch'); }), { session: old });
  assert.deepEqual(await ended(async () => ({ data: { session: sessionOf('someone-else', 3_600_000) }, error: null })), { signedOut: true }, 'never the workspace of another account');
});

test('the kept session is found only for its own account, and what cannot be read is no session', () => {
  const store = (entries) => ({ length: entries.length, key: (index) => entries[index][0], getItem: (key) => entries.find((entry) => entry[0] === key)[1] });
  const kept = sessionOf('u1', 0);
  assert.deepEqual(keptSessionOf('supabase:u1', store([['other', '1'], ['sb-abc-auth-token', JSON.stringify(kept)]])), kept);
  assert.equal(keptSessionOf('supabase:u2', store([['sb-abc-auth-token', JSON.stringify(kept)]])), null);
  assert.equal(keptSessionOf('supabase:u1', store([['sb-abc-auth-token', '{']])), null);
  assert.equal(keptSessionOf('supabase:u1', store([['sb-abc-auth-token', JSON.stringify({ user: { id: 'u1' } })]])), null, 'without a token there is nothing to renew');
  assert.equal(keptSessionOf('supabase:u1', undefined), null);
});
