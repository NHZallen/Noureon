// Seals everything the server keeps sealed again with the master key of today (NOU-285), so that an earlier master key can be taken out of the environment. It looks once at the start (writing nothing, so that
// what is wrong shows at once), does the work a few minutes later, when the process this one replaces is gone, and looks again now and then.
//
// Nothing can be lost by it: a row is only written when what was read is still in it (public.server_reseal), what no key opens is left as it is and told of, and the time a row was changed stays.
// What it tells (the log, /healthz): how much is still sealed with an earlier key (`old`) and how much no key opens (`unreadable`), as numbers; never whose.

import { noop } from '../src/app/runtime/utils/noop.js';
import { aadOf as loginAad } from './browser-logins.js';
import { aadOf as credentialAad } from './cli-credentials.js';
import { aadOf as connectorAad, clientAad } from './mcp/connections.js';
import { secretAad } from './picture-link-keys.js';
import { aad as scheduleAad } from './schedules/store.js';
import { aad as spaceAad } from './spaces/store.js';

const PAGE = 200;
const FIRST_AFTER_MS = 3 * 60 * 1000;
const AGAIN_MS = 60 * 60 * 1000;

/** What is kept sealed in a column: the names of the row (`key`), and what the envelope is bound to (`of`), as the module that writes it says. */
export const SEALED = [
  { kind: 'credentials', table: 'user_credentials', column: 'envelope', version: 'key_version', key: ['user_id', 'name'], of: (row) => ({ userId: row.user_id, ...credentialAad(row.name) }) },
  { kind: 'connectors', table: 'user_mcp_connections', column: 'envelope', version: 'key_version', key: ['user_id', 'connector_id'], of: (row) => ({ userId: row.user_id, ...connectorAad(row.connector_id) }) },
  { kind: 'connector_logins_begun', table: 'user_mcp_connections', column: 'pending_envelope', version: 'pending_key_version', key: ['user_id', 'connector_id'], of: (row) => ({ userId: row.user_id, ...connectorAad(row.connector_id) }) },
  { kind: 'connector_clients', table: 'mcp_oauth_clients', column: 'secret_envelope', version: 'secret_key_version', key: ['key'], of: (row) => clientAad(row.key) },
  { kind: 'browser_logins', table: 'browser_logins', column: 'envelope', version: 'key_version', key: ['id'], extra: ['user_id'], of: (row) => ({ userId: row.user_id, ...loginAad(row.id) }) },
  { kind: 'schedules', table: 'scheduled_tasks', column: 'key_envelope', version: 'key_version', key: ['id'], extra: ['user_id'], of: (row) => scheduleAad(row.user_id, row.id) },
  { kind: 'spaces', table: 'spaces', column: 'key_envelope', version: 'key_version', key: ['id'], extra: ['user_id'], of: (row) => spaceAad(row.user_id, row.id) },
  { kind: 'secrets', table: 'server_sealed_secrets', column: 'envelope', version: 'key_version', key: ['name'], of: (row) => secretAad(row.name) }
];

/** `profiles`: the login states of the browser (browser-profile-store.js), which are files. `links`: the keys of the picture links (picture-link-keys.js). */
export function createKeyReseal({ db, vault, profiles = null, links = null, log = noop, firstAfterMs = FIRST_AFTER_MS, againMs = AGAIN_MS }) {
  let state = null;
  let running = null;
  let timer = null;
  const profilesSeen = new Set(); // those that were opened and found in order (a file is large: it is not read again until it changed)

  async function eachRow(target, work) {
    for (let offset = 0; ; offset += PAGE) {
      const rows = await db.select(target.table, {
        filters: { [target.column]: 'not.is.null' }, select: [...target.key, ...(target.extra || []), target.column, target.version].join(','), order: target.key.map((name) => `${name}.asc`).join(','), limit: PAGE, offset
      });
      for (const row of rows || []) await work(row);
      if (!rows || rows.length < PAGE) return;
    }
  }

  async function columnPass(target, write) {
    const found = { old: 0, unreadable: 0, moved: 0 };
    await eachRow(target, async (row) => {
      let opened;
      try {
        opened = vault.inspect(row[target.column], row[target.version], target.of(row));
      } catch {
        found.unreadable += 1;
        return;
      }
      if (opened.current) return;
      if (write) {
        const { envelope, keyVersion } = vault.seal(opened.value, target.of(row));
        // (False: somebody wrote the row meanwhile, with the key of today; the next look says so.)
        await db.rpc('server_reseal', { p_table: target.table, p_column: target.column, p_from: row[target.column], p_to: envelope, p_version: keyVersion });
        found.moved += 1;
      } else found.old += 1;
    });
    return found;
  }

  async function profilePass(write) {
    const found = { old: 0, unreadable: 0, moved: 0 };
    for (let offset = 0; ; offset += PAGE) {
      const rows = await db.select('browser_profiles', { select: 'user_id,key_version,updated_at', order: 'user_id.asc', limit: PAGE, offset });
      for (const row of rows || []) {
        const seen = `${row.user_id}|${row.updated_at}|${row.key_version}`;
        const labelled = Number(row.key_version) === vault.currentVersion;
        // The number beside it says today's key. While there are earlier ones it is opened all the same, once: a number can be wrong.
        if (labelled && (!vault.hasPrevious || profilesSeen.has(seen))) continue;
        const result = write ? await profiles.reseal(row.user_id) : labelled ? 'unknown' : 'busy';
        if (result === 'current') profilesSeen.add(seen);
        else if (result === 'moved') found.moved += 1;
        else if (result === 'unreadable') found.unreadable += 1;
        else if (result === 'busy' && !labelled) found.old += 1;
      }
      if (!rows || rows.length < PAGE) return found;
    }
  }

  async function pass(write) {
    const total = { old: 0, unreadable: 0, moved: 0, failed: 0 };
    const kinds = {};
    const add = (kind, found) => {
      for (const name of ['old', 'unreadable', 'moved']) {
        total[name] += found[name];
        if (found[name]) kinds[`${kind}_${name}`] = found[name];
      }
    };
    try { await links?.load(); } catch (error) { total.failed += 1; log('picture_link_keys_failed', { code: error?.code || '', status: error?.status || 0 }); }
    const work = SEALED.map((target) => ({ kind: target.kind, look: () => columnPass(target, write) }));
    if (profiles) work.push({ kind: 'browser_profiles', look: () => profilePass(write) });
    for (const { kind, look } of work) {
      try {
        add(kind, await look());
      } catch (error) {
        total.failed += 1;
        log('key_reseal_failed', { kind, code: error?.code || '', status: error?.status || 0 });
      }
    }
    state = { old: total.old, unreadable: total.unreadable, ...(total.failed ? { failed: total.failed } : {}) };
    log(total.unreadable ? 'sealed_unreadable' : 'sealed_checked', { write, version: vault.currentVersion, earlierKeys: vault.hasPrevious, ...total, ...kinds });
    return { ...total, kinds };
  }

  // One at a time: a pass that is asked for while another is at it comes after it.
  const run = (write) => {
    const next = Promise.resolve(running).catch(noop).then(() => pass(write));
    running = next;
    return next;
  };

  return {
    /** { old, unreadable } as last seen, or null before the first look. */
    state: () => state,
    look: () => run(false),
    resealOnce: () => run(true),
    start() {
      if (timer) return;
      const later = (ms) => {
        timer = setTimeout(() => { void run(true).catch(noop).then(() => { if (timer) later(againMs); }); }, ms);
        timer.unref?.();
      };
      void run(false).catch(noop);
      later(firstAfterMs);
    },
    stop() {
      clearTimeout(timer);
      timer = null;
    }
  };
}
