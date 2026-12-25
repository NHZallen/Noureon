import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';

import { createApp } from '../../server/app.js';
import { createTokenVerifier } from '../../server/auth.js';
import { loadConfig } from '../../server/config.js';
import { PROTOCOL_VERSION } from '../../server/protocol.js';
import { createSessionKeys } from '../../server/session-keys.js';

const URL_ = 'https://project.supabase.example';
const USER = '123e4567-e89b-12d3-a456-426614174000';
const RUN_ID = '323e4567-e89b-12d3-a456-426614174000';
const NOW = Date.parse('2026-12-25T00:00:00Z');
const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const other = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = { ...pair.publicKey.export({ format: 'jwk' }), kid: 'key-1', alg: 'ES256', use: 'sig' };
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const claims = { iss: `${URL_}/auth/v1`, sub: USER, aud: 'authenticated', role: 'authenticated', email: 'Person@Example.com', iat: NOW / 1000 - 60, exp: NOW / 1000 + 3000 };
const tokenOf = (change = {}, { header = {}, key = pair.privateKey } = {}) => {
  const body = `${encode({ alg: 'ES256', kid: 'key-1', typ: 'JWT', ...header })}.${encode({ ...claims, ...change })}`;
  return `${body}.${sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
};
const jwks = (keys = [jwk]) => new Response(JSON.stringify({ keys }), { status: 200 });

test('a token that is right names its person; anything off is not vouched for', async () => {
  let clock = NOW;
  const asked = [];
  const keys = createSessionKeys({ supabaseUrl: `${URL_}/`, now: () => clock, fetchImpl: async (url) => { asked.push(url); return jwks([jwk, { kty: 'RSA', kid: 'rsa', n: 'x', e: 'AQAB' }, null]); } });
  assert.equal(keys.read(tokenOf()), null, 'no keys yet');
  await keys.refresh();
  assert.deepEqual(asked, [`${URL_}/auth/v1/.well-known/jwks.json`]);
  assert.deepEqual(keys.read(tokenOf()), { id: USER, email: 'Person@Example.com' });
  assert.equal(keys.read(tokenOf({ aud: ['authenticated', 'x'] })).id, USER);

  const good = tokenOf();
  const [head, , signature] = good.split('.');
  const bad = {
    'signed by someone else': tokenOf({}, { key: other.privateKey }),
    'another key': tokenOf({}, { header: { kid: 'key-2' } }),
    'no signature wanted': `${encode({ alg: 'none', kid: 'key-1' })}.${encode(claims)}.`,
    'the algorithm of a shared secret': tokenOf({}, { header: { alg: 'HS256' } }),
    'claims changed after signing': `${head}.${encode({ ...claims, sub: '923e4567-e89b-12d3-a456-426614174000' })}.${signature}`,
    'run out': tokenOf({ exp: NOW / 1000 - 1 }),
    'no end': tokenOf({ exp: undefined }),
    'not yet': tokenOf({ nbf: NOW / 1000 + 600 }),
    'made in the future': tokenOf({ iat: NOW / 1000 + 600 }),
    'another project': tokenOf({ iss: 'https://other.supabase.example/auth/v1' }),
    'another audience': tokenOf({ aud: 'anon' }),
    'the key of the service': tokenOf({ role: 'service_role' }),
    'nobody': tokenOf({ sub: undefined }),
    'more parts': `${good}.x`,
    'no token': '',
    'not a token': 'abc.def.ghi'
  };
  for (const [what, token] of Object.entries(bad)) assert.equal(keys.read(token), null, what);
  clock = NOW + 31 * 60_000;
  assert.equal(keys.read(tokenOf({ exp: NOW / 1000 + 9000 })), null, 'keys that were not read again are not trusted for ever');
});

test('the keys are read again; one that is taken back counts no more, and a failure keeps the ones there are', async () => {
  let answer = () => jwks();
  let repeat = null;
  const said = [];
  const keys = createSessionKeys({ supabaseUrl: URL_, now: () => NOW, fetchImpl: async () => answer(), log: (event) => said.push(event), setRepeating: (work, ms) => { repeat = { work, ms }; return 7; }, clearRepeating: (id) => said.push(`stopped ${id}`) });
  keys.start();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(repeat.ms, 10 * 60_000);
  assert.equal(keys.read(tokenOf()).id, USER);
  answer = () => { throw new Error('offline'); };
  await keys.refresh();
  assert.equal(keys.read(tokenOf()).id, USER);
  assert.deepEqual(said, ['session_keys_failed']);
  answer = () => jwks([]);
  await keys.refresh();
  assert.equal(keys.read(tokenOf()), null);
  keys.stop();
  assert.equal(said.at(-1), 'stopped 7');
});

const withKeys = async () => {
  const keys = createSessionKeys({ supabaseUrl: URL_, now: () => NOW, fetchImpl: async () => jwks() });
  await keys.refresh();
  return keys;
};

test('quick: the signature is enough to begin, the service is asked beside it, and a token it refuses is never taken on its signature again', async () => {
  let release = null;
  let status = 200;
  const asks = [];
  const verify = createTokenVerifier({
    supabaseUrl: URL_, anonKey: 'k', now: () => NOW, sessionKeys: await withKeys(),
    fetchImpl: async () => { asks.push(1); await new Promise((resolve) => { release = resolve; }); return new Response(status === 200 ? JSON.stringify({ id: USER }) : '{}', { status }); }
  });
  const token = tokenOf();
  const quick = await verify.quick(token);
  assert.deepEqual(quick.user, { id: USER, email: 'person@example.com' });
  assert.equal(asks.length, 1, 'asked, and not waited for');
  release();
  assert.equal(await quick.confirmed, true);
  assert.equal((await verify.quick(token)).user.id, USER);
  assert.equal(asks.length, 1, 'the word of the service is kept for a minute');

  status = 401;
  const signedOut = tokenOf({ session_id: 'b' });
  const second = await verify.quick(signedOut);
  assert.equal(second.user.id, USER);
  release();
  assert.equal(await second.confirmed, false);
  const third = verify.quick(signedOut);
  await new Promise((resolve) => setImmediate(resolve));
  release();
  assert.equal((await third).user, null);
});

test('quick without a signature it can read is the old way: the service is waited for; and when it cannot be reached only a right signature stands', async () => {
  const plain = createTokenVerifier({ supabaseUrl: URL_, anonKey: 'k', now: () => NOW, fetchImpl: async () => new Response(JSON.stringify({ id: USER }), { status: 200 }) });
  assert.equal((await plain.quick('some-opaque-token')).user.id, USER);
  assert.equal((await plain.quick('')).user, null);
  const offline = createTokenVerifier({ supabaseUrl: URL_, anonKey: 'k', now: () => NOW, sessionKeys: await withKeys(), fetchImpl: async () => { throw new Error('offline'); } });
  await assert.rejects(() => offline.quick('some-opaque-token'), (error) => error.code === 'auth_unreachable');
  await assert.rejects(() => offline(tokenOf()), (error) => error.code === 'auth_unreachable', 'everything else still asks');
  const quick = await offline.quick(tokenOf());
  assert.deepEqual([quick.user.id, await quick.confirmed], [USER, true]);
});

test('a reply begun with the token of someone who signed out is stopped as soon as that is known, and other addresses never take a signature alone', async () => {
  const config = loadConfig({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'anon', SOURCE_COMMIT: 'abc' });
  let release = null;
  const log = [];
  const runs = { start: async ({ userId }) => { log.push(['start', userId]); return RUN_ID; }, stop: async (args) => { log.push(['stop', args.userId, args.runId]); return true; }, get: async () => null };
  const fetchImpl = async () => { await new Promise((resolve) => { release = resolve; }); return new Response('{}', { status: 401 }); };
  const server = createServer(createApp({ config, fetchImpl, runs, sessionKeys: await withKeys(), now: () => NOW, log: () => {} }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenOf()}` };
  const body = JSON.stringify({ protocol: PROTOCOL_VERSION, clientVersion: '20.4.1', conversationId: USER, assistantMessageId: '223e4567-e89b-12d3-a456-426614174001', sequence: 1, model: { provider: 'openrouter', id: 'm', info: { name: 'M' } }, request: { history: [], currentMessage: { parts: [{ text: 'hi' }] }, systemInstruction: '', language: 'en' }, tools: { webSearch: 'off', advanced: false }, secrets: { providerKey: 'sk-live-provider-key-value' } });
  try {
    const started = await fetch(`${base}/v1/runs`, { method: 'POST', headers, body });
    assert.equal(started.status, 202, 'begun before the service answered');
    assert.deepEqual(log, [['start', USER]]);
    release();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(log, [['start', USER], ['stop', USER, RUN_ID]]);
    const who = fetch(`${base}/v1/whoami`, { headers: { Authorization: `Bearer ${tokenOf({ session_id: 'c' })}` } });
    await new Promise((resolve) => setTimeout(resolve, 30));
    release();
    assert.equal((await who).status, 401, 'it waited for the service');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
