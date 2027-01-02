// The "Browser agent" tab of the settings (docs/superpowers/specs/2026-11-16-browser-agent-design.md, §9 and §16): the invite code (when the person has none yet), the accounts kept in the password
// vault with a ⋯ menu each, the login state of the browser (stay logged in, delete it), and the person's own invite codes. The people in charge have their own page (noureon.com/admin/browser), not this tab.
// A site shows its own icon (its /favicon.ico, asked of the site itself and of nobody else) and a globe when it has none. Words are put in with textContent; nothing here ever holds a password.

import { onSettingsSectionBack } from '../../runtime/settings/settings-section-back.js';
import { clearPendingInvite, inviteUrl, readPendingInvite } from '../../runtime/browser-agent/browser-invite-link.js';
import { SERVICES, getService } from '../../runtime/services.js';
import { createBrowserModePages } from './browser-mode-pages.js';
import { computersBlock } from './computers-block.js';

const SECTION_ID = 'browser-agent-section';
const NAV_ID = 'browser-agent-section-nav';
const SVG_NS = 'http://www.w3.org/2000/svg';
const CONFIRM_MS = 4000;
const PASSWORD_SHOWN_MS = 30_000;
const MESSAGE_MS = 4500;
const COPIED_MS = 1600;
// Why a code was refused, by the reason the server gives.
// After how many days without use a login goes, with the words of each (the server takes only these, server/browser-profile-store.js); 0 keeps it.
export const EFFORT_CHOICES = [['low', 'baEffortLow'], ['medium', 'baEffortMedium'], ['high', 'baEffortHigh'], ['chat', 'baEffortChat']];
export const KEEP_CHOICES = [[0, 'baKeepNever'], [30, 'baKeepMonth1'], [90, 'baKeepMonth3'], [180, 'baKeepMonth6'], [365, 'baKeepYear1']];
const REFUSED = { invalid_code: 'baCodeInvalid', own_code: 'baCodeOwn', too_many: 'baCodeTooMany', revoked: 'baRevoked' };

const fill = (template, values) => String(template).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');

const icon = (document, paths, size = 18) => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', width: String(size), height: String(size), fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(key, value);
  svg.innerHTML = paths;
  return svg;
};
// The marks in front of the rows (the same line style as the rest of the settings).
const KEEP = '<path d="M21 12a9 9 0 1 1-3-6.7"></path><path d="M21 4v5h-5"></path>';
const MODEL = '<rect x="5" y="5" width="14" height="14" rx="3"></rect><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"></path>';
const DEPTH = '<path d="M4 17a8 8 0 1 1 16 0"></path><path d="M12 17l4-5"></path>';
const CLOCK = '<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path>';
const TRASH = '<path d="M4 7h16"></path><path d="M10 11v6"></path><path d="M14 11v6"></path><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"></path><path d="M9 7V4h6v3"></path>';
const ACCOUNTS = '<circle cx="9" cy="8" r="3.2"></circle><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"></path><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6"></path><path d="M18 14.4c1.8.8 3 2.6 3 5.6"></path>';
const TICKET = '<path d="M3 9a2 2 0 0 0 0 6v2a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-2a2 2 0 0 1 0-6V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1z"></path><path d="M14 6v12" stroke-dasharray="2 3"></path>';
const USER = '<circle cx="12" cy="8" r="4"></circle><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"></path>';
const KEY = '<circle cx="8" cy="15" r="4"></circle><path d="M11 12l9-9"></path><path d="M16 7l3 3"></path>';
// The same copy mark as under a message of the conversation, the eye of the live screen, and a chain for a link; a check for a moment after a copy.
const COPY = '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>';
const LINK = '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"></path><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"></path>';
const CHECK = '<path d="M20 6L9 17l-5-5"></path>';
const EYE = '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"></path><circle cx="12" cy="12" r="3"></circle>';
const EYE_OFF = '<path d="M3 3l18 18"></path><path d="M10.6 6.2A9.8 9.8 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3.2 3.9"></path><path d="M6.6 6.7C3.9 8.4 2 12 2 12s4 6 10 6c1.4 0 2.7-.3 3.8-.8"></path><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"></path>';
const CHEVRON_RIGHT = '<path d="M9 6l6 6-6 6"></path>';
const CHEVRON_LEFT = '<path d="M15 6l-6 6 6 6"></path>';
export const GLOBE = '<circle cx="12" cy="12" r="9"></circle><path d="M3 12h18"></path><path d="M12 3a14 14 0 0 1 0 18"></path><path d="M12 3a14 14 0 0 0 0 18"></path>';

const DOTS = '••••••••••';
const hostOf = (origin) => { try { return new URL(origin).hostname; } catch { return ''; } };
export const formatSize = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * deps: document, text(key), client (runtime/browser-agent/browser-agent-client.js), configAccess + saveConfig (the "stay logged in" choice is a setting that goes to the cloud), locale.
 * models: { words(id) (the name and who gives it, '' when there is none), choose({ anchor, current, onPick }) (opens the list) }, for the model that works the browser.
 * Adds the tab once (after "Tool models") and draws it. Returns { refresh() } or null when the page has no list of settings parts.
 */
export function mountBrowserAgentSection({ document, text, client, configAccess = null, saveConfig = async () => {}, locale = 'en', models = null }) {
  const nav = document.getElementById('settings-nav');
  const anchorNav = nav?.querySelector('[data-section="tool-models"]') || nav?.lastElementChild;
  const anchorSection = document.getElementById('tool-models-section') || document.querySelector('.settings-section:last-of-type');
  if (!nav || !anchorNav || !anchorSection) return null;
  if (!document.getElementById(NAV_ID)) {
    const item = document.createElement('li');
    item.className = 'settings-nav-item p-3 rounded-md ba-nav';
    item.id = NAV_ID;
    item.dataset.section = 'browser-agent';
    item.dataset.langKey = 'baNav';
    item.textContent = text('baNav');
    anchorNav.after(item);
  }
  let section = document.getElementById(SECTION_ID);
  if (!section) {
    section = document.createElement('div');
    section.className = 'settings-section';
    section.id = SECTION_ID;
    anchorSection.after(section);
  }
  const win = document.defaultView || globalThis;
  let confirming = null;
  let notice = '';
  let noticeTimer = null;
  let drawing = 0;
  let loading = 0;
  let known = null; // what the server said last: { access, logins, profile }
  // Which page of the tab is open: the first one, or the list of the connected site accounts (a page of its own, so the first page stays short).
  let view = 'main';
  const goTo = (next) => { view = next; paint(); };
  let openLogin = null; // the login whose page is open (view 'login')
  onSettingsSectionBack(SECTION_ID, () => { if (view === 'main') return false; goTo(view === 'login' ? 'accounts' : 'main'); return true; });

  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const say = (message) => { notice = message; win.clearTimeout?.(noticeTimer); noticeTimer = win.setTimeout?.(() => { notice = ''; paint(); }, MESSAGE_MS); paint(); };

  // A button that asks twice: the first press changes its words, the second (within a few seconds) does it.
  const twice = (button, label, confirmLabel, id, run) => {
    button.textContent = confirming === id ? confirmLabel : label;
    button.dataset.reserve = confirming === id ? label : confirmLabel; // the button keeps the width of the longer words, so it does not move when the words change
    button.classList.toggle('is-confirming', confirming === id);
    button.addEventListener('click', async () => {
      if (confirming !== id) {
        confirming = id;
        win.setTimeout?.(() => { if (confirming === id) { confirming = null; paint(); } }, CONFIRM_MS);
        paint();
        return;
      }
      confirming = null;
      await run();
    });
    return button;
  };

  // The icon of a site: its own, and a globe when the site has none (or cannot be reached). The page is drawn again at every change, so a mark is made once per login and moved into
  // the new row: a new picture each time was loaded again and flashed (a blank, then the globe) at every draw (Allen, 2026-11-20).
  const marks = new Map();
  const siteMark = (key, origin) => {
    if (marks.has(key)) return marks.get(key);
    const mark = el('span', 'ba-mark');
    marks.set(key, mark);
    const host = hostOf(origin);
    const globe = () => mark.replaceChildren(icon(document, GLOBE));
    if (!host) { globe(); return mark; }
    const image = document.createElement('img');
    image.alt = '';
    image.width = 20;
    image.height = 20;
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    // The site's own icon, from the two places sites keep it; a globe when neither has one. Both are asked of the site itself and of nobody else.
    const places = [`https://${host}/favicon.ico`, `https://${host}/apple-touch-icon.png`];
    let next = 0;
    image.addEventListener('error', () => { next += 1; if (next < places.length) image.src = places[next]; else globe(); });
    image.src = places[0];
    mark.append(image);
    return mark;
  };

  const mark = (paths) => { const node = el('span', 'ba-mark'); node.append(icon(document, paths)); return node; };
  const when = (value) => { const date = value ? new Date(value) : null; return date && !Number.isNaN(date.getTime()) ? date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : text('baNever'); };
  const secTitle = (key) => { const title = el('div', 'ba-sec-title', text(key)); title.setAttribute('role', 'heading'); title.setAttribute('aria-level', '3'); return title; };
  const row = (...children) => { const node = el('div', 'ba-row'); node.append(...children); return node; };
  const body = (title, desc) => { const wrap = el('div', 'ba-text'); wrap.append(el('span', 'ba-title pz-label', title)); if (desc) wrap.append(el('span', 'ba-desc', desc)); return wrap; };
  const pill = (label, className = '') => el('span', `ba-tag ${className}`.trim(), label);
  const moreMenu = (items, id) => {
    const wrap = el('div', 'ba-more-wrap');
    const more = el('button', 'ba-more');
    more.type = 'button';
    more.setAttribute('aria-label', text('baMore'));
    more.setAttribute('aria-haspopup', 'menu');
    more.append(icon(document, '<circle cx="5" cy="12" r="1"></circle><circle cx="12" cy="12" r="1"></circle><circle cx="19" cy="12" r="1"></circle>'));
    const menu = el('div', 'ba-menu');
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    for (const item of items) {
      const entry = el('button', `ba-menu-item${item.danger ? ' is-danger' : ''}`);
      entry.type = 'button';
      entry.setAttribute('role', 'menuitem');
      if (item.confirmKey) twice(entry, item.label, text(item.confirmKey), `${id}:${item.id}`, item.run);
      else { entry.textContent = item.label; entry.addEventListener('click', () => { menu.hidden = true; void item.run(); }); }
      menu.append(entry);
    }
    const close = (event) => { if (!wrap.contains(event.target)) { menu.hidden = true; document.removeEventListener('pointerdown', close, true); } };
    more.addEventListener('click', () => {
      menu.hidden = !menu.hidden;
      if (!menu.hidden) document.addEventListener('pointerdown', close, true);
    });
    wrap.append(more, menu);
    return wrap;
  };

  // A round button with only a mark in it (the words are its label and its title).
  const iconButton = (paths, label) => {
    const button = el('button', 'ba-icon-btn');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.title = label;
    button.dataset.paths = paths;
    button.append(icon(document, paths, 18));
    return button;
  };
  const setIcon = (button, paths) => { button.replaceChildren(icon(document, paths, 18)); };
  const copy = async (value, button) => {
    try {
      await win.navigator.clipboard.writeText(value);
      setIcon(button, CHECK);
      win.setTimeout?.(() => { setIcon(button, button.dataset.paths); }, COPIED_MS);
    } catch { /* the text stays on the screen to be copied by hand */ }
  };
  // The code that came with a link (runtime/browser-agent/browser-invite-link.js): it waits in the box until the person presses the button.
  const pendingCode = () => { try { return readPendingInvite(win.localStorage); } catch { return ''; } };
  const forgetPending = () => { try { clearPendingInvite(win.localStorage); } catch { /* nothing */ } };

  function inviteBlock() {
    const block = el('section', 'ba-sec');
    block.append(secTitle('baSecInvite'));
    const card = el('div', 'ba-card');
    card.append(row(mark(TICKET), body(text('baNeedInvite'), text('baNeedInviteDesc'))));
    const input = el('input', 'ba-code');
    input.type = 'text';
    input.placeholder = text('baCodePlaceholder');
    input.autocomplete = 'off';
    input.autocapitalize = 'characters';
    input.spellcheck = false;
    input.maxLength = 24;
    input.setAttribute('aria-label', text('baCodeAria'));
    const fromLink = pendingCode();
    if (fromLink) input.value = fromLink;
    const go = el('button', 'ba-btn is-primary', text('baRedeem'));
    go.type = 'button';
    const submit = async () => {
      if (!input.value.trim()) return;
      go.disabled = true;
      const result = await client.redeemCode(input.value);
      if (result.ok) { forgetPending(); void load(); return; }
      go.disabled = false;
      say(REFUSED[result.reason] ? text(REFUSED[result.reason]) : result.message || text('baError'));
    };
    go.addEventListener('click', submit);
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); void submit(); } });
    card.append(row(input, go));
    block.append(card, el('p', 'ba-note', text(fromLink ? 'baRedeemFromLink' : 'baRedeemNote')));
    return block;
  }

  // A row that opens a page of the tab, and such a page with a way back at the top.
  const entry = ({ paths, title, note, onPress }) => {
    const open = el('button', 'ba-row ba-row-link');
    open.type = 'button';
    open.setAttribute('aria-label', title);
    open.addEventListener('click', onPress);
    const chevron = el('span', 'ba-chevron');
    chevron.append(icon(document, CHEVRON_RIGHT, 16));
    open.append(mark(paths), body(title, note), chevron);
    return open;
  };
  const pageOf = (title, ...children) => {
    const page = el('div', 'ba-page');
    const back = el('button', 'ba-back');
    back.type = 'button';
    back.append(icon(document, CHEVRON_LEFT, 18), el('span', 'ba-back-label', title));
    back.addEventListener('click', () => goTo('main'));
    page.append(back, ...children);
    return page;
  };
  const modes = createBrowserModePages({ make: { el, row, body, mark, iconButton, entry, pageOf }, configAccess, saveConfig, language: () => configAccess?.getConfig?.().uiLanguage || 'zh-TW', goTo, repaint: () => paint() });

  // The computers of the extension, also for who may not use the browser of the server.
  const computersHere = () => (known.computers?.length ? [computersBlock({
    make: { el, row, body, mark, secTitle, twice, when }, computers: known.computers, language: configAccess?.getConfig?.().uiLanguage || 'zh-TW',
    onCut: async (device) => { const r = await client.disconnectComputer(device); if (r.ok) await changed({ computers: known.computers.filter((one) => one.device !== device) }); else say(r.message || text('baError')); }
  })] : []);

  // The first page only says how many accounts there are and opens the list.
  function accountsEntry(count) {
    const block = el('section', 'ba-sec');
    const card = el('div', 'ba-card');
    card.append(entry({ paths: ACCOUNTS, title: text('baSecAccounts'), note: count ? fill(text('baAccountsCount'), { n: String(count) }) : text('baNoLogins'), onPress: () => goTo('accounts') }));
    block.append(card);
    return block;
  }

  // The list is a page of its own.
  function accountsPage(logins) {
    const page = pageOf(text('baSecAccounts'));
    const card = el('div', 'ba-card');
    if (!logins.length) card.append(row(el('span', 'ba-desc', text('baNoLogins'))));
    for (const login of logins) {
      const origin = login.origins?.[0] || '';
      const hosts = (login.origins || []).map(hostOf).filter(Boolean).join(', ');
      const menu = moreMenu([
        ...(known.access.allowed || known.access.revoked ? [{ id: 'logout', label: text('baLogoutSite'), run: async () => { const r = await client.logoutSite(origin); say(r.ok ? fill(text('baSiteLoggedOut'), { site: hostOf(origin) }) : r.message || text('baError')); } }] : []),
        { id: 'delete', label: text('baDeletePassword'), danger: true, run: async () => { const r = await client.deleteLogin(login.id); if (r.ok) { marks.delete(login.id); void changed({ logins: { ok: true, logins: logins.filter((entry) => entry.id !== login.id) } }); } else say(r.message || text('baError')); } }
      ], login.id);
      // The row opens the page of the login (its user name, and its password after a new confirmation); the menu at its end keeps its own actions.
      const open = el('button', 'ba-row-open');
      open.type = 'button';
      open.append(siteMark(login.id, origin), body(login.name, hosts));
      open.addEventListener('click', () => { openLogin = login; goTo('login'); });
      card.append(row(open, pill(text('baVaultTag')), menu));
    }
    page.append(card, el('p', 'ba-note', text('baAccountsNote')));
    return page;
  }

  // The page of one login: the user name is seen at once (it is not a secret); the password only after the person is confirmed again with the six digits of their authenticator or their passkey
  // (the same rule as the changes that are hard to undo, runtime/settings/settings-identity-confirmation.js), and it hides again after half a minute.
  function loginPage(login) {
    const page = el('div', 'ba-page');
    const back = el('button', 'ba-back');
    back.type = 'button';
    back.append(icon(document, CHEVRON_LEFT, 18), el('span', 'ba-back-label', text('baSecAccounts')));
    back.addEventListener('click', () => goTo('accounts'));
    page.append(back);
    const origin = login.origins?.[0] || '';
    const card = el('div', 'ba-card');
    card.append(row(siteMark(login.id, origin), body(login.name, (login.origins || []).map(hostOf).filter(Boolean).join(', '))));
    const userBody = body(text('baLoginUser'), '…');
    const userValue = userBody.querySelector('.ba-desc');
    userValue.classList.add('ba-value');
    const userCopy = iconButton(COPY, text('baCopy'));
    userCopy.hidden = true;
    card.append(row(mark(USER), userBody, userCopy));
    const turn = drawing;
    void client.getLoginUsername(login.id).then((result) => {
      if (turn !== drawing) return;
      if (result.ok) { userValue.textContent = result.username; userCopy.hidden = false; userCopy.addEventListener('click', () => { void copy(result.username, userCopy); }); } else userValue.textContent = text('baError');
    });
    const passBody = body(text('baLoginPass'), DOTS);
    const passValue = passBody.querySelector('.ba-desc');
    passValue.classList.add('ba-value');
    const passCopy = iconButton(COPY, text('baCopy'));
    passCopy.hidden = true;
    const toggle = iconButton(EYE, text('baShowPass'));
    let hideTimer = null;
    let secret = '';
    const hide = () => {
      win.clearTimeout?.(hideTimer);
      secret = '';
      passValue.textContent = DOTS;
      passCopy.hidden = true;
      setIcon(toggle, EYE);
      toggle.setAttribute('aria-label', text('baShowPass'));
      toggle.title = text('baShowPass');
    };
    toggle.addEventListener('click', async () => {
      if (secret) { hide(); return; }
      const identity = getService(SERVICES.confirmIdentity);
      let strong = false;
      try { strong = identity ? await identity.strong() : false; } catch { strong = false; }
      if (!strong) { say(text('baNeedStrong')); return; }
      let confirmed = false;
      try { confirmed = await identity.confirm(); } catch { confirmed = false; }
      if (!confirmed) return;
      const result = await client.revealLogin(login.id);
      if (!result.ok) { say(result.message || text('baError')); return; }
      secret = result.password;
      passValue.textContent = secret;
      passCopy.hidden = false;
      setIcon(toggle, EYE_OFF);
      toggle.setAttribute('aria-label', text('baHidePass'));
      toggle.title = text('baHidePass');
      hideTimer = win.setTimeout?.(hide, PASSWORD_SHOWN_MS);
    });
    passCopy.addEventListener('click', () => { if (secret) void copy(secret, passCopy); });
    card.append(row(mark(KEY), passBody, passCopy, toggle));
    page.append(card);
    return page;
  }

  // The model that works the browser: the one of the chat, or one the person picks from the list (with its search).
  function modelBlock() {
    const block = el('section', 'ba-sec');
    const card = el('div', 'ba-card');
    const chosen = () => configAccess?.getConfig?.().browserModel || '';
    const open = el('button', 'ba-row ba-row-link');
    open.type = 'button';
    open.setAttribute('aria-haspopup', 'listbox');
    open.setAttribute('aria-expanded', 'false');
    const words = body(text('baModel'), models.words(chosen()) || text('baModelSame'));
    const chevron = el('span', 'ba-chevron');
    chevron.append(icon(document, CHEVRON_RIGHT, 16));
    open.append(mark(MODEL), words, chevron);
    open.addEventListener('click', () => models.choose({
      anchor: open,
      current: chosen(),
      onPick: async (id) => {
        configAccess?.mutateConfig?.({ browserModel: id });
        words.querySelector('.ba-desc').textContent = models.words(id) || text('baModelSame');
        try { await saveConfig(); } catch { /* the choice stays on this device until the next save */ }
      }
    }));
    card.append(open);
    const effort = el('select', 'ba-select ba-effort');
    effort.setAttribute('aria-label', text('baEffort'));
    for (const [value, key] of EFFORT_CHOICES) { const option = el('option', '', text(key)); option.value = value; effort.append(option); }
    effort.value = configAccess?.getConfig?.().browserEffort || 'low';
    effort.addEventListener('change', async () => {
      configAccess?.mutateConfig?.({ browserEffort: effort.value });
      try { await saveConfig(); } catch { /* the choice stays on this device until the next save */ }
    });
    card.append(row(mark(DEPTH), body(text('baEffort')), effort));
    block.append(card);
    return block;
  }

  function stateBlock(profile) {
    const block = el('section', 'ba-sec');
    block.append(secTitle('baSecState'));
    const card = el('div', 'ba-card');
    const gone = () => { void changed({ profile: { ok: true, exists: false, keepDays: known.profile?.keepDays || 0 } }); }; // the login state was deleted
    const keep = configAccess?.getConfig?.().browserKeepLogin !== false;
    const toggle = el('button', 'ba-switch');
    toggle.type = 'button';
    toggle.setAttribute('role', 'switch');
    toggle.setAttribute('aria-checked', String(keep));
    toggle.setAttribute('aria-label', text('baKeepLogin'));
    toggle.addEventListener('click', async () => {
      const next = toggle.getAttribute('aria-checked') !== 'true';
      if (!next) {
        // Switching it off also deletes what is kept, so it is asked first (Allen, 2026-12-23); without a yes, or when it cannot be deleted, it stays on.
        toggle.disabled = true;
        try {
          if (!(await getService(SERVICES.confirmDialog)?.(text('baKeepOffBody'), text('baKeepOffTitle')))) return;
          const r = await client.deleteProfile();
          if (!r.ok) { say(r.message || text('baError')); return; }
        } finally { toggle.disabled = false; }
      }
      toggle.setAttribute('aria-checked', String(next));
      configAccess?.mutateConfig?.({ browserKeepLogin: next });
      try { await saveConfig(); } catch { /* the choice stays on this device until the next save */ }
      if (!next) gone();
    });
    card.append(row(mark(KEEP), body(text('baKeepLogin')), toggle));
    const period = el('select', 'ba-select');
    period.setAttribute('aria-label', text('baKeepPeriod'));
    for (const [days, key] of KEEP_CHOICES) { const option = el('option', '', text(key)); option.value = String(days); period.append(option); }
    let chosen = String(profile.keepDays || 0);
    period.value = chosen;
    // Not known (the server could not be asked): nothing is shown as chosen, and nothing can be chosen.
    if (!profile.ok) { period.value = ''; period.disabled = true; }
    period.addEventListener('change', async () => {
      period.disabled = true;
      const r = await client.setKeepDays(Number(period.value));
      period.disabled = false;
      if (r.ok) { chosen = period.value; known = { ...known, profile: { ...known.profile, keepDays: Number(chosen) } }; void load(); } else { period.value = chosen; say(r.message || text('baError')); }
    });
    card.append(row(mark(CLOCK), body(text('baKeepPeriod'), text('baKeepPeriodDesc')), period));
    const info = profile.exists ? fill(text('baStateInfo'), { size: formatSize(profile.sizeBytes), when: when(profile.lastUsedAt) }) : text('baStateNone');
    const wipe = el('button', 'ba-btn is-danger');
    wipe.type = 'button';
    wipe.disabled = !profile.exists;
    twice(wipe, text('baDeleteAll'), text('baConfirmAll'), 'profile', async () => { const r = await client.deleteProfile(); if (r.ok) gone(); else say(r.message || text('baError')); });
    const state = row(mark(TRASH), body(text('baStateRow'), info), wipe);
    state.classList.add('is-wrap'); // a long label (Russian) puts the button under the text on a narrow screen instead of squeezing the text to nothing
    card.append(state);
    block.append(card);
    return block;
  }

  function codesBlock(codes) {
    const block = el('section', 'ba-sec');
    block.append(secTitle('baSecCodes'));
    const card = el('div', 'ba-card');
    for (const entry of codes) {
      const used = entry.used === true;
      const code = el('span', 'ba-code-text', entry.code);
      const spacer = el('span', 'ba-grow');
      const copyButton = iconButton(COPY, text('baCopy'));
      copyButton.hidden = used;
      copyButton.addEventListener('click', () => { void copy(entry.code, copyButton); });
      const linkButton = iconButton(LINK, text('baCopyLink'));
      linkButton.hidden = used;
      linkButton.addEventListener('click', () => { void copy(inviteUrl(win.location?.origin || 'https://noureon.com', entry.code), linkButton); });
      const who = used && entry.usedBy ? [el('span', 'ba-desc ba-used-by', entry.usedBy)] : [];
      const line = row(mark(TICKET), code, ...who, spacer, pill(text(used ? 'baCodeUsed' : 'baCodeUnused'), used ? 'is-on' : ''), copyButton, linkButton);
      line.classList.add('is-wrap'); // on a narrow screen the buttons go under the code instead of running off the edge
      card.append(line);
    }
    block.append(card, el('p', 'ba-note', text('baCodesNote')));
    return block;
  }

  // Draws the tab from what is known (`known`, below), at once: opening a page of the tab, going back and a message wait for no server.
  function paint() {
    if (!known || typeof section.replaceChildren !== 'function') return;
    drawing += 1;
    const { access, logins, profile } = known;
    const root = el('div', 'ba');
    if (view === 'main') root.append(el('p', 'ba-hint', text('baHint')));
    if (notice) { const line = el('p', 'ba-notice', notice); line.setAttribute('role', 'status'); root.append(line); }
    section.dataset.sectionTitle = text('baTitle');
    const navItem = document.getElementById(NAV_ID);
    if (navItem) navItem.textContent = text('baNav');
    if (!access.ok) root.append(el('p', 'ba-note', text('baError')));
    else if (!access.allowed && !access.revoked) {
      // Without the browser of the server: what belongs to the extension (the computers, the modes, the logins saved in it), and the place for an invite code.
      const list = logins?.ok ? logins.logins : [];
      const current = view === 'login' && openLogin ? list.find((entry) => entry.id === openLogin.id) : null;
      if (view === 'login' && !current) view = 'accounts';
      root.append(...(modes.has(view) ? [modes.page(view)] : view === 'login' ? [loginPage(current)] : view === 'accounts' ? [accountsPage(list)]
        : [...computersHere(), ...(known.computers?.length && configAccess ? [modes.block()] : []), ...(known.computers?.length || list.length ? [accountsEntry(list.length)] : []), inviteBlock()]));
    } else {
      // A code from a link that arrives at a person who can already use the browser agent is not used up.
      if (pendingCode()) { forgetPending(); if (!access.revoked) root.prepend(el('p', 'ba-notice', text('baRedeemAlready'))); }
      // Access was taken back: what they kept is still theirs to see and delete, and there is nothing to redeem or give away.
      if (access.revoked && view === 'main') { const line = el('p', 'ba-notice', text('baRevoked')); line.setAttribute('role', 'status'); root.append(line); }
      const list = logins?.ok ? logins.logins : [];
      const current = view === 'login' && openLogin ? list.find((entry) => entry.id === openLogin.id) : null;
      if (view === 'login' && !current) view = 'accounts'; // the login is gone (deleted on another device)
      if (view === 'login') root.append(loginPage(current));
      else if (view === 'accounts') root.append(accountsPage(list));
      else if (modes.has(view)) root.append(modes.page(view));
      else {
        root.append(...computersHere(), ...(models && access.allowed ? [modelBlock()] : []), ...(configAccess && access.allowed ? [modes.block()] : []), accountsEntry(list.length), stateBlock(profile?.ok ? profile : { exists: false }));
        if (access.codes.length) root.append(codesBlock(access.codes));
      }
    }
    section.replaceChildren(root);
  }

  const mayLook = (access) => access?.ok && (access.allowed || access.revoked);
  /** Asks the server where things stand, and draws again only when something is different from what is shown. */
  async function load() {
    const turn = ++loading;
    // Someone who was let in before is asked about everything in one go; the others have nothing to list (the server answers "not found").
    const parts = () => Promise.all([client.listLogins(), client.getProfile()]);
    const early = mayLook(known?.access) ? parts() : null;
    const [access, found] = await Promise.all([client.getAccess(), client.listComputers?.()]);
    const [logins, profile] = mayLook(access) ? await (early || parts()) : [access?.ok && client.listLogins ? await client.listLogins() : null, null];
    if (turn !== loading) return;
    const next = { access, logins, profile, computers: found?.ok ? found.computers : known?.computers || [] };
    const same = known && JSON.stringify(known) === JSON.stringify(next);
    known = next;
    if (!same) paint();
  }
  /** Something was changed here: shown at once, and then checked with the server. */
  function changed(part = {}) {
    known = { ...known, ...part };
    paint();
    return load();
  }
  function refresh() {
    if (known?.access.ok) paint();
    return load();
  }

  void load();
  return { refresh, draw: refresh };
}
