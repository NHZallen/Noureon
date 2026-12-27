// The page of a shared space, noureon.com/spaces/<code> (docs/superpowers/specs/2026-12-27-spaces-design.md, §7): the space itself, alive, with a bar at the foot that says whose it is and adds it to one's own. It
// needs neither the app nor a sign-in. What is done in it here stays in this page; what needs an account (a model, the files of a person) works once it is added. "Add" leaves the code in the storage of the site
// (PENDING_SPACE_KEY) for the app, which adds it as soon as it is up with a signed-in account (runtime/spaces/start-spaces.js).

import { ensureLanguage } from '../i18n/language-packs.js';
import { detectSystemLanguage, readLastUiLanguage, readLoginLanguage } from '../runtime/features/login-language.js';
import { DEFAULT_SERVER_API_URL } from '../runtime/server-reply/server-url.js';
import { createSpaceFrame } from '../ui/spaces/space-frame.js';
import { PENDING_SPACE_KEY, sharedSpaceCodeOf } from '../ui/spaces/space-events.js';
import { markPageAsPrivate } from './private-page.js';
import { keptSignIn } from './schedule-share-page.js';
import { sharedAssetUrl } from './share-assets.js';
import { spaceShareText } from './space-share-texts.js';

const LANGUAGES = ['zh-TW', 'en', 'fr', 'ru', 'es'];

const renewedToken = async () => {
  try {
    const { getSupabaseClient } = await import('../auth/supabase-client.js');
    return (await getSupabaseClient()?.auth.getSession())?.data?.session?.access_token || '';
  } catch { return ''; }
};

/** What a shared space can ask for on this page. `found`: the copy; `ask(name, args)`: the web, read by the server; `file(id)`: { type, bytes } of a file of the copy. */
export function serveShared({ found, ask, file, t }) {
  const data = found.data || {};
  const shown = ({ id, name, type, kind, size, at, source, note }) => ({ id, name, type, kind, size, at, source, note });
  const fileOf = (id) => found.files.find((one) => one.id === id || (one.source === 'space' && one.name === id)) || null;
  const bytes = async (id) => { const one = fileOf(String(id)); const got = one && await file(one); if (!got) throw new Error(t('noFile')); return { ...got, type: one.type || got.type, name: one.name }; };
  const calls = {
    save: ({ key, value }) => { data[key] = value; return true; },
    remove: ({ key }) => { delete data[key]; return true; },
    append: ({ key, items = [], max = 2000 }) => { data[key] = [...(Array.isArray(data[key]) ? data[key] : []), ...items].slice(-max); return true; },
    fetch: (args) => ask('fetch', args),
    image: (args) => ask('image', args),
    'files.list': ({ kind, source, limit = 500 }) => found.files.filter((one) => (!kind || one.kind === kind) && (!source || one.source === source)).slice(0, limit).map(shown),
    'files.find': ({ words = '', limit = 24 }) => { const terms = String(words).toLowerCase().split(/[\s,，。、]+/).filter(Boolean); return found.files.filter((one) => { const about = `${one.name} ${one.note}`.toLowerCase(); return terms.some((term) => about.includes(term)); }).slice(0, limit).map(shown); },
    'files.picture': ({ id }) => bytes(id),
    'files.open': ({ id }) => bytes(id),
    'files.text': async ({ id }) => { const got = await bytes(id); if (!/^text\/|json|xml|csv/.test(got.type)) throw new Error(t('addFirst')); return new TextDecoder().decode(got.bytes).slice(0, 200_000); }
  };
  return async (name, args) => { const run = Object.hasOwn(calls, name) ? calls[name] : null; if (!run) throw new Error(t('addFirst')); return run(args || {}); };
}

export async function initializeSpaceSharePage({ window, document, fetchImpl = window.fetch.bind(window), apiUrl = DEFAULT_SERVER_API_URL, storageUrl = import.meta.env?.VITE_SUPABASE_URL?.trim() || '', renew = renewedToken, storage = (() => { try { return window.localStorage; } catch { return null; } })() } = {}) {
  const code = sharedSpaceCodeOf(window.location.pathname);
  markPageAsPrivate(document);
  const language = [readLoginLanguage(), readLastUiLanguage(), detectSystemLanguage()].find((entry) => LANGUAGES.includes(entry)) || 'zh-TW';
  await ensureLanguage(language).catch(() => {});
  const t = (key, values) => spaceShareText(language, key, values);
  const el = (tag, className, words) => { const node = document.createElement(tag); if (className) node.className = className; if (words != null) node.textContent = words; return node; };
  const button = (className, words, run) => { const node = el('button', className, words); node.type = 'button'; node.addEventListener('click', run); return node; };
  document.documentElement.classList.add('schedule-share-page');
  document.documentElement.lang = language;
  document.title = `${t('shared')} · Noureon`;
  const root = el('div', 'ss sps');
  const stage = el('div', 'sps-stage');
  const bar = el('footer', 'sps-bar');
  root.append(stage, bar);
  document.getElementById('app').replaceChildren(root);

  let { signedIn, token } = keptSignIn(storage);
  const request = (path, method = 'GET', body = null) => fetchImpl(`${apiUrl}/v1/shared-spaces/${code}${path}`, { method, credentials: 'omit', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const say = (title, body = '', again = null) => {
    const box = el('section', 'ss-notice');
    box.append(el('p', 'ss-notice-title', t(title)));
    if (body) box.append(el('p', 'ss-notice-body', t(body)));
    if (again) box.append(button('ss-button is-quiet', t('retry'), again));
    const home = el('a', 'ss-go', t('goToApp'));
    home.href = '/';
    box.append(home);
    stage.replaceChildren(box);
    bar.hidden = true;
  };
  const toApp = (pending, address) => {
    try { storage?.setItem(PENDING_SPACE_KEY, JSON.stringify({ at: Date.now(), ...pending })); } catch { /* the person opens the link again */ }
    window.location.assign(address);
  };

  const ask = async (name, args) => {
    const response = await request('/call', 'POST', { name, args });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(answer?.error?.message || t('failed'));
    return answer.value;
  };
  const fileOf = (folder) => async ({ id }) => {
    const url = sharedAssetUrl(storageUrl, `${folder}/${id}`);
    const response = url ? await fetchImpl(url, { credentials: 'omit' }).catch(() => null) : null;
    return response?.ok ? { type: response.headers.get('content-type') || '', bytes: await response.arrayBuffer() } : null;
  };

  function draw(found) {
    document.title = `${found.name} · Noureon`;
    const words = el('div', 'sps-words');
    const name = el('p', 'sps-name', found.name);
    name.setAttribute('role', 'heading');
    name.setAttribute('aria-level', '1');
    words.append(name, el('p', 'sps-by', found.owner ? t('by', { name: found.owner }) : t('shared')));
    const icon = el('span', 'sps-icon', found.icon || '');
    const actions = el('div', 'sps-actions');
    const rest = () => bar.replaceChildren(...(found.icon ? [icon] : []), words, actions);
    if (found.owned) {
      if (found.mine) actions.append(button('ss-button is-quiet', t('stop'), () => {
        const question = el('div', 'sps-words');
        question.append(el('p', 'sps-name', t('stopTitle')), el('p', 'sps-by', t('stopBody')));
        const row = el('div', 'sps-actions');
        const yes = button('ss-button is-quiet is-danger', t('stop'), async () => {
          yes.disabled = true;
          token ||= await renew();
          const response = await request('', 'DELETE').catch(() => null);
          if (response?.ok) say('stopped', 'stoppedBody'); else say('failed', '', () => { void load(); });
        });
        row.append(button('ss-button is-quiet', t('cancel'), rest), yes);
        bar.replaceChildren(question, row);
      }));
      actions.append(button('ss-button', t('openMine'), () => toApp({ spaceId: found.spaceId }, '/')));
    } else actions.append(button('ss-button', t('add'), () => toApp({ code }, signedIn ? '/' : '/#login-section')));
    rest();
    bar.hidden = false;
    const top = parseFloat(window.getComputedStyle(bar).getPropertyValue('--sps-top')) || 0;
    const frame = createSpaceFrame({
      document, opened: { space: { id: code, name: found.name }, source: found.source, language, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, data: found.data },
      serve: serveShared({ found, ask, file: fileOf(found.folder), t }),
      edges: { top: Math.round(top) + 14, bottom: Math.round(window.innerHeight - bar.getBoundingClientRect().top) + 8 },
      onReady: ({ ground }) => { if (ground) root.style.background = ground; frame.element.classList.add('is-ready'); }
    });
    stage.replaceChildren(frame.element);
  }
  async function load() {
    stage.replaceChildren();
    bar.hidden = true;
    try {
      if (signedIn && !token) token = await renew();
      const response = await request('');
      if (response.status === 404) { say('goneTitle', 'goneBody'); return; }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      draw(await response.json());
    } catch { say('failed', '', () => { void load(); }); }
  }
  await load();
}
