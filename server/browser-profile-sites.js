// Which sites of a kept login state nobody used for as long as the person chose (docs/superpowers/specs/2026-11-16-browser-agent-design.md, §8.1; Linear NOU-242). The login state is one archive for all the sites of a
// person, so an end date for the whole only comes when the browser is not used at all: a site visited once would stay logged in for as long as the person used any other. Chromium writes down when each cookie was
// last used; the sites whose cookies are all older are logged out when the next browser starts, the same way as a site the person logged out of (`clear-site`).
// The cookie file is read here, on the main server, from the archive that was just opened. It is written only to memory (/dev/shm), never to a disk, and removed at once; where there is no such place
// nothing is read. Nothing but the names of the sites comes out.

import { randomBytes } from 'node:crypto';
import { rm, stat, writeFile } from 'node:fs/promises';
import { createGunzip } from 'node:zlib';

const MEMORY_DIR = '/dev/shm';
const COOKIE_FILE = /^(\.\/)?Default\/(Network\/)?Cookies$/;
const MAX_COOKIE_FILE = 32 * 1024 * 1024;
const MAX_UNPACKED = 1024 * 1024 * 1024;
const MAX_SITES = 200;
const HOST = /^[a-z0-9.-]{1,253}$/;
// Chromium counts microseconds from 1601.
const EPOCH_GAP_S = 11_644_473_600;

/** The cookie file out of a profile archive (tar.gz), or null. Reads no further than that file. */
export async function cookieFileOf(archive) {
  const gunzip = createGunzip();
  gunzip.end(archive);
  let held = Buffer.alloc(0);
  let skip = 0;
  let want = -1; // the bytes of the cookie file that are waited for
  let unpacked = 0;
  try {
    for await (const chunk of gunzip) {
      unpacked += chunk.length;
      if (unpacked > MAX_UNPACKED) return null;
      held = held.length ? Buffer.concat([held, chunk]) : chunk;
      for (;;) {
        if (skip) { const go = Math.min(skip, held.length); held = held.subarray(go); skip -= go; if (skip) break; }
        if (want >= 0) { if (held.length < want) break; return Buffer.from(held.subarray(0, want)); }
        if (held.length < 512) break;
        const text = (from, to) => held.toString('latin1', from, to).split('\0')[0];
        const name = text(0, 100);
        const size = Number.parseInt(text(124, 136).trim() || '0', 8);
        if (!Number.isFinite(size) || size < 0) return null;
        const file = held[156] === 48 || held[156] === 0; // '0' or nothing: an ordinary file
        held = held.subarray(512);
        if (file && COOKIE_FILE.test(name)) { if (!size || size > MAX_COOKIE_FILE) return null; want = size; } else skip = Math.ceil(size / 512) * 512;
      }
    }
    return null;
  } finally {
    gunzip.destroy();
  }
}

/**
 * The sites to log out of, from [{ host, usedAt }] (one for each host, the last use in ms): those not used since `before`, the oldest first. Logging out of a host takes the hosts under it along, and a
 * login is often shared between a host and the one above it, so a host stays when any host above or under it was used.
 */
export function unusedSites(hosts, before) {
  const used = hosts.filter((entry) => entry.usedAt >= before).map((entry) => entry.host);
  const related = (a, b) => a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
  return hosts.filter((entry) => entry.usedAt < before && !used.some((host) => related(host, entry.host))).sort((a, b) => a.usedAt - b.usedAt).map((entry) => entry.host).slice(0, MAX_SITES);
}

/** The hosts of the cookies in a profile archive and when each was last used: [{ host, usedAt }]; empty when it cannot be told. */
export async function hostsOf(archive, { dir = MEMORY_DIR } = {}) {
  const bytes = await cookieFileOf(archive);
  if (!bytes || !(await stat(dir).then((place) => place.isDirectory(), () => false))) return [];
  const path = `${dir}/noureon-cookies-${randomBytes(12).toString('hex')}`;
  let database = null;
  try {
    await writeFile(path, bytes, { mode: 0o600, flag: 'wx' });
    const { DatabaseSync } = await import('node:sqlite');
    database = new DatabaseSync(path, { readOnly: true });
    // A cookie whose last use was never written down counts from the day it was made.
    const rows = database.prepare('select host_key as host, max(max(last_access_utc, creation_utc)) / 1000000 as used from cookies group by host_key').all();
    const latest = new Map();
    for (const row of rows) {
      const host = String(row.host || '').replace(/^\./, '').toLowerCase();
      if (HOST.test(host)) latest.set(host, Math.max(latest.get(host) || 0, (Number(row.used) - EPOCH_GAP_S) * 1000));
    }
    return [...latest].map(([host, usedAt]) => ({ host, usedAt }));
  } finally {
    try { database?.close(); } catch { /* it was never opened */ }
    await rm(path, { force: true });
  }
}
