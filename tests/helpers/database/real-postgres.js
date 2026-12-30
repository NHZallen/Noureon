// A Postgres of its own (the one installed on this computer), with every migration applied: for what a database with one connection (PGlite, supabase-database.js) cannot show, two people writing at the same time.
// `realPostgres()` resolves null where none is installed. Every `session()` is a connection of its own (psql), and answers one statement after the other.

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, chmodSync, chownSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { MIGRATIONS, SUPABASE_STAND_IN, withoutPgvector } from './supabase-database.js';

const ROOT = '/usr/lib/postgresql';

function binaries() {
  const versions = existsSync(ROOT) ? readdirSync(ROOT).sort((a, b) => Number(b) - Number(a)) : [];
  return versions.map((version) => join(ROOT, version, 'bin')).find((path) => existsSync(join(path, 'postgres')) && existsSync(join(path, 'initdb'))) || null;
}

/** Resolves { session(userId), run(sql), close() } or null. `upTo`: the last migration applied. */
export async function realPostgres({ upTo = null } = {}) {
  const bin = binaries();
  if (!bin) return null;
  const root = process.getuid?.() === 0;
  // (Postgres does not run as root: then as the user it was installed with.)
  let as = {};
  if (root) {
    try { as = { uid: Number(execFileSync('id', ['-u', 'postgres'])), gid: Number(execFileSync('id', ['-g', 'postgres'])) }; } catch { return null; }
  }
  const home = mkdtempSync(join(tmpdir(), 'real-pg-'));
  chmodSync(home, 0o755);
  if (root) chownSync(home, as.uid, as.gid);
  const data = join(home, 'data');
  execFileSync(join(bin, 'initdb'), ['-D', data, '-A', 'trust', '-U', 'postgres', '--no-sync'], { ...as, stdio: 'ignore', cwd: home });
  execFileSync(join(bin, 'pg_ctl'), ['-D', data, '-o', `-c listen_addresses='' -k ${home} -c fsync=off -c deadlock_timeout=200ms`, '-l', join(home, 'log'), '-w', 'start'], { ...as, stdio: 'ignore', cwd: home });
  const close = () => {
    try { execFileSync(join(bin, 'pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { ...as, stdio: 'ignore', cwd: home }); } catch { /* it is stopped */ }
    rmSync(home, { recursive: true, force: true });
  };
  const psql = ['-h', home, '-U', 'postgres', '-d', 'postgres', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'];
  try {
    const files = readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql')).sort().filter((name) => !upTo || name <= upTo);
    const all = join(home, 'all.sql');
    // (Each file in a transaction of its own, as the project applies them, unless it says so itself.)
    const whole = (sql) => (/^\s*begin\s*;/im.test(sql) ? sql : `begin;\n${sql}\n;commit;`);
    writeFileSync(all, ['set client_min_messages = warning;', SUPABASE_STAND_IN, ...files.map((file) => whole(withoutPgvector(readFileSync(new URL(file, MIGRATIONS), 'utf8'))))].join('\n;\n'));
    execFileSync('psql', [...psql, '-f', all], { encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (error) {
    close();
    throw new Error(`the migrations could not be applied: ${error.stderr || error.message}`);
  }
  const run = (sql) => execFileSync('psql', psql, { input: sql, encoding: 'utf8' }).trim();

  /** A connection that stays open, as the person `userId` (or as the owner of the database). `ask(sql)` resolves what it gave, and throws what the database refused. */
  const session = (userId = null) => {
    const child = spawn('psql', psql.filter((part) => part !== 'ON_ERROR_STOP=1' && part !== '-v'), { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let wrong = '';
    let waiting = null;
    let turn = 0;
    const look = () => {
      if (!waiting || !out.includes(waiting.mark)) return;
      const { done, failed, mark } = waiting;
      const text = out.slice(0, out.indexOf(mark)).trim();
      out = '';
      waiting = null;
      // (What it wrote to the other stream comes a moment later.)
      setTimeout(() => { const said = wrong; wrong = ''; if (/ERROR/.test(said)) failed(new Error(said.trim())); else done(text); }, 5);
    };
    child.stdout.on('data', (chunk) => { out += chunk; look(); });
    child.stderr.on('data', (chunk) => { wrong += chunk; });
    let line = Promise.resolve();
    const ask = (sql) => {
      const next = line.catch(() => {}).then(() => new Promise((done, failed) => {
        turn += 1;
        waiting = { done, failed, mark: `--end-${turn}--` };
        child.stdin.write(`${sql};\n\\echo ${waiting.mark}\n`);
      }));
      line = next;
      return next;
    };
    if (userId) void ask(`select set_config('request.jwt.claim.sub', '${userId}', false), set_config('request.jwt.claim.role', 'authenticated', false)`).then(() => ask('set role authenticated')).catch(() => {});
    return { ask, end: () => { child.stdin.end(); child.kill(); } };
  };
  return { run, session, close };
}
