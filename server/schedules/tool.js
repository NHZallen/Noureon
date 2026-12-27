// The tool with which the model keeps scheduled tasks for the person in a chat ("every morning at eight look up the weather for me"): docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §5.
// It has the shape of the loader of skills (src/data/skill-tool.js), as the other tools of the server. What a new task needs to run by itself is taken from the reply that is being made: its model, its
// instructions, its tools and its keys (`capture`), so nothing has to come from the page. The page gives the time zone and how this model searches the web (`options`: tools.schedules of the request).

import { dateIn } from '../../src/shared/schedule/recurrence.js';
import { repeatLabel, whenLabel, weekdayName } from '../../src/shared/schedule/schedule-words.js';
import { sandboxText } from '../../src/app/runtime/sandbox/sandbox-texts.js';
import { ScheduleError } from './service.js';

export const SCHEDULE_TOOL = Object.freeze({
  name: 'scheduled_tasks',
  description: 'Keep tasks that you will do for the user by yourself at a set time, once or again and again, also while the app is closed: a report every morning, a look at the mailbox at set hours, a reminder. The result is written into this chat. Actions: list, create, update, pause, resume, delete, run_now.',
  parameters: Object.freeze({
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['list', 'create', 'update', 'pause', 'resume', 'delete', 'run_now'] },
      id: { type: 'string', maxLength: 40, description: 'The id of the task (from list), for every action but list and create.' },
      title: { type: 'string', maxLength: 80, description: 'A short name in the language of the user.' },
      emoji: { type: 'string', maxLength: 16, description: 'One emoji that fits the task.' },
      prompt: { type: 'string', maxLength: 20000, description: 'What to do each time, complete in itself and in the language of the user: what to look at, what to leave out, how to write the result. Do not put the time of day in it.' },
      repeat: { type: 'string', enum: ['once', 'hourly', 'daily', 'weekdays', 'weekly', 'monthly'], description: 'once: a single time, such as a reminder for tomorrow.' },
      every: { type: 'integer', minimum: 1, maximum: 99, description: 'Every how many hours, days, weeks or months (1 when not said).' },
      weekdays: { type: 'array', items: { type: 'integer', minimum: 0, maximum: 6 }, description: 'For weekly: the days, 0 is Sunday.' },
      month_day: { type: 'integer', minimum: 1, maximum: 31, description: 'For monthly.' },
      date: { type: 'string', maxLength: 10, description: 'YYYY-MM-DD: for once the day, for the others the first day (today when left out).' },
      time: { type: 'string', maxLength: 5, description: 'HH:MM, 24 hours, in the time zone of the user.' },
      in_minutes: { type: 'integer', minimum: 1, maximum: 525600, description: 'For once, in place of date and time: how many minutes from now.' },
      needs_web: { type: 'boolean', description: 'Always say it when you make a task or change what it does: true when it has to look something up on the web each time (weather, news, prices, scores, what is new about a topic), false when not.' },
      new_chat: { type: 'boolean', description: 'true only when the user wants a new chat for each run. Left out, the results go into one chat, this one.' },
      needs_files: { type: 'boolean', description: 'The task makes files (a document, a sheet, a presentation) or calculates over data.' }
    },
    required: ['action']
  })
});

const MAX_CALLS = 12;
const MINUTE = 60_000;

/**
 * `service`: createSchedules(...); `options`: { timeZone, webSearch, advanced } of the request; `capture()`: { clientVersion, model, request, tools, secrets } of the reply being made; `changes`: a list that is
 * told each task that was made or changed ({ id, title, emoji, action }), for the cards under the reply.
 */
export function createScheduleLoader({ service, userId, conversationId, options, language, capture, changes, now = Date.now }) {
  const { timeZone } = options;
  let calls = 0;
  const today = dateIn(now(), timeZone);
  const describe = (task) => {
    const when = task.status === 'active' && task.nextRunAt ? `next: ${whenLabel(Date.parse(task.nextRunAt), { timeZone: task.timeZone, language: 'en', now: now() })}` : task.status;
    const how = [task.model.name || task.model.id, task.model.effort].filter(Boolean).join(', ');
    return `- id ${task.id}: "${task.title}"; ${repeatLabel(task.schedule, 'en')}, ${task.schedule.time} (${task.timeZone}); ${when}; model: ${how}${task.newChat ? '; a new chat for each run' : ''}\n  what it does: ${task.prompt.replace(/\s+/g, ' ').slice(0, 1500)}`;
  };
  const note = (task, action) => {
    const entry = { id: task.id, title: task.title, emoji: task.emoji, action };
    const at = changes.findIndex((change) => change.id === task.id);
    // (A task made and then changed in one reply is one card.)
    if (at >= 0) changes[at] = { ...entry, action: changes[at].action === 'create' && action !== 'delete' ? 'create' : action };
    else changes.push(entry);
  };

  /** The times of a call, on top of the ones a task has. */
  function scheduleOf(args, before = null) {
    if (args.in_minutes !== undefined) {
      // (Rounded up to a whole minute: a schedule has no seconds, and "in one minute" is not to be past already.)
      const at = Math.ceil((now() + Number(args.in_minutes) * MINUTE) / MINUTE) * MINUTE;
      const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));
      return { freq: 'once', date: dateIn(at, timeZone), time: clock };
    }
    if (!before && !args.repeat && !args.date) throw new ScheduleError('bad_task', 'Say how often: repeat.');
    const freq = args.repeat || before?.freq || 'once';
    const same = before?.freq === freq ? before : null;
    return {
      freq,
      every: args.every ?? same?.every,
      days: args.weekdays ?? same?.days,
      monthDay: args.month_day ?? same?.monthDay,
      time: String(args.time ?? before?.time ?? '').padStart(5, '0'),
      date: args.date ?? (same ? same.date : undefined)
    };
  }
  // This model has no search in this chat because there is no key for one (`webSearch` is off). The task is made all the same, and the user is to hear what it cannot do yet: only this answer can tell them.
  const searchNote = (args, reworded = true) => {
    if ((options.webSearch || 'off') !== 'off' || args.needs_web === false || (args.needs_web === undefined && !reworded)) return '';
    return `\n${args.needs_web ? 'This task needs the web, but' : 'If this task needs the web:'} the user has no key for a search service yet, so it cannot look anything up for now. Tell the user this in one plain sentence: a key for Tavily or TinyFish goes in the settings, and from then on the task searches by itself.`;
  };
  const timed = (args) => ['repeat', 'every', 'weekdays', 'month_day', 'date', 'time', 'in_minutes'].some((name) => args[name] !== undefined);

  /**
   * The request the task will run with: this reply's own, searching the web the way this model does. A task that is there keeps its own model, depth and instructions, whatever this chat is on (`keep`, and `held`:
   * with the keys it has when this chat's are of another provider): the person chooses them in the editor of the task.
   */
  function request(args, before = null) {
    const { webSearch = 'off' } = options;
    const advanced = options.advanced === true && Boolean(args.needs_files ?? before?.search.advanced);
    // The provider's own search cannot stand beside a tool: a task that needs it searches first when Python is there (the search is then a briefing for it), and is a search alone when it is not.
    const wantsWeb = args.needs_web ?? (before ? ['grounding', 'briefing'].includes(before.search.webSearch) : false);
    const own = capture();
    // How a task searches goes with its model: with another one than this chat's it stays as it is, unless its new words need the web, or do not any more.
    if (before && before.model.id !== (own.model.info?.id || own.model.id)) {
      const { webSearch: was = 'off', advanced: python = false } = before.search;
      const gemini = before.model.provider === 'gemini';
      const begins = gemini ? (python ? 'briefing' : 'grounding') : own.secrets?.searchKey ? 'packet' : 'off';
      const way = args.needs_web === true && was === 'off' ? begins : args.needs_web === false && gemini ? 'off' : was;
      return { ...own, keep: true, held: true, search: { webSearch: way, advanced: python || (args.needs_files === true && options.advanced === true) } };
    }
    const search = webSearch !== 'grounding' ? { webSearch, advanced }
      : !wantsWeb ? { webSearch: 'off', advanced }
        : options.advanced ? { webSearch: 'briefing', advanced: true } : { webSearch: 'grounding', advanced: false };
    return { ...own, search, ...(before ? { keep: true, held: true } : {}) };
  }

  async function act(args) {
    const action = String(args.action || '');
    if (action === 'list') {
      const tasks = await service.list(userId);
      return tasks.length ? `The scheduled tasks of the user:\n${tasks.slice(0, 40).map(describe).join('\n')}` : 'The user has no scheduled tasks.';
    }
    if (action === 'create') {
      const task = await service.create(userId, { title: args.title, emoji: args.emoji, prompt: args.prompt, schedule: scheduleOf(args), timeZone, conversationId, newChat: args.new_chat === true }, request(args));
      note(task, 'create');
      return `The task was made:\n${describe(task)}\nTell the user briefly what it will do and when it runs first. A card that opens the task stands under your answer by itself: do not write a link.${searchNote(args)}`;
    }
    const id = String(args.id || '').trim().toLowerCase();
    if (!/^[0-9a-f-]{36}$/.test(id)) return 'Give the id of the task (call the action "list" to see the ids).';
    if (action === 'delete') {
      const task = await service.get(userId, id);
      await service.remove(userId, id);
      note(task, 'delete');
      return `The task "${task.title}" was deleted.`;
    }
    if (action === 'pause') {
      const task = await service.pause(userId, id);
      note(task, 'pause');
      return `The task is paused:\n${describe(task)}`;
    }
    if (action === 'resume') {
      const task = await service.resume(userId, id, request(args, await service.get(userId, id)));
      note(task, 'resume');
      return `The task goes on:\n${describe(task)}${searchNote(args, false)}`;
    }
    if (action === 'run_now') {
      const task = await service.runNow(userId, id, request(args, await service.get(userId, id)));
      return `The task "${task.title}" was started; its result is written into its chat when it is done. Do not wait for it.`;
    }
    if (action === 'update') {
      const before = await service.get(userId, id);
      const words = Object.fromEntries(['title', 'emoji', 'prompt'].filter((name) => args[name] !== undefined).map((name) => [name, args[name]]));
      const task = await service.update(userId, id, { ...words, ...(args.new_chat === undefined ? {} : { newChat: args.new_chat === true }), ...(timed(args) ? { schedule: scheduleOf(args, before.schedule), timeZone } : {}) }, request(args, before));
      note(task, 'update');
      return `The task was changed:\n${describe(task)}\nTell the user briefly what is different. A card that opens the task stands under your answer by itself: do not write a link.${searchNote(args, args.prompt !== undefined)}`;
    }
    return 'There is no such action.';
  }

  return {
    list: [],
    get used() { return calls; },
    get instruction() {
      return `# Scheduled tasks\nWhen the user asks for something to be done later or regularly ("every morning at eight …", "remind me tomorrow at seven …", "check my mailbox every two hours"), make a scheduled task with the tool scheduled_tasks; do not say that you cannot. To change, pause or delete one, call the action "list" first to find it. If the time is missing, ask for it; if only a small thing is missing, choose it and say so. Today is ${weekdayName(new Date(`${today}T00:00:00Z`).getUTCDay(), 'en')}, ${today} (${timeZone}).`;
    },
    get tools() { return calls < MAX_CALLS ? [SCHEDULE_TOOL] : []; },
    handles: (name) => name === SCHEDULE_TOOL.name,
    noteFor: () => null,
    stepEvent: () => ({ type: 'memory', key: 'scheduleWriting', label: sandboxText(language, 'scheduleWriting') }),
    async run(call) {
      calls += 1;
      try {
        return await act(call?.args && typeof call.args === 'object' ? call.args : {});
      } catch (error) {
        if (error instanceof ScheduleError) return `It could not be done: ${error.message}${error.code === 'past' ? ' Ask the user for a later time.' : ''}`;
        if (error?.name === 'RunError') return `It could not be started now: ${error.message}`;
        return 'The scheduled tasks cannot be reached now. Tell the user to try again in a moment.';
      }
    }
  };
}
