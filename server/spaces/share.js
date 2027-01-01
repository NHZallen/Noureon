// Sharing a space (docs/superpowers/specs/2026-12-27-spaces-design.md, §7): a copy of it as it is at that moment, for whoever has the link. What is private (what it remembers, its files, and the files of
// the person it shows) goes along only when the person agreed; without that the copy is the page and its program. The copies of files count in the storage of the person who shares them (user_asset_usage). Keys and logins are in no copy. Whoever adds it gets a space of their own: nothing goes on
// between the two.

import { randomBytes, randomUUID } from 'node:crypto';

import { noop } from '../../src/app/runtime/utils/noop.js';
import { isTimeZone } from '../../src/shared/schedule/recurrence.js';
import { nextJobTime } from '../../src/shared/spaces/job-times.js';
import { PERSONAL_USES, kindOf } from './abilities.js';
import { SpaceError, publicSpace, templateOf } from './service.js';
import { MAX_SPACES } from './store.js';

export const SHARE_LIMITS = Object.freeze({ files: 300, bytes: 300 * 1024 * 1024, links: 20 });
const AT_ONCE = 6;
const CODE = /^[A-Za-z0-9_-]{16,40}$/;

/** `work(item)` for all of them, a few at a time; what fails gives null. */
async function few(items, work) {
  const results = new Array(items.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, items.length) }, async () => {
    while (next < items.length) { const at = next; next += 1; results[at] = await work(items[at]).catch(() => null); }
  }));
  return results;
}

const hashOf = (path) => String(path).split('/')[1];

export function createSpaceSharing({ store, abilities, shareStore, files, log = noop, now = Date.now, limits = SHARE_LIMITS }) {
  const whole = async (userId, id) => (await store.whole(userId, id)) || Promise.reject(new SpaceError('not_found', 'There is no such space.'));
  const sharedRow = async (code) => (CODE.test(String(code || '')) ? store.shared(code) : null);
  const drop = async (shareId) => { try { await shareStore.removeAll(await shareStore.list(shareId)); } catch (error) { log('space_share_files_left', { shareId, message: String(error?.message || '').slice(0, 120) }); } };
  // (One after another for each person: two at once would both find room for what only one of them has room for.)
  const busy = new Map();
  const inTurn = (userId, work) => {
    const turn = (busy.get(userId) || Promise.resolve()).then(work, work);
    busy.set(userId, turn);
    const over = () => { if (busy.get(userId) === turn) busy.delete(userId); };
    turn.then(over, over);
    return turn;
  };
  /** Refuses what the storage of the person has no room for (when it is known how full it is). */
  async function roomFor(userId, chosen) {
    if (!chosen.length) return;
    const used = await files.usage(userId);
    const bytes = [...new Map(chosen.map((file) => [hashOf(file.path), Number(file.size) || 0])).values()].reduce((sum, size) => sum + size, 0);
    if (used !== null && used + bytes > files.quotaBytes) throw new SpaceError('quota', 'There is no room in the storage for the files that would be shared.');
  }
  async function ownedOf(userId, row) {
    if (row.user_id === userId) return { owned: true, mine: true, spaceId: row.space_id };
    const spaceId = await store.owned(userId, row.origin_id);
    return spaceId ? { owned: true, spaceId } : {};
  }

  return {
    /** What of a space is private, so that the person can decide: { data, files, uses } (counts, and the names of what of theirs it shows), and the links it has. */
    async about(userId, id) {
      const row = await whole(userId, id);
      const [keys, inside, links] = await Promise.all([store.keysOf(id), abilities.filesOf(row), store.sharesOf(userId, id)]);
      return { data: keys.length, files: inside.length, uses: PERSONAL_USES.filter((name) => row.uses.includes(name)), isPrivate: keys.length > 0 || inside.length > 0, links: links.map((link) => ({ code: link.code, withPrivate: link.with_private, at: link.created_at })) };
    },

    /** Makes the copy: { code, files (how many went along), left (how many did not: too many, too large, or gone) }. Refused with 'quota' when the storage of the person has no room for the files. */
    share: (userId, id, { withPrivate = false } = {}) => inTurn(userId, async () => {
      const row = await whole(userId, id);
      if ((await store.sharesOf(userId, id)).length >= limits.links) throw new SpaceError('too_many', `A space can have ${limits.links} links at most.`);
      const shareId = randomUUID();
      const inside = withPrivate ? await abilities.filesOf(row) : [];
      let bytes = 0;
      const chosen = inside.slice(0, limits.files).filter((file) => { bytes += Number(file.size) || 0; return bytes <= limits.bytes; });
      await roomFor(userId, chosen);
      const code = randomBytes(18).toString('base64url');
      // (The row first: the files of a folder no row knows are cleared away, supabase: orphan_shared_assets.)
      await store.share({
        code, share_id: shareId, user_id: userId, space_id: id, origin_id: row.origin_id || id, owner_name: await store.nameOf(userId), name: row.name, icon: row.icon || '', source: row.source, job: row.job, job_when: row.job_when,
        uses: row.uses, sites: row.sites, with_private: withPrivate, data: withPrivate ? await store.data(id) : {}, files: []
      });
      let kept = [];
      try {
        const copied = await few(chosen, (file) => shareStore.copyUserFile({ userId: file.path.split('/')[0], shareId, hash: hashOf(file.path) }));
        kept = chosen.map((file, index) => (copied[index] ? { id: hashOf(file.path), name: file.name || '', type: file.mime || copied[index].mimeType || '', size: Number(file.size) || copied[index].size || 0, at: file.at, source: file.source, note: file.note || '' } : null)).filter(Boolean);
        if (kept.length) await store.setSharedFiles(code, kept);
      } catch (error) {
        await store.unshare(userId, code).catch(() => {});
        await drop(shareId);
        throw error;
      }
      return { code, files: kept.length, left: inside.length - kept.length };
    }),

    /** A shared copy, for anyone who has its link. `userId`: who asks, when they are signed in: `owned` with the id of their own when they have it already, `mine` when they shared it. */
    async shared(code, userId = null) {
      const row = await sharedRow(code);
      if (!row) throw new SpaceError('not_found', 'There is no such space.');
      return {
        name: row.name, icon: row.icon, source: row.source, uses: row.uses, sites: row.sites, withPrivate: row.with_private, data: row.data, owner: row.owner_name || '',
        files: row.files.map((file) => ({ ...file, kind: kindOf(file.type) })), folder: row.share_id, ...(userId ? await ownedOf(userId, row) : {})
      };
    },
    /** The row a visitor's page may read the web with (its sites). */
    async sitesOfShared(code) { const row = await sharedRow(code); if (!row) throw new SpaceError('not_found', 'There is no such space.'); return { id: row.space_id, user_id: row.user_id, uses: [], sites: row.sites, granted: true, template: {}, time_zone: 'UTC' }; },

    /** A space of their own out of the copy. `given`: { model, request, tools } of this person (which model answers what it asks), `timeZone`. */
    async add(userId, code, { given, timeZone }) {
      const row = await sharedRow(code);
      if (!row) throw new SpaceError('not_found', 'There is no such space.');
      if ((await ownedOf(userId, row)).owned) throw new SpaceError('owned', 'This space is theirs already.');
      if ((await store.list(userId)).length >= MAX_SPACES) throw new SpaceError('too_many', `A person can have ${MAX_SPACES} spaces at most.`);
      const zone = isTimeZone(timeZone) ? timeZone : 'UTC';
      const id = randomUUID();
      // The files it showed were the other person's: with them along it goes on showing those, without them it shows the ones of its new owner.
      const ownFiles = row.with_private && row.uses.includes('files');
      const personal = PERSONAL_USES.filter((name) => row.uses.includes(name) && !(name === 'files' && ownFiles));
      try {
        await store.insert({
          id, user_id: userId, name: row.name, icon: row.icon, source: row.source, job: row.job, job_when: row.job_when, time_zone: zone, uses: row.uses, sites: row.sites, template: templateOf(given),
          origin_id: row.origin_id, granted: personal.length === 0, own_files: ownFiles, needs: row.job ? ['model', 'search', 'usage'].filter((name) => row.uses.includes(name)) : [],
          next_run_at: row.job ? new Date(nextJobTime(row.job_when, zone, now())).toISOString() : null
        });
      } catch (error) {
        // (Pressed twice, or on two devices at once: the database takes the first.)
        if (error?.code === '23505') throw new SpaceError('owned', 'This space is theirs already.');
        throw error;
      }
      for (const [key, value] of Object.entries(row.data || {})) await store.put(userId, id, key, value);
      const copied = await few(row.files, async (file) => ((await shareStore.copyToUser({ shareId: row.share_id, userId, hash: file.id, files })) ? { space_id: id, user_id: userId, path: `${userId}/${file.id}`, name: file.name, mime: file.type, size: file.size, note: file.note, created_at: file.at } : null));
      await store.addFiles(copied.filter(Boolean));
      return publicSpace(await store.get(userId, id));
    },

    /** The link stops working; what others made of it stays theirs. */
    async unshare(userId, code) {
      const row = await sharedRow(code);
      if (!row || row.user_id !== userId) return;
      await store.unshare(userId, code);
      await drop(row.share_id);
    },
    /** Before a space is deleted: the files of its copies (their rows go with it). */
    async dropAll(userId, id) { for (const link of await store.sharesOf(userId, id)) await drop(link.share_id); }
  };
}
