// The root helper that moves a frozen browser's memory (browser-host/memory-helper.py), run as a program with a pretend control group, swap list and docker, and asked over its socket the way
// the host asks (askMemoryHelper). What needs the real kernel (memory going to disk) is tried on the host.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { askMemoryHelper } from '../browser-host/docker-adapter.mjs';

const python = spawnSync('python3', ['-c', 'import grp, os; print(grp.getgrgid(os.getgid()).gr_name)']);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const CONTAINER = 'ab'.repeat(32);

// (By default where Docker puts a container when the host names no group of its own for the browsers.)
async function helper(t, { swaps = '/dev/dm-0', swapCurrent = '1048576', where = `system.slice/docker-${CONTAINER}.scope`, cgroup = `0::/${where}` } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-helper-'));
  const group = path.join(dir, 'cg', ...where.split('/'));
  fs.mkdirSync(group, { recursive: true });
  fs.mkdirSync(path.join(dir, 'proc', '4242'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'proc', '4242', 'cgroup'), `${cgroup}\n`);
  for (const [name, text] of [['memory.swap.max', '0'], ['memory.current', '700000000'], ['memory.swap.current', swapCurrent], ['memory.reclaim', ''], ['cgroup.procs', `${process.pid}\n`]]) fs.writeFileSync(path.join(group, name), text);
  fs.writeFileSync(path.join(dir, 'swaps'), `Filename\tType\tSize\tUsed\tPriority\n${swaps}\tpartition\t8388604\t0\t10\n`);
  fs.writeFileSync(path.join(dir, 'docker'), `#!/bin/sh\ncase "$4" in noureon-browser-sess-12345678) echo 4242 ${CONTAINER} ;; *) exit 1 ;; esac\n`, { mode: 0o755 });
  const socket = path.join(dir, 'sock');
  const child = spawn('python3', ['-I', path.join(import.meta.dirname, '..', 'browser-host', 'memory-helper.py')], {
    env: { ...process.env, NOUREON_MEMORY_SOCKET: socket, NOUREON_MEMORY_GROUP: python.stdout.toString().trim(), NOUREON_CGROUP_ROOT: path.join(dir, 'cg'), NOUREON_PROC_ROOT: path.join(dir, 'proc'), NOUREON_SWAPS_FILE: path.join(dir, 'swaps'), NOUREON_DOCKER: path.join(dir, 'docker') },
    stdio: ['ignore', 'pipe', 'inherit']
  });
  t.after(async () => { child.kill('SIGKILL'); await sleep(50); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 100 && !fs.existsSync(socket); i += 1) await sleep(50);
  return { group, ask: (line) => askMemoryHelper(line, { socket, timeoutMs: 20_000 }) };
}

const maySpeedUpOthers = () => (BigInt(`0x${/^CapEff:\s*([0-9a-f]+)/m.exec(fs.readFileSync('/proc/self/status', 'utf8'))[1]}`) >> 23n & 1n) === 1n; // CAP_SYS_NICE

const skip = python.status === 0 && process.platform === 'linux' ? false : 'no python3 here';

test('it moves a browser to disk only with encrypted swap, answers yes only when something went there, and asks it back', { skip }, async (t) => {
  const good = await helper(t);
  assert.equal(await good.ask('ping'), true);
  assert.equal(await good.ask('park sess-12345678'), true);
  assert.equal(fs.readFileSync(path.join(good.group, 'memory.swap.max'), 'utf8'), 'max');
  assert.equal(fs.readFileSync(path.join(good.group, 'memory.reclaim'), 'utf8'), '700000000');
  // Asking another process's memory back needs CAP_SYS_NICE (the host's helper runs as root); without it the helper says no.
  assert.equal(await good.ask('wake sess-12345678'), maySpeedUpOthers());
  assert.equal(await good.ask('park another-one-0000'), false, 'no such browser');
  assert.equal(await good.ask('park ../../etc'), false);
  assert.equal(await good.ask('rm -rf /'), false);
  const plain = await helper(t, { swaps: '/swapfile' });
  assert.equal(await plain.ask('park sess-12345678'), false, 'swap that is not encrypted is not used');
  assert.equal(fs.readFileSync(path.join(plain.group, 'memory.reclaim'), 'utf8'), '');
  const nothing = await helper(t, { swapCurrent: '0' });
  assert.equal(await nothing.ask('park sess-12345678'), false);
  for (const where of [`noureon.slice/noureon-browser.slice/docker-${CONTAINER}.scope`, `docker/${CONTAINER}`]) assert.equal(await (await helper(t, { where })).ask('park sess-12345678'), true, where);
  const elsewhere = await helper(t, { cgroup: '0::/system.slice/ssh.service' });
  assert.equal(await elsewhere.ask('park sess-12345678'), false, 'only the container\'s own group');
  const another = await helper(t, { cgroup: `0::/system.slice/docker-${'cd'.repeat(32)}.scope` });
  assert.equal(await another.ask('park sess-12345678'), false, 'not the group of another container');
});
