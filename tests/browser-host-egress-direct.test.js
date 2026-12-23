// The script that lets the browsers go out from the machine's own address (browser-host/egress-direct.sh), run for real with stand-ins for docker, curl and id: it runs once, on the production machine.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../browser-host/egress-direct.sh', import.meta.url));
const SETTINGS = 'PUBLIC_IP=203.0.113.7\nBROWSER_NET_GATEWAY=172.29.0.1\nEGRESS_PORT=40001\nEGRESS_UPSTREAM_SOCKS=\nEGRESS_UPSTREAM_CONTAINER=warp\nEGRESS_UPSTREAM_PORT=1080\nEGRESS_BLOCK_HOSTS=db.example\nBROWSER_HOST_SECRET=keep-me\n';

function machine({ settings = SETTINGS, browser = '', seen = '203.0.113.7', leak = '', root = '0' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'egress-'));
  const tool = (name, body) => { writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`); chmodSync(join(dir, name), 0o755); };
  writeFileSync(join(dir, 'host.env'), settings);
  writeFileSync(join(dir, 'egress-proxy.mjs'), '');
  writeFileSync(join(dir, 'upstream'), '10.0.1.9:1080');
  tool('id', `echo ${root}`);
  tool('sleep', ':');
  // Knows two containers: warp (its address) and noureon-egress (the upstream it was made with, kept in a file).
  tool('docker', `echo "$*" >> "${dir}/calls"
case "$1" in
  ps) echo "${browser}" ;;
  inspect) case "$*" in *noureon-egress*) echo "EGRESS_UPSTREAM_SOCKS="; echo "EGRESS_UPSTREAM_SOCKS=$(cat "${dir}/upstream")" ;; *) echo "10.0.1.9 " ;; esac ;;
  run) for a in "$@"; do case "$a" in EGRESS_UPSTREAM_SOCKS=*) printf %s "\${a#*=}" > "${dir}/upstream" ;; esac; done ;;
esac`);
  tool('curl', `for last in "$@"; do :; done
case "$last" in
  */healthz) exit 0 ;;
  *checkip*) if [ -s "${dir}/upstream" ]; then echo 104.28.0.1; else echo "${seen}"; fi ;;
  "${leak || 'no-such'}") printf 200 ;;
  *) printf 403 ;;
esac`);
  const run = (...args) => { const r = spawnSync('sh', [SCRIPT, ...args], { env: { PATH: `${dir}:${process.env.PATH}`, NOUREON_BROWSER_ENV: join(dir, 'host.env'), NOUREON_BROWSER_APP: dir }, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; };
  return { run, read: (name) => readFileSync(join(dir, name), 'utf8'), has: (name) => existsSync(join(dir, name)), calls: () => (existsSync(join(dir, 'calls')) ? readFileSync(join(dir, 'calls'), 'utf8') : ''), done: () => rmSync(dir, { recursive: true, force: true }) };
}
const CHANGED = SETTINGS.replace('CONTAINER=warp', 'CONTAINER=');

test('without a word it only looks', () => {
  const m = machine();
  try {
    const r = m.run();
    assert.equal(r.code, 0);
    assert.match(r.out, /go out through 10\.0\.1\.9:1080/);
    assert.equal(m.read('host.env'), SETTINGS);
    assert.doesNotMatch(m.calls(), /^(run|rm)/m);
  } finally { m.done(); }
});

test('--yes goes out directly, keeps every other setting, and --undo goes back', () => {
  const m = machine();
  try {
    const r = m.run('--yes');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /now go out as: 203\.0\.113\.7/);
    assert.equal(m.read('host.env'), CHANGED);
    assert.equal(m.read('upstream'), '');
    assert.match(m.calls(), /-e EGRESS_EXTRA_BLOCK=203\.0\.113\.7 /, 'the machine itself stays out of reach');
    assert.doesNotMatch(r.out + m.calls(), /keep-me/);
    assert.equal(m.run('--yes').code, 0, 'a second time changes nothing');
    assert.equal(m.read('host.env.bak-before-direct'), SETTINGS, 'and does not overwrite the settings of before');
    assert.equal(m.run('--undo').code, 0);
    assert.equal(m.read('host.env'), SETTINGS);
    assert.equal(m.read('upstream'), '10.0.1.9:1080');
  } finally { m.done(); }
});

test('a check that fails puts everything back: another address, or something that must be refused is not', () => {
  for (const options of [{ seen: '198.51.100.1' }, { seen: '' }, { leak: 'http://169.254.169.254/' }]) {
    const m = machine(options);
    try {
      const r = m.run('--yes');
      assert.equal(r.code, 1);
      assert.match(r.out, /nothing was changed in the end/);
      assert.equal(m.read('host.env'), SETTINGS);
      assert.equal(m.read('upstream'), '10.0.1.9:1080');
    } finally { m.done(); }
  }
});

test('it does nothing while a browser is open, without root, or on another machine', () => {
  const open = machine({ browser: 'abc123' });
  const user = machine({ root: '1000' });
  try {
    assert.match(open.run('--yes').out, /a browser is open now/);
    assert.equal(open.read('host.env'), SETTINGS);
    assert.match(user.run('--yes').out, /run this as root/);
    assert.match(open.run('--undo').out, /a browser is open now/);
    assert.equal(spawnSync('sh', [SCRIPT, '--yes'], { env: { PATH: `${process.env.PATH}`, NOUREON_BROWSER_ENV: '/no/such/file' } }).status, 1);
  } finally { open.done(); user.done(); }
});
