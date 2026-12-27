// The page of a shared scheduled task, noureon.com/schedules/<code> (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §6). It needs neither the app nor a sign-in: the copy is read from the server by
// its code. Whoever wants it presses "Add": the task waits in the storage of the site (PENDING_TASK_KEY) and the app, once it is up with a signed-in account, shows it as a new one to be looked at first
// (runtime/schedule/start-schedules.js). Whoever has it already, the one who shared it or someone who added it before,
// is told that it cannot be added and goes to the task they have (Allen, 2026-12-26); the one who shared it can end the sharing here.

import { ensureLanguage } from '../i18n/language-packs.js';
import { detectSystemLanguage, readLastUiLanguage, readLoginLanguage } from '../runtime/features/login-language.js';
import { DEFAULT_SERVER_API_URL } from '../runtime/server-reply/server-url.js';
import { PENDING_TASK_KEY, sharedTaskCodeOf } from '../ui/schedule/schedule-path.js';
import { repeatLabel, timeLabel } from '../../shared/schedule/schedule-words.js';
import { markPageAsPrivate } from './private-page.js';
import { scheduleShareText } from './schedule-share-texts.js';

const LANGUAGES = ['zh-TW', 'en', 'fr', 'ru', 'es'];
const TOKEN_MARGIN_MS = 60_000;

/** The sign-in this browser keeps: { signedIn, token } (`token` is empty when it has run out and has to be renewed). */
export function keptSignIn(storage, now = Date.now()) {
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!/^sb-.+-auth-token$/.test(key || '')) continue;
      const session = JSON.parse(storage.getItem(key));
      if (session?.user?.id && session.refresh_token) return { signedIn: true, token: Number(session.expires_at) * 1000 - now > TOKEN_MARGIN_MS ? session.access_token : '' };
    }
  } catch { /* nobody that can be told */ }
  return { signedIn: false, token: '' };
}

const renewedToken = async () => {
  try {
    const { getSupabaseClient } = await import('../auth/supabase-client.js');
    return (await getSupabaseClient()?.auth.getSession())?.data?.session?.access_token || '';
  } catch { return ''; }
};

export async function initializeScheduleSharePage({ window, document, fetchImpl = window.fetch.bind(window), apiUrl = DEFAULT_SERVER_API_URL, renew = renewedToken, storage = (() => { try { return window.localStorage; } catch { return null; } })() } = {}) {
  const code = sharedTaskCodeOf(window.location.pathname);
  markPageAsPrivate(document);
  const language = [readLoginLanguage(), readLastUiLanguage(), detectSystemLanguage()].find((entry) => LANGUAGES.includes(entry)) || 'zh-TW';
  await ensureLanguage(language).catch(() => {});
  const t = (key, values) => scheduleShareText(language, key, values);
  const el = (tag, className, words) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (words != null) node.textContent = words;
    return node;
  };
  const button = (className, words, run) => {
    const node = el('button', className, words);
    node.type = 'button';
    node.addEventListener('click', run);
    return node;
  };
  document.documentElement.classList.add('schedule-share-page');
  document.documentElement.lang = language;
  document.title = `${t('title')} · Noureon`;
  const root = el('div', 'ss');
  const head = el('header', 'ss-head');
  const brand = el('a', 'ss-brand');
  brand.href = '/';
  const mark = el('img', 'ss-logo');
  Object.assign(mark, { src: '/icon-192.png', width: 24, height: 24, alt: '' });
  brand.append(mark, el('span', '', 'Noureon'));
  const go = el('a', 'ss-go', t('goToApp'));
  go.href = '/';
  head.append(brand, go);
  const main = el('main', 'ss-main');
  const foot = el('footer', 'ss-foot');
  root.append(head, main, foot);
  document.getElementById('app').replaceChildren(root);

  let { signedIn, token } = keptSignIn(storage);
  const ask = async (method = 'GET') => {
    const response = await fetchImpl(`${apiUrl}/v1/shared-schedules/${code}`, { method, credentials: 'omit', headers: token ? { authorization: `Bearer ${token}` } : {} });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  };
  const say = (title, body = '', again = null) => {
    const box = el('section', 'ss-notice');
    box.append(el('p', 'ss-notice-title', t(title)));
    if (body) box.append(el('p', 'ss-notice-body', t(body)));
    if (again) box.append(button('ss-button is-quiet', t('retry'), again));
    main.replaceChildren(box);
    foot.replaceChildren();
  };
  const toApp = (pending, address) => {
    try { storage?.setItem(PENDING_TASK_KEY, JSON.stringify({ at: Date.now(), ...pending })); } catch { /* the person opens the link again */ }
    window.location.assign(address);
  };
  const stop = () => {
    const words = el('div', 'ss-question');
    words.setAttribute('role', 'group');
    words.append(el('p', 'ss-question-title', t('stopTitle')), el('p', 'ss-hint', t('stopBody')));
    const row = el('div', 'ss-row');
    const yes = button('ss-button is-quiet is-danger', t('stop'), async () => {
      yes.disabled = true;
      try {
        token ||= await renew();
        await ask('DELETE');
        say('stopped', 'stoppedBody');
      } catch { say('failed', '', () => { void load(); }); }
    });
    row.append(button('ss-button is-quiet', t('cancel'), () => draw(shown)), yes);
    foot.replaceChildren(words, row);
  };

  let shown = null;
  function draw(found) {
    shown = found;
    const { task, owned, mine, name: sharer } = found;
    const card = el('section', 'ss-card');
    const name = el('div', 'ss-name');
    name.append(el('span', 'ss-emoji', task.emoji || '🗓️'));
    const words = el('div', 'ss-words');
    const title = el('p', 'ss-title', task.title);
    title.setAttribute('role', 'heading');
    title.setAttribute('aria-level', '1');
    words.append(title, el('p', 'ss-when', `${repeatLabel(task.schedule, language)} · ${timeLabel(task.schedule.time, language)}`));
    name.append(words);
    card.append(name, el('p', 'ss-prompt', task.prompt));
    // (Who shared it: in the words above the task, or, when those say something else, under it.)
    const lead = owned ? t('owned') : sharer ? t('sharedBy', { name: sharer }) : t('shared');
    if (owned && sharer) card.append(el('p', 'ss-by', t('by', { name: sharer })));
    main.replaceChildren(el('p', `ss-lead${owned ? ' is-owned' : ''}`, lead), card);
    if (owned) {
      const openIt = button('ss-button', t('openMine'), () => toApp({ task: { title: task.title, emoji: task.emoji }, taskId: found.taskId }, '/'));
      if (!mine) { foot.replaceChildren(openIt); return; }
      const row = el('div', 'ss-row');
      row.append(button('ss-button is-quiet', t('stop'), stop), openIt);
      foot.replaceChildren(row);
      return;
    }
    foot.replaceChildren(button('ss-button', t('add'), () => toApp({ task, code, name: sharer }, signedIn ? '/' : '/#login-section')), el('p', 'ss-hint', t(signedIn ? 'addHint' : 'signInHint')));
  }
  async function load() {
    main.replaceChildren(el('div', 'ss-card is-place glint'));
    foot.replaceChildren();
    try {
      const found = await ask();
      if (!found?.task) { say('goneTitle', 'goneBody'); return; }
      draw(found);
      // (A sign-in that has run out is renewed behind what is already read: it only says whether the person has the task already.)
      if (signedIn && !token) {
        token = await renew();
        const again = token ? await ask().catch(() => null) : null;
        if (again?.owned) draw(again);
      }
    } catch { say('failed', '', () => { void load(); }); }
  }
  await load();
  return { code };
}
