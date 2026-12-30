// How long a signed-in person waits until the workspace is there, and how much is downloaded first, on a slow network (4 Mbps, 100 ms) and, as a phone, a processor four times slower.
//
//   VITE_SUPABASE_URL=http://127.0.0.1:5311 VITE_SUPABASE_PUBLISHABLE_KEY=anon npm run build && node scripts/perf/startup/startup.mjs dist
//
// The page is served here with gzip; the accounts and the database are the stand-ins of the tests (tests/helpers/full-stack.js). The browser's cache stays on (routing requests would switch it off and
// count files twice). RUNS=5 by default; LIST=1 also prints the largest files.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import { startFullStack } from '../../../tests/helpers/full-stack.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = resolve(process.argv[2] || 'dist');
const APP = 'http://127.0.0.1:5197';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const kept = new Map();
const site = createServer((request, response) => {
  const path = new URL(request.url, APP).pathname;
  let file = join(root, path);
  if (!existsSync(file) || !statSync(file).isFile()) file = join(root, 'index.html');
  if (!kept.has(file)) {
    const raw = readFileSync(file);
    kept.set(file, /\.(js|css|html|json|svg)$/.test(file) ? [gzipSync(raw), 'gzip'] : [raw, '']);
  }
  const [body, encoding] = kept.get(file);
  response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'content-length': body.length, ...(encoding ? { 'content-encoding': encoding } : {}), 'cache-control': path.startsWith('/assets/') ? 'max-age=31536000' : 'no-cache' });
  response.end(body);
}).listen(5197, '127.0.0.1');

const stack = await startFullStack({ appUrl: APP, supabasePort: 5311, apiPort: 5312, live: true, reply: () => 'ok' });
const person = await stack.addPerson({ fullName: 'Ada' });
const chats = ['週末去哪', '搬家清單', '義大利麵的作法'].map((title, index) => ({ id: randomUUID(), title, model: 'test/model', provider: 'openrouter', metadata: {}, created_at: new Date(Date.UTC(2026, 11, 10 + index)).toISOString(), updated_at: new Date(Date.UTC(2026, 11, 10 + index)).toISOString() }));
await stack.database.asUser(person.id).query('select public.upsert_workspace_conversations($1::jsonb)', [JSON.stringify(chats)]);

const browser = await chromium.launch();
for (const phone of [true, false]) {
  const times = [];
  let bytes = 0;
  let files = 0;
  let before = 0;
  for (let run = 0; run < Number(process.env.RUNS || 5); run += 1) {
    const context = await browser.newContext({ serviceWorkers: 'block', locale: 'zh-TW', viewport: phone ? { width: 390, height: 844 } : { width: 1360, height: 850 }, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
    await context.addInitScript((session) => { try { if (!localStorage.getItem('sb-127-auth-token')) localStorage.setItem('sb-127-auth-token', JSON.stringify(session)); } catch { /* no storage */ } }, person.session);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setBlockedURLs', { urls: ['*googleapis.com*', '*gstatic.com*', '*jsdelivr.net*', '*cloudflare*'] });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 100, downloadThroughput: 4_000_000 / 8, uploadThroughput: 1_000_000 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: phone ? 4 : 1 });
    const got = new Map();
    cdp.on('Network.responseReceived', (event) => got.set(event.requestId, { url: event.response.url, size: 0 }));
    cdp.on('Network.loadingFinished', (event) => { const one = got.get(event.requestId); if (one) { one.size = event.encodedDataLength; one.at = Date.now(); } });
    const start = Date.now();
    await page.goto(`${APP}/`, { waitUntil: 'commit' });
    await page.waitForFunction(() => document.querySelector('#app-container.visible') && !document.querySelector('[data-startup-skeleton]'), null, { timeout: 90_000 });
    const shown = Date.now();
    times.push(shown - start);
    await new Promise((done) => setTimeout(done, 5000));
    const own = [...got.values()].filter((one) => one.url.startsWith(APP) && one.at);
    bytes = own.reduce((sum, one) => sum + one.size, 0);
    files = own.length;
    before = own.filter((one) => one.at <= shown).reduce((sum, one) => sum + one.size, 0);
    if (run === 0 && process.env.LIST) for (const one of own.sort((a, b) => b.size - a.size).slice(0, 15)) console.log(`${Math.round(one.size / 1024)} KB ${one.url.slice(APP.length)}`);
    await context.close();
  }
  times.sort((a, b) => a - b);
  console.log(`${phone ? 'phone (4x CPU)' : 'desktop'}: shown after ${times[Math.floor(times.length / 2)]} ms (median of ${times.length}: ${times.join(', ')}), ${Math.round(before / 1024)} KB before that, ${Math.round(bytes / 1024)} KB in ${files} files 5 s later`);
}
await browser.close();
await stack.close();
site.close();
process.exit(0);
