// The spaces (docs/superpowers/specs/2026-12-27-spaces-design.md): keeping them, what they remember, and the clock that runs their background programs while nobody looks. A space is made and changed by the
// model of a reply (tool.js) and shown by a page (routes.js); both come through here, always with the id of the person.

import { randomUUID } from 'node:crypto';
import { noop } from '../../src/app/runtime/utils/noop.js';
import { isTimeZone } from '../../src/shared/schedule/recurrence.js';
import { nextJobTime, normalizeJobTimes } from '../../src/shared/spaces/job-times.js';
import { oneEmoji } from '../schedules/service.js';
import { MAX_JOB, applyEdits, pageProblems, sitesIn, sitesOf, usesIn, usesOf } from './check.js';
import { usageNameOf } from '../../src/shared/spaces/usage-keys.js';
import { PERSONAL_USES, USES } from './abilities.js';
import { createJobRoom } from './job-room.js';
import { MAX_SPACES } from './store.js';

const TICK_MS = 15_000;
/** What changes something: not for a try (`tryOut`). */
const KEEPS = new Set(['save', 'remove', 'append', 'files.add', 'files.remove', 'memory.add', 'tasks.run', 'tasks.pause', 'tell']);
const LEASE_SECONDS = 180;
const CLAIM_LIMIT = 12;
/** A background program that failed this many times in a row is not run any more, until the space is changed. */
export const MAX_JOB_FAILURES = 5;
const TOLD_MS = 10 * 60_000;

export class SpaceError extends Error {
  /** `code`: 'not_found', 'bad_space' (its page or its program cannot be kept; `problems` says why), 'too_many', 'owned' (the shared space is theirs already), 'busy', 'quota' (no room in the storage). */
  constructor(code, message, problems = []) {
    super(message);
    this.name = 'SpaceError';
    this.code = code;
    this.problems = problems;
  }
}

const oneLine = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const iso = (instant) => (instant === null || instant === undefined ? null : new Date(instant).toISOString());

/** The keys the background program of a space needs, by what it uses: 'model', 'search', 'usage'. */
const keysNeeded = (row) => (row.job ? ['model', 'search', 'usage'].filter((name) => new RegExp({ model: 'space\\.(?:ask|files\\.find)\\b', search: 'space\\.search\\b|web\\s*:\\s*true', usage: 'space\\.usage\\b' }[name]).test(row.job)) : []);

/** A space as a page is given it: never its keys, never the template. */
export function publicSpace(row) {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon || '',
    conversationId: row.conversation_id || null,
    pinned: row.pinned === true,
    uses: row.uses || [],
    sites: row.sites || [],
    granted: row.granted !== false,
    // (It came from somebody else.)
    added: Boolean(row.origin_id),
    needs: row.needs || [],
    // (Whose model answers what it asks: the page sends the key of that one with a question.)
    provider: row.provider || row.template?.model?.provider || '',
    job: row.job_when ? { times: row.job_when, nextRunAt: row.next_run_at || null, lastRunAt: row.last_run_at || null, lastStatus: row.last_status || null, lastError: row.last_error || null, stopped: (row.failures || 0) >= MAX_JOB_FAILURES } : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/** What a space keeps of the reply that made it, to ask its model later: never the instructions or the words of the chat. */
export const templateOf = (request) => ({
  model: { provider: request.model.provider, id: request.model.id, info: request.model.info },
  language: request.request?.language || 'en',
  searchProvider: request.tools?.searchProvider || 'tavily',
  searchDepth: request.tools?.searchDepth || 'basic'
});

export function createSpaces({ store, abilities, log = noop, now = Date.now, runJob = createJobRoom(), setRepeating = setInterval, clearRepeating = clearInterval }) {
  let timer = null;
  let ticking = false;
  const running = new Set();

  const found = async (userId, id, { whole = false, working = false } = {}) => {
    const row = await (whole ? store.whole : working ? store.working : store.get)(userId, id);
    if (!row) throw new SpaceError('not_found', 'There is no such space.');
    return row;
  };

  /** The keys of a background program, only the ones it uses: { providerKey, searchKey, searchKeyAlt, usageKeys }, and the names of the ones that are missing. */
  function jobKeys(row, secrets, before = {}) {
    const wanted = keysNeeded(row);
    /** @type {Record<string, any>} */
    const given = { ...before, ...Object.fromEntries(Object.entries(secrets || {}).filter(([, value]) => value)), usageKeys: { ...before.usageKeys, ...secrets?.usageKeys } };
    const provider = row.template?.model?.provider;
    const mine = usageNameOf(provider);
    if (mine && secrets?.providerKey && !given.usageKeys[mine]) given.usageKeys[mine] = secrets.providerKey;
    const kept = {
      ...(wanted.includes('model') && given.providerKey ? { providerKey: given.providerKey } : {}),
      ...(wanted.includes('search') && given.searchKey ? { searchKey: given.searchKey } : {}),
      ...(wanted.includes('search') && given.searchKeyAlt ? { searchKeyAlt: given.searchKeyAlt } : {}),
      ...(wanted.includes('usage') && Object.keys(given.usageKeys).length ? { usageKeys: given.usageKeys } : {})
    };
    const has = { model: Boolean(kept.providerKey), search: Boolean(kept.searchKey || kept.searchKeyAlt || provider === 'gemini'), usage: Boolean(kept.usageKeys) };
    return { kept, missing: wanted.filter((name) => !has[name]) };
  }
  const openKeys = (row) => { try { return row.key_envelope ? store.open(row) : {}; } catch { return {}; } };
  const keyColumns = (userId, id, row, secrets, before) => {
    const { kept, missing } = jobKeys(row, secrets, before);
    return { needs: missing, ...(Object.keys(kept).length ? store.seal(userId, id, kept) : { key_envelope: null, key_version: null }) };
  };

  /** Page, program, times and what is used, checked together. `before`: the space as it is (a change). Throws 'bad_space' with what is wrong. */
  function partsOf(input, { timeZone, before = null }) {
    const source = input.html === undefined ? before?.source : String(input.html || '').trim();
    const problems = source ? pageProblems(source).blocking : ['There is no page.'];
    const values = {};
    if (input.html !== undefined || input.edits) values.source = source;
    const job = input.job === undefined ? before?.job ?? null : String(input.job || '').trim() || null;
    if (job && job.length > MAX_JOB) problems.push(`The background program has more than ${MAX_JOB} characters.`);
    const times = input.times === undefined ? before?.job_when ?? null : normalizeJobTimes(input.times, { timeZone, now: now() });
    if (job && !times) problems.push('The background program has no times: give `job_every_minutes` or `job_daily_at`.');
    if (problems.length) throw new SpaceError('bad_space', problems.join(' '), problems);
    if (input.job !== undefined || input.times !== undefined || !before) { values.job = job; values.job_when = job ? times : null; }
    const uses = usesOf([...(input.uses || before?.uses || []), ...usesIn(source, job || '')]);
    const sites = sitesOf([...(input.sites || before?.sites || []), ...sitesIn(source, job || '')]);
    values.uses = uses;
    values.sites = sites;
    return values;
  }

  // ----- the background program
  /** Runs the program of a space once and writes down how it went. `try`: the model wants to know whether it works (what it saved stays). Resolves { ok, error, lines }. */
  async function runNow(row, { secrets = null } = {}) {
    if (running.has(row.id)) return { ok: false, error: 'It is running already.', lines: [] };
    running.add(row.id);
    try {
      const keys = secrets || openKeys(row);
      const boot = { id: row.id, name: row.name, language: row.template?.language || 'en', timeZone: row.time_zone, data: await store.data(row.id) };
      const result = await runJob({ program: row.job, boot, call: (name, args) => (name === 'tell' ? Promise.reject(new Error('A background program cannot write into a chat.')) : abilities.call({ space: row, name, args, secrets: keys })) });
      return result;
    } finally {
      running.delete(row.id);
    }
  }
  /**
   * Runs a few lines of the model with everything a space can call, for it to look at what there really is before it writes a page (the tool space_try). Nothing is kept. Resolves { ok, error, lines, value }.
   */
  async function tryOut({ userId, code, template, timeZone, secrets, signal = null }) {
    const row = { id: randomUUID(), user_id: userId, uses: [...USES], sites: ['*'], granted: true, own_files: false, template, time_zone: timeZone };
    let value;
    const result = await runJob({
      program: `const $made = await (async () => { ${code}\n})(); await $call('$made', JSON.stringify({ value: $made === undefined ? null : $made }));`,
      boot: { id: row.id, name: 'try', language: template?.language || 'en', timeZone, data: {} },
      signal,
      call: (name, args) => {
        if (name === '$made') { value = args.value; return true; }
        if (KEEPS.has(name)) throw new Error('Nothing is kept in a try: do this in the space.');
        return abilities.call({ space: row, name, args, secrets, signal });
      }
    });
    return { ...result, value };
  }
  async function settle(row, result) {
    const failures = result.ok ? 0 : (row.failures || 0) + 1;
    const latest = await store.whole(row.user_id, row.id);
    // (Deleted, or its times changed, while it ran.)
    if (!latest) return;
    const next = !latest.job || failures >= MAX_JOB_FAILURES ? null : nextJobTime(latest.job_when, latest.time_zone, now());
    await store.mark(row.user_id, row.id, { last_run_at: iso(now()), last_status: result.ok ? 'done' : 'failed', last_error: result.ok ? null : String(result.error).slice(0, 400), failures, next_run_at: iso(next), claimed_until: null });
  }
  async function tick() {
    if (ticking) return 0;
    ticking = true;
    try {
      const due = (await store.claim(CLAIM_LIMIT, LEASE_SECONDS)) || [];
      await Promise.all(due.map(async (row) => {
        const result = await runNow(row).catch((error) => ({ ok: false, error: String(error?.message || 'It could not be run.'), lines: [] }));
        if (!result.ok) log('space_job_failed', { spaceId: row.id, message: String(result.error).slice(0, 160) });
        await settle(row, result);
      }));
      return due.length;
    } catch (error) {
      log('space_claim_failed', { message: String(error?.message || '').slice(0, 160) });
      return 0;
    } finally {
      ticking = false;
    }
  }

  const service = {
    list: async (userId) => (await store.list(userId)).map(publicSpace),
    get: async (userId, id) => publicSpace(await found(userId, id)),
    /** A space with all it needs to be shown: { space, source, data }. */
    async open(userId, id) {
      const [row, data] = await Promise.all([found(userId, id, { whole: true }), store.data(id)]);
      return { space: publicSpace(row), source: row.source, language: row.template?.language || 'en', timeZone: row.time_zone, data };
    },
    async dataOf(userId, id) { const row = await found(userId, id); return { data: await store.data(id), space: publicSpace(row) }; },

    /**
     * A new space. `input`: { name, icon, html, job, times, uses, sites, data }; `made`: { request, secrets } of the reply it is made by (its model, its keys). Resolves the whole row.
     * A background program is not run here: tool.js tries it at once, so that the model hears what is wrong.
     */
    async create(userId, input, { request, secrets, timeZone, conversationId = null }) {
      const zone = isTimeZone(timeZone) ? timeZone : 'UTC';
      const name = oneLine(input.name, 60) || 'Space';
      const parts = partsOf(input, { timeZone: zone });
      if ((await store.list(userId)).length >= MAX_SPACES) throw new SpaceError('too_many', `A person can have ${MAX_SPACES} spaces at most.`);
      const id = randomUUID();
      const template = templateOf(request);
      const row = { id, user_id: userId, conversation_id: conversationId, name, icon: oneEmoji(input.icon), time_zone: zone, template, ...parts };
      await store.insert({ ...row, ...keyColumns(userId, id, row, secrets), next_run_at: row.job ? iso(nextJobTime(row.job_when, zone, now())) : null });
      for (const [key, value] of Object.entries(input.data && typeof input.data === 'object' ? input.data : {}).slice(0, 60)) await store.put(userId, id, oneLine(key, 120), value);
      return found(userId, id, { whole: true });
    },

    /** A change by the model: what is not given stays. `input.edits`: [{ find, replace }] in the page. What it was is kept (`note`: what the change is about). Resolves the whole row. */
    async change(userId, id, input, { request = null, secrets = null, timeZone = '', note = '' } = {}) {
      const before = await found(userId, id, { whole: true });
      const zone = isTimeZone(timeZone) ? timeZone : before.time_zone;
      let given = input;
      if (input.edits) {
        const edited = applyEdits(before.source, input.edits);
        if (edited.problem) throw new SpaceError('bad_space', edited.problem, [edited.problem]);
        given = { ...input, html: edited.source };
      }
      const values = partsOf(given, { timeZone: zone, before });
      if (input.name !== undefined) values.name = oneLine(input.name, 60) || before.name;
      if (input.icon !== undefined) values.icon = oneEmoji(input.icon) || before.icon;
      if (request) values.template = templateOf(request);
      const row = { ...before, ...values, time_zone: zone };
      await store.keepVersion(before, note);
      Object.assign(values, { time_zone: zone, failures: 0, last_error: null }, keyColumns(userId, id, row, secrets, request && request.model.provider !== before.template?.model?.provider ? { ...openKeys(before), providerKey: undefined } : openKeys(before)));
      values.next_run_at = row.job ? iso(nextJobTime(row.job_when, zone, now())) : null;
      await store.update(userId, id, values);
      for (const [key, value] of Object.entries(input.data && typeof input.data === 'object' ? input.data : {}).slice(0, 60)) await store.put(userId, id, oneLine(key, 120), value);
      return found(userId, id, { whole: true });
    },
    /** The page and the program as they were `steps` changes ago (what they are now is kept too, so this can be taken back). */
    async undo(userId, id, steps = 1) {
      const before = await found(userId, id, { whole: true });
      const versions = await store.versions(id);
      const wanted = versions[Math.max(0, Math.round(steps) - 1)];
      if (!wanted) throw new SpaceError('bad_space', versions.length ? `Only ${versions.length} earlier forms are kept.` : 'There is no earlier form of this space.');
      const old = await store.version(id, wanted.id);
      await store.keepVersion(before, 'before going back');
      const row = { ...before, source: old.source, job: old.job, job_when: old.job_when, uses: old.uses, sites: old.sites };
      await store.update(userId, id, { source: old.source, job: old.job, job_when: old.job_when, uses: old.uses, sites: old.sites, failures: 0, last_error: null, ...keyColumns(userId, id, row, null, openKeys(before)), next_run_at: row.job ? iso(nextJobTime(row.job_when, row.time_zone, now())) : null });
      return found(userId, id, { whole: true });
    },
    /** What a person changes themselves: the name, the icon, whether it is pinned. */
    async set(userId, id, { name, icon, pinned }) {
      await found(userId, id);
      const values = {};
      if (name !== undefined) { values.name = oneLine(name, 60); if (!values.name) throw new SpaceError('bad_space', 'A space needs a name.'); }
      if (icon !== undefined) values.icon = oneEmoji(icon);
      if (pinned !== undefined) values.pinned = pinned === true;
      if (Object.keys(values).length) await store.mark(userId, id, values);
      return service.get(userId, id);
    },
    remove: (userId, id) => store.remove(userId, id),

    /** The keys the page has for the background program of a space. Whoever runs without one it needs is not run until it comes. `only`: a key was taken away, so the ones kept before go. */
    async giveKeys(userId, id, secrets, { only = false } = {}) {
      const row = await found(userId, id, { whole: true });
      if (!row.job) return publicSpace(row);
      const columns = keyColumns(userId, id, row, secrets, only ? {} : openKeys(row));
      // (It may have failed only for want of the key.)
      const again = row.needs?.length && !columns.needs.length;
      await store.mark(userId, id, { ...columns, ...(again ? { failures: 0, last_error: null, next_run_at: iso(now()) } : {}) });
      return service.get(userId, id);
    },
    /** The person lets a space that came from somebody else use what is theirs. */
    async grant(userId, id) { await found(userId, id); await store.mark(userId, id, { granted: true }); return service.get(userId, id); },

    /** What a button of the space sends along with its message: the next reply in that chat is told. */
    async tell(userId, id, data) {
      await found(userId, id);
      const told = JSON.stringify(data ?? null);
      if (told.length > 60_000) throw new SpaceError('bad_space', 'That is too much to send along.');
      await store.mark(userId, id, { told: JSON.parse(told), told_at: iso(now()) });
    },
    /** The spaces made in a chat, for the model: [{ row, told }]; what was told is given once. `open`: the one the person has open beside the chat, which comes first; `here`: its own chat is gone, so this is its chat from now on. */
    async forChat(userId, conversationId, { open = '', here = false } = {}) {
      const rows = await store.ofChat(userId, conversationId);
      const shown = open ? rows.find((row) => row.id === open) || await store.toldBy(userId, open) : null;
      if (shown) {
        rows.splice(0, rows.length, shown, ...rows.filter((row) => row.id !== open));
        if (here && shown.conversation_id !== conversationId) await store.mark(userId, open, { conversation_id: conversationId });
      }
      const fresh = rows.filter((row) => row.told_at && now() - Date.parse(row.told_at) < TOLD_MS);
      for (const row of fresh) await store.mark(userId, row.id, { told: null, told_at: null });
      return rows.map((row) => ({ row, told: fresh.includes(row) ? row.told : null }));
    },

    /** Something the page of a space asks for (abilities.js). `secrets` are used for this call only. */
    async call(userId, id, name, args, secrets, signal) {
      return abilities.call({ space: await found(userId, id, { working: true }), name, args, secrets, signal });
    },
    runJobNow: runNow,
    tryOut,
    settleJob: settle,
    whole: (userId, id) => found(userId, id, { whole: true }),
    working: (userId, id) => found(userId, id, { working: true }),
    keysOf: (id) => store.keysOf(id),
    versionsOf: (id) => store.versions(id),
    personal: (row) => PERSONAL_USES.filter((name) => (row.uses || []).includes(name)),

    tick,
    start() { void tick(); timer = setRepeating(() => { void tick(); }, TICK_MS); timer?.unref?.(); },
    stop() { if (timer) clearRepeating(timer); timer = null; }
  };
  return service;
}
