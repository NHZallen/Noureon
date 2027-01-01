// With a real Chromium: which open pages are written down and opened again (browser-host/cdp-actions.mjs, `tabs` keep and restore), and that what is typed into a form, a card's security code too,
// is not in what is kept of the profile (browser-host/docker-args.mjs, PROFILE_EXCLUDES).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { runAction } from '../browser-host/cdp-actions.mjs';
import { PROFILE_EXCLUDES } from '../browser-host/docker-args.mjs';

const chromium = () => ['/opt/pw-browsers/chromium', process.env.CHROMIUM_PATH, '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((file) => file && fs.existsSync(file));
const skip = chromium() ? false : 'no Chromium here';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const PAY = '<!doctype html><title>Pay</title><form action="/done" method="post"><input name="n" autocomplete="cc-number"><input name="v" autocomplete="cc-csc"><input name="h" autocomplete="cc-name"><input name="s"><button id="b">Pay</button></form>';

async function world(t) {
  const site = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(req.url === '/pay' ? PAY : `<title>${req.url}</title>ok`); });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  const folders = [];
  const running = [];
  const folder = () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-kept-')); folders.push(dir); return dir; };
  const start = async (dir) => {
    const port = 20000 + Math.floor(Math.random() * 20000);
    const browser = spawn(chromium(), ['--headless=new', '--no-sandbox', '--no-first-run', '--password-store=basic', '--restore-last-session', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`], { stdio: 'ignore' });
    running.push(browser);
    const devtools = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 240; i += 1) { try { await fetch(`${devtools}/json/version`); break; } catch { await sleep(250); } }
    const stop = async () => { if (browser.exitCode !== null || browser.signalCode !== null) return; const gone = new Promise((resolve) => browser.once('exit', resolve)); browser.kill('SIGINT'); await gone; };
    return { devtools, act: (action) => runAction(action, devtools), stop };
  };
  t.after(async () => {
    for (const browser of running) if (browser.exitCode === null && browser.signalCode === null) { const gone = new Promise((resolve) => browser.once('exit', resolve)); browser.kill('SIGKILL'); await gone; }
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    for (const dir of folders) try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a temporary folder */ }
  });
  return { origin: `http://127.0.0.1:${site.address().port}`, start, folder };
}

const addresses = async (browser, origin) => (await browser.act({ type: 'tabs', op: 'list' })).tabs.map((tab) => tab.url.replace(origin, ''));

test('the addresses of the open pages are written down, the one in front first and a page that takes a card left out, and another browser opens them again in place of its empty tab', { skip }, async (t) => {
  const w = await world(t);
  const first = await w.start(w.folder());
  await first.act({ type: 'navigate', url: `${w.origin}/a` });
  for (const page of ['/pay', '/b']) await first.act({ type: 'tabs', op: 'new', url: `${w.origin}${page}` });
  await sleep(800);
  const { tabs } = await first.act({ type: 'tabs', op: 'list' });
  await first.act({ type: 'tabs', op: 'activate', tabId: tabs.find((tab) => tab.url.endsWith('/b')).tabId });
  const { urls } = await first.act({ type: 'tabs', op: 'keep' });
  assert.deepEqual(urls, [`${w.origin}/b`, `${w.origin}/a`]);
  await first.stop();

  const second = await w.start(w.folder());
  assert.deepEqual(await second.act({ type: 'tabs', op: 'restore', urls: [...urls, 'chrome://settings', 'file:///etc/passwd', 'not an address'] }), { ok: true, opened: 2 });
  await sleep(800);
  assert.deepEqual((await addresses(second, w.origin)).sort(), ['/a', '/b']);
  assert.equal((await second.act({ type: 'tabs', op: 'list' })).tabs.find((tab) => tab.active).url, `${w.origin}/b`);
  assert.deepEqual(await second.act({ type: 'tabs', op: 'restore', urls: [] }), { ok: true, opened: 0 });
});

test('before a browser is put aside, its pages that take a card are closed; the only page is emptied instead', { skip }, async (t) => {
  const w = await world(t);
  const browser = await w.start(w.folder());
  await browser.act({ type: 'navigate', url: `${w.origin}/pay` });
  await browser.act({ type: 'tabs', op: 'new', url: `${w.origin}/a` });
  await sleep(800);
  assert.deepEqual(await browser.act({ type: 'tabs', op: 'tidy' }), { ok: true });
  await sleep(500);
  const left = await addresses(browser, w.origin);
  assert.ok(left.includes('/a') && !left.includes('/pay'), left.join());
  for (const tab of (await browser.act({ type: 'tabs', op: 'list' })).tabs) if (!tab.url.endsWith('/a')) await browser.act({ type: 'tabs', op: 'close', tabId: tab.tabId });
  await browser.act({ type: 'navigate', url: `${w.origin}/pay` });
  await sleep(500);
  await browser.act({ type: 'tabs', op: 'tidy' });
  await sleep(500);
  assert.deepEqual((await browser.act({ type: 'tabs', op: 'list' })).tabs.map((tab) => tab.url), ['about:blank']);
});

test('what was typed into a payment form and sent is in the profile on the disk, and in nothing of what is packed of it', { skip: skip || (spawnSync('tar', ['--version']).status === 0 ? false : 'no tar here') }, async (t) => {
  const w = await world(t);
  const dir = w.folder();
  const browser = await w.start(dir);
  await browser.act({ type: 'navigate', url: `${w.origin}/pay` });
  const typed = { number: '4929111122223333', cvc: '987123', holder: 'HOLDERNAME999', other: '654789' };
  const { targets, send, close } = await devtoolsOf(browser.devtools, '/pay');
  assert.ok(targets);
  for (const [name, value] of [['n', typed.number], ['v', typed.cvc], ['h', typed.holder], ['s', typed.other]]) {
    await send('Runtime.evaluate', { expression: `document.querySelector('[name=${name}]').focus()` });
    await send('Input.insertText', { text: value });
  }
  await send('Runtime.evaluate', { expression: 'document.getElementById("b").click()', userGesture: true });
  await sleep(3500);
  close();
  await browser.stop();
  await sleep(1000);

  const found = (root) => Object.entries(typed).filter(([, value]) => holds(root, value)).map(([name]) => name);
  assert.ok(found(dir).includes('cvc'), 'the browser itself writes it down: this is what must be left out');
  const packed = w.folder();
  const archive = spawnSync('tar', ['czf', '-', ...PROFILE_EXCLUDES.flatMap((name) => ['--exclude', name]), '-C', dir, '.'], { maxBuffer: 200 * 1024 * 1024 });
  assert.equal(spawnSync('tar', ['xzf', '-', '-C', packed], { input: archive.stdout }).status, 0);
  assert.deepEqual(found(packed), []);
});

function holds(root, value) {
  const needles = [Buffer.from(value, 'utf8'), Buffer.from(value, 'utf16le')];
  return fs.readdirSync(root, { recursive: true, withFileTypes: true }).some((entry) => {
    if (!entry.isFile()) return false;
    const bytes = fs.readFileSync(path.join(entry.parentPath, entry.name));
    return needles.some((needle) => bytes.includes(needle));
  });
}

async function devtoolsOf(devtools, ending) {
  const targets = (await (await fetch(`${devtools}/json/list`)).json()).find((target) => target.url.endsWith(ending));
  const socket = new WebSocket(targets.webSocketDebuggerUrl);
  await new Promise((resolve) => { socket.onopen = resolve; });
  let id = 0;
  const waiting = new Map();
  socket.onmessage = (message) => { const data = JSON.parse(message.data); waiting.get(data.id)?.(data); };
  return { targets, send: (method, params = {}) => new Promise((resolve) => { waiting.set(++id, resolve); socket.send(JSON.stringify({ id, method, params })); }), close: () => socket.close() };
}
