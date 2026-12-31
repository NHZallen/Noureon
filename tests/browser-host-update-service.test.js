// The script that puts a new browser host on the machine (browser-host/update-service.sh), run for real with stand-ins for docker, systemctl, id, sleep and node: it runs on the production machine.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../browser-host/update-service.sh', import.meta.url));
const INSTALL = readFileSync(new URL('../browser-host/install.sh', import.meta.url), 'utf8');
const FILES = /^FILES="([^"]+)"/m.exec(readFileSync(SCRIPT, 'utf8'))[1].split(/\s+/);
const OLD = '// the file of before\n';
const OLD_CONF = 'command=/usr/bin/chromium\n  --proxy-server=http://172.29.0.1:8118\n  --no-first-run\n';

// `broken(service)`: whether a browser does not start with the files that are in the service folder now.
function machine({ browser = '', root = '0', answers = true, state = 'ready', brokenWhenNew = false, looks = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'update-'));
  const bin = join(dir, 'bin'); const service = join(dir, 'app', 'service');
  mkdirSync(bin); mkdirSync(service, { recursive: true });
  for (const name of FILES) writeFileSync(join(service, name), OLD);
  writeFileSync(join(dir, 'app', 'chromium.conf'), OLD_CONF);
  writeFileSync(join(dir, 'app', 'policies.json'), '{}');
  writeFileSync(join(dir, 'host.env'), 'BROWSER_NET_GATEWAY=172.29.0.1\nBROWSER_HOST_SECRET=keep-me\n');
  const tool = (name, body) => { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  tool('id', `echo ${root}`);
  tool('sleep', ':');
  tool('docker', `echo "${browser}"`);
  tool('systemctl', `echo "systemctl $*" >> "${dir}/calls"`);
  // node -p 'Date.now()' counts on by itself; node call.mjs answers as the host would.
  tool('node', `if [ "$1" = -p ]; then n=$(cat "${dir}/clock" 2>/dev/null || echo 1000); n=$((n + 500)); echo $n > "${dir}/clock"; echo $n; exit 0; fi
shift; echo "$1 $2" >> "${dir}/calls"
new=0; cmp -s "${service}/main.mjs" "${dir}/old-main" || new=1
case "$1 $2" in
  "GET /v1/health") ${answers ? 'exit 0' : '[ $new = 0 ]; exit $?'} ;;
  "GET "*) if [ $new = 1 ] && [ ${brokenWhenNew ? 1 : 0} = 1 ]; then echo 'HTTP 200'; echo '{"state":"failed"}'; else echo 'HTTP 200'; echo '{"sessionId":"x","state":"${state}"}'; fi ;;
  *) echo 'HTTP 200'; if [ $new = 0 ] || [ ${looks ? 1 : 0} = 1 ]; then echo '{"ok":true,"content":"Example"}'; else echo '{"ok":false}'; fi ;;
esac`);
  writeFileSync(join(dir, 'old-main'), OLD);
  const run = (...args) => { const r = spawnSync('sh', [SCRIPT, ...args], { env: { PATH: `${bin}:${process.env.PATH}`, NOUREON_BROWSER_ENV: join(dir, 'host.env'), NOUREON_BROWSER_APP: join(dir, 'app') }, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
  return { run, installed: (name) => readFileSync(join(service, name), 'utf8'), conf: () => readFileSync(join(dir, 'app', 'chromium.conf'), 'utf8'), policies: () => readFileSync(join(dir, 'app', 'policies.json'), 'utf8'), calls: () => (existsSync(join(dir, 'calls')) ? readFileSync(join(dir, 'calls'), 'utf8') : ''), done: () => rmSync(dir, { recursive: true, force: true }) };
}
const ofRepo = (name) => readFileSync(new URL(`../browser-host/${name}`, import.meta.url), 'utf8');

test('it installs the same files as the installer', () => {
  assert.deepEqual([...FILES].sort(), /^SERVICE_FILES="([^"]+)"/m.exec(INSTALL)[1].split(/\s+/).sort());
});

test('without a word it only looks: which files differ, and how long a browser takes', () => {
  const m = machine();
  try {
    const r = m.run();
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /would change: .*docker-args\.mjs.*chromium\.conf policies\.json/);
    assert.equal(m.conf(), OLD_CONF);
    assert.equal(m.policies(), '{}');
    assert.match(r.out, /ready after \d+ ms.*closed in \d+ ms/);
    assert.doesNotMatch(m.calls(), /systemctl/);
    assert.equal(m.installed('main.mjs'), OLD);
  } finally { m.done(); }
});

test('--yes puts the new files in place, tries one browser with them, and --undo brings the ones of before back', () => {
  const m = machine();
  try {
    const r = m.run('--yes');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /DONE/);
    for (const name of FILES) assert.equal(m.installed(name), ofRepo(name), name);
    assert.equal(m.conf(), ofRepo('chromium.conf.template').replaceAll('@@PROXY@@', 'http://172.29.0.1:8118'), 'Chromium is started the new way, through the proxy the machine has');
    assert.equal(m.policies(), ofRepo('policies.json'));
    assert.match(m.conf(), /^ {2}--hide-crash-restore-bubble$/m);
    assert.match(m.calls(), /systemctl restart[\s\S]*POST \/v1\/sessions\n[\s\S]*\/actions[\s\S]*DELETE \/v1\/sessions\/update-check-\d+\?save=1/);
    assert.doesNotMatch(r.out + m.calls(), /keep-me/);
    assert.equal(m.run('--undo').code, 0);
    assert.equal(m.conf(), OLD_CONF);
    assert.equal(m.policies(), '{}');
    for (const name of FILES) assert.equal(m.installed(name), OLD, name);
  } finally { m.done(); }
});

test('when the new one does not answer, a browser does not start with it, or it cannot look at a page, the files of before are put back', () => {
  for (const options of [{ answers: false }, { brokenWhenNew: true }, { looks: false }]) {
    const m = machine(options);
    try {
      const r = m.run('--yes');
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /nothing was changed in the end/);
      assert.equal(m.conf(), OLD_CONF);
      assert.equal(m.policies(), '{}');
      for (const name of FILES) assert.equal(m.installed(name), OLD, name);
      assert.equal(m.calls().match(/systemctl restart/g).length, 2);
    } finally { m.done(); }
  }
});

test('it does nothing while a browser is open, without root, or on another machine', () => {
  const open = machine({ browser: 'abc123' });
  const user = machine({ root: '1000' });
  try {
    for (const word of ['--yes', '--undo']) assert.equal(open.run(word).code, 1);
    assert.match(open.run('--yes').out, /a browser is open now/);
    assert.match(user.run('--yes').out, /run this as root/);
    assert.equal(open.installed('main.mjs'), OLD); assert.equal(user.installed('main.mjs'), OLD);
    assert.equal(spawnSync('sh', [SCRIPT, '--yes'], { env: { PATH: process.env.PATH, NOUREON_BROWSER_ENV: '/no/such/file' } }).status, 1);
  } finally { open.done(); user.done(); }
});
