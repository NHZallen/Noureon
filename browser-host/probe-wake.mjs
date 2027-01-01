// A measurement, not a feature: a browser whose memory is on disk is woken in three ways, timed to the first picture and the first look at the page.
//   (set -a; . /etc/noureon-browser/host.env; set +a; node browser-host/probe-wake.mjs)      as root, on the browser host, while no browser is open
//   ahead      its memory is read back first, then it is woken (what the host does now)
//   alongside  it is woken at once, and its memory is read back meanwhile
//   plain      nothing is read back
// It opens one browser of its own (no login state, nothing of anybody in it) with a few public pages, and removes it at the end. The host's own code does the waking (docker-adapter.mjs).
import fs from 'node:fs';
import net from 'node:net';
import { execFileSync } from 'node:child_process';
import { loadConfig } from './config.mjs';
import { createDockerAdapter, MEMORY_SOCKET } from './docker-adapter.mjs';
import { signRequest } from './auth.mjs';

const config = loadConfig(process.env);
const secret = config.secrets[0];
const base = `http://${!config.bind || config.bind === '0.0.0.0' ? '127.0.0.1' : config.bind}:${config.port}`;
const socket = process.env.NOUREON_MEMORY_SOCKET || MEMORY_SOCKET;
const pages = (process.env.NOUREON_PROBE_PAGES || 'https://en.wikipedia.org/wiki/Taiwan https://news.ycombinator.com/ https://developer.mozilla.org/ https://www.bbc.com/news').split(' ');
const settleMs = Number(process.env.NOUREON_SETTLE_MS || 10_000);
const rounds = ['ahead', 'alongside', 'ahead', 'alongside', 'plain'];
const id = `wake-check-${Date.now()}`;
const s = { sessionId: id };
const adapter = createDockerAdapter({ paths: config.paths, options: config.docker });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seconds = (from) => `${((Date.now() - from) / 1000).toFixed(1)} s`;

async function api(method, pathWithQuery, value) {
  const body = value === undefined ? undefined : Buffer.from(JSON.stringify(value));
  const response = await fetch(base + pathWithQuery, { method, body, headers: { ...signRequest({ secret, method, pathWithQuery, body }), ...(body ? { 'content-type': 'application/json' } : {}) } });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${method} ${pathWithQuery.replace(id, ':id')} answered ${response.status} ${answer.error || answer.message || ''}`);
  return answer;
}
const helper = (line) => new Promise((resolve) => {
  let answer = '';
  const connection = net.connect(socket);
  const done = () => { connection.destroy(); resolve(answer.trim() || 'no answer'); };
  connection.setTimeout(90_000, done);
  connection.on('error', done);
  connection.on('connect', () => connection.write(`${line}\n`));
  connection.on('data', (chunk) => { answer += chunk; if (answer.includes('\n')) done(); });
  connection.on('end', done);
});

/** Which control group the browser is in, and the limits of the browsers' own group when it is in it. */
function limits() {
  try {
    const pid = execFileSync('docker', ['inspect', '-f', '{{.State.Pid}}', `noureon-browser-${id}`]).toString().trim();
    const group = fs.readFileSync(`${process.env.NOUREON_PROC_ROOT || '/proc'}/${pid}/cgroup`, 'utf8').split('\n').find((line) => line.startsWith('0::')).slice(3);
    console.log(`  group: ${group.replace(/[0-9a-f]{64}/, '<id>')}`);
    const slice = `${process.env.NOUREON_CGROUP_ROOT || '/sys/fs/cgroup'}${group.split('/').slice(0, -1).join('/')}`;
    for (const name of ['memory.max', 'memory.swap.max', 'cpu.weight']) console.log(`  ${name} of the group above it: ${fs.readFileSync(`${slice}/${name}`, 'utf8').trim()}`);
  } catch (error) { console.log(`  the group could not be read: ${error.message}`); }
}

async function main() {
  const health = await api('GET', '/v1/health');
  if (health.sessions || health.queued) throw new Error('a browser is open now: wait until it is closed and run this again');
  console.log('== a test browser');
  let from = Date.now();
  await api('POST', '/v1/sessions', { sessionId: id, userId: 'wake-check' });
  for (;;) {
    const { state } = await api('GET', `/v1/sessions/${id}`);
    if (state === 'ready') break;
    if (state === 'failed' || state === 'stopped' || Date.now() - from > 90_000) throw new Error(`the browser did not start (${state})`);
    await sleep(300);
  }
  console.log(`  a new browser was ready after ${seconds(from)}`);
  from = Date.now();
  for (const [index, url] of pages.entries()) {
    await api('POST', `/v1/sessions/${id}/actions`, index ? { type: 'tabs', op: 'new', url } : { type: 'navigate', url }).catch((error) => console.log(`  did not open: ${url} (${error.message})`));
  }
  console.log(`  ${pages.length} pages opened in ${seconds(from)}`);
  await sleep(settleMs);
  limits();
  await api('POST', `/v1/sessions/${id}/park`);

  for (const how of rounds) {
    const moved = await helper(`park ${id}`);
    await sleep(settleMs / 2);
    console.log(`== ${how}   (${moved})`);
    const start = Date.now();
    let reading = null;
    const readBack = () => helper(`wake ${id}`).then((answer) => console.log(`  read back after ${seconds(start)} (${answer.startsWith('ok') ? 'ok' : answer})`));
    if (how === 'ahead') await readBack();
    await adapter.unpause(s);
    if (how === 'alongside') reading = readBack();
    await adapter.waitReady(s, 90_000);
    adapter.prepareActions(s);
    await adapter.action(s, { type: 'screenshot' });
    console.log(`  first picture after ${seconds(start)}`);
    await adapter.action(s, { type: 'snapshot', inOrder: true });
    console.log(`  first look at the page after ${seconds(start)}`);
    await reading;
    await adapter.pause(s);
  }
}

let failed = false;
try { await main(); console.log('DONE'); } catch (error) { failed = true; console.error(`STOP: ${error.message}`); }
try { execFileSync('docker', ['rm', '-f', `noureon-sidecar-${id}`], { stdio: 'ignore' }); } catch { /* it ended with its browser */ }
await api('DELETE', `/v1/sessions/${id}`).catch(() => {});
process.exit(failed ? 1 : 0);
