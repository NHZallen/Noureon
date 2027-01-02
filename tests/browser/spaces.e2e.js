import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import test, { after, before } from 'node:test';

import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// The closed frame of the spaces and the page of a shared one, as they are BUILT and with the policies of vercel.json (docs/superpowers/specs/2026-12-27-spaces-design.md, §5 and §7). The answers of the server are
// made up here; the server itself is tried in tests/server/server-spaces.test.js.

const dist = new URL('../../dist/', import.meta.url).pathname;
const vercel = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
const policyOf = (source) => vercel.headers.find((rule) => rule.source === source).headers.find((header) => header.key === 'Content-Security-Policy').value;
const API = 'https://api.noureon.com/v1/shared-spaces/';
const CODE = 'abcdefghijklmnopqrst';
const HASH = 'a'.repeat(64);
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
let site;
let browser;

before(async () => {
  assert.ok(existsSync(`${dist}index.html`), 'dist/ is missing: run `npm run build` first');
  site = await serveDist(dist, { headers: (path) => ({ 'content-security-policy': policyOf(path === '/space-frame.html' ? '/space-frame.html' : '/((?!space-frame\\.html|panel$).*)') }) });
  browser = await launchBrowser();
}, { timeout: 60_000 });
after(async () => {
  await browser?.close();
  await site?.close();
});

// What the page of a space tries: what it may, and what it must not.
const PAGE = `<!doctype html><html><head><title>t</title><style>body{margin:0;background:rgb(16,0,51);color:white}h1{margin-top:var(--space-top)}</style></head><body><h1>Tea</h1><form id="f"><input name="q" value="cup"><button>go</button></form><img id="i"><a id="a" href="#end">down</a><p style="height:1500px"></p><p id="end">end</p>
<script>
const tried = window.tried = {};
tried.origin = self.origin;
try { tried.outside = parent.document.title; } catch { tried.outside = 'closed'; }
try { tried.cookie = document.cookie; } catch { tried.cookie = 'closed'; }
localStorage.setItem('k', 'v'); tried.storage = localStorage.getItem('k');
tried.loaded = space.load('cups', 0);
fetch('https://api.example.org/tea').then((r) => r.json()).then((j) => { tried.fetched = j.tea; });
const x = new XMLHttpRequest(); x.open('GET', 'https://example.org/'); x.onerror = () => { tried.xhr = 'blocked'; }; x.onload = () => { tried.xhr = 'open'; }; x.send();
const far = new Image(); far.onerror = () => { tried.far = 'blocked'; }; far.onload = () => { tried.far = 'open'; }; far.src = 'https://example.org/a.png?secret=1';
space.files.picture('${HASH}').then((url) => { document.getElementById('i').src = url; tried.picture = url.slice(0, 5); });
document.getElementById('f').addEventListener('submit', (e) => { e.preventDefault(); tried.form = new FormData(e.target).get('q'); });
document.querySelector('#f button').click();
space.ask('?').catch((e) => { tried.ask = e.message; });
space.save('cups', 9).then(() => { tried.saved = space.load('cups'); });
setTimeout(() => { location.href = 'https://example.org/?left=1'; }, 700);
</script></body></html>`;

test('a shared space runs in its closed frame: it reads the web and files only through the page, and gets out by no way', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const problems = [];
  const outside = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  await context.route((url) => !url.href.startsWith(site.url) && !/^(data|blob):/.test(url.href), (route) => {
    const request = route.request();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const { href } = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (href === `${API}${CODE}`) return route.fulfill({ json: { name: 'Tea', icon: '🍵', source: PAGE, uses: ['files', 'model'], sites: ['api.example.org'], withPrivate: true, data: { cups: 3 }, owner: 'Ada', files: [{ id: HASH, name: 'cup.png', type: 'image/png', kind: 'image', source: 'space', note: '' }], folder: '11111111-1111-4111-8111-111111111111' }, headers });
    if (href === `${API}${CODE}/call`) return route.fulfill({ json: { value: { url: 'https://api.example.org/tea', at: 1, type: 'application/json', text: '{"tea":"oolong"}' } }, headers });
    if (/\/shared-assets\//.test(href)) return route.fulfill({ body: PIXEL, contentType: 'image/png', headers });
    outside.push(href);
    return route.abort();
  });
  try {
    await page.goto(`${site.url}/spaces/${CODE}`);
    await page.waitForSelector('.sp-frame.is-ready');
    await page.waitForTimeout(500);
    const frame = page.frames().find((one) => one.url().endsWith('/space-frame.html'));
    const tried = await frame.evaluate(() => window.tried);
    // (The picture is asked of the storage only where the build knows its address.)
    const { picture = 'blob:', ...rest } = tried;
    assert.equal(picture, 'blob:');
    assert.deepEqual(rest, { origin: 'null', outside: 'closed', cookie: 'closed', storage: 'v', loaded: 3, form: 'cup', saved: 9, xhr: 'blocked', far: 'blocked', fetched: 'oolong', ask: 'This works once it is one of your own spaces' });
    assert.equal(await page.textContent('.sps-name'), 'Tea');
    assert.equal(await page.textContent('.sps-by'), 'A space shared by Ada');
    const bar = await page.locator('.sps-bar').boundingBox();
    assert.ok(bar.x >= 8 && bar.x + bar.width <= 382 && bar.y + bar.height <= 844);
    assert.ok(await frame.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--space-bottom'))) > bar.height, 'its page knows how much of it the bar covers');
    await page.waitForTimeout(700);
    assert.equal(page.frames().some((one) => /example\.org/.test(one.url())), false, 'it cannot lead its frame away');
    assert.deepEqual(outside.filter((url) => /example\.org/.test(url)), [], 'and nothing of it reached the network');
    assert.deepEqual(problems, []);
    // "Add" leaves the code for the app; somebody who is not signed in is asked to.
    await page.click('.sps-bar .ss-button');
    await page.waitForURL(/#login-section$/);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('noureon:pending-space')).code), CODE);
  } finally {
    await context.close();
  }
}, { timeout: 60_000 });

test('the page the spaces are written into takes nothing when it is opened by itself or held by another site', async () => {
  const context = await browser.newContext();
  const server = createServer((request, response) => { response.writeHead(200, { 'content-type': 'text/html' }); response.end(request.url === '/' ? `<iframe src="${site.url}/space-frame.html"></iframe>` : ''); });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', () => resolve(undefined)); });
  const holder = { url: `http://localhost:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/` };
  try {
    const page = await context.newPage();
    await page.goto(`${site.url}/space-frame.html`);
    await page.evaluate(() => window.postMessage({ type: 'noureon-space', html: '<h1>not ours</h1>' }, '*'));
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => document.body.innerHTML.trim()), '');
    assert.equal(await page.evaluate(() => self.origin), 'null');
    // Another site, a server of its own: a page a route makes up has no address, and a newer browser then waits for a permission before it opens anything of this computer.
    const refused = new Promise((resolve) => { page.on('console', (message) => { if (/frame-ancestors/.test(message.text())) resolve(true); }); });
    await page.goto(holder.url);
    assert.equal(await Promise.race([refused, page.waitForTimeout(5000).then(() => false)]), true, 'its policy refuses to be held');
  } finally {
    await context.close();
    server.closeAllConnections();
    server.close();
  }
}, { timeout: 30_000 });

test('a link that is not shared any more says so', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-TW' });
  try {
    const page = await context.newPage();
    await context.route((url) => !url.href.startsWith(site.url), (route) => route.fulfill({ status: 404, json: { error: {} }, headers: { 'access-control-allow-origin': '*' } }));
    await page.goto(`${site.url}/spaces/${CODE}`);
    await page.waitForSelector('.ss-notice-title');
    assert.equal(await page.textContent('.ss-notice-title'), '找不到這個空間');
    assert.equal(await page.locator('.sps-bar').isVisible(), false);
  } finally {
    await context.close();
  }
}, { timeout: 30_000 });
