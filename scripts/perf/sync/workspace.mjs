// What two things the sync does on every page cost, on a workspace of 200 chats of which 20 hold a 1 MB attachment, in a browser with the processor of a phone (4 times slower).
//
//   node scripts/perf/sync/workspace.mjs
//
// load: a retry (after the network returns, or a change from another device) used to read the whole workspace with every attachment first, and not use it.
// search: reading every chat for a search, with the files (before) and with only the words (now).
// repair: the repair of the keys of generated images, run on every page load.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { build } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../../../', import.meta.url).pathname;
const built = await build({ root, configFile: false, logLevel: 'error', build: { write: false, minify: true, lib: { entry: `${root}scripts/perf/sync/workspace-entry.js`, formats: ['iife'], name: 'WorkspaceEntry' } } });
const code = (Array.isArray(built) ? built[0] : built).output[0].code;
const server = createServer((_request, response) => { response.writeHead(200, { 'content-type': 'text/html' }); response.end('<!doctype html><body></body>'); }).listen(5198, '127.0.0.1');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('http://127.0.0.1:5198/');
await page.addScriptTag({ content: code });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
const result = await page.evaluate(() => window.bench());
console.log(`reading the whole workspace (what a retry did first): ${result.load} ms`);
console.log(`reading all chats for a search: ${result.search} ms with the files, ${result.searchWords} ms with the words only`);
console.log(`image key repair, nothing to repair: ${result.repair} ms`);
await browser.close();
server.close();
