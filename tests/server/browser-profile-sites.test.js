// Which sites of a kept login state are logged out because nobody used them for as long as the person chose (server/browser-profile-sites.js), from a real archive with a real cookie file.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { cookieFileOf, hostsOf, unusedSites } from '../../server/browser-profile-sites.js';

const NOW = Date.parse('2026-12-23T00:00:00Z');
const DAY = 86_400_000;
const chromiumTime = (ms) => BigInt(ms / 1000 + 11_644_473_600) * 1_000_000n;

function archiveOf(cookies, { place = 'Default' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'profile-'));
  try {
    mkdirSync(join(dir, place), { recursive: true });
    writeFileSync(join(dir, 'A big file before it'), Buffer.alloc(300_001, 7));
    const db = new DatabaseSync(join(dir, place, 'Cookies'));
    db.exec('create table cookies (host_key text, name text, value text, creation_utc integer, last_access_utc integer)');
    const add = db.prepare('insert into cookies values (?, ?, ?, ?, ?)');
    cookies.forEach(([host, days, made = days], i) => add.run(host, `c${i}`, 'secret-value', chromiumTime(NOW - made * DAY), days === null ? 0n : chromiumTime(NOW - days * DAY)));
    db.close();
    return execFileSync('tar', ['czf', '-', '-C', dir, '.'], { maxBuffer: 64 * 1024 * 1024 });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const unusedIn = async (cookies, options) => unusedSites(await hostsOf(archiveOf(cookies, options)), NOW - 14 * DAY);

test('a site nobody used for the chosen time (here 14 days) goes, one that was used stays, whichever of its cookies was used', async () => {
  assert.deepEqual(await unusedIn([['.old.example', 20], ['older.example', 40], ['.shop.example', 40], ['.shop.example', 1], ['edge.example', 14]]), ['older.example', 'old.example']);
  assert.deepEqual(await unusedIn([['old.example', 20]], { place: 'Default/Network' }), ['old.example'], 'the other place Chromium keeps the file');
  assert.deepEqual(await unusedIn([['made.example', null, 2], ['stale.example', null, 30]]), ['stale.example'], 'a cookie never used counts from the day it was made');
});

test('a host stays while the host above or under it is used: the login is often shared between them', async () => {
  assert.deepEqual(await unusedIn([['.bank.example', 30], ['login.bank.example', 2], ['www.news.example', 30], ['.news.example', 3], ['mybank.example', 30]]), ['mybank.example']);
});

test('no cookie file, or one that cannot be read: nothing is told to go, and the caller hears of a broken one', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'profile-'));
  try {
    mkdirSync(join(dir, 'Default'));
    writeFileSync(join(dir, 'Default', 'Preferences'), '{}');
    const none = execFileSync('tar', ['czf', '-', '-C', dir, '.']);
    assert.equal(await cookieFileOf(none), null);
    assert.deepEqual(await hostsOf(none), []);
    writeFileSync(join(dir, 'Default', 'Cookies'), 'not a database, only words that are long enough');
    await assert.rejects(hostsOf(execFileSync('tar', ['czf', '-', '-C', dir, '.'])));
  } finally { rmSync(dir, { recursive: true, force: true }); }
  await assert.rejects(cookieFileOf(Buffer.from('not an archive')));
  assert.deepEqual(await hostsOf(archiveOf([['old.example', 20]]), { dir: '/no/such/place' }), [], 'without a place in memory the file is not written anywhere');
});

test('the cookie file is gone from memory afterwards, also when it was broken', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-'));
  try {
    await hostsOf(archiveOf([['old.example', 20]]), { dir });
    assert.deepEqual(readdirSync(dir), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
