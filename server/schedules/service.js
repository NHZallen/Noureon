// The scheduled tasks (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md): keeping them, starting each when its time comes, and what happens when a run is over. A run is an ordinary reply
// (server/runs.js) made from the template of the task; what differs is that nobody is there. The clock looks every few seconds for tasks that are due; the database gives each to one process only.

import { randomBytes, randomUUID } from 'node:crypto';
import { noop } from '../../src/app/runtime/utils/noop.js';
import { isTimeZone, nextRun, normalizeSchedule } from '../../src/shared/schedule/recurrence.js';
import { datedTitle } from '../../src/shared/schedule/schedule-words.js';
import { ERROR_CODES } from '../protocol.js';
import { MAX_TASKS, createScheduleStore } from './store.js';
import { makeTemplate, runSpecOf } from './template.js';

const TICK_MS = 15_000;
const LEASE_SECONDS = 120;
// What is not the fault of the task (the database or the network was away for a moment) is tried again for this long after its time.
const TRY_AGAIN_MS = 30 * 60_000;
const CLAIM_LIMIT = 20;
// A run that could not start because the person has too many going is tried again after this.
const RETRY_SECONDS = 60;
// A task that failed this many times in a row stops asking for the model: it is paused (the page says why).
export const MAX_FAILURES = 5;

export class ScheduleError extends Error {
  /** `code`: 'not_found', 'bad_task' (a title, a text or a time that cannot be), 'bad_template' (no reply could be made from it), 'past' (its only time is over), 'too_many', 'no_key', 'busy', 'owned' (the shared task is theirs already). */
  constructor(code, message) {
    super(message);
    this.name = 'ScheduleError';
    this.code = code;
  }
}

const oneLine = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** The first emoji of a text ('' when there is none): one picture, however many code points it is made of. */
export function oneEmoji(value) {
  const [first] = new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(String(value ?? '').trim());
  return first && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(first.segment) && first.segment.length <= 16 ? first.segment : '';
}

const sameTimes = (left, right) => ['freq', 'every', 'time', 'date', 'monthDay', 'days'].every((name) => JSON.stringify(left?.[name]) === JSON.stringify(right?.[name]));

/** A task as the page is given it: never the template, never the keys. */
export function publicTask(row, { running = false } = {}) {
  return {
    id: row.id,
    title: row.title,
    emoji: row.emoji || '',
    prompt: row.prompt,
    status: row.status,
    schedule: row.schedule,
    timeZone: row.time_zone,
    conversationId: (running && row.run_conversation_id) || row.conversation_id || null,
    newChat: row.new_chat === true,
    nextRunAt: row.next_run_at || null,
    lastRunAt: row.last_run_at || null,
    lastStatus: row.last_status || null,
    lastError: row.last_error || null,
    running,
    model: { provider: row.model?.provider || '', id: row.model?.info?.id || row.model?.id || '', name: row.model?.info?.name || '', effort: row.effort || '' },
    search: { webSearch: row.web || 'off', advanced: row.advanced === 'true' },
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function createSchedules({ db, vault, log = noop, now = Date.now, setRepeating = setInterval, clearRepeating = clearInterval, store = createScheduleStore({ db, vault }) }) {
  let runs = null;
  let timer = null;
  let ticking = false;
  // The tasks this process is running: the list says so, and none runs twice at once.
  const running = new Set();

  const iso = (instant) => (instant === null ? null : new Date(instant).toISOString());
  const found = async (userId, id, { whole = false } = {}) => {
    const row = await (whole ? store.whole : store.get)(userId, id);
    if (!row) throw new ScheduleError('not_found', 'There is no such task.');
    return row;
  };
  const shown = async (userId, id) => publicTask(await found(userId, id), { running: running.has(id) });

  /** The words of a task, checked. `partial`: only what is given (a change). */
  function wordsOf(input, { partial = false } = {}) {
    const values = {};
    if (!partial || input.prompt !== undefined) {
      const prompt = String(input.prompt ?? '').trim();
      if (!prompt || prompt.length > 20_000) throw new ScheduleError('bad_task', 'What to do is 1 to 20000 characters.');
      values.prompt = prompt;
    }
    if (!partial || input.title !== undefined) {
      const title = oneLine(input.title, 200) || oneLine(values.prompt, 40);
      if (!title) throw new ScheduleError('bad_task', 'A task needs a name.');
      values.title = title;
    }
    if (!partial || input.emoji !== undefined) values.emoji = oneEmoji(input.emoji);
    if (input.newChat !== undefined) values.new_chat = input.newChat === true;
    return values;
  }
  function timesOf(schedule, timeZone) {
    if (!isTimeZone(timeZone)) throw new ScheduleError('bad_task', 'That is not a time zone.');
    const normal = normalizeSchedule(schedule, { timeZone, now: now() });
    if (!normal) throw new ScheduleError('bad_task', 'That is not a time that can be kept.');
    return normal;
  }
  /** The next time of a schedule from now on; a task that has none (its only time is past) is refused. */
  function comingRun(schedule, timeZone) {
    const next = nextRun(schedule, timeZone, now());
    if (next === null) throw new ScheduleError('past', 'That time is already past.');
    return next;
  }
  // The key of a search goes with its source: a person who changed the source in the settings has the key of the new one.
  const sourceOf = (tools) => (tools?.searchProvider ? { searchProvider: tools.searchProvider, ...(tools.searchDepth ? { searchDepth: tools.searchDepth } : {}) } : {});
  const searchKeys = (/** @type {any} */ { searchKey, searchKeyAlt } = {}) => ({ ...(searchKey ? { searchKey } : {}), ...(searchKeyAlt ? { searchKeyAlt } : {}) });
  const heldKeys = (row) => { try { return row.key_envelope ? store.open(row) : null; } catch { return null; } };
  /**
   * The template and the keys of a request. With `given.keep` (a task gets its keys again, is changed in a chat) the task stays what it was made as, its model and a chat's
   * tools and instructions with it, and only the keys are the new ones. The keys fit when they are of the provider of its model; else (`given.held`: it was changed in a chat with another model) it goes on with
   * the ones it has. When neither can be it is made from the request, as a new one is: so is one the person gives another model.
   */
  function made(given, row = null) {
    const search = given?.search || null;
    const before = given?.keep === true ? row?.template : null;
    const same = before?.model?.provider === given?.model?.provider;
    const held = before && !same && given.held === true ? heldKeys(row) : null;
    const kept = before && (same || held) ? makeTemplate(
      { ...before, tools: { ...before.tools, ...(held?.searchKey ? {} : sourceOf(given.tools)) } },
      same ? given.secrets : { ...searchKeys(given.secrets), ...held }, search
    ) : null;
    const result = kept || (given && makeTemplate(given, given.secrets, search));
    if (!result) throw new ScheduleError('bad_template', 'A reply could not be made from this request.');
    return result;
  }
  const templateColumns = (userId, id, given, row = null) => {
    const { template: next, secrets } = made(given, row);
    return { template: next, ...store.seal(userId, id, secrets) };
  };

  /** Starts a run of a task now. `row` is the whole row. Resolves the id of the run; throws a RunError (too many runs, the server restarting) or a ScheduleError. */
  async function begin(row, { manual = false, secrets = null } = {}) {
    if (running.has(row.id)) throw new ScheduleError('busy', 'It is running already.');
    // (Said before anything is waited for: "run now" pressed twice is one run.)
    running.add(row.id);
    try {
      return await starting(row, { manual, secrets });
    } catch (error) {
      running.delete(row.id);
      throw error;
    }
  }
  /** A chat opened for a run. It is kept with the task at once: when the run cannot start now, the next try finds it and does not make another. It becomes the chat of the task when the run is over (`settle`). */
  async function runChat(row, dated) {
    if (row.run_conversation_id && await store.hasChat(row.user_id, row.run_conversation_id)) return row.run_conversation_id;
    const id = randomUUID();
    // (Many with one name could not be told apart.)
    const title = dated ? datedTitle(row.title, now(), { timeZone: row.time_zone, language: row.template?.request?.language, hours: row.schedule?.freq === 'hourly' }) : row.title;
    await store.openChat({ userId: row.user_id, id, title, model: row.template?.model });
    await store.update(row.user_id, row.id, { run_conversation_id: id });
    row.run_conversation_id = id;
    return id;
  }
  async function starting(row, { manual, secrets }) {
    let keys = secrets;
    if (!keys) {
      if (!row.key_envelope) throw new ScheduleError('no_key', 'The keys of the task are not kept.');
      try {
        keys = store.open(row);
      } catch {
        throw new ScheduleError('no_key', 'The keys of the task cannot be opened.');
      }
    }
    // The chat it was made in, or a new one when that is gone (in the bin, deleted for good, or never there), or each time when the person wants it so.
    const chat = row.conversation_id ? await store.chat(row.user_id, row.conversation_id) : null;
    const apart = row.new_chat === true;
    const conversationId = apart || !chat?.exists ? await runChat(row, apart) : row.conversation_id;
    // (In a chat of its own it is told what the last run said, so that it can say what is new. The chat it was only made in is not its business.)
    const messages = chat?.exists && (!apart || row.last_run_at) ? chat.messages || [] : [];
    const made = runSpecOf({ task: row, secrets: keys, conversationId, messages, now: now(), manual, apart });
    if (!made.ok) {
      log('schedule_bad_template', { taskId: row.id, errors: JSON.stringify(made.errors || []).slice(0, 300) });
      throw new ScheduleError('bad_template', 'A reply could not be made from this request.');
    }
    const runId = await runs.start({ userId: row.user_id, spec: made.spec });
    return { runId, conversationId };
  }

  /** The time after this one, or the end of a task that has none left (its keys are let go). */
  const afterRun = (row) => {
    const next = row.schedule.freq === 'once' ? null : nextRun(row.schedule, row.time_zone, now());
    return next === null ? { status: 'done', next_run_at: null, key_envelope: null, key_version: null } : { next_run_at: iso(next) };
  };

  /** The same, unless the person changed the times or stopped it while it was being started: then theirs stand. */
  const nextOf = async (row) => {
    const latest = await store.get(row.user_id, row.id);
    return latest?.status === 'active' && Date.parse(latest.next_run_at) === Date.parse(row.next_run_at) ? afterRun(row) : {};
  };

  async function fire(row) {
    try {
      const { runId } = await begin(row);
      await store.update(row.user_id, row.id, { ...await nextOf(row), run_id: runId, claimed_until: null });
      log('schedule_started', { taskId: row.id, runId, late: Math.max(0, Math.round((now() - Date.parse(row.next_run_at)) / 1000)) });
    } catch (error) {
      const code = error?.code || ERROR_CODES.internal;
      const passing = !(error instanceof ScheduleError) && now() - Date.parse(row.next_run_at) < TRY_AGAIN_MS;
      if (passing || code === ERROR_CODES.tooManyRuns || code === ERROR_CODES.runsUnavailable || code === 'busy') {
        // Not now: in a minute again (the time it was due stays).
        if (code !== 'busy' && code !== ERROR_CODES.tooManyRuns) log('schedule_put_off', { taskId: row.id, code, message: String(error?.message || '').slice(0, 160) });
        await store.update(row.user_id, row.id, { claimed_until: new Date(now() + RETRY_SECONDS * 1000).toISOString() });
        return;
      }
      log('schedule_not_started', { taskId: row.id, code, message: String(error?.message || '').slice(0, 160) });
      await store.update(row.user_id, row.id, { ...await nextOf(row), claimed_until: null });
      await settle({ userId: row.user_id, taskId: row.id, status: 'failed', code });
    }
  }

  /**
   * What is written down when a run is over. `due`: the time it was started for. A task that still stands at that time never got its next one (the server went, or the database did, right after the run was
   * started): it gets it now, or it would run once more for the same time.
   */
  async function settle({ userId, taskId, status, code = '', due = null }) {
    const row = await store.get(userId, taskId);
    if (!row) return;
    const failures = status === 'failed' ? (row.failures || 0) + 1 : 0;
    const givenUp = status === 'failed' && row.status === 'active' && failures >= MAX_FAILURES;
    // The chat that was opened for it is the one of the task from now on, when something was written into it.
    const opened = row.run_conversation_id;
    const stays = Boolean(opened) && await store.closeChat(userId, opened).catch(() => true);
    const stood = Boolean(due) && row.status === 'active' && Date.parse(row.next_run_at) === Date.parse(due);
    await store.update(userId, taskId, {
      ...(stood ? { ...afterRun(row), claimed_until: null } : {}),
      ...(opened ? { run_conversation_id: null, ...(stays ? { conversation_id: opened } : {}) } : {}),
      last_run_at: new Date(now()).toISOString(), last_status: status, last_error: status === 'failed' ? String(code || 'unknown').slice(0, 200) : null, failures,
      ...(givenUp ? { status: 'paused', next_run_at: null, key_envelope: null, key_version: null } : {})
    });
  }

  async function tick() {
    if (ticking || !runs || runs.draining) return 0;
    ticking = true;
    try {
      const due = await store.claim(CLAIM_LIMIT, LEASE_SECONDS);
      for (const row of Array.isArray(due) ? due : []) await fire(row).catch((error) => log('schedule_failed', { taskId: row.id, message: String(error?.message || '').slice(0, 160) }));
      return Array.isArray(due) ? due.length : 0;
    } catch (error) {
      log('schedule_claim_failed', { message: String(error?.message || '').slice(0, 160) });
      return 0;
    } finally {
      ticking = false;
    }
  }

  const sharedRow = async (code) => (/^[A-Za-z0-9_-]{16,40}$/.test(String(code || '')) ? store.shared(code) : null);
  const owned = () => new ScheduleError('owned', 'This task is theirs already.');
  async function ownedOf(userId, row) {
    if (row.user_id === userId) return { owned: true, mine: true, taskId: row.task_id };
    const taskId = await store.owned(userId, row.origin_id);
    return taskId ? { owned: true, taskId } : {};
  }

  return {
    /** The run manager (made after this, since it is given this). */
    attach(manager) { runs = manager; },
    list: async (userId) => (await store.list(userId)).map((row) => publicTask(row, { running: running.has(row.id) })),
    get: shown,
    /** The chat its results go into: { conversationId (null before the first run), exists: false when the person deleted it (the next run makes another) }. */
    async chatOf(userId, id) {
      const { conversationId } = await shown(userId, id);
      return { conversationId, exists: Boolean(conversationId) && await store.hasChat(userId, conversationId) };
    },

    /** A new task. `given`: { clientVersion, model, request, tools, secrets, search } (template.js); `input.sharedFrom`: the code of the link it was added from. Resolves the task as the page is given it. */
    async create(userId, input, given) {
      const words = wordsOf(input);
      const schedule = timesOf(input.schedule, input.timeZone);
      const next = comingRun(schedule, input.timeZone);
      if ((await store.list(userId)).length >= MAX_TASKS) throw new ScheduleError('too_many', `At most ${MAX_TASKS} tasks.`);
      // (A link that was ended while it was being read: the task is made all the same, as any other.)
      const originId = (input.sharedFrom && await sharedRow(input.sharedFrom))?.origin_id || null;
      if (originId && await store.owned(userId, originId)) throw owned();
      const id = randomUUID();
      try {
        await store.insert({ id, user_id: userId, ...words, conversation_id: input.conversationId || null, schedule, time_zone: input.timeZone, next_run_at: iso(next), ...(originId ? { origin_id: originId } : {}), ...templateColumns(userId, id, given) });
      } catch (error) {
        // (Pressed twice, or on two devices at once: the database takes the first.)
        if (originId && error?.code === '23505') throw owned();
        throw error;
      }
      return shown(userId, id);
    },

    /** A change of the words, the times, the depth of thinking (`input.effort`) or the model (`given`, when the page or the reply gives a new request). A finished task whose time is set to come again is active again. */
    async update(userId, id, input, given = null) {
      const deeper = input.effort !== undefined && /^[\w-]{0,40}$/.test(String(input.effort));
      const row = await found(userId, id, { whole: Boolean(given) || deeper });
      const values = wordsOf(input, { partial: true });
      if (deeper) {
        const { reasoningEffort: _before, ...request } = row.template.request;
        values.template = row.template = { ...row.template, request: { ...request, ...(input.effort ? { reasoningEffort: String(input.effort) } : {}) } };
      }
      const timed = input.schedule !== undefined || input.timeZone !== undefined;
      if (timed) {
        const timeZone = input.timeZone || row.time_zone;
        values.schedule = timesOf(input.schedule || row.schedule, timeZone);
        values.time_zone = timeZone;
        if (row.status !== 'paused') {
          values.next_run_at = iso(comingRun(values.schedule, timeZone));
          values.claimed_until = null;
          if (row.status === 'done') {
            if (!given) throw new ScheduleError('no_key', 'A finished task needs its request again.');
            values.status = 'active';
            values.failures = 0;
          }
        }
      }
      // (The keys are kept only for a task that will run; one that is paused still gets the model or the depth of thinking the person chose.)
      if (given && (values.status || row.status) === 'active') Object.assign(values, templateColumns(userId, id, given, row));
      else if (given && given.keep !== true) values.template = made(given, row).template;
      if (Object.keys(values).length) await store.update(userId, id, values);
      return shown(userId, id);
    },

    /** Stops it from running until it is resumed; its keys are let go. */
    async pause(userId, id) {
      const row = await found(userId, id);
      if (row.status === 'active') await store.update(userId, id, { status: 'paused', next_run_at: null, claimed_until: null, key_envelope: null, key_version: null });
      return shown(userId, id);
    },
    async resume(userId, id, given) {
      const row = await found(userId, id, { whole: true });
      if (row.status !== 'active') await store.update(userId, id, { status: 'active', failures: 0, next_run_at: iso(comingRun(row.schedule, row.time_zone)), ...templateColumns(userId, id, given, row) });
      return shown(userId, id);
    },
    async remove(userId, id) {
      await store.remove(userId, id);
    },
    /** Runs it now, whatever its times say. A task that is not active has no keys kept: they come with the request, for this run only. */
    async runNow(userId, id, given = null) {
      const row = await found(userId, id, { whole: true });
      let secrets = null;
      if (given) ({ template: row.template, secrets } = made(given, row));
      const { runId } = await begin(row, { manual: true, secrets });
      await store.update(userId, id, { run_id: runId });
      return shown(userId, id);
    },

    /** A copy of the task as it is now that others can open: resolves its code. */
    async share(userId, id) {
      const [row, name, last] = await Promise.all([found(userId, id), store.nameOf(userId), store.lastShare(userId, id)]);
      // (The same words and times have one link, however often it is asked for: ending the sharing on its page ends it.)
      if (last && last.title === row.title && last.emoji === (row.emoji || '') && last.prompt === row.prompt && last.owner_name === name && sameTimes(last.schedule, row.schedule)) return { code: last.code };
      const code = randomBytes(18).toString('base64url');
      await store.share({ code, user_id: userId, task_id: id, origin_id: row.origin_id || id, owner_name: name, title: row.title, emoji: row.emoji || '', prompt: row.prompt, schedule: row.schedule });
      return { code };
    },
    /** A shared copy, for anyone who has its link, with the account name of the one who shared it (`name`). `userId`: who asks, when they are signed in: whoever has the task already (`owned`, with its id) cannot add it; `mine`: they are the one who shared it. */
    async shared(code, userId = null) {
      const row = await sharedRow(code);
      if (!row) throw new ScheduleError('not_found', 'There is no such task.');
      return { task: { title: row.title, emoji: row.emoji || '', prompt: row.prompt, schedule: row.schedule }, name: row.owner_name || '', ...(userId ? await ownedOf(userId, row) : {}) };
    },
    /** The link stops working; only for the one who shared it. */
    async unshare(userId, code) { await store.unshare(userId, code); },

    /** The run manager says that a run of a task is being made here (also one taken up again after a restart). */
    runBegan(taskId) { running.add(taskId); },
    /** The run manager says that a run of a task is over (`status`: 'done', 'quiet' or 'failed'). Never throws. */
    async runEnded({ userId, taskId, status, code = '', due = null }) {
      running.delete(taskId);
      try {
        await settle({ userId, taskId, status, code, due });
      } catch (error) {
        log('schedule_settle_failed', { taskId, message: String(error?.message || '').slice(0, 160) });
      }
    },

    tick,
    start() {
      void tick();
      timer = setRepeating(() => { void tick(); }, TICK_MS);
      timer?.unref?.();
    },
    stop() {
      if (timer) clearRepeating(timer);
      timer = null;
    }
  };
}
