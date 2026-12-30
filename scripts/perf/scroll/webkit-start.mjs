// The start of after-start.mjs in WebKit, the engine of an iPhone (`apt-get install webkit2gtk-driver xvfb`; Linux, no throttling): how long the page answers nothing after the app is there and the menu is opened.
//
//   VITE_SUPABASE_URL=http://127.0.0.1:5311 VITE_SUPABASE_PUBLISHABLE_KEY=anon npx vite build --outDir /tmp/start && xvfb-run -a node scripts/perf/scroll/webkit-start.mjs /tmp/start
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fillAccount } from './account.mjs';
import { startFullStack } from '../../../tests/helpers/full-stack.js';

const root = resolve(process.argv[2] || 'dist');
const APP = 'http://127.0.0.1:5197';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });
// (Measured from the first line of the page: how long nothing else could run.)
const PROBE = `window.said = []; for (const name of ['alert', 'confirm', 'prompt']) window[name] = (text) => { window.said.push(name + ': ' + text); return false; }; window.addEventListener('error', (event) => window.said.push(String(event.message))); window.addEventListener('unhandledrejection', (event) => window.said.push(String(event.reason?.stack || event.reason).slice(0, 300))); window.gaps = []; (() => { let last = performance.now(); const channel = new MessageChannel(); const beat = () => { const now = performance.now(); if (now - last > 30) window.gaps.push([Math.round(last), Math.round(now - last)]); last = now; setTimeout(() => channel.port2.postMessage(0), 4); }; channel.port1.onmessage = beat; beat();
const look = () => { const app = document.querySelector('#app-container.visible'); if (!app || document.querySelector('[data-startup-skeleton]')) return requestAnimationFrame(look); window.shownAt = performance.now(); setTimeout(() => { window.pressed = performance.now(); document.querySelector('#menu-toggle-btn').click(); }, 500); }; requestAnimationFrame(look); })();`;
const asked = [];
const site = createServer((request, response) => {
  const path = new URL(request.url, APP).pathname;
  if (path === '/probe.js') { response.writeHead(200, { 'content-type': TYPES['.js'] }); response.end(PROBE); return; }
  if (path === '/empty') { response.writeHead(200, { 'content-type': TYPES['.html'] }); response.end('<!doctype html>'); return; }
  asked.push([Date.now(), path]);
  // (OFF=sw.js,start-notes: files that are not given, to see what the time goes to.)
  if ((process.env.OFF || '').split(',').some((name) => name && path.includes(name))) { response.writeHead(404); response.end(); return; }
  let file = join(root, path);
  if (!existsSync(file) || !statSync(file).isFile()) file = join(root, 'index.html');
  let body = readFileSync(file);
  if (file.endsWith('index.html')) body = String(body).replace('<head>', '<head><script src="/probe.js"></script>');
  response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': path.startsWith('/assets/') ? 'max-age=31536000' : 'no-cache' });
  response.end(body);
}).listen(5197, '127.0.0.1');

const stack = await startFullStack({ appUrl: APP, supabasePort: 5311, apiPort: 5312, live: true, reply: () => 'ok' });
const person = await stack.addPerson({ fullName: 'Ada' });
console.log(`an account with ${Math.round((await fillAccount(stack, person)).bytes / 1024)} KB of messages`);

const driver = spawn('WebKitWebDriver', ['--port=5399'], { stdio: 'ignore' });
await pause(700);
const call = async (method, path, body) => { const answer = await fetch(`http://127.0.0.1:5399${path}`, { method, body: body ? JSON.stringify(body) : undefined }); const { value } = await answer.json(); if (value?.error) throw new Error(`${value.error}: ${value.message}`); return value; };
const binary = ['/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.0/MiniBrowser'].find(existsSync);
const { sessionId } = await call('POST', '/session', { capabilities: { alwaysMatch: { unhandledPromptBehavior: 'accept', 'webkitgtk:browserOptions': { binary, args: ['--automation'] } } } });
const run = (script, args = []) => call('POST', `/session/${sessionId}/execute/sync`, { script, args });
const go = (path) => call('POST', `/session/${sessionId}/url`, { url: `${APP}${path}` });
try {
  await call('POST', `/session/${sessionId}/window/rect`, { width: 420, height: 800 });
  await go('/empty');
  await run('localStorage.setItem("sb-127-auth-token", arguments[0])', [JSON.stringify(person.session)]);
  for (let turn = 0; turn < Number(process.env.RUNS || 3); turn += 1) {
    // (FRESH=1: as on a new phone each time, in an engine that has already drawn the page once: what it learns of the fonts of this computer is not counted.)
    if (process.env.FRESH && turn) {
      await go('/empty');
      await run('const token = localStorage.getItem("sb-127-auth-token"); localStorage.clear(); localStorage.setItem("sb-127-auth-token", token); indexedDB.databases().then((all) => all.forEach((one) => indexedDB.deleteDatabase(one.name)));');
      await pause(700);
    }
    await go('/');
    for (let wait = 0; wait < 200 && !await run('return window.shownAt || 0'); wait += 1) await pause(100);
    await pause(6000);
    const { shown, gaps, rows, width, agent, said, text, origin, own } = await run('return { shown: window.shownAt, gaps: window.gaps, rows: document.querySelectorAll("#sidebar [data-id]").length, width: innerWidth, agent: navigator.userAgent, said: window.said, origin: performance.timeOrigin, own: performance.getEntriesByType("resource").map((one) => [one.name.replace(location.origin, ""), one.startTime, one.responseEnd]), text: document.body.innerText.slice(0, 200) }');
    if (!turn) console.log(agent, width);
    if (!shown) { console.log('the app did not come:', said, text); break; }
    const after = gaps.filter(([from, length]) => from + length > shown).map(([from, length]) => [Math.round(from - shown), length]);
    console.log(`${turn ? 'again' : 'first'}: shown after ${Math.round(shown)} ms, ${rows} rows; no answer (from+length): ${after.map(([from, length]) => `${from}+${length}`).join(' ')}; before: ${gaps.filter(([from, length]) => from + length <= shown).map(([from, length]) => `${from}+${length}`).join(' ')}`);
    if (process.env.LIST) {
      const names = new Map();
      for (const [when, path] of asked.filter(([when]) => when >= origin)) { const slot = Math.round((when - origin - shown) / 100) * 100; names.set(slot, [...(names.get(slot) || []), path.split('/').pop()]); }
      for (const [slot, paths] of [...names].sort((a, b) => a[0] - b[0])) console.log(`  ${slot}: ${paths.length} files ${paths.slice(0, 7).join(' ')}`);
      console.log('  last', own.filter(([, , end]) => end > shown).map(([name, start, end]) => `${Math.round(start - shown)}-${Math.round(end - shown)} ${name.split('/').pop().slice(0, 40)}`).join('\n  '));
    }
  }
} finally {
  await call('DELETE', `/session/${sessionId}`).catch(() => {});
  driver.kill();
  await stack.close();
  site.close();
}
process.exit(0);
