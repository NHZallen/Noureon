// What the app holds in memory: after the start, after ten chats were opened, after a search. 40 chats of 30 messages (code, a formula, a table), 10 of them with a photo of 1 MB.
//
//   VITE_SUPABASE_URL=http://127.0.0.1:5311 VITE_SUPABASE_PUBLISHABLE_KEY=anon npm run build && node scripts/perf/memory/app.mjs dist
//
// PHONE=1 as a phone. SNAPSHOT=1 also says what the heap is made of after the ten chats (SAVE=<file> keeps the snapshot), DOM=1 where the elements are.
// REAL=1 two photos of a phone's size in five chats (not shrunk as an attached one is: a worst case), LONGCHAT=1 one chat of 400 messages, PARTS=1 where the page's process keeps it (memory-infra).
// The figure for the whole browser moves by some 50 MB from run to run.
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { startFullStack } from '../../../tests/helpers/full-stack.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = resolve(process.argv[2] || 'dist');
const APP = 'http://127.0.0.1:5197';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const site = createServer((request, response) => {
  const path = new URL(request.url, APP).pathname;
  let file = join(root, path);
  if (!existsSync(file) || !statSync(file).isFile()) file = join(root, 'index.html');
  response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=31536000' });
  response.end(readFileSync(file));
}).listen(5197, '127.0.0.1');

const stack = await startFullStack({ appUrl: APP, supabasePort: 5311, apiPort: 5312, live: true, reply: () => 'ok' });
const person = await stack.addPerson({ fullName: 'Ada' });
const phone = process.env.PHONE === '1';
const sql = stack.database.asUser(person.id);
const prose = 'A sentence of an ordinary reply, of the length replies have, with a few words more to fill the line. ';
const answer = (chat, at) => `## Part ${at}\n\n${prose.repeat(6)}\n\n\`\`\`js\n${`const value${chat}_${at} = items.map((item) => item.total * ${at});\n`.repeat(12)}\`\`\`\n\nThe sum is $\\sum_{i=1}^{${at + 2}} i^2$.\n\n| Name | Value |\n|---|---|\n${`| row ${at} | ${chat} |\n`.repeat(5)}`;
// (A picture of noise does not shrink: 1 MB stays 1 MB, as a photo would.)
let photo = '';
if (process.env.REAL) {
  const { createCanvas } = createRequire(import.meta.url)('@napi-rs/canvas');
  const canvas = createCanvas(3024, 4032);
  const paint = canvas.getContext('2d');
  const gradient = paint.createLinearGradient(0, 0, 3024, 4032);
  gradient.addColorStop(0, '#2a6'); gradient.addColorStop(0.5, '#e93'); gradient.addColorStop(1, '#35c');
  paint.fillStyle = gradient; paint.fillRect(0, 0, 3024, 4032);
  for (let spot = 0; spot < 9000; spot += 1) { paint.fillStyle = `hsl(${(spot * 37) % 360} 70% 50% / 0.5)`; paint.fillRect((spot * 733) % 3024, (spot * 571) % 4032, 24, 24); }
  photo = canvas.toBuffer('image/jpeg', 90).toString('base64');
  console.log(`each photo is ${(photo.length / 1048576).toFixed(1)} MB as text`);
}
const chats = Array.from({ length: 40 }, (_, index) => ({ id: randomUUID(), title: `Chat ${index}`, model: 'test/model', provider: 'openrouter', metadata: {}, created_at: new Date(Date.UTC(2026, 10, 1, 0, index)).toISOString(), updated_at: new Date(Date.UTC(2026, 10, 1, 0, index)).toISOString() }));
await sql.query('select public.upsert_workspace_conversations($1::jsonb)', [JSON.stringify(chats)]);
for (const [index, chat] of chats.entries()) {
  const messages = Array.from({ length: index === 38 && process.env.LONGCHAT ? 400 : 30 }, (_, at) => ({ id: randomUUID(), conversation_id: chat.id, role: at % 2 ? 'model' : 'user', sequence: at + 1, status: 'complete', metadata: {}, created_at: chat.created_at, parts: at % 2 ? [{ text: answer(index, at) }] : [{ text: `Question ${at} of chat ${index}` }] }));
  if (index >= 30 && !photo) messages[0].parts.push({ inlineData: { mimeType: 'image/png', data: randomBytes(1024 * 1024).toString('base64') } });
  // (REAL=1: two photos of a phone's size, 3024 × 4032, in a recent message, so that they are shown.)
  if (index >= 35 && photo) messages[28].parts.push({ inlineData: { mimeType: 'image/jpeg', data: photo } }, { inlineData: { mimeType: 'image/jpeg', data: photo.slice(0, -4) + photo.slice(-4) } });
  await sql.query('select public.upsert_workspace_messages($1::jsonb)', [JSON.stringify(messages)]);
}

console.log(`data ready after ${Math.round(performance.now() / 1000)} s`);
const browser = await chromium.launch();
const context = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US', viewport: phone ? { width: 390, height: 844 } : { width: 1360, height: 850 }, ...(phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: 3 } : {}) });
await context.addInitScript((session) => { try { if (!localStorage.getItem('sb-127-auth-token')) localStorage.setItem('sb-127-auth-token', JSON.stringify(session)); } catch { /* no storage */ } }, person.session);
const page = await context.newPage();
page.on('pageerror', (error) => console.log('page error:', String(error.message).slice(0, 200)));
page.on('console', (message) => { if (process.env.LOG && message.type() !== 'debug') console.log('console:', message.text().slice(0, 200)); });
page.on('crash', () => console.log('the page crashed'));
const cdp = await context.newCDPSession(page);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
// What the whole browser holds (every process, shared parts counted once): decoded pictures are not part of the JavaScript heap.
const whole = async () => {
  const { execSync } = await import('node:child_process');
  const pids = execSync(`ps -eo pid,ppid,comm --no-headers`).toString().trim().split('\n').map((line) => line.trim().split(/\s+/));
  const mine = new Set([String(process.pid)]);
  for (let turn = 0; turn < 8; turn += 1) for (const [pid, parent] of pids) if (mine.has(parent)) mine.add(pid);
  let total = 0;
  for (const [pid, , name] of pids) {
    if (!mine.has(pid) || !/chrom|headless/i.test(name)) continue;
    try { total += Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))[1]); } catch { /* gone */ }
  }
  return total / 1024;
};
// PARTS=1: where the memory of the page's process is, by Chrome's own accounting (memory-infra).
const parts = async (label) => {
  if (!process.env.PARTS) return;
  const session = await browser.newBrowserCDPSession();
  const events = [];
  session.on('Tracing.dataCollected', (chunk) => events.push(...chunk.value));
  await session.send('Tracing.start', { traceConfig: { includedCategories: ['disabled-by-default-memory-infra'], excludedCategories: ['*'], memoryDumpConfig: { triggers: [] } } });
  await session.send('Tracing.requestMemoryDump', { levelOfDetail: 'detailed' });
  const done = new Promise((resolve) => session.once('Tracing.tracingComplete', resolve));
  await session.send('Tracing.end');
  await done;
  await session.detach();
  const processes = new Map();
  for (const event of events) {
    const allocators = event.args?.dumps?.allocators;
    if (!allocators) continue;
    const sums = processes.get(event.pid) || new Map();
    for (const [name, value] of Object.entries(allocators)) {
      if (name.includes('/')) continue;
      const size = parseInt(value.attrs?.effective_size?.value || value.attrs?.size?.value || '0', 16);
      sums.set(name, (sums.get(name) || 0) + size);
    }
    processes.set(event.pid, sums);
  }
  const page = [...processes.values()].sort((a, b) => (b.get('v8') || 0) - (a.get('v8') || 0))[0] || new Map();
  console.log(`${label}, the page's process: ${[...page].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, size]) => `${name} ${(size / 1048576).toFixed(0)}`).join(', ')} (MB)`);
  const others = [...processes.values()].filter((sums) => sums !== page);
  console.log(`  the other processes: ${others.map((sums) => [...sums].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, size]) => `${name} ${(size / 1048576).toFixed(0)}`).join(' ')).join(' | ')}`);
};
const measure = async (label) => {
  for (let run = 0; run < 3; run += 1) await cdp.send('HeapProfiler.collectGarbage');
  const heap = await cdp.send('Runtime.getHeapUsage');
  const dom = await cdp.send('Memory.getDOMCounters');
  console.log(`${label}: ${(heap.usedSize / 1048576).toFixed(1)} MB of JavaScript, ${(await whole()).toFixed(0)} MB for the whole browser, ${dom.nodes} DOM nodes, ${dom.jsEventListeners} listeners`);
};

await page.goto('about:blank');
console.log(`an empty browser: ${(await whole()).toFixed(0)} MB`);
await page.goto(`${APP}/`);
await page.waitForFunction(() => document.querySelector('#app-container.visible') && !document.querySelector('[data-startup-skeleton]'), null, { timeout: 300_000 });
await page.click('#close-latest-update-modal-btn', { timeout: 3000 }).catch(() => {});
await wait(process.env.QUICK ? 5000 : 15_000);
await measure('after the start');
await parts('after the start');
if (process.env.DOM) console.log((await page.evaluate(() => [...document.body.children].map((node) => [node.getElementsByTagName('*').length, `${node.tagName.toLowerCase()}#${node.id || String(node.className).slice(0, 30)}`]).concat([...document.querySelectorAll('#settings-modal > * > *, #settings-modal section, template')].map((node) => [(node.content || node).querySelectorAll('*').length, `  ${node.id || node.tagName}`])).sort((a, b) => b[0] - a[0]).slice(0, 25))).map((row) => row.join(' ')).join('\n'));
const open = async (title) => {
  if (phone) { await page.click('#menu-toggle-btn').catch(() => {}); await wait(400); }
  await page.locator('#history-list .conversation-title-text', { hasText: new RegExp(`^${title}$`) }).first().click();
  await wait(900);
};
const quick = Boolean(process.env.QUICK); // (straight to the long chat)
if (!quick) for (let index = 39; index >= 30; index -= 1) await open(`Chat ${index}`);
await wait(3000);
await measure('after ten chats with a photo');
if (process.env.SNAPSHOT) {
  const chunks = [];
  cdp.on('HeapProfiler.addHeapSnapshotChunk', (event) => chunks.push(event.chunk));
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  if (process.env.SAVE) (await import('node:fs')).writeFileSync(process.env.SAVE, chunks.join(''));
  const snapshot = JSON.parse(chunks.join(''));
  const { node_fields: fields, node_types: [types] } = snapshot.snapshot.meta;
  const step = fields.length;
  const [typeAt, nameAt, sizeAt] = ['type', 'name', 'self_size'].map((name) => fields.indexOf(name));
  const groups = new Map();
  const large = [];
  for (let at = 0; at < snapshot.nodes.length; at += step) {
    const type = types[snapshot.nodes[at + typeAt]];
    const name = snapshot.strings[snapshot.nodes[at + nameAt]];
    const size = snapshot.nodes[at + sizeAt];
    const key = type === 'string' || type === 'concatenated string' || type === 'sliced string' ? 'strings' : type === 'code' ? 'compiled code' : type === 'native' ? `native ${name.split(' ')[0].slice(0, 40)}` : type === 'object' || type === 'closure' ? `${type} ${name.slice(0, 40)}` : type;
    groups.set(key, (groups.get(key) || 0) + size);
    if (size > 200_000) large.push([size, type, String(name).slice(0, 60).replace(/\n/g, ' ')]);
  }
  console.log('largest groups:');
  for (const [key, size] of [...groups].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`  ${(size / 1048576).toFixed(1)} MB ${key}`);
  console.log(`objects over 200 KB: ${large.length}, ${(large.reduce((sum, one) => sum + one[0], 0) / 1048576).toFixed(1)} MB`);
  for (const [size, type, name] of large.sort((a, b) => b[0] - a[0]).slice(0, 14)) console.log(`  ${(size / 1048576).toFixed(2)} MB ${type} ${name}`);
}
if (!quick) for (let index = 29; index >= 20; index -= 1) await open(`Chat ${index}`);
await wait(3000);
await measure('after ten more chats');
if (process.env.LONG) { await wait(75_000); await measure('a minute later (old chats let go)'); }
await open('Chat 39');
await wait(3000);
await measure('looking at a chat with two photos');
if (process.env.LONGCHAT) { await cdp.send('Performance.enable'); const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((one) => one.name === 'TaskDuration').value; await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); const shortBefore = await busy(); await open('Chat 37'); await wait(4000); console.log(`a chat of 30 messages kept the page busy for ${((await busy()) - shortBefore).toFixed(2)} s`); const busyBefore = await busy(); await open('Chat 38'); await wait(Number(process.env.SETTLE || 25_000)); if (process.env.JUMP) { await page.evaluate(() => { document.dispatchEvent(new CustomEvent('noureon:open-sources', { detail: {} })); document.querySelector('[data-history-tab="timeline"]')?.click(); }); await wait(1500); const from = await busy(); const held = await page.evaluate(() => { const start = performance.now(); document.querySelector('.history-sidebar-item[data-message-index="0"]').click(); return performance.now() - start; }); await wait(1500); console.log(`a jump to its first message: ${Math.round(held)} ms before the chat moves, busy for ${((await busy()) - from).toFixed(1)} s`); }
console.log(`opening it kept the page busy for ${((await busy()) - busyBefore).toFixed(1)} s (a processor four times slower)`); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await measure('a chat of 400 messages, open'); console.log('made of', JSON.stringify(await page.evaluate(() => { const list = document.getElementById('message-list'); const count = (selector) => [...list.querySelectorAll(selector)].reduce((sum, node) => sum + 1 + node.getElementsByTagName('*').length, 0); return { all: list.getElementsByTagName('*').length, messages: list.querySelectorAll('.message-item').length, code: count('pre'), formulas: count('.katex'), tables: count('table'), buttonsAndIcons: count('button') }; }))); await parts('long chat'); await open('Chat 20'); await wait(3000); await measure('left again'); }
await parts('looking at a chat with two photos');
await browser.close();
await stack.close();
site.close();
process.exit(0);
