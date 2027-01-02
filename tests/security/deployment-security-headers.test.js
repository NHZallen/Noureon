import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { EXTENSION_ORIGINS } from '../../src/app/runtime/side-panel/panel-place.js';

const vercelConfig = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));

const getGlobalHeaders = () => {
  const globalRule = vercelConfig.headers?.find((rule) => rule.source === '/((?!space-frame\\.html|panel$).*)');
  return Object.fromEntries((globalRule?.headers || []).map(({ key, value }) => [key, value]));
};

test('the shared rule enforces the CSP on every host of the app, and keeps reporting what it blocks (audit L-3, NOU-51; enforced everywhere since 2026-11-13)', () => {
  const headers = getGlobalHeaders();
  const policy = headers['Content-Security-Policy'];

  assert.equal(typeof policy, 'string');
  assert.equal('Content-Security-Policy-Report-Only' in headers, false);
  for (const directive of [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "worker-src 'self' blob:"
  ]) {
    assert.match(policy, new RegExp(directive.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  // The staging host has no rule of its own any more (it used to be the only one that enforced): one policy for the app, the sandbox host has its own.
  assert.equal(vercelConfig.headers.some((rule) => rule.has?.some((condition) => condition.value === 'staging.noureon.com')), false);
  // (The page in the side panel of the extension has the same one, except for who may frame it.)
  assert.deepEqual(vercelConfig.headers.filter((entry) => entry.headers.some((header) => header.key === 'Content-Security-Policy' && /^default-src 'self'/.test(header.value))).map((entry) => entry.source), ['/((?!space-frame\\.html|panel$).*)', '/panel']);
});

test('the page of the side panel has every header of the app, and only the extension may frame it', () => {
  const app = getGlobalHeaders();
  const panel = Object.fromEntries(vercelConfig.headers.find((rule) => rule.source === '/panel').headers.map(({ key, value }) => [key, value]));
  const { 'X-Frame-Options': never, ...rest } = app;
  assert.equal(never, 'DENY');
  assert.deepEqual(panel, { ...rest, 'Content-Security-Policy': app['Content-Security-Policy'].replace("frame-ancestors 'none'", `frame-ancestors ${EXTENSION_ORIGINS.join(' ')}`) });
  const general = new RegExp('^/((?!space-frame\\.html|panel$).*)$');
  assert.equal(general.test('/panel'), false);
  for (const path of ['/', '/panels', '/panel/x', '/projects']) assert.equal(general.test(path), true, path);
  // The id of the one that is loaded by hand comes from the key in its manifest.
  const { key } = JSON.parse(readFileSync(new URL('../../extension/manifest.json', import.meta.url), 'utf8'));
  const id = [...createHash('sha256').update(Buffer.from(key, 'base64')).digest().subarray(0, 16)].map((byte) => String.fromCharCode(97 + (byte >> 4), 97 + (byte & 15))).join('');
  assert.equal(EXTENSION_ORIGINS.includes(`chrome-extension://${id}`), true);
});

test('the policy lets the page compile WebAssembly (font embedding) and nothing runs from the page itself', () => {
  const policy = getGlobalHeaders()['Content-Security-Policy'];
  // Google's file picker and its sign-in (the sources of a project) are the only scripts from elsewhere besides Turnstile.
  assert.match(policy, /script-src 'self' 'wasm-unsafe-eval' https:\/\/challenges\.cloudflare\.com https:\/\/apis\.google\.com https:\/\/accounts\.google\.com\/gsi\/client;/);
  assert.doesNotMatch(policy, /'unsafe-eval'|script-src[^;]*'unsafe-inline'/);
});

test('the pages carry no inline script or handler, so a policy that forbids them breaks nothing', () => {
  const scripts = [...readFileSync(new URL('../../index.html', import.meta.url), 'utf8').matchAll(/<script\b([^>]*)>/gi)].map((match) => match[1]);
  assert.ok(scripts.length >= 3);
  for (const attributes of scripts) assert.match(attributes, /\bsrc=/, `an inline script: <script${attributes}>`);
  assert.doesNotMatch(readFileSync(new URL('../../index.html', import.meta.url), 'utf8'), /<[^>]*\son[a-z]+\s*=|href\s*=\s*["']javascript:/i);
});

test('the CSP covers current provider, auth, verification, P2P and server transports', () => {
  const policy = getGlobalHeaders()['Content-Security-Policy'];

  for (const source of [
    'https://api.noureon.com',
    'https://generativelanguage.googleapis.com',
    'https://openrouter.ai',
    'https://clctveoosifoapbafhrl.supabase.co',
    'wss://clctveoosifoapbafhrl.supabase.co',
    'https://nnousccvghbkucloewrs.supabase.co',
    'wss://nnousccvghbkucloewrs.supabase.co',
    'https://challenges.cloudflare.com',
    'https://0.peerjs.com',
    'wss://0.peerjs.com'
  ]) {
    assert.equal(policy.includes(source), true, `CSP should include ${source}`);
  }
});

test('deployment sends basic browser security headers without disabling local camera and microphone features', () => {
  const headers = getGlobalHeaders();

  assert.equal(headers['Strict-Transport-Security'], 'max-age=31536000');
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.equal(headers['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.equal(headers['Permissions-Policy'], 'camera=(self), microphone=(self), geolocation=(self)');
});

test('the CSP says where to report, and the reports keep only the kind of each one (audit 2026-10-18, L-3)', async () => {
  const headers = getGlobalHeaders();
  assert.match(headers['Content-Security-Policy'], /report-uri \/api\/csp-report; report-to csp$/);
  assert.equal(headers['Reporting-Endpoints'], 'csp="/api/csp-report"');
  const { readReports } = await import('../../api/csp-report.js');
  const old = readReports(JSON.stringify({ 'csp-report': { 'document-uri': 'https://noureon.com/chat/abc?q=secret', 'violated-directive': 'script-src-elem', 'blocked-uri': 'https://evil.example/x.js?token=1' } }));
  assert.deepEqual(old, [{ directive: 'script-src-elem', blocked: 'https://evil.example', page: '/chat/abc', disposition: '' }]);
  const fresh = readReports(JSON.stringify([{ type: 'csp-violation', body: { documentURL: 'https://noureon.com/', effectiveDirective: 'script-src', blockedURL: 'wasm-eval', disposition: 'report' } }]));
  assert.deepEqual(fresh, [{ directive: 'script-src', blocked: 'wasm-eval', page: '/', disposition: 'report' }]);
  assert.deepEqual(readReports('not json'), []);
});
