// The page's side of the scheduled tasks (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md): every question goes to the server, which keeps the tasks. Every function resolves
// { ok: true, … } or { ok: false, reason } and never throws. Reasons: 'needAccount', 'noKey', 'past', 'busy', 'gone', 'owned', 'offline', 'failed' (they are the names of the words the person is told).

import { serverRequest } from '../cli/cli-server-bridge.js';

const REASONS = { owned: 'owned', past: 'past', busy: 'busy', not_found: 'gone', no_key: 'noKey', bad_task: 'failed', bad_template: 'failed', too_many: 'failed' };

export function createScheduleClient({ request = serverRequest, collect = async (args) => (await import('./schedule-request.js')).collectTaskRequest(args) } = {}) {
  // The tasks as they were last seen, so that the page has something to show at once when it is opened again.
  let known = null;
  // While something is shown ahead of the server's answer (`show`, `add`), a list that was asked for before does not take its place.
  let ahead = 0;
  const failure = (result) => {
    if (result?.status === 401) return { ok: false, reason: 'needAccount' };
    if (!result || result.status === 0) return { ok: false, reason: 'offline' };
    return { ok: false, reason: REASONS[result.data?.error?.reason] || 'failed' };
  };
  const ask = async (method, path, body) => {
    try {
      return await request(method, path, { ...(body === undefined ? {} : { body: JSON.stringify(body) }), timeoutMs: 30_000 });
    } catch {
      return null;
    }
  };
  const keep = (task) => { if (known) known = known.some((entry) => entry.id === task.id) ? known.map((entry) => (entry.id === task.id ? task : entry)) : [task, ...known]; };
  const taskOf = (result) => {
    if (!result?.ok || !result.data?.task) return failure(result);
    keep(result.data.task);
    return { ok: true, task: result.data.task };
  };
  /** The request a task runs with, with the keys the person has now. */
  const requestFor = async ({ prompt, wanted, active }) => {
    try {
      const made = await collect({ prompt, wanted, active });
      return made.ok ? { ok: true, request: made.request } : { ok: false, reason: made.reason === 'no-key' ? 'noKey' : 'needAccount' };
    } catch (error) {
      console.warn('The request of the scheduled task could not be put together.', error);
      return { ok: false, reason: 'failed' };
    }
  };
  /** The same for a task that is there: it stays as it was made, with the keys of now (`keep`). `search`: when its words changed, whether it needs the web and Python may have too. */
  const renewal = async (task, { reworded = false } = {}) => {
    const made = await requestFor({ prompt: task.prompt, wanted: task.model?.id });
    if (!made.ok) return made;
    const { webSearch, advanced } = made.request.tools;
    return { ok: true, request: { ...made.request, keep: true, ...(reworded ? { search: { webSearch, advanced } } : {}) } };
  };

  return {
    get known() { return known; },
    /**
     * Shows a change of a task before the server has answered (`change`: the fields that are other; null: the task is gone). Returns what ends that: `settle(true)` when the server agreed, `settle(false)`
     * when it did not (the task is as it was).
     */
    show(id, change) {
      const at = (known || []).findIndex((entry) => entry.id === id);
      const before = known?.[at];
      if (before) known = change ? known.map((entry) => (entry === before ? { ...entry, ...change } : entry)) : known.filter((entry) => entry !== before);
      ahead += 1;
      return (agreed) => {
        ahead -= 1;
        if (agreed || !before) return;
        const others = known.filter((entry) => entry.id !== id);
        others.splice(Math.min(at, others.length), 0, before);
        known = others;
      };
    },
    /** Shows a task that is being made. Returns what takes it away again (the real one, or none, comes in its place). */
    add(task) {
      known = [task, ...(known || [])];
      ahead += 1;
      return () => { ahead -= 1; known = known.filter((entry) => entry.id !== task.id); };
    },
    async list() {
      const result = await ask('GET', '/v1/schedules');
      if (!result?.ok || !Array.isArray(result.data?.tasks)) return failure(result);
      if (!ahead || !known) known = result.data.tasks;
      return { ok: true, tasks: known };
    },
    async get(id) { return taskOf(await ask('GET', `/v1/schedules/${id}`)); },
    /** `active`: the model of the open chat. */
    async create(input, { active = '' } = {}) {
      const made = await requestFor({ prompt: input.prompt, active });
      return made.ok ? taskOf(await ask('POST', '/v1/schedules', { ...input, request: made.request })) : made;
    },
    /** `changes`: any of title, emoji, prompt, schedule, timeZone. */
    async update(task, changes) {
      const reworded = changes.prompt !== undefined && changes.prompt !== task.prompt;
      // (A finished task that is given a new time runs again: it has no keys any more. New words may need the web where the old ones did not.)
      const made = reworded || (task.status === 'done' && changes.schedule) ? await renewal({ ...task, ...changes }, { reworded }) : { ok: true };
      return made.ok ? taskOf(await ask('PUT', `/v1/schedules/${task.id}`, { ...changes, ...(made.request ? { request: made.request } : {}) })) : made;
    },
    async pause(task) { return taskOf(await ask('POST', `/v1/schedules/${task.id}/pause`)); },
    async resume(task) {
      const made = await renewal(task);
      return made.ok ? taskOf(await ask('POST', `/v1/schedules/${task.id}/resume`, { request: made.request })) : made;
    },
    async runNow(task) {
      const made = task.status === 'active' ? { ok: true, request: null } : await renewal(task);
      return made.ok ? taskOf(await ask('POST', `/v1/schedules/${task.id}/run`, made.request ? { request: made.request } : {})) : made;
    },
    async remove(task) {
      const result = await ask('DELETE', `/v1/schedules/${task.id}`);
      if (!result?.ok) return failure(result);
      if (known) known = known.filter((entry) => entry.id !== task.id);
      return { ok: true };
    },
    async share(task) {
      const result = await ask('POST', `/v1/schedules/${task.id}/share`);
      return result?.ok && result.data?.code ? { ok: true, code: result.data.code } : failure(result);
    },
    /** Which task of the person is the shared one of this link, or came from it: its id, or ''. */
    async owned(code) { return (await ask('GET', `/v1/shared-schedules/${code}`))?.data?.taskId || ''; },
    /** The keys of the person changed: the tasks that are active get the new ones. Resolves how many did. */
    async renewKeys() {
      const listed = await this.list();
      let renewed = 0;
      for (const task of listed.ok ? listed.tasks.filter((entry) => entry.status === 'active') : []) {
        const made = await renewal(task);
        if (made.ok && (await ask('PUT', `/v1/schedules/${task.id}`, { request: made.request }))?.ok) renewed += 1;
      }
      return renewed;
    }
  };
}
