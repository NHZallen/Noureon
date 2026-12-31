// What the sync does for the things of every day, on an account of a real size (scroll/account.mjs), with the processor of a phone (CPU=4 times slower): a start at which nothing changed, one chat changed by
// another device, a message sent and answered here in the first session of a device, and after a start. Told for each: how long the page stood still, what was read from and written to the storage of this device, and what went over the network.
//
// With LATENCY=100 every request takes that much longer (a phone away from home), and it is told how long the sync was at it.
// With NEW_DEVICE=1 only the first session of a device: its first start (everything comes from the cloud), a rename on another device, and two messages.
//
//   VITE_SUPABASE_URL=http://127.0.0.1:5311 VITE_SUPABASE_PUBLISHABLE_KEY=anon npx vite build --outDir /tmp/start && node scripts/perf/sync/actions.mjs /tmp/start
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fillAccount } from '../scroll/account.mjs';
import { startFullStack } from '../../../tests/helpers/full-stack.js';
import { launchBrowser } from '../../../tests/helpers/browser/launch.js';
import { saveKey } from '../../../tests/helpers/browser/app.js';

const root = resolve(process.argv[2] || 'dist');
const APP = 'http://127.0.0.1:5197';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
const site = createServer((request, response) => {
  const path = new URL(request.url, APP).pathname;
  let file = join(root, path);
  if (!existsSync(file) || !statSync(file).isFile()) file = join(root, 'index.html');
  response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  response.end(readFileSync(file));
}).listen(5197, '127.0.0.1');

const stack = await startFullStack({ appUrl: APP, supabasePort: 5311, apiPort: 5312, live: true, reply: () => 'ok' });
const person = await stack.addPerson({ fullName: 'Ada' });
const account = await fillAccount(stack, person);
const browser = await launchBrowser();
const context = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US', viewport: { width: 1280, height: 800 } });
await context.addInitScript((session) => { try { if (!localStorage.getItem('sb-127-auth-token')) localStorage.setItem('sb-127-auth-token', JSON.stringify(session)); } catch { /* no storage */ } }, person.session);
await context.addInitScript(() => {
  const seen = window.seen = { long: [], read: {}, wrote: {} };
  new PerformanceObserver((list) => list.getEntries().forEach((one) => seen.long.push(one.duration))).observe({ type: 'longtask', buffered: true });
  // (Which kind of record: the name without the person's and the chat's id.)
  const kind = (key) => String(key).replace(/supabase:[0-9a-f-]+/, '').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '*').replace(/_+$/, '');
  const size = (value) => (typeof value === 'string' ? value.length : value?.size ?? value?.byteLength ?? JSON.stringify(value ?? null)?.length ?? 0);
  const add = (into, key, value) => { const one = into[kind(key)] ||= [0, 0]; one[0] += 1; one[1] += size(value?.value ?? value); };
  const { put, get } = IDBObjectStore.prototype;
  IDBObjectStore.prototype.put = function counted(value, key) { add(seen.wrote, value?.key ?? key, value); return put.apply(this, arguments); };
  IDBObjectStore.prototype.get = function counted(key) { const request = get.apply(this, arguments); request.addEventListener('success', () => add(seen.read, key, request.result)); return request; };
});
// (An answer as long as a usual one of a real account: 14 KB, most of it the record of its steps.)
const ANSWER = `假的模型回答。\n\n${Array.from({ length: 150 }, (_, line) => `第 ${line} 行：這是一段說明文字，裡面有一些內容。`).join('\n\n')}`;
const page = await context.newPage();
page.setDefaultTimeout(8000);
const sse = (payload) => `data: ${JSON.stringify(payload)}\n\n`;
await context.route(/googleapis|gstatic|jsdelivr|cloudflare/, (route) => route.abort());
await context.route('https://openrouter.ai/**', (route) => {
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
  if (route.request().url().includes('/decisions')) return route.fulfill({ status: 503, headers, body: '{}' });
  return route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'text/event-stream' }, body: `${sse({ choices: [{ delta: { content: ANSWER } }] })}${sse({ choices: [{ delta: {}, finish_reason: 'stop' }] })}data: [DONE]\n\n` });
});
const net = {};
const SYNC = /upsert_workspace|save_workspace|fetch_workspace|workspace_(?:conversations|messages)$/;
const spans = [];
const began = new Map();
page.on('request', (request) => { if (SYNC.test(new URL(request.url()).pathname) && request.method() !== 'OPTIONS') began.set(request, Date.now()); });
for (const end of ['requestfinished', 'requestfailed']) page.on(end, (request) => { if (began.has(request)) spans.push([began.get(request), Date.now()]); began.delete(request); });
// (Requests less than half a second apart are of one sync.)
const syncTime = () => { let sum = 0; let one = null; for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) { if (one && from - one[1] < 500) one[1] = Math.max(one[1], to); else { if (one) sum += one[1] - one[0]; one = [from, to]; } } return one ? sum + one[1] - one[0] : 0; };
page.on('requestfinished', async (request) => {
  if (!request.url().startsWith('http://127.0.0.1:5311/rest')) return;
  const name = `${request.method() === 'POST' ? '' : `${request.method()} `}${new URL(request.url()).pathname.replace('/rest/v1/', '').replace('rpc/', '')}`;
  const { requestBodySize, responseBodySize } = await request.sizes().catch(() => ({ requestBodySize: 0, responseBodySize: 0 }));
  const one = net[name] ||= [0, 0, 0];
  one[0] += 1; one[1] += requestBodySize; one[2] += responseBodySize;
});
const cdp = await context.newCDPSession(page);
if (process.env.LATENCY) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: Number(process.env.LATENCY), downloadThroughput: -1, uploadThroughput: -1 }); }
const reset = async () => { spans.length = 0; for (const key of Object.keys(net)) delete net[key]; await page.evaluate(() => { window.seen.long.length = 0; window.seen.read = {}; window.seen.wrote = {}; }).catch(() => {}); };
const kb = (bytes) => `${Math.round(bytes / 1024)} KB`;
const listed = (table) => Object.entries(table).filter(([, one]) => one[1] > 20_000).sort((a, b) => b[1][1] - a[1][1]).slice(0, 5).map(([key, [times, bytes]]) => `${key} ×${times} ${kb(bytes)}`).join(', ');
const total = (table, at = 1) => kb(Object.values(table).reduce((sum, one) => sum + one[at], 0));
const tell = async (name) => {
  const { long, read, wrote } = await page.evaluate(() => window.seen);
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  console.log(`\n== ${name}\n  stood still ${Math.round(long.reduce((sum, one) => sum + one, 0))} ms, longest ${Math.round(Math.max(0, ...long))} ms; memory ${(usedSize / 1048576).toFixed(1)} MB\n  read ${total(read)}: ${listed(read)}\n  wrote ${total(wrote)}: ${listed(wrote)}\n  syncing ${syncTime()} ms in ${spans.length} requests\n  sent ${total(net, 1)}, received ${total(net, 2)}: ${Object.entries(net).map(([key, [times, up, down]]) => `${key} ×${times} ↑${kb(up)} ↓${kb(down)}`).join(', ')}`);
};
const open = async () => { await page.goto(`${APP}/`, { waitUntil: 'commit' }); await page.waitForSelector('#app-container.visible'); };
const slow = (rate) => cdp.send('Emulation.setCPUThrottlingRate', { rate });
const CPU = Number(process.env.CPU || 4);
const isNew = process.env.NEW_DEVICE === '1';
if (isNew) await slow(CPU);
await open();
await pause(isNew ? 9000 : 3000);
if (isNew) await tell('the first start of a new device');
await page.locator('#close-latest-update-modal-btn').click({ timeout: 1500 }).catch(() => {});
await saveKey(page);
await page.click('#model-picker-btn');
await page.getByText('OpenRouter · Vision', { exact: false }).first().click();
await pause(3000);
if (!isNew) {
  await slow(CPU);
  await reset(); await open(); await pause(4500);
  await tell('a start, nothing changed');
}

const as = stack.database.asUser(person.id);
await reset();
const other = account.chats[90];
await as.query('select public.upsert_workspace_conversations($1::jsonb)', [JSON.stringify([{ ...other, title: '別台裝置改的名字', metadata: { ...other.metadata, clientUpdatedAt: new Date().toISOString() } }])]);
await pause(3000);
await tell('another device renamed one chat');

for (const words of ['one message sent and answered here (a new chat)', 'a second message in the same chat']) {
  await reset();
  const before = await page.evaluate(() => document.querySelector('#chat-container').innerText.split('假的模型回答').length);
  await page.fill('#message-input', '哈囉');
  await page.click('#submit-btn');
  await page.waitForFunction((count) => document.querySelector('#chat-container')?.innerText.split('假的模型回答').length > count, before, { timeout: 15000 });
  await pause(4500);
  await tell(words);
}

if (!isNew) {
  await reset(); await open(); await pause(4500);
  await tell('a start after that');
  await reset();
  await page.fill('#message-input', '哈囉');
  await page.click('#submit-btn');
  await page.waitForFunction(() => document.querySelector('#chat-container')?.innerText.includes('假的模型回答'), null, { timeout: 15000 });
  await pause(4500);
  await tell('the first message after that start (a new chat)');
}

await browser.close();
await stack.close();
site.close();
process.exit(0);
