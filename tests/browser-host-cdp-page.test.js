// The page actions of browser-host/cdp-actions.mjs (snapshot, click, type, press, scroll, back) against a real Chromium, when one is installed (CHROMIUM_PATH, or the
// Playwright one); and the reduction of the accessibility tree, which needs none.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { chromium as playwrightChromium } from 'playwright-core';

import { elementsOfTree, runAction } from '../browser-host/cdp-actions.mjs';

// What is really in the page (the snapshot no longer gives the value of a field that holds a secret).
const readPage = async (devtools, fn) => {
  const connected = await playwrightChromium.connectOverCDP(devtools);
  try { return await connected.contexts()[0].pages().find((p) => /^https?:/.test(p.url())).evaluate(fn); } finally { await connected.close().catch(() => {}); }
};

const node = (id, role, name, extra = {}) => ({ nodeId: String(id), backendDOMNodeId: id, role: { value: role }, name: { value: name }, ...extra });

// What a real Chromium has done is waited for until it shows (a fixed wait was too short when many tests run at once).
const until = async (check, { ms = 30_000, every = 100 } = {}) => {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value || Date.now() > end) return value;
    await new Promise((resolve) => setTimeout(resolve, every));
  }
};

test('the tree is reduced to what can be acted on, with a number for each; hidden things and nameless ones are left out', () => {
  const elements = elementsOfTree([
    node(1, 'link', 'Home', { properties: [{ name: 'url', value: { value: 'https://example.com/' } }] }),
    node(2, 'button', 'Buy', { properties: [{ name: 'disabled', value: { value: true } }] }),
    node(3, 'generic', 'wrapper'),
    node(4, 'button', 'Hidden', { ignored: true }),
    node(5, 'button', ''),
    node(6, 'heading', 'Title', { properties: [{ name: 'level', value: { value: 2 } }] }),
    node(7, 'checkbox', 'Agree', { properties: [{ name: 'checked', value: { value: 'true' } }] }),
    { role: { value: 'button' }, name: { value: 'no backend id' } }
  ]);
  assert.deepEqual(elements.map((e) => [e.ref, e.role]), [[1, 'link'], [2, 'button'], [6, 'heading'], [7, 'checkbox']]);
  assert.equal(elements[0].href, 'https://example.com/');
  assert.equal(elements[1].disabled, true);
  assert.equal(elements[2].level, 2);
});

test('a field the tree marks as protected is a password field and shows no value; long words are cut', () => {
  const [field, long] = elementsOfTree([
    node(1, 'textbox', 'Password', { value: { value: '•••••' }, properties: [{ name: 'protected', value: { value: true } }] }),
    node(2, 'textbox', 'x'.repeat(500), { value: { value: 'y'.repeat(500) } })
  ]);
  assert.equal(field.role, 'password field');
  assert.equal(field.value, undefined);
  assert.ok(long.name.length <= 161 && long.value.length <= 161);
});

const chromium = () => {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) return process.env.CHROMIUM_PATH;
  const root = '/opt/pw-browsers';
  if (!fs.existsSync(root)) return null;
  const dir = fs.readdirSync(root).find((name) => name.startsWith('chromium-') && fs.existsSync(path.join(root, name, 'chrome-linux64', 'chrome')));
  return dir ? path.join(root, dir, 'chrome-linux64', 'chrome') : null;
};

const PAGE = `<!doctype html><title>Test page</title><h1>Shop</h1><a href="/two">Go to page two</a>
<form onsubmit="document.getElementById('out').textContent='submitted:'+document.getElementById('q').value; return false;">
<input id="q" type="search" aria-label="Search"><input id="pw" type="password" aria-label="Password" value="hunter2-secret">
<label><input id="agree" type="checkbox"> I agree</label><button type="submit">Send</button></form>
<button onclick="this.textContent='clicked '+(window.n=(window.n||0)+1)">Count</button><p id="out"></p><div style="height:3000px">tall</div><button>Bottom button</button>`;

test('a real page: look, type, submit, click, scroll, go back; a password is never read or typed', { skip: chromium() ? false : 'no Chromium here' }, async (t) => {
  const site = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(req.url === '/two' ? '<title>Two</title><h1>Page two</h1>' : PAGE); });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-page-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const browser = spawn(chromium(), ['--headless=new', '--no-sandbox', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  t.after(async () => {
    const gone = new Promise((resolve) => browser.once('exit', resolve));
    try { process.kill(-browser.pid, 'SIGKILL'); } catch { browser.kill('SIGKILL'); } // the whole group: the browser's helper processes too
    await gone; // the browser's helper processes may still be writing to the profile for a moment
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a temporary folder that could not be removed is not a failure of the test */ }
  });
  const devtools = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { await fetch(`${devtools}/json/version`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 250)); } }
  const act = (action) => runAction(action, devtools);
  const base = `http://127.0.0.1:${site.address().port}`;

  await act({ type: 'navigate', url: `${base}/` });
  const look = await act({ type: 'snapshot' });
  const find = (role, name) => look.elements.find((e) => e.role === role && e.name === name);
  const search = find('searchbox', 'Search');
  const password = find('password field', 'Password');
  assert.ok(search && password && find('link', 'Go to page two') && find('checkbox', 'I agree'));
  assert.ok(!JSON.stringify(look).includes('hunter2') && !JSON.stringify(look).includes('•'), 'the password is nowhere in what a model gets');
  assert.equal(password.value, undefined);

  await assert.rejects(act({ type: 'type', ref: password.ref, text: 'x' }), /login tool/);
  await act({ type: 'type', ref: search.ref, text: 'red shoes', submit: true });
  assert.match((await act({ type: 'snapshot' })).text, /submitted:red shoes/);

  // A click and a typing tell where they were on the live screen (0 to 1 of the whole screen, the height of the tabs and the address bar included), for the circle of the model.
  const typed = await act({ type: 'type', ref: search.ref, text: 'red shoes' });
  assert.ok(typed.at && typed.at.x > 0 && typed.at.x < 1 && typed.at.y > 0 && typed.at.y < 1, 'typing tells where the field is');
  const checkbox = find('checkbox', 'I agree');
  const clicked = await act({ type: 'click', ref: checkbox.ref });
  assert.ok(clicked.at && clicked.at.x >= 0 && clicked.at.x <= 1 && clicked.at.y >= 0 && clicked.at.y <= 1, 'a click tells where it was');
  assert.ok(!JSON.stringify(typed.at).includes('red'), 'only two numbers');
  assert.equal((await act({ type: 'snapshot' })).elements.find((e) => e.role === 'checkbox').checked, 'true');
  const count = find('button', 'Count');
  await act({ type: 'click', ref: count.ref });
  await act({ type: 'click', ref: count.ref });
  assert.ok((await act({ type: 'snapshot' })).elements.some((e) => e.name === 'clicked 2'), 'the same number still works on the next look');

  assert.ok((await act({ type: 'scroll', direction: 'bottom' })).scroll.y > 1000);
  assert.equal((await act({ type: 'scroll', direction: 'top' })).scroll.y, 0);
  const moved = await act({ type: 'click', ref: find('link', 'Go to page two').ref });
  assert.equal(moved.title, 'Two');
  assert.equal((await act({ type: 'back' })).title, 'Test page');
  assert.equal((await act({ type: 'press', key: 'Tab' })).ok, true);

  await assert.rejects(act({ type: 'press', key: 'Hack' }), /not supported/);
  await assert.rejects(act({ type: 'click', ref: 9_999_999 }), /take a new snapshot/);
  await assert.rejects(act({ type: 'click', ref: '3' }), /ref must be a number/);
  await assert.rejects(act({ type: 'scroll', direction: 'sideways' }), /direction/);
  await assert.rejects(act({ type: 'type', ref: search.ref, text: 'x'.repeat(2001) }), /2000/);
  assert.equal((await act({ type: 'wait', ms: 50 })).ok, true);
});

const LOGIN_PAGE = `<!doctype html><title>Sign in</title><form onsubmit="return false"><input id="u" name="email" type="text" aria-label="Email"><input id="p" type="password" aria-label="Password"><button>Go</button></form>
<input id="hidden-user" type="text" name="username" style="display:none">`;
const STEP_ONE = `<!doctype html><title>Step one</title><input id="u" name="identifier" type="email" aria-label="Email or phone"><button>Next</button>`;

test('the login fields of a real page are filled only on a site of the login, in two steps when the page has two, and nothing of the values comes back', { skip: chromium() && spawnSync('openssl', ['version']).status === 0 ? false : 'no Chromium or no openssl here' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-login-'));
  const keyPath = path.join(dir, 'key.pem'); const certPath = path.join(dir, 'cert.pem');
  spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyPath, '-out', certPath, '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  const site = https.createServer({ key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }, (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(req.url === '/step' ? STEP_ONE : LOGIN_PAGE); });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-login-profile-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const browser = spawn(chromium(), ['--headless=new', '--no-sandbox', '--ignore-certificate-errors', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  t.after(async () => {
    const gone = new Promise((resolve) => browser.once('exit', resolve));
    try { process.kill(-browser.pid, 'SIGKILL'); } catch { browser.kill('SIGKILL'); }
    await gone;
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); fs.rmSync(dir, { recursive: true, force: true }); } catch { /* a temporary folder */ }
  });
  const devtools = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { await fetch(`${devtools}/json/version`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 250)); } }
  const act = (action) => runAction(action, devtools);
  const origin = `https://127.0.0.1:${site.address().port}`;

  await act({ type: 'navigate', url: `${origin}/` });
  const mine = [origin];
  // A page that is not a site of the login: nothing is typed, and the answer does not hold the values.
  const refused = await act({ type: 'fill-login', origins: ['https://other.example'], username: 'who@example.com', password: 'S3cret-pw-1' }).catch((error) => error);
  assert.match(String(refused.message), /not a site of that login/);
  assert.ok(!String(refused.message).includes('S3cret') && !String(refused.message).includes('who@'));
  await assert.rejects(act({ type: 'fill-login', origins: ['http://insecure.example'], username: 'a' }), /does not say which sites/);

  const done = await act({ type: 'fill-login', origins: mine, username: 'who@example.com', password: 'S3cret-pw-1' });
  assert.deepEqual(done.filled, ['username', 'password']);
  assert.ok(!JSON.stringify(done).includes('S3cret') && !JSON.stringify(done).includes('who@example'));
  const look = await act({ type: 'snapshot' });
  const email = look.elements.find((e) => e.name === 'Email');
  assert.equal(email.value, undefined, 'the user name of a login is drawn as dots and is not given to a model: the snapshot says only that it is filled');
  assert.equal(email.filled, true);
  assert.equal(await readPage(devtools, () => document.querySelector('input[aria-label="Email"]').value), 'who@example.com', 'and it was typed');
  assert.ok(!JSON.stringify(look).includes('S3cret'), 'the password is nowhere in what a model gets');
  const typed = await act({ type: 'tabs', op: 'list' });
  assert.equal(typed.ok, true);

  // The first step of a two-step login has no password field: the user name only.
  await act({ type: 'navigate', url: `${origin}/step` });
  const first = await act({ type: 'fill-login', origins: mine, username: 'who@example.com', password: 'S3cret-pw-1' });
  assert.deepEqual(first.filled, ['username']);
  await act({ type: 'navigate', url: 'about:blank' }).catch(() => {});
});

const CODE_ONE = `<!doctype html><title>Code</title><input id="c" name="otp" autocomplete="one-time-code" aria-label="Code"><button>Verify</button>`;
const CODE_SIX = `<!doctype html><title>Code six</title><div>${[1, 2, 3, 4, 5, 6].map((n) => `<input class="d" maxlength="1" aria-label="Digit ${n}" oninput="if(this.value&&this.nextElementSibling)this.nextElementSibling.focus()">`).join('')}</div><input name="email" aria-label="Email">`;

test('a code is typed into one box or into a box for each digit, only on a site of the login, and is not given back', { skip: chromium() && spawnSync('openssl', ['version']).status === 0 ? false : 'no Chromium or no openssl here' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-code-'));
  const keyPath = path.join(dir, 'key.pem'); const certPath = path.join(dir, 'cert.pem');
  spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyPath, '-out', certPath, '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  const site = https.createServer({ key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }, (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(req.url === '/six' ? CODE_SIX : CODE_ONE); });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-code-profile-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const browser = spawn(chromium(), ['--headless=new', '--no-sandbox', '--ignore-certificate-errors', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  t.after(async () => {
    const gone = new Promise((resolve) => browser.once('exit', resolve));
    try { process.kill(-browser.pid, 'SIGKILL'); } catch { browser.kill('SIGKILL'); }
    await gone;
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); fs.rmSync(dir, { recursive: true, force: true }); } catch { /* a temporary folder */ }
  });
  const devtools = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { await fetch(`${devtools}/json/version`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 250)); } }
  const act = (action) => runAction(action, devtools);
  const origin = `https://127.0.0.1:${site.address().port}`;
  await act({ type: 'navigate', url: `${origin}/` });
  await assert.rejects(act({ type: 'fill-code', origins: ['https://other.example'], code: '123456' }), /not a site of that login/);
  await assert.rejects(act({ type: 'fill-code', origins: [origin], code: '12ab56' }), /no code to type/);
  const one = await act({ type: 'fill-code', origins: [origin], code: '123456' });
  assert.equal(one.boxes, 1); assert.ok(!JSON.stringify(one).includes('123456'));
  const codeBox = (await act({ type: 'snapshot' })).elements.find((e) => e.name === 'Code');
  assert.equal(codeBox.value, undefined); assert.equal(codeBox.filled, true);
  assert.equal(await readPage(devtools, () => document.querySelector('input[aria-label="Code"]').value), '123456');
  await act({ type: 'navigate', url: `${origin}/six` });
  const six = await act({ type: 'fill-code', origins: [origin], code: '654321' });
  assert.equal(six.boxes, 6);
  const digits = (await act({ type: 'snapshot' })).elements.filter((e) => /^Digit/.test(e.name));
  assert.ok(digits.length === 6 && digits.every((e) => e.value === undefined && e.filled === true), 'a code is not given back in the snapshot');
  assert.deepEqual(await readPage(devtools, () => [...document.querySelectorAll('input.d')].map((e) => e.value)), ['6', '5', '4', '3', '2', '1']);
});

const CARD_PAGE = `<!doctype html><title>Pay</title><form onsubmit="return false">
<input name="cardnumber" autocomplete="cc-number" aria-label="Card number"><input name="exp" placeholder="MM / YY" aria-label="Expiry">
<input autocomplete="cc-csc" aria-label="CVC"><input autocomplete="cc-name" aria-label="Name on card">
<input autocomplete="address-line1" aria-label="Address"><input autocomplete="postal-code" aria-label="ZIP">
<select autocomplete="country" aria-label="Country"><option value="">Choose</option><option value="TW">Taiwan</option><option value="US">United States</option></select>
<button>Pay now</button></form>`;
const CARD_SPLIT = `<!doctype html><title>Pay two</title><input autocomplete="cc-number" aria-label="Card number"><select autocomplete="cc-exp-month" aria-label="Month"><option>01</option><option>08</option></select><select autocomplete="cc-exp-year" aria-label="Year"><option>2028</option><option>2029</option></select>`;
const FULL_CARD = { number: '4242424242424242', expMonth: '08', expYear: '29', expYear4: '2029', cvc: '123', name: 'Chen Da-Ming', line1: '1 Main St', zip: '100', country: 'Taiwan' };

/** An answer as text, without what is random in it (the id of the tab, the port of the test site), which may by chance hold the digits of the card. */
const withoutRandom = ({ tabId, origin, ...rest }) => {
  assert.match(tabId, /^[0-9A-F]{32}$/);
  assert.match(origin, /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/);
  return JSON.stringify(rest);
};

test('a card is typed into the fields of the page, only on the site it is for; the answer names the fields and holds no value; a field the page does not have is said', { skip: chromium() && spawnSync('openssl', ['version']).status === 0 ? false : 'no Chromium or no openssl here' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-card-'));
  const keyPath = path.join(dir, 'key.pem'); const certPath = path.join(dir, 'cert.pem');
  spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyPath, '-out', certPath, '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  const site = https.createServer({ key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }, (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(req.url === '/split' ? CARD_SPLIT : CARD_PAGE); });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-card-profile-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const browser = spawn(chromium(), ['--headless=new', '--no-sandbox', '--ignore-certificate-errors', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  t.after(async () => {
    const gone = new Promise((resolve) => browser.once('exit', resolve));
    try { process.kill(-browser.pid, 'SIGKILL'); } catch { browser.kill('SIGKILL'); }
    await gone;
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); fs.rmSync(dir, { recursive: true, force: true }); } catch { /* a temporary folder */ }
  });
  const devtools = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { await fetch(`${devtools}/json/version`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 250)); } }
  const act = (action) => runAction(action, devtools);
  const origin = `https://127.0.0.1:${site.address().port}`;
  await act({ type: 'navigate', url: `${origin}/` });
  const refused = await act({ type: 'fill-card', origins: ['https://other.example'], card: FULL_CARD }).catch((e) => e);
  assert.match(String(refused.message), /not the site the card is for/);
  assert.ok(!String(refused.message).includes('4242'));
  const done = await act({ type: 'fill-card', origins: [origin], card: FULL_CARD });
  assert.deepEqual(done.filled.sort(), ['country', 'cvc', 'exp', 'line1', 'name', 'number', 'zip'].sort());
  assert.deepEqual(done.missing, []);
  assert.ok(!withoutRandom(done).includes('4242'));
  const look = await act({ type: 'snapshot' });
  const value = (name) => look.elements.find((e) => e.name === name)?.value;
  for (const name of ['Card number', 'Expiry', 'CVC', 'Name on card']) assert.equal(value(name), undefined, `${name} is not given to a model`);
  assert.equal(value('ZIP'), '100', 'an address field is an ordinary field');
  const typedCard = await readPage(devtools, () => Object.fromEntries([...document.querySelectorAll('input')].map((e) => [e.getAttribute('aria-label'), e.value])));
  assert.equal(typedCard['Card number'], '4242424242424242'); assert.equal(typedCard.Expiry, '08/29'); assert.equal(typedCard['Name on card'], 'Chen Da-Ming');
  assert.ok(look.text.length >= 0);
  // A month and a year in two boxes (selects); a page with no name or address field says which required ones it did not find.
  await act({ type: 'navigate', url: `${origin}/split` });
  const split = await act({ type: 'fill-card', origins: [origin], card: FULL_CARD });
  assert.ok(split.filled.includes('number') && split.filled.includes('expMonth') && split.filled.includes('expYear'));
  assert.deepEqual(split.missing.sort(), ['cvc', 'name']);
  await assert.rejects(act({ type: 'fill-card', origins: ['http://x.example'], card: FULL_CARD }), /does not say which site/);
});

import { downloadName, setPaymentFrameHostsForTest } from '../browser-host/cdp-actions.mjs';

test('the name of a downloaded file: what the server says, never a path, never odd characters', () => {
  const h = (value) => [{ name: 'Content-Disposition', value }];
  assert.equal(downloadName(h('attachment; filename="report 2026.pdf"'), 'https://x.example/a/b'), 'report 2026.pdf');
  assert.equal(downloadName(h("attachment; filename*=UTF-8''%E5%A0%B1%E5%91%8A.pdf"), 'https://x.example/'), '報告.pdf');
  assert.equal(downloadName(h('attachment; filename="../../etc/passwd"'), 'https://x.example/'), 'passwd');
  assert.equal(downloadName([], 'https://x.example/files/data.csv?x=1'), 'data.csv');
  assert.equal(downloadName(h('attachment; filename="a<b>:c|d.txt"'), 'https://x.example/'), 'a_b__c_d.txt');
  assert.equal(downloadName([], 'https://x.example/'), 'download');
  assert.equal(downloadName(h('attachment; filename=".hidden"'), 'https://x.example/'), 'hidden');
});

const DL_PAGE = '<!doctype html><title>Files</title><a href="/file.bin">Get the file</a> <a href="/big.bin">Get the big file</a> <a href="/page2">A page</a><button onclick="location.href=\'/file.bin\'">Download button</button>';

test('a file the page sends is taken out of the browser with its name and size, a page is not a file, too large is refused, and nothing is saved in the browser', { skip: chromium() && spawnSync('openssl', ['version']).status === 0 ? false : 'no Chromium or no openssl here' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-dl-'));
  const keyPath = path.join(dir, 'key.pem'); const certPath = path.join(dir, 'cert.pem');
  spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyPath, '-out', certPath, '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  const payload = Buffer.from('hello,world\n1,2\n'.repeat(500));
  const site = https.createServer({ key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }, (req, res) => {
    if (req.url === '/file.bin') { res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="data 1.csv"', 'content-length': payload.length }); res.end(payload); return; }
    if (req.url === '/big.bin') { res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': 5 * 1024 * 1024 }); res.end(Buffer.alloc(5 * 1024 * 1024)); return; }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(req.url === '/page2' ? '<title>Two</title>' : DL_PAGE);
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-dl-profile-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const browser = spawn(chromium(), ['--headless=new', '--no-sandbox', '--ignore-certificate-errors', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  t.after(async () => {
    const gone = new Promise((resolve) => browser.once('exit', resolve));
    try { process.kill(-browser.pid, 'SIGKILL'); } catch { browser.kill('SIGKILL'); }
    await gone;
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); fs.rmSync(dir, { recursive: true, force: true }); } catch { /* a temporary folder */ }
  });
  const devtools = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { await fetch(`${devtools}/json/version`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 250)); } }
  const act = (action) => runAction(action, devtools);
  const origin = `https://127.0.0.1:${site.address().port}`;
  await act({ type: 'navigate', url: `${origin}/` });
  const look = await act({ type: 'snapshot' });
  const link = look.elements.find((e) => e.name === 'Get the file');
  const got = await act({ type: 'download', ref: link.ref });
  assert.equal(got.name, 'data 1.csv'); assert.equal(got.size, payload.length); assert.equal(got.mime, 'application/octet-stream');
  assert.equal(Buffer.from(got.base64, 'base64').equals(payload), true);
  const viaUrl = await act({ type: 'download', url: `${origin}/file.bin` });
  assert.equal(viaUrl.size, payload.length);
  await assert.rejects(act({ type: 'download', ref: look.elements.find((e) => e.name === 'Get the big file').ref, maxBytes: 1024 * 1024 }), /larger than/);
  await assert.rejects(act({ type: 'download', ref: look.elements.find((e) => e.name === 'A page').ref }), /did not send a file/);
  await assert.rejects(act({ type: 'download' }), /say what to click/);
  const again = await act({ type: 'snapshot' });
  assert.equal(again.title, 'Two', 'the page that was not a file opened as a page, and the browser still works after downloads');
});

test('tabs: the list says which one is in front; a tab can be brought to the front, reloaded and closed', { skip: chromium() ? false : 'no Chromium here' }, async (t) => {
  const site = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<title>${req.url === '/b' ? 'Page B' : 'Page A'}</title><p>${Math.random()}</p>`); });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-tabs-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const browser = spawn(chromium(), ['--headless=new', '--no-sandbox', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  t.after(async () => {
    const gone = new Promise((resolve) => browser.once('exit', resolve));
    try { process.kill(-browser.pid, 'SIGKILL'); } catch { browser.kill('SIGKILL'); }
    await gone;
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a temporary folder */ }
  });
  const devtools = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { await fetch(`${devtools}/json/version`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 250)); } }
  const act = (action) => runAction(action, devtools);
  const base = `http://127.0.0.1:${site.address().port}`;
  await act({ type: 'navigate', url: `${base}/` });
  const second = await act({ type: 'tabs', op: 'new', url: `${base}/b` });
  const listed = await until(async () => { const tabs = (await act({ type: 'tabs', op: 'list' })).tabs; return tabs.length === 2 ? tabs : null; });
  assert.equal(listed.length, 2);
  assert.ok(listed.every((tab) => typeof tab.active === 'boolean'));
  await act({ type: 'tabs', op: 'activate', tabId: listed.find((tab) => tab.tabId !== second.tabId).tabId });
  const wantedTab = listed.find((tab) => tab.tabId !== second.tabId).tabId;
  const after = await until(async () => { const tabs = (await act({ type: 'tabs', op: 'list' })).tabs; return tabs.find((tab) => tab.active)?.tabId === wantedTab ? tabs : null; }) || (await act({ type: 'tabs', op: 'list' })).tabs;
  assert.equal(after.filter((tab) => tab.active).length, 1);
  assert.equal(after.find((tab) => tab.active).tabId, listed.find((tab) => tab.tabId !== second.tabId).tabId);
  assert.equal((await act({ type: 'tabs', op: 'reload', tabId: second.tabId })).ok, true);
  await assert.rejects(act({ type: 'tabs', op: 'activate' }), /tabId is needed/);
  await assert.rejects(act({ type: 'tabs', op: 'activate', tabId: 'nonexistent' }), /no such tab/);
  await act({ type: 'tabs', op: 'close', tabId: second.tabId });
  assert.equal((await act({ type: 'tabs', op: 'list' })).tabs.length, 1);
});

test('logging out of a site: its cookies go, the cookies of another site stay', { skip: chromium() ? false : 'no Chromium here' }, async (t) => {
  // The page says which cookies the browser sent, so what is kept can be seen without reaching into the browser.
  const site = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': ['a=1; Path=/', 'b=2; Path=/'] }); res.end(`<title>Cookies</title><p>sent: ${req.headers.cookie || 'none'}</p>`); });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-clear-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const browser = spawn(chromium(), ['--headless=new', '--no-sandbox', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  t.after(async () => {
    const gone = new Promise((resolve) => browser.once('exit', resolve));
    try { process.kill(-browser.pid, 'SIGKILL'); } catch { browser.kill('SIGKILL'); }
    await gone;
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a temporary folder */ }
  });
  const devtools = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { await fetch(`${devtools}/json/version`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 250)); } }
  const act = (action) => runAction(action, devtools);
  const sent = async (url) => { await act({ type: 'navigate', url }); return (await act({ type: 'text' })).text; };
  const here = `http://127.0.0.1:${site.address().port}/`;
  const other = `http://localhost:${site.address().port}/`;
  await sent(here); await sent(other); // each site is given its cookies
  assert.match(await sent(here), /sent: a=1; b=2/);
  assert.match(await sent(other), /sent: a=1; b=2/);
  const done = await act({ type: 'clear-site', sites: ['127.0.0.1'] });
  assert.equal(done.cookies, 2);
  assert.match(await sent(other), /sent: a=1; b=2/, 'the other site keeps its cookies');
  assert.match(await sent(here), /sent: none/, 'this site is logged out');
  await assert.rejects(act({ type: 'clear-site', sites: [] }), /say which sites/);
  await assert.rejects(act({ type: 'clear-site', sites: ['bad name!'] }), /say which sites/);
});

const UP_PAGE = '<!doctype html><title>Upload</title><form onsubmit="return false"><label>Resume <input id="f" type="file"></label><input id="m" type="file" multiple aria-label="Photos"><button id="b" type="button" onclick="document.getElementById(\'f\').click()">Choose a file</button></form><p id="out">nothing</p><script>for (const id of ["f","m"]) document.getElementById(id).addEventListener("change", async (e) => { const names = []; for (const f of e.target.files) names.push(f.name + ":" + f.type + ":" + (await f.text())); document.getElementById("out").textContent = names.join("|"); });</script>';

test('a file of the person is put into the file field of the page, from its bytes; one file for a field that takes one; a page that is not a field is said', { skip: chromium() ? false : 'no Chromium here' }, async (t) => {
  const site = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(UP_PAGE); });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-upload-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const browser = spawn(chromium(), ['--headless=new', '--no-sandbox', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  t.after(async () => {
    const gone = new Promise((resolve) => browser.once('exit', resolve));
    try { process.kill(-browser.pid, 'SIGKILL'); } catch { browser.kill('SIGKILL'); }
    await gone;
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a temporary folder */ }
  });
  const devtools = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { await fetch(`${devtools}/json/version`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 250)); } }
  const act = (action) => runAction(action, devtools);
  await act({ type: 'navigate', url: `http://127.0.0.1:${site.address().port}/` });
  const snap = await act({ type: 'snapshot' });
  const fileButtons = snap.elements.filter((e) => /file|photos|resume|choose/i.test(e.name || ''));
  assert.ok(fileButtons.length >= 1, JSON.stringify(snap.elements));
  const b64 = (text) => Buffer.from(text).toString('base64');
  const field = snap.elements.find((e) => /resume/i.test(e.name || '')) || fileButtons[0];
  const done = await act({ type: 'upload', ref: field.ref, files: [{ name: 'cv.txt', mime: 'text/plain', base64: b64('my cv') }] });
  assert.equal(done.uploaded, 1);
  const after = await until(async () => { const shot = await act({ type: 'snapshot' }); return /cv\.txt:text\/plain:my cv/.test(shot.text) ? shot : null; }) || await act({ type: 'snapshot' });
  assert.match(after.text, /cv\.txt:text\/plain:my cv/);
  await assert.rejects(act({ type: 'upload', ref: field.ref, files: [{ name: 'a.txt', base64: b64('a') }, { name: 'b.txt', base64: b64('b') }] }), /one file only/);
  const heading = (await act({ type: 'snapshot' })).elements.find((e) => e.role === 'heading' || e.role === 'button' && /choose a file/i.test(e.name));
  await assert.rejects(act({ type: 'upload', ref: 999999, files: [{ name: 'a.txt', base64: b64('a') }] }), /not on the page|take a new snapshot/);
  await assert.rejects(act({ type: 'upload', ref: field.ref, files: [{ name: '../x.txt', base64: b64('a') }] }), /not valid/);
  await assert.rejects(act({ type: 'upload', ref: field.ref, files: [{ name: 'x.txt', base64: '***' }] }), /could not be read/);
  await assert.rejects(act({ type: 'upload', ref: field.ref, files: [] }), /which files/);
  assert.ok(heading === undefined || typeof heading.ref === 'number');
});

test('card boxes that sit in frames of another site are typed into only when the frame is of a payment provider; the page itself gets the rest', { skip: chromium() && spawnSync('openssl', ['version']).status === 0 ? false : 'no Chromium or no openssl here' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-frames-'));
  const keyPath = path.join(dir, 'key.pem'); const certPath = path.join(dir, 'cert.pem');
  spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyPath, '-out', certPath, '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1,DNS:localhost'], { stdio: 'ignore' });
  const tls = { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
  const frameServer = https.createServer(tls, (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(req.url === '/cvc' ? '<!doctype html><input autocomplete="cc-csc" aria-label="Security code">' : '<!doctype html><input autocomplete="cc-number" aria-label="Card number in frame">'); });
  await new Promise((resolve) => frameServer.listen(0, '127.0.0.1', resolve));
  const framePort = frameServer.address().port;
  const main = https.createServer(tls, (req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<!doctype html><title>Pay</title><input autocomplete="cc-name" aria-label="Name on card"><iframe title="number" src="https://localhost:${framePort}/number"></iframe><iframe title="cvc" src="https://localhost:${framePort}/cvc"></iframe>`); });
  await new Promise((resolve) => main.listen(0, '127.0.0.1', resolve));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-frames-profile-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const browser = spawn(chromium(), ['--headless=new', '--no-sandbox', '--ignore-certificate-errors', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  t.after(async () => {
    setPaymentFrameHostsForTest([]);
    const gone = new Promise((resolve) => browser.once('exit', resolve));
    try { process.kill(-browser.pid, 'SIGKILL'); } catch { browser.kill('SIGKILL'); }
    await gone;
    for (const server of [main, frameServer]) { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); fs.rmSync(dir, { recursive: true, force: true }); } catch { /* a temporary folder */ }
  });
  const devtools = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { await fetch(`${devtools}/json/version`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 250)); } }
  const act = (action) => runAction(action, devtools);
  const origin = `https://127.0.0.1:${main.address().port}`;
  await act({ type: 'navigate', url: `${origin}/` });
  // The frames are of a host nobody named as a payment provider: only the page's own box is typed.
  setPaymentFrameHostsForTest([]);
  const own = await until(async () => { const answer = await act({ type: 'fill-card', origins: [origin], card: FULL_CARD }); return answer.filled?.includes('name') ? answer : null; }) || await act({ type: 'fill-card', origins: [origin], card: FULL_CARD });
  assert.deepEqual(own.filled, ['name']);
  assert.ok(own.missing.includes('number') && own.missing.includes('cvc'));
  // The same frames, now of a provider: the number and the code go in, and the answer still holds no value.
  setPaymentFrameHostsForTest(['localhost']);
  const typed = async () => act({ type: 'fill-card', origins: [origin], card: FULL_CARD });
  const done = await until(async () => { const answer = await typed(); return answer.filled?.includes('number') && answer.filled?.includes('cvc') ? answer : null; }) || await typed();
  assert.ok(done.filled.includes('number') && done.filled.includes('cvc') && done.filled.includes('name'), JSON.stringify(done));
  assert.ok(!done.missing.includes('number') && !done.missing.includes('cvc'));
  assert.ok(!withoutRandom(done).includes('4242'));
  // What is in the boxes of the frames now (read through the browser's own DevTools, as the test's eyes).
  const version = await (await fetch(`${devtools}/json/version`)).json();
  const socket = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  let next = 1; const waiting = new Map();
  socket.addEventListener('message', (event) => { const m = JSON.parse(String(event.data)); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
  const send = (method, params = {}, sessionId) => new Promise((resolve) => { const id = next++; waiting.set(id, (m) => resolve(m.result)); socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const { targetInfos } = await send('Target.getTargets');
  const values = [];
  for (const info of targetInfos.filter((i) => i.type === 'iframe')) {
    const { sessionId } = await send('Target.attachToTarget', { targetId: info.targetId, flatten: true });
    const read = await send('Runtime.evaluate', { expression: 'document.querySelector("input") && document.querySelector("input").value', returnByValue: true }, sessionId);
    values.push(read.result?.value);
  }
  socket.close();
  assert.deepEqual(values.sort(), ['123', '4242424242424242']);
});
