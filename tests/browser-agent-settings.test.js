// The settings tab of the browser agent: asks for a code when the person has none, lists the vault with each site's own icon (a globe when it has none), keeps the login state, and holds no password.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { KEEP_CHOICES, mountBrowserAgentSection, formatSize } from '../src/app/ui/browser-agent/browser-agent-settings.js';
import { LOGIN_KEEP_DAYS } from '../server/browser-profile-store.js';
import { PENDING_INVITE_KEY } from '../src/app/runtime/browser-agent/browser-invite-link.js';
import { SERVICES, provideService, withdrawService } from '../src/app/runtime/services.js';
import browserAgentTexts from '../src/data/i18n/parts/browser-agent.js';

const texts = browserAgentTexts.en;
const text = (key) => texts[key] ?? key;
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

function page() {
  const window = new Window({ url: 'https://noureon.test/' });
  const { document } = window;
  document.body.innerHTML = '<div id="settings-modal"><ul id="settings-nav"><li data-section="tool-models" class="settings-nav-item"></li></ul><div id="tool-models-section" class="settings-section"></div></div>';
  return { window, document };
}
function fakeClient(over = {}) {
  const calls = [];
  const client = {
    calls,
    getAccess: async () => ({ ok: true, allowed: true, admin: false, codes: [{ code: 'NRN-AAAA-BBBB', used: false }, { code: 'NRN-CCCC-DDDD', used: true }] }),
    listLogins: async () => ({ ok: true, logins: [{ id: 'l1', name: 'Shop', origins: ['https://shop.example'] }] }),
    getProfile: async () => ({ ok: true, exists: true, sizeBytes: 1_300_000, lastUsedAt: '2026-11-16T10:00:00Z' }),
    redeemCode: async (code) => { calls.push(['redeem', code]); return code === 'bad' ? { ok: false, message: 'That code cannot be used.' } : { ok: true }; },
    getLoginUsername: async (id) => { calls.push(['username', id]); return { ok: true, username: 'who@example.com' }; },
    revealLogin: async (id) => { calls.push(['reveal', id]); return { ok: true, username: 'who@example.com', password: 'S3cret-pw-1' }; },
    deleteLogin: async (id) => { calls.push(['deleteLogin', id]); return { ok: true }; },
    logoutSite: async (origin) => { calls.push(['logout', origin]); return { ok: true }; },
    setKeepDays: async (days) => { calls.push(['keepDays', days]); return { ok: true }; },
    deleteProfile: async () => { calls.push(['deleteProfile']); return { ok: true }; },
    ...over
  };
  return client;
}
// The accounts are a page of their own: the first page has a row that opens it.
const openAccounts = async (document) => { document.querySelector('#browser-agent-section .ba-row-link').click(); await tick(); return document.getElementById('browser-agent-section'); };
const config = (value = {}) => { const state = { ...value }; return { state, configAccess: { getConfig: () => state, mutateConfig: (patch) => Object.assign(state, patch) } }; };

test('the tab is added after the tool models, with its words', async () => {
  const { document } = page();
  const section = mountBrowserAgentSection({ document, text, client: fakeClient() });
  await tick();
  assert.equal(document.getElementById('browser-agent-section-nav').dataset.section, 'browser-agent');
  assert.equal(document.getElementById('tool-models-section').nextElementSibling.id, 'browser-agent-section');
  assert.equal(document.getElementById('browser-agent-section').dataset.sectionTitle, 'Browser agent');
  assert.ok(section.refresh);
  assert.equal(mountBrowserAgentSection({ document: new Window().document, text, client: fakeClient() }), null, 'a page with no list of settings gets nothing');
});

test('a person with no access sees the invite field; a wrong code is said in plain words, a good one draws the tab again', async () => {
  const { document } = page();
  let allowed = false;
  const client = fakeClient({ listLogins: async () => ({ ok: true, logins: [] }), getAccess: async () => ({ ok: true, allowed, admin: false, codes: [] }) });
  mountBrowserAgentSection({ document, text, client });
  await tick();
  const root = document.getElementById('browser-agent-section');
  assert.match(root.textContent, /An invite code is needed/);
  assert.equal(root.querySelector('.ba-card .ba-row .ba-title').textContent, 'An invite code is needed');
  assert.ok(!root.textContent.includes('Connected site accounts'));
  const input = root.querySelector('.ba-code');
  input.value = 'bad';
  root.querySelector('.ba-btn.is-primary').click();
  await tick();
  assert.match(document.getElementById('browser-agent-section').textContent, /That code cannot be used/);
  allowed = true;
  const field = document.getElementById('browser-agent-section').querySelector('.ba-code');
  field.value = 'NRN-AAAA-BBBB';
  document.getElementById('browser-agent-section').querySelector('.ba-btn.is-primary').click();
  await tick(); await tick();
  assert.deepEqual(client.calls.map((c) => c[1]), ['bad', 'NRN-AAAA-BBBB']);
  assert.match(document.getElementById('browser-agent-section').textContent, /Connected site accounts/);
});

test('each login shows its site icon, and a globe when the icon cannot be loaded; no password is on the page', async () => {
  const { document } = page();
  mountBrowserAgentSection({ document, text, client: fakeClient({ listLogins: async () => ({ ok: true, logins: [{ id: 'l1', name: 'Shop', origins: ['https://shop.example'] }, { id: 'l2', name: 'Odd', origins: ['not a url'] }] }) }) });
  await tick();
  const root = await openAccounts(document);
  const image = root.querySelector('.ba-mark img');
  assert.equal(image.getAttribute('src'), 'https://shop.example/favicon.ico', 'asked of the site itself, nobody else');
  assert.equal(image.referrerPolicy, 'no-referrer');
  image.dispatchEvent(new document.defaultView.Event('error'));
  assert.equal(image.getAttribute('src'), 'https://shop.example/apple-touch-icon.png', 'the other place the site keeps its icon is tried before a globe');
  image.dispatchEvent(new document.defaultView.Event('error'));
  assert.ok(!root.querySelector('.ba-mark img'), 'the icon that failed twice became a globe');
  assert.ok(root.querySelector('.ba-mark svg circle'));
  const rows = [...root.querySelectorAll('.ba-row')].filter((row) => row.textContent.includes('Vault'));
  assert.equal(rows.length, 2);
  assert.ok(!/password\s*[:=]/i.test(root.innerHTML));
});

test('delete password and log out of a site are in the ⋯ menu; the delete is done by one press and says nothing about what was deleted', async () => {
  const { document } = page();
  const client = fakeClient();
  mountBrowserAgentSection({ document, text, client });
  await tick();
  let root = await openAccounts(document);
  const items = [...root.querySelectorAll('.ba-menu-item')];
  assert.deepEqual(items.map((i) => i.textContent), ['Log out of this site', 'Delete password']);
  items[0].click();
  await tick();
  assert.deepEqual(client.calls.at(-1), ['logout', 'https://shop.example']);
  root = document.getElementById('browser-agent-section');
  root.querySelectorAll('.ba-menu-item')[1].click();
  await tick();
  assert.deepEqual(client.calls.at(-1), ['deleteLogin', 'l1'], 'one press deletes');
  root = document.getElementById('browser-agent-section');
  assert.ok(!/deleted/i.test(root.querySelector('.ba-notice')?.textContent || ''), 'no line about the deleted login');
});

test('the icon of a site is made once and kept when the tab is drawn again (it did not flash), and a globe that replaced a failed icon stays a globe', async () => {
  const { document } = page();
  const client = fakeClient();
  const section = mountBrowserAgentSection({ document, text, client });
  await tick();
  let root = await openAccounts(document);
  const image = root.querySelector('.ba-mark img');
  assert.ok(image);
  await section.refresh();
  await tick();
  root = document.getElementById('browser-agent-section');
  assert.equal(root.querySelector('.ba-mark img'), image, 'the same picture, not a new one that has to load again');
  image.dispatchEvent(new document.defaultView.Event('error'));
  image.dispatchEvent(new document.defaultView.Event('error'));
  await section.refresh();
  await tick();
  root = document.getElementById('browser-agent-section');
  assert.ok(!root.querySelector('.ba-mark img'), 'not tried again');
  assert.ok(root.querySelector('.ba-mark svg circle'));
});

test('the connected accounts are not listed on the first page: a row with their number opens the list, which has a way back; every row has a mark in front', async () => {
  const { document } = page();
  mountBrowserAgentSection({ document, text, client: fakeClient() });
  await tick();
  let root = document.getElementById('browser-agent-section');
  assert.ok(!root.querySelector('.ba-menu'), 'no account is listed on the first page');
  const entry = root.querySelector('.ba-row-link');
  assert.match(entry.textContent, /1 sites/);
  for (const row of root.querySelectorAll('.ba-row')) assert.ok(row.querySelector('.ba-mark svg, .ba-mark img'), `a mark in front of: ${row.textContent.slice(0, 30)}`);
  root = await openAccounts(document);
  assert.ok(root.querySelector('.ba-menu'), 'the list is on its own page');
  assert.ok(!root.querySelector('.ba-switch'), 'the first page is gone');
  root.querySelector('.ba-back').click();
  await tick();
  root = document.getElementById('browser-agent-section');
  assert.ok(root.querySelector('.ba-switch') && !root.querySelector('.ba-menu'), 'the way back returns to the first page');
});

test('switching "stay logged in" off asks first: a no changes nothing, a yes deletes the login state and then switches it off; switching it on asks nothing', async () => {
  const { document } = page();
  let deletes = true;
  const calls = [];
  const client = fakeClient({ deleteProfile: async () => { calls.push('delete'); return { ok: deletes }; } });
  const { state, configAccess } = config({ browserKeepLogin: true });
  mountBrowserAgentSection({ document, text, client, configAccess, saveConfig: async () => { calls.push('save'); } });
  await tick();
  const asked = [];
  let answer = false;
  const dialog = provideService(SERVICES.confirmDialog, async (message, title) => { asked.push([title, message]); return answer; });
  const toggle = () => document.querySelector('#browser-agent-section .ba-switch');
  const press = async () => { toggle().click(); await tick(); };
  try {
    await press();
    assert.deepEqual(asked, [[texts.baKeepOffTitle, texts.baKeepOffBody]]);
    assert.deepEqual([calls, state.browserKeepLogin, toggle().getAttribute('aria-checked'), toggle().disabled], [[], true, 'true', false]);
    answer = true; deletes = false;
    await press();
    assert.deepEqual([calls, state.browserKeepLogin, toggle().getAttribute('aria-checked')], [['delete'], true, 'true'], 'what could not be deleted is not said to be gone');
    deletes = true;
    await press();
    assert.deepEqual([calls, state.browserKeepLogin, toggle().getAttribute('aria-checked')], [['delete', 'delete', 'save'], false, 'false']);
    await press();
    assert.deepEqual([asked.length, calls.length, state.browserKeepLogin], [3, 4, true]);
  } finally { withdrawService(SERVICES.confirmDialog, dialog); }
});

test('stay logged in is a setting that is saved; the login state can be deleted after a second press', async () => {
  const { document } = page();
  const client = fakeClient();
  const { state, configAccess } = config({ browserKeepLogin: false });
  let saved = 0;
  mountBrowserAgentSection({ document, text, client, configAccess, saveConfig: async () => { saved += 1; } });
  await tick();
  let root = document.getElementById('browser-agent-section');
  const toggle = root.querySelector('.ba-switch');
  assert.equal(toggle.getAttribute('aria-checked'), 'false');
  toggle.click();
  await tick();
  assert.equal(state.browserKeepLogin, true);
  assert.equal(saved, 1);
  assert.match(root.textContent, /1\.2 MB/, 'the row of the login state says its size and when it was used');
  assert.ok(!/deleted/i.test(root.querySelector('.ba-notice')?.textContent || ''));
  const wipe = root.querySelector('.ba-btn.is-danger');
  wipe.click();
  await tick();
  assert.ok(!client.calls.some((c) => c[0] === 'deleteProfile'));
  root = document.getElementById('browser-agent-section');
  root.querySelector('.ba-btn.is-danger, .ba-btn.is-confirming').click();
  await tick();
  assert.deepEqual(client.calls.at(-1), ['deleteProfile']);
  assert.equal(document.querySelector('#browser-agent-section .ba-notice'), null, 'no line that says the login state was deleted');
});

test('how long a login is kept without use: never at first, the choices the server takes, and the old choice again when it could not be kept', async () => {
  assert.deepEqual(KEEP_CHOICES.map(([days]) => days), LOGIN_KEEP_DAYS);
  const { document } = page();
  const change = async (select, value) => { select.value = value; select.dispatchEvent(new document.defaultView.Event('change')); await tick(); };
  let fails = false;
  const client = fakeClient();
  const { setKeepDays } = client;
  client.setKeepDays = async (days) => (fails ? { ok: false } : setKeepDays(days));
  mountBrowserAgentSection({ document, text, client });
  await tick();
  const select = document.querySelector('#browser-agent-section .ba-select:not(.ba-effort)');
  assert.deepEqual([...select.options].map((option) => option.textContent), ['Never', '1 month', '3 months', '6 months', '1 year']);
  assert.equal(select.value, '0');
  await change(select, '180');
  assert.deepEqual(client.calls.at(-1), ['keepDays', 180]);
  assert.equal(select.disabled, false);
  fails = true;
  await change(select, '30');
  assert.equal(select.value, '180', 'what is shown is what is kept');

  const chosen = page();
  mountBrowserAgentSection({ document: chosen.document, text, client: fakeClient({ getProfile: async () => ({ ok: true, exists: false, keepDays: 365 }) }) });
  await tick();
  assert.equal(chosen.document.querySelector('.ba-select:not(.ba-effort)').value, '365', 'also with no login state kept yet');
  const unknown = page();
  mountBrowserAgentSection({ document: unknown.document, text, client: fakeClient({ getProfile: async () => ({ ok: false }) }) });
  await tick();
  assert.equal(unknown.document.querySelector('.ba-select:not(.ba-effort)').disabled, true, 'a choice that is not known is not shown as "never"');
});

test('the person\'s own codes are listed, the unused one can be copied; there is nothing for the people in charge here', async () => {
  const { document } = page();
  mountBrowserAgentSection({ document, text, client: fakeClient({ getAccess: async () => ({ ok: true, allowed: true, admin: true, codes: [{ code: 'NRN-AAAA-BBBB', used: false }, { code: 'NRN-CCCC-DDDD', used: true }] }) }) });
  await tick();
  const root = document.getElementById('browser-agent-section');
  const rows = [...root.querySelectorAll('.ba-code-text')].map((n) => n.textContent);
  assert.deepEqual(rows, ['NRN-AAAA-BBBB', 'NRN-CCCC-DDDD']);
  const copyButtons = [...root.querySelectorAll('.ba-icon-btn')].filter((b) => b.getAttribute('aria-label') === 'Copy');
  assert.equal(copyButtons.length, 2);
  assert.deepEqual(copyButtons.map((b) => b.hidden), [false, true]);
  assert.ok(!/Stop all|admin/i.test(root.textContent));
});

test('a server that cannot be reached says so; sizes read plainly', async () => {
  const { document } = page();
  mountBrowserAgentSection({ document, text, client: fakeClient({ getAccess: async () => ({ ok: false, code: 'unavailable' }) }) });
  await tick();
  assert.match(document.getElementById('browser-agent-section').textContent, /cannot be reached/);
  assert.equal(formatSize(512), '1 KB');
  assert.equal(formatSize(2 * 1024 * 1024), '2.0 MB');
});

test('a login opens its own page: the user name is seen at once, the password only after the six digits or the passkey, and it hides again', async () => {
  const { document } = page();
  const client = fakeClient();
  mountBrowserAgentSection({ document, text, client });
  await tick();
  await openAccounts(document);
  document.querySelector('#browser-agent-section .ba-row-open').click();
  await tick();
  const section = document.getElementById('browser-agent-section');
  assert.deepEqual(client.calls.filter((call) => call[0] === 'username'), [['username', 'l1']], 'the user name is asked for on opening');
  assert.ok(section.textContent.includes('who@example.com'), 'and shown, with no confirmation');
  assert.ok(!section.textContent.includes('S3cret'), 'the password is not on the page');
  assert.equal(client.calls.some((call) => call[0] === 'reveal'), false);
  const show = () => [...section.querySelectorAll('.ba-icon-btn')].find((button) => [texts.baShowPass, texts.baHidePass].includes(button.getAttribute('aria-label')));
  // no authenticator and no passkey: it says what to set up, and gives nothing
  provideService(SERVICES.confirmIdentity, { strong: async () => false, confirm: async () => true });
  show().click();
  await tick();
  assert.ok(section.textContent.includes(texts.baNeedStrong));
  assert.equal(client.calls.some((call) => call[0] === 'reveal'), false, 'nothing was asked of the server');
  // confirmation refused (the passkey was cancelled, the digits were wrong): nothing is shown
  provideService(SERVICES.confirmIdentity, { strong: async () => true, confirm: async () => false });
  show().click();
  await tick();
  assert.equal(client.calls.some((call) => call[0] === 'reveal'), false);
  // confirmed: the password shows, then hides on the second press
  provideService(SERVICES.confirmIdentity, { strong: async () => true, confirm: async () => true });
  show().click();
  await tick();
  assert.ok(section.textContent.includes('S3cret-pw-1'));
  assert.deepEqual(client.calls.filter((call) => call[0] === 'reveal'), [['reveal', 'l1']]);
  show().click();
  assert.ok(!section.textContent.includes('S3cret-pw-1'), 'hidden again');
  provideService(SERVICES.confirmIdentity, null);
});

test('each code that is not used has a link to copy', async () => {
  const { window, document } = page();
  let copied = '';
  Object.defineProperty(window.navigator, 'clipboard', { value: { writeText: async (value) => { copied = value; } }, configurable: true });
  mountBrowserAgentSection({ document, text, client: fakeClient() });
  await tick();
  const icons = (label) => [...document.querySelectorAll('#browser-agent-section .ba-icon-btn')].filter((button) => button.getAttribute('aria-label') === label);
  const buttons = icons(texts.baCopyLink);
  assert.equal(buttons.length, 2);
  assert.equal(icons(texts.baCopy).length, 2, 'the code has its copy mark too');
  assert.equal(buttons[0].textContent, '', 'a mark and no words');
  assert.equal(buttons[0].hidden, false);
  assert.equal(buttons[1].hidden, true, 'a code that is used has no link to give');
  const before = buttons[0].innerHTML;
  buttons[0].click();
  await tick();
  assert.equal(copied, 'https://noureon.test/#browser-invite=NRN-AAAA-BBBB');
  assert.notEqual(buttons[0].innerHTML, before, 'a check for a moment');
  await new Promise((resolve) => setTimeout(resolve, 1700));
  assert.equal(buttons[0].innerHTML, before, 'and the mark comes back, the button never changes its size');
});

test('a code that came with a link waits in the box, and is not used until the button is pressed', async () => {
  const { window, document } = page();
  window.localStorage.setItem(PENDING_INVITE_KEY, JSON.stringify({ code: 'NRN-EEEE-FFFF', at: Date.now() }));
  const client = fakeClient({ getAccess: async () => ({ ok: true, allowed: false, admin: false, codes: [] }) });
  mountBrowserAgentSection({ document, text, client });
  await tick();
  const input = document.querySelector('#browser-agent-section input.ba-code');
  assert.equal(input.value, 'NRN-EEEE-FFFF');
  assert.ok(document.getElementById('browser-agent-section').textContent.includes(texts.baRedeemFromLink));
  assert.deepEqual(client.calls, [], 'nothing is redeemed by itself');
  [...document.querySelectorAll('#browser-agent-section .ba-btn')].find((button) => button.textContent === texts.baRedeem).click();
  await tick();
  assert.deepEqual(client.calls, [['redeem', 'NRN-EEEE-FFFF']]);
  assert.equal(window.localStorage.getItem(PENDING_INVITE_KEY), null);
});

test('a person who can already use the browser agent is told the code was not used', async () => {
  const { window, document } = page();
  window.localStorage.setItem(PENDING_INVITE_KEY, JSON.stringify({ code: 'NRN-EEEE-FFFF', at: Date.now() }));
  const client = fakeClient();
  mountBrowserAgentSection({ document, text, client });
  await tick();
  assert.ok(document.getElementById('browser-agent-section').textContent.includes(texts.baRedeemAlready));
  assert.equal(window.localStorage.getItem(PENDING_INVITE_KEY), null);
  assert.deepEqual(client.calls, []);
});

test('the five languages have the same words', () => {
  const keys = Object.keys(browserAgentTexts['zh-TW']).sort();
  for (const language of ['en', 'fr', 'ru', 'es']) assert.deepEqual(Object.keys(browserAgentTexts[language]).sort(), keys, language);
});

test('without the browser of the server, the logins saved in the extension are there to be seen and deleted (there is no login state of a browser to log out of)', async () => {
  const { document } = page();
  const client = fakeClient({ getAccess: async () => ({ ok: true, allowed: false, admin: false, codes: [] }), listComputers: async () => ({ ok: true, computers: [{ device: 'd1', name: 'Chrome · Windows', lastUsedAt: new Date().toISOString() }] }) });
  mountBrowserAgentSection({ document, text, client });
  await tick();
  const root = await openAccounts(document);
  assert.match(root.textContent, /Shop/);
  assert.deepEqual([...root.querySelectorAll('.ba-menu-item')].map((item) => item.textContent), ['Delete password']);
});

test('access was taken back: no code to redeem or give away, and what they kept can still be deleted', async () => {
  const { document } = page();
  const client = fakeClient({ getAccess: async () => ({ ok: true, allowed: false, admin: false, revoked: true, codes: [] }) });
  mountBrowserAgentSection({ document, text, client });
  await tick();
  const root = document.getElementById('browser-agent-section');
  assert.match(root.textContent, /Your access to the browser agent was taken back/);
  assert.equal(root.querySelector('.ba-code'), null);
  assert.equal(root.querySelector('.ba-code-text'), null);
  assert.match((await openAccounts(document)).textContent, /Shop/);
});

test('a used code says who used it, with the address the server masked; a refused code is said in the language of the page', async () => {
  const { document } = page();
  mountBrowserAgentSection({ document, text, client: fakeClient({ getAccess: async () => ({ ok: true, allowed: true, admin: false, codes: [{ code: 'NRN-CCCC-DDDD', used: true, usedBy: 'b***@example.com' }] }) }) });
  await tick();
  assert.equal(document.querySelector('.ba-used-by').textContent, 'b***@example.com');
  const other = page().document;
  const french = (key) => browserAgentTexts.fr[key] ?? key;
  mountBrowserAgentSection({ document: other, text: french, client: fakeClient({ getAccess: async () => ({ ok: true, allowed: false, codes: [] }), redeemCode: async () => ({ ok: false, message: 'Too many wrong codes.', reason: 'too_many' }) }) });
  await tick();
  other.querySelector('.ba-code').value = 'NRN-AAAA-BBBB';
  other.querySelector('.ba-btn.is-primary').click();
  await tick();
  assert.match(other.getElementById('browser-agent-section').textContent, /Trop de codes erronés/);
});

test('opening the list, a login and going back wait for no server; what was changed is shown at once, and an answer that says the same draws nothing again', async () => {
  const { document } = page();
  const client = fakeClient();
  const section = mountBrowserAgentSection({ document, text, client });
  await tick();
  const root = () => document.getElementById('browser-agent-section');
  // From here on the server does not answer.
  const answers = { getAccess: client.getAccess, listLogins: client.listLogins, getProfile: client.getProfile };
  const never = () => new Promise(() => {});
  Object.assign(client, { getAccess: never, listLogins: never, getProfile: never });
  root().querySelector('.ba-row-link').click();
  assert.ok(root().querySelector('.ba-page .ba-row-open'), 'the list is there in the same moment');
  root().querySelector('.ba-row-open').click();
  assert.ok(root().querySelector('.ba-value'), 'and so is the page of a login');
  root().querySelector('.ba-back').click();
  root().querySelector('.ba-back').click();
  assert.ok(root().querySelector('.ba-switch'), 'and the first page');
  root().querySelector('.ba-row-link').click();
  root().querySelectorAll('.ba-menu-item')[1].click();
  await tick();
  assert.ok(!root().querySelector('.ba-row-open'), 'a deleted login is gone before the server was asked again');

  Object.assign(client, answers, { listLogins: async () => ({ ok: true, logins: [] }) });
  await section.refresh();
  const drawn = root().firstChild;
  const again = section.refresh();
  const shown = root().firstChild;
  assert.notEqual(shown, drawn, 'opening the settings draws at once (the language may have changed)');
  await again;
  assert.equal(root().firstChild, shown, 'the same answer leaves the page alone');
  client.listLogins = answers.listLogins;
  await section.refresh();
  assert.ok(root().querySelector('.ba-row-open'), 'something new is drawn');
});

test('the model for the browser: the row says which one, the list is asked for with what holds, and a pick is saved; without the browser agent there is no such row', async () => {
  const { state, configAccess } = config({ browserModel: '' });
  const asked = [];
  const saved = [];
  const models = { words: (id) => (id ? `Name of ${id} · Maker` : ''), choose: (options) => asked.push(options) };
  const { document } = page();
  mountBrowserAgentSection({ document, text, client: fakeClient(), configAccess, saveConfig: async () => { saved.push(state.browserModel); }, models });
  await tick(); await tick();
  const row = document.querySelector('#browser-agent-section .ba-row-link');
  assert.equal(row.querySelector('.ba-title').textContent, 'Model for the browser');
  assert.equal(row.querySelector('.ba-desc').textContent, 'Same as the chat');
  row.click();
  assert.equal(asked[0].current, '');
  await asked[0].onPick('a/b');
  assert.deepEqual([state.browserModel, saved, row.querySelector('.ba-desc').textContent], ['a/b', ['a/b'], 'Name of a/b · Maker']);
  row.click();
  assert.equal(asked[1].current, 'a/b');
  await asked[1].onPick('');
  assert.deepEqual([state.browserModel, row.querySelector('.ba-desc').textContent], ['', 'Same as the chat']);
});

test('how long the model of the browser thinks: little unless the person says otherwise, and the choice is saved', async () => {
  const { document } = page();
  let saved = 0;
  const { state, configAccess } = config({});
  mountBrowserAgentSection({ document, text, client: fakeClient(), configAccess, saveConfig: async () => { saved += 1; }, models: { words: () => '', choose: () => {} } });
  await tick();
  const select = document.querySelector('#browser-agent-section .ba-effort');
  assert.deepEqual([...select.options].map((option) => option.textContent), ['Low', 'Medium', 'High', 'Same as the chat']);
  assert.equal(select.value, 'low');
  select.value = 'chat'; select.dispatchEvent(new document.defaultView.Event('change'));
  await tick();
  assert.deepEqual([state.browserEffort, saved], ['chat', 1]);
});
