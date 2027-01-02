import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { initializePanelLoginPage, signInProblem } from '../src/app/auth/panel-login-page.js';
import { PANEL_LOGIN_CHANNEL, leaveForGoogle, panelLoginDevice, takeOwnSignIn, waitForOwnSignIn } from '../src/app/auth/panel-login-route.js';
import { PANEL_LOGIN_TEXTS } from '../src/app/auth/panel-login-texts.js';

// The sign-in to the browser extension in a tab of its own (docs/superpowers/specs/2027-01-02-browser-extension-design.md).

const DEVICE = '223e4567-e89b-12d3-a456-426614174001';
const tokenOf = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
const person = (id, providers = ['email']) => ({ id, email: `${id}@example.test`, app_metadata: { providers } });
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

function open({ providers, answer = { ok: true, status: 200 }, signsInAs = 'ann', error = null, path = `/panel-login?device=${DEVICE}`, site, from = null } = {}) {
  const window = new Window({ url: `https://noureon.com${path}` });
  window.document.body.innerHTML = '<div id="app"></div>';
  const heard = [];
  window.BroadcastChannel = class { constructor(name) { this.name = name; } postMessage(data) { heard.push([this.name, data]); } close() {} };
  window.close = () => {};
  const calls = [];
  const fresh = { access_token: 'fresh', user: { id: signsInAs } };
  const auth = {
    async signInWithPassword(given) { calls.push(['password', given.email, given.password]); return error ? { data: {}, error } : { data: { session: fresh }, error: null }; },
    async signInWithOAuth(given) { calls.push(['google', given.options.queryParams.prompt, given.options.redirectTo]); return { error: null }; },
    async getSession() { return { data: { session: from } }; },
    async signOut(given) { calls.push(['out', given.scope]); }
  };
  const fetch = async (url, options) => { calls.push(['connect', new URL(url).pathname, options.headers.Authorization, JSON.parse(options.body)]); return answer; };
  const deps = { site: site === undefined ? { user: person('ann', providers), access_token: tokenOf({ session_id: 'the-site' }) } : site, signIn: { auth }, fetch, turnstile: { enabled: false, getToken: () => '', reset() {}, mount: async () => true } };
  return { window, calls, heard, find: (selector) => window.document.querySelector(selector), ready: initializePanelLoginPage({ window, document: window.document, device: DEVICE, deps }) };
}

test('with the password this computer is connected, for the session of the website, and the panel hears of it', async () => {
  const page = open();
  await page.ready;
  assert.equal(page.find('.rp-google'), null, 'only the ways this account has');
  page.find('#panel-login-password').value = 'pw';
  page.find('form').dispatchEvent(new page.window.Event('submit', { cancelable: true }));
  await settle();
  assert.deepEqual(page.calls[0], ['password', 'ann@example.test', 'pw']);
  assert.deepEqual(page.calls[1].slice(0, 3), ['connect', '/v1/computer/connect', 'Bearer fresh']);
  assert.deepEqual([page.calls[1][3].device, page.calls[1][3].session], [DEVICE, 'the-site']);
  assert.deepEqual(page.calls[2], ['out', 'local'], 'the sign-in was for this only');
  assert.deepEqual(page.heard, [[PANEL_LOGIN_CHANNEL, { device: DEVICE }]]);
});

test('a wrong password, another account or a server that says no connects nothing', async () => {
  for (const [options, key] of [[{ error: { code: 'invalid_credentials' } }, 'wrong'], [{ signsInAs: 'bob' }, 'other'], [{ answer: { ok: false, status: 401 } }, 'failed'], [{ answer: { ok: false, status: 429 } }, 'often']]) {
    const page = open(options);
    await page.ready;
    page.find('#panel-login-password').value = 'pw';
    page.find('form').dispatchEvent(new page.window.Event('submit', { cancelable: true }));
    await settle();
    assert.deepEqual(page.heard, [], key);
    const language = page.window.document.documentElement.lang;
    assert.equal(page.find('.rp-status').textContent, PANEL_LOGIN_TEXTS[language][key].replace('{email}', 'ann@example.test'));
  }
  assert.equal(signInProblem({ message: 'captcha protection: request disallowed' }), 'captchaFailed');
});

test('Google asks for the account again and comes back to the front page, which knows what it is for', async () => {
  const page = open({ providers: ['google'] });
  await page.ready;
  assert.equal(page.find('form'), null);
  page.find('.rp-google').click();
  await settle();
  assert.deepEqual(page.calls, [['google', 'select_account', 'https://noureon.com']]);
  const store = new Map();
  const at = (pathname, { search = '', hash = '' } = {}) => ({ location: { pathname, search, hash }, sessionStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) } });
  assert.equal(panelLoginDevice(at('/', { hash: '#access_token=x' })), '', 'a sign-in of the website itself');
  leaveForGoogle(at('/panel-login'), DEVICE, () => 1000);
  assert.equal(panelLoginDevice(at('/', { hash: '#access_token=x' }), () => 2000), DEVICE);
  assert.equal(panelLoginDevice(at('/', { search: '?error=access_denied' }), () => 2000), DEVICE);
  assert.equal(panelLoginDevice(at('/'), () => 2000), '', 'the person went back to the website');
  assert.equal(panelLoginDevice(at('/', { hash: '#access_token=x' }), () => 1000 + 3600_000), '');
  assert.equal(panelLoginDevice(at('/panel-login', { search: `?device=${DEVICE}` })), DEVICE);
  waitForOwnSignIn(at('/panel'), () => 1000);
  assert.deepEqual([takeOwnSignIn(at('/panel'), () => 2000), takeOwnSignIn(at('/panel'), () => 2000)], [true, false], 'one sign-in of the website counts for the extension, once');
});
