// What keeps the page of a phone busy right after a start, when the left menu is opened at once and its list is to be scrolled (Allen's recording of 2026-12-30).
//
//   VITE_SUPABASE_URL=http://127.0.0.1:5311 VITE_SUPABASE_PUBLISHABLE_KEY=anon npx vite build --outDir /tmp/start && node scripts/perf/scroll/after-start.mjs /tmp/start
//
// An account of the stand-ins of the tests with the size of a used account (account.mjs), opened a second time (what is stored here is there), CPU=4 times slower. Told: the long tasks from the moment the app is there, what was changed in
// the menu meanwhile, and with PROFILE=1 the functions the time went to.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fillAccount } from './account.mjs';
import { startFullStack } from '../../../tests/helpers/full-stack.js';
import { launchBrowser } from '../../../tests/helpers/browser/launch.js';

const root = resolve(process.argv[2] || 'dist');
const APP = 'http://127.0.0.1:5197';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
const site = createServer((request, response) => {
  const path = new URL(request.url, APP).pathname;
  let file = join(root, path);
  if (!existsSync(file) || !statSync(file).isFile()) file = join(root, 'index.html');
  response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': path.startsWith('/assets/') ? 'max-age=31536000' : 'no-cache' });
  response.end(readFileSync(file));
}).listen(5197, '127.0.0.1');

const stack = await startFullStack({ appUrl: APP, supabasePort: 5311, apiPort: 5312, live: true, reply: () => 'ok' });
const person = await stack.addPerson({ fullName: 'Ada' });
console.log(`an account with ${Math.round((await fillAccount(stack, person)).bytes / 1024)} KB of messages`);

const browser = await launchBrowser();
const context = await browser.newContext({ serviceWorkers: 'block', locale: 'zh-TW', viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });
await context.addInitScript((session) => { try { if (!localStorage.getItem('sb-127-auth-token')) localStorage.setItem('sb-127-auth-token', JSON.stringify(session)); } catch { /* no storage */ } }, person.session);
await context.addInitScript(() => {
  window.long = [];
  window.changes = [];
  new PerformanceObserver((list) => list.getEntries().forEach((one) => window.long.push([one.startTime, one.duration]))).observe({ type: 'longtask', buffered: true });
  const look = () => {
    const app = document.querySelector('#app-container.visible');
    if (!app || document.querySelector('[data-startup-skeleton]')) { requestAnimationFrame(look); return; }
    window.shownAt = performance.now();
    new MutationObserver((list) => window.changes.push([performance.now(), list.reduce((sum, one) => sum + one.addedNodes.length + one.removedNodes.length, 0)])).observe(document.querySelector('#sidebar > .scroll-area'), { childList: true, subtree: true });
    setTimeout(() => document.querySelector('#menu-toggle-btn').click(), 500);
  };
  requestAnimationFrame(look);
});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send('Network.enable');
await cdp.send('Network.setBlockedURLs', { urls: ['*googleapis.com*', '*gstatic.com*', '*jsdelivr.net*', '*cloudflare*'] });
const start = async () => { await page.goto(`${APP}/`, { waitUntil: 'commit' }); for (let turn = 0; turn < 300 && !await page.evaluate(() => window.shownAt).catch(() => 0); turn += 1) await pause(100); };
await start();
await pause(5000);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU || 4) });
if (process.env.PROFILE) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
// TRACE=1: what the browser itself did in the first UNTIL ms (styles, layout, painting).
const traced = [];
if (process.env.TRACE) { cdp.on('Tracing.dataCollected', ({ value }) => traced.push(...value)); await cdp.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'blink.user_timing', 'disabled-by-default-devtools.timeline', 'v8'] } }); }
await start();
await page.evaluate(() => performance.mark('noureon-shown', { startTime: window.shownAt }));
await pause(6000);
if (process.env.TRACE) {
  const done = new Promise((next) => { cdp.once('Tracing.tracingComplete', next); });
  await cdp.send('Tracing.end');
  await done;
  const mark = traced.filter((one) => one.name === 'noureon-shown').at(-1);
  const until = Number(process.env.UNTIL || 6000);
  const inside = traced.filter((one) => one.tid === mark.tid && one.pid === mark.pid && one.ph === 'X' && one.ts >= mark.ts && one.ts < mark.ts + until * 1000).sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  const own = new Map();
  const stack = [];
  for (const one of inside) {
    while (stack.length && stack.at(-1).ts + stack.at(-1).dur <= one.ts) stack.pop();
    if (stack.length) stack.at(-1).inner = (stack.at(-1).inner || 0) + one.dur;
    stack.push(one);
  }
  for (const one of inside) { const [ms, times] = own.get(one.name) || [0, 0]; own.set(one.name, [ms + (one.dur - (one.inner || 0)) / 1000, times + 1]); }
  console.log(`the browser's own time\n${[...own].sort((a, b) => b[1][0] - a[1][0]).slice(0, 18).map(([name, [ms, times]]) => `${ms.toFixed(0).padStart(6)} ${name} (${times})`).join('\n')}`);
  const large = inside.filter((one) => /UpdateLayoutTree|Layout$|PrePaint|Paint$|EvaluateScript|FunctionCall|v8.compile/.test(one.name) && one.dur > 12000);
  console.log(`the large ones\n${large.map((one) => `${Math.round((one.ts - mark.ts) / 1000)}+${Math.round(one.dur / 1000)} ${one.name} ${JSON.stringify(one.args?.data?.url?.split('/').pop() || one.args?.elementCount || one.args?.beginData?.dirtyObjects || '')} ${one.args?.data?.functionName || ''}`).join('\n')}`);
}
const seen = await page.evaluate(() => ({ now: performance.now(), shown: window.shownAt, long: window.long, changes: window.changes, rows: document.querySelectorAll('#sidebar [data-id]').length }));
const after = seen.long.filter(([from, length]) => from + length > seen.shown).map(([from, length]) => [Math.round(from - seen.shown), Math.round(length)]);
console.log(`shown after ${Math.round(seen.shown)} ms; ${seen.rows} rows in the menu`);
console.log(`busy afterwards (from+length): ${after.map(([from, length]) => `${from}+${length}`).join(' ')}; in all ${after.reduce((sum, [, length]) => sum + length, 0)} ms`);
console.log(`changes of the menu (when:nodes): ${seen.changes.map(([when, nodes]) => `${Math.round(when - seen.shown)}:${nodes}`).join(' ')}`);
if (process.env.PROFILE) {
  const { profile } = await cdp.send('Profiler.stop');
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const parents = new Map(profile.nodes.flatMap((node) => (node.children || []).map((child) => [child, node.id])));
  const zero = profile.startTime;
  let time = zero;
  const own = new Map();
  const all = new Map();
  const origin = await page.evaluate(() => performance.timeOrigin);
  void origin;
  const total = (profile.endTime - zero) / 1000;
  const from = total - (seen.now - seen.shown);
  profile.samples.forEach((id, index) => {
    time += profile.timeDeltas[index];
    // (UNTIL=2500: only the first ms after the app is there.)
    if ((time - zero) / 1000 < from || (time - zero) / 1000 > from + Number(process.env.UNTIL || 6000)) return;
    const ms = profile.timeDeltas[index] / 1000;
    const name = (node) => `${node.callFrame.functionName || '(anonymous)'} ${node.callFrame.url.split('/').pop()}:${node.callFrame.lineNumber + 1}:${node.callFrame.columnNumber}`;
    const node = nodes.get(id);
    own.set(name(node), (own.get(name(node)) || 0) + ms);
    const met = new Set();
    for (let one = id; one; one = parents.get(one)) { const label = name(nodes.get(one)); if (!met.has(label)) { met.add(label); all.set(label, (all.get(label) || 0) + ms); } }
  });
  const top = (map) => [...map].sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.TOP || 32)).map(([label, ms]) => `${ms.toFixed(0).padStart(6)} ${label}`).join('\n');
  console.log(`own time\n${top(own)}\nwith what it called\n${top(all)}`);
}
await browser.close();
await stack.close();
site.close();
process.exit(0);
