// The page's side of the scheduled tasks (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md): every question goes to the server, which keeps the tasks. Every function resolves
// { ok: true, … } or { ok: false, reason } and never throws. Reasons: 'needAccount', 'noKey', 'noModelKey', 'locked', 'noSearch', 'past', 'busy', 'gone', 'owned', 'offline', 'failed' (they are the names of the words the person is told).

import { serverRequest } from '../cli/cli-server-bridge.js';

const REASONS = { owned: 'owned', past: 'past', busy: 'busy', not_found: 'gone', no_key: 'noKey', bad_task: 'failed', bad_template: 'failed', too_many: 'failed' };

// How a task looks at the web when it needs a key of a search source for it.
const SEARCHES = ['packet', 'research'];
export const SEARCH_OWNERS = Object.freeze(['tavily', 'tinyfish']);

export function createScheduleClient({ getChat = () => null, request = serverRequest, collect = async (args) => (await import('./schedule-request.js')).collectTaskRequest(args) } = {}) {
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
  /** The request a task runs with, with the keys the person has now. `only`: with the model that was chosen, or not at all. */
  const requestFor = async (args) => {
    try {
      const made = await collect(args);
      return made.ok ? { ok: true, request: made.request, without: made.without || '' } : { ok: false, reason: { 'no-key': args.only ? 'noModelKey' : 'noKey', 'no-model': 'noModelKey', locked: 'locked', 'no-search': 'noSearch' }[made.reason] || 'needAccount', ...(made.reason === 'no-model' ? { unknown: true } : {}) };
    } catch (error) {
      console.warn('The request of the scheduled task could not be put together.', error);
      return { ok: false, reason: 'failed' };
    }
  };
  /** The same for a task that is there: it stays as it was made, with its model and the keys of now (`keep`). `search`: when its words changed, whether it needs the web and Python may have too. */
  const renewal = async (task, { reworded = false } = {}) => {
    const made = await requestFor({ prompt: task.prompt, wanted: task.model?.id, only: true });
    if (!made.ok) return made;
    const { webSearch, advanced } = made.request.tools;
    // (One that was made without the search because there was no key for it has it from the first key on, and one whose search key is gone goes on without.)
    const searched = SEARCHES.includes(task.search?.webSearch);
    const changes = reworded || (searched ? Boolean(made.without) : SEARCHES.includes(webSearch));
    return { ok: true, without: made.without, request: { ...made.request, keep: true, ...(changes ? { search: { webSearch, advanced: reworded ? advanced : task.search?.advanced === true } } : {}) } };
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
    /** The chat its results go into, as the server knows it: { ok: true, id ('' before the first run), exists }. */
    async chatOf(id) {
      const result = await ask('GET', `/v1/schedules/${id}/chat`);
      return result?.ok ? { ok: true, id: result.data?.conversationId || '', exists: result.data?.exists === true } : failure(result);
    },
    /** `active`: the model of the open chat. Resolves with `without: 'search'` too when the task should look at the web and cannot (no key for it). */
    async create(input, { active = '' } = {}) {
      const { model = '', effort = '', ...words } = input;
      const made = await requestFor({ prompt: input.prompt, active, effort, ...(model ? { wanted: model, only: true } : {}) });
      return made.ok ? { ...taskOf(await ask('POST', '/v1/schedules', { ...words, request: made.request })), without: made.without } : made;
    },
    /** `changes`: any of title, emoji, prompt, schedule, timeZone, newChat, model (an id), effort. Resolves with `without: 'search'` too when what it does now needs the web and there is no key for it. */
    async update(task, changes) {
      const reworded = changes.prompt !== undefined && changes.prompt !== task.prompt;
      // (A finished task that is given a new time runs again: it has no keys any more. New words may need the web where the old ones did not. One that is paused gets both when it goes on.)
      const again = task.status === 'done' && Boolean(changes.schedule);
      const { model = '', ...words } = changes;
      if (model && model !== task.model?.id) {
        // (Another model has other tools and is told other things: the request is made anew, in the setting of the chat the task was made in.)
        const { effort = '', ...rest } = words;
        const chosen = await requestFor({ prompt: changes.prompt ?? task.prompt, wanted: model, only: true, effort, chat: getChat(task.conversationId) });
        return chosen.ok ? { ...taskOf(await ask('PUT', `/v1/schedules/${task.id}`, { ...rest, request: chosen.request })), without: chosen.without } : chosen;
      }
      const made = again || (reworded && task.status === 'active') ? await renewal({ ...task, ...words }, { reworded }) : { ok: true };
      if (!made.ok && (again || made.reason === 'noSearch')) return made;
      // (A device without the key of its model, or with locked ones, can still change the words: the task goes on with the model and the keys the server has.)
      const fits = again || made.request?.model?.provider === task.model?.provider;
      return { ...taskOf(await ask('PUT', `/v1/schedules/${task.id}`, { ...words, ...(made.request && fits ? { request: made.request } : {}) })), ...(fits && made.without ? { without: made.without } : {}) };
    },
    async pause(task) { return taskOf(await ask('POST', `/v1/schedules/${task.id}/pause`)); },
    /** Resolves with `without: 'search'` too when it goes on without the search it had (no key for it). */
    async resume(task) {
      const made = await renewal(task);
      return made.ok ? { ...taskOf(await ask('POST', `/v1/schedules/${task.id}/resume`, { request: made.request })), without: made.without } : made;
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
    /**
     * The keys of the person changed: the tasks that are active get the new ones. `has`: the owners of the keys this device has now, `gone`: the ones whose key was taken away here. A task that runs with a key
     * this device never had is left as it is (the computer may have another key than the phone). Resolves { renewed: how many did, paused: how many stopped because no key is left for them, all: whether each of them was looked after (if not, it is asked again later) }.
     */
    async renewKeys({ has = null, gone = [] } = {}) {
      const isOther = (...owners) => Boolean(has) && !owners.some((owner) => has.includes(owner) || gone.includes(owner));
      const listed = await this.list();
      let renewed = 0;
      let paused = 0;
      let all = listed.ok;
      for (const task of listed.ok ? listed.tasks.filter((entry) => entry.status === 'active') : []) {
        if (isOther(task.model?.provider)) continue;
        const made = await renewal(task);
        // (A model this page does not know, of a newer one: it is left alone.)
        if (made.unknown) continue;
        if ((made.reason === 'noSearch' || (made.without && SEARCHES.includes(task.search?.webSearch))) && isOther(...SEARCH_OWNERS)) continue;
        // (No key is left that could write it, or read the address in it: it stops, and the server lets go of the ones it had.)
        const keyless = ['noKey', 'noModelKey', 'noSearch'].includes(made.reason);
        const done = made.ok ? await ask('PUT', `/v1/schedules/${task.id}`, { request: made.request }) : keyless ? await this.pause(task) : null;
        if (done?.ok && keyless) paused += 1;
        else if (done?.ok) renewed += 1;
        else if (!(done?.status >= 402 && done.status < 500)) all = false;
      }
      return { renewed, paused, all };
    }
  };
}
