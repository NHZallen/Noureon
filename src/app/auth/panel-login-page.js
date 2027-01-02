// noureon.com/panel-login: the person signs in to the browser extension (panel-login-route.js), in the look of the pages of a forgotten password. The sign-in is one of its own: with it the server is told that this
// computer may be worked (POST /v1/computer/connect takes only one made just now), then it is ended. The website stays signed in as it is, and it has to be the same account.
import { detectSystemLanguage, readLastUiLanguage } from '../runtime/features/login-language.js';
import { createTurnstileClient } from '../runtime/security/turnstile-client.js';
import { DEFAULT_SERVER_API_URL } from '../runtime/server-reply/server-url.js';
import { computerName } from '../runtime/side-panel/computer-name.js';
import { html } from '../ui/dom/safe-html.js';
import { setButtonBusy } from '../ui/motion/busy-button.js';
import { PANEL_LOGIN_CHANNEL, PANEL_LOGIN_ROUTE, arrivedFromGoogle, leaveForGoogle } from './panel-login-route.js';
import { PANEL_LOGIN_TEXTS } from './panel-login-texts.js';
import { openPasswordRecovery } from './password-recovery-route.js';
import { keptSessionOf } from './startup-identity.js';
import { createSeparateSignIn } from './supabase-client.js';

const CHECK = 'panel-login';
const CLOSE_MS = 1500;

/** What went wrong, as a key of the words. */
export function signInProblem(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  if (code === 'invalid_credentials' || /invalid login/i.test(message)) return 'wrong';
  if (/captcha/i.test(`${code} ${message}`)) return 'captchaFailed';
  if (error?.status === 429 || /rate.?limit/i.test(`${code} ${message}`)) return 'often';
  if (error?.name === 'AuthRetryableFetchError' || /failed to fetch|network/i.test(message)) return 'network';
  return 'failed';
}
const sessionIdOf = (token) => { try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).session_id || ''; } catch { return ''; } };

// `deps`: stand-ins for the tests.
export async function initializePanelLoginPage({ window, document, device, deps = {} }) {
  const language = readLastUiLanguage() || detectSystemLanguage() || 'zh-TW';
  const words = PANEL_LOGIN_TEXTS[language];
  const site = deps.site !== undefined ? deps.site : keptSessionOf('', window.localStorage);
  // (Not signed in to the website at all: there is where to begin.)
  if (!site) { window.location.replace('/#login-section'); return; }
  const email = site.user.email || '';
  const auth = (deps.signIn || createSeparateSignIn()).auth;
  const fetchImpl = deps.fetch || window.fetch.bind(window);
  const turnstile = deps.turnstile || createTurnstileClient({ window, document });
  const ways = site.user.app_metadata?.providers || [];
  const [byGoogle, byPassword] = [!ways.includes('email') || ways.includes('google'), ways.includes('email') || !ways.includes('google')];

  document.documentElement.lang = language;
  document.title = words.title;
  document.getElementById('app').innerHTML = html`<div class="rp-page">
    <header class="rp-header"><span class="rp-brand"><img src="/logo-mark.webp" alt="" width="28" height="28"><span>Noureon</span></span></header>
    <main class="rp-main"><section class="rp-col">
      <h1 class="rp-title">${words.title}</h1>
      <p class="rp-sub">${email}</p>
      ${byPassword ? html`<form novalidate>
        <input type="email" autocomplete="username" value="${email}" hidden>
        <label for="panel-login-password" class="rp-label">${words.password}</label>
        <input id="panel-login-password" type="password" autocomplete="current-password" class="rp-field" placeholder="${words.password}">
        <button type="submit" class="rp-button">${words.signIn}</button>
      </form>` : ''}
      ${byPassword && byGoogle ? html`<p class="rp-or">${words.or}</p>` : ''}
      ${byGoogle ? html`<button type="button" class="rp-button rp-google${byPassword ? ' is-second' : ''}"><img src="/google-g-logo-small.png" alt="" width="20" height="20"><span>${words.google}</span></button>` : ''}
      ${byPassword ? html`<button type="button" class="rp-text rp-forgot">${words.forgot}</button>` : ''}
      <p class="rp-status" role="status" aria-live="polite" data-type="error" hidden></p>
    </section></main>
  </div>`;
  const find = (selector) => document.querySelector(`.rp-page ${selector}`);
  const [form, field, google] = [find('form'), find('#panel-login-password'), find('.rp-google')];
  const status = find('.rp-status');
  const say = (key) => { status.textContent = (words[key] || '').replace('{email}', email); status.hidden = !key; };

  async function connect(session) {
    let problem = '';
    if (session.user.id !== site.user.id) problem = 'other';
    else {
      const answer = await fetchImpl(`${DEFAULT_SERVER_API_URL}/v1/computer/connect`, { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ device, name: computerName(window), session: sessionIdOf(site.access_token) }) }).catch(() => null);
      problem = !answer ? 'network' : answer.status === 429 ? 'often' : answer.ok ? '' : 'failed';
    }
    await Promise.resolve(auth.signOut({ scope: 'local' })).catch(() => {});
    if (problem) { say(problem); return; }
    const channel = new window.BroadcastChannel(PANEL_LOGIN_CHANNEL);
    channel.postMessage({ device });
    channel.close();
    find('.rp-col').innerHTML = html`<h1 class="rp-title">${words.done}</h1><p class="rp-sub">${words.back}</p>`;
    window.setTimeout(() => window.close(), CLOSE_MS);
  }

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = find('form .rp-button');
    if (!field.value) { field.focus(); return; }
    const captchaToken = turnstile.getToken(CHECK) || undefined;
    if (turnstile.enabled && !captchaToken) { say('captcha'); return; }
    say('');
    setButtonBusy(button, true);
    button.disabled = true;
    const { data, error } = await auth.signInWithPassword({ email, password: field.value, options: { captchaToken } });
    turnstile.reset(CHECK);
    if (error || !data?.session) say(signInProblem(error)); else await connect(data.session);
    setButtonBusy(button, false);
    button.disabled = false;
  });
  google?.addEventListener('click', async () => {
    say('');
    google.disabled = true;
    leaveForGoogle(window, device);
    const { error } = await auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account', login_hint: email } } });
    if (error) { google.disabled = false; say(signInProblem(error)); }
  });
  find('.rp-forgot')?.addEventListener('click', () => openPasswordRecovery(window, { email, language }));

  // Back from Google: the answer is in the address, which is read by now and goes.
  if (window.location.pathname !== PANEL_LOGIN_ROUTE) {
    const { data } = await auth.getSession();
    arrivedFromGoogle(window);
    window.history.replaceState({}, '', `${PANEL_LOGIN_ROUTE}?device=${device}`);
    if (data?.session) await connect(data.session); else say('failed');
    return;
  }
  field?.focus();
  if (byPassword && turnstile.enabled) turnstile.mount(CHECK, find('form .rp-button')).catch(() => say('captchaFailed'));
}
