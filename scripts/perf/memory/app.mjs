// What the app holds in memory: after the start, after ten chats were opened, after a search. 40 chats of 30 messages (code, a formula, a table), 10 of them with a photo of 1 MB.
//
//   VITE_SUPABASE_URL=http://127.0.0.1:5311 VITE_SUPABASE_PUBLISHABLE_KEY=anon npm run build && node scripts/perf/memory/app.mjs dist
//
// PHONE=1 as a phone. SNAPSHOT=1 also says what the heap is made of after the ten chats (SAVE=<file> keeps the snapshot), DOM=1 where the elements are.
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
const chats = Array.from({ length: 40 }, (_, index) => ({ id: randomUUID(), title: `Chat ${index}`, model: 'test/model', provider: 'openrouter', metadata: {}, created_at: new Date(Date.UTC(2026, 10, 1, 0, index)).toISOString(), updated_at: new Date(Date.UTC(2026, 10, 1, 0, index)).toISOString() }));
await sql.query('select public.upsert_workspace_conversations($1::jsonb)', [JSON.stringify(chats)]);
for (const [index, chat] of chats.entries()) {
  const messages = Array.from({ length: 30 }, (_, at) => ({ id: randomUUID(), conversation_id: chat.id, role: at % 2 ? 'model' : 'user', sequence: at + 1, status: 'complete', metadata: {}, created_at: chat.created_at, parts: at % 2 ? [{ text: answer(index, at) }] : [{ text: `Question ${at} of chat ${index}` }] }));
  if (index >= 30) messages[0].parts.push({ inlineData: { mimeType: 'image/png', data: randomBytes(1024 * 1024).toString('base64') } });
  await sql.query('select public.upsert_workspace_messages($1::jsonb)', [JSON.stringify(messages)]);
}

const browser = await chromium.launch();
const context = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US', viewport: phone ? { width: 390, height: 844 } : { width: 1360, height: 850 }, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
await context.addInitScript((session) => { try { if (!localStorage.getItem('sb-127-auth-token')) localStorage.setItem('sb-127-auth-token', JSON.stringify(session)); } catch { /* no storage */ } }, person.session);
const page = await context.newPage();
page.on('pageerror', (error) => console.log('page error:', String(error.message).slice(0, 200)));
const cdp = await context.newCDPSession(page);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const measure = async (label) => {
  for (let run = 0; run < 3; run += 1) await cdp.send('HeapProfiler.collectGarbage');
  const heap = await cdp.send('Runtime.getHeapUsage');
  const dom = await cdp.send('Memory.getDOMCounters');
  console.log(`${label}: ${(heap.usedSize / 1048576).toFixed(1)} MB of JavaScript, ${dom.nodes} DOM nodes, ${dom.jsEventListeners} listeners`);
};

await page.goto(`${APP}/`);
await page.waitForFunction(() => document.querySelector('#app-container.visible') && !document.querySelector('[data-startup-skeleton]'), null, { timeout: 90_000 });
await page.click('#close-latest-update-modal-btn', { timeout: 3000 }).catch(() => {});
await wait(15_000);
await measure('after the start');
if (process.env.DOM) console.log((await page.evaluate(() => [...document.body.children].map((node) => [node.getElementsByTagName('*').length, `${node.tagName.toLowerCase()}#${node.id || String(node.className).slice(0, 30)}`]).concat([...document.querySelectorAll('#settings-modal > * > *, #settings-modal section, template')].map((node) => [(node.content || node).querySelectorAll('*').length, `  ${node.id || node.tagName}`])).sort((a, b) => b[0] - a[0]).slice(0, 25))).map((row) => row.join(' ')).join('\n'));
const open = async (title) => {
  if (phone) { await page.click('#menu-toggle-btn').catch(() => {}); await wait(400); }
  await page.locator('#history-list .conversation-title-text', { hasText: new RegExp(`^${title}$`) }).first().click();
  await wait(900);
};
for (let index = 39; index >= 30; index -= 1) await open(`Chat ${index}`);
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
for (let index = 29; index >= 20; index -= 1) await open(`Chat ${index}`);
await wait(3000);
await measure('after ten more chats');
await browser.close();
await stack.close();
site.close();
process.exit(0);
