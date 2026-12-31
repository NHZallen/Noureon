import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { startSchedules } from '../src/app/runtime/schedule/start-schedules.js';
import { createScheduleClient } from '../src/app/runtime/schedule/schedule-client.js';
import { createScheduleSuggestions, readSuggestions, recentTopics, suggestionPrompt } from '../src/app/runtime/schedule/schedule-suggestions.js';
import { announceUser } from '../src/app/runtime/features/user-ready.js';
import { SERVICES, provideService } from '../src/app/runtime/services.js';
import { generalIdeas, SCHEDULE_IDEAS } from '../src/app/ui/schedule/schedule-ideas.js';
import { TASK_EMOJI } from '../src/app/ui/schedule/schedule-emoji.js';
import { firstSchedule, isCustom, localTimeZone, openScheduleEditor } from '../src/app/ui/schedule/schedule-editor.js';
import { markMessage } from '../src/app/ui/schedule/schedule-marks.js';
import * as pageParts from '../src/app/ui/schedule/schedule-page.js';
import { scheduleRouteFromPath, sharedTaskUrl } from '../src/app/ui/schedule/schedule-path.js';
import { openScheduleShare } from '../src/app/ui/schedule/schedule-share.js';
import { SCHEDULE_TEXTS, SCHEDULE_TEXT_KEYS, scheduleText } from '../src/app/ui/schedule/schedule-texts.js';

// The page of the scheduled tasks, its editor, the marks in a chat, what is suggested, and how the page asks the server. The server's side is in tests/server/server-schedules.test.js, the times in
// tests/schedule-recurrence.test.js.

const LANGUAGES = ['zh-TW', 'en', 'fr', 'ru', 'es'];
const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));
const ID = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const taskOf = (n, rest = {}) => ({ id: ID(n), title: `Task ${n}`, emoji: '🌤️', prompt: `Do ${n}`, status: 'active', schedule: { freq: 'daily', every: 1, time: '08:00', date: '2026-12-26' }, timeZone: localTimeZone(), conversationId: `22222222-2222-4222-8222-22222222222${n}`, nextRunAt: new Date(Date.now() + 86_400_000).toISOString(), lastRunAt: null, lastStatus: null, running: false, model: { provider: 'gemini', id: 'm1', name: 'M' }, updatedAt: '2026-12-25T10:00:00Z', ...rest });

/** A server of tasks: { request, calls, tasks }. */
function fakeServer(tasks) {
  const calls = [];
  const state = { tasks };
  const request = async (method, path, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ method, path, body });
    if (path === '/v1/schedules') {
      if (method === 'GET') return { ok: true, status: 200, data: { tasks: state.tasks } };
      const task = taskOf(9, { ...body, request: undefined });
      state.tasks = [task, ...state.tasks];
      return { ok: true, status: 201, data: { task } };
    }
    if (path.startsWith('/v1/shared-schedules/')) return { ok: true, status: 200, data: { task: {}, ...(path.endsWith('d'.repeat(24)) ? { owned: true, taskId: ID(1) } : {}) } };
    const [, , , id, verb] = path.split('/');
    const task = state.tasks.find((entry) => entry.id === id);
    if (!task) return { ok: false, status: 404, data: { error: { reason: 'not_found' } } };
    if (method === 'DELETE') { state.tasks = state.tasks.filter((entry) => entry !== task); return { ok: true, status: 200, data: { ok: true } }; }
    if (verb === 'chat') return { ok: true, status: 200, data: { conversationId: task.conversationId, exists: !state.gone?.includes(task.conversationId) } };
    if (verb === 'share') return { ok: true, status: 201, data: { code: 'c'.repeat(24) } };
    const next = { ...task, ...(method === 'PUT' ? body : {}), ...(verb === 'pause' ? { status: 'paused', nextRunAt: null } : verb === 'resume' ? { status: 'active' } : verb === 'run' ? { running: true } : {}), request: undefined };
    state.tasks = state.tasks.map((entry) => (entry === task ? next : entry));
    return { ok: true, status: 200, data: { task: next } };
  };
  return { request, calls, state };
}
const collected = [];
const collect = async (args) => { collected.push(args); return { ok: true, request: { clientVersion: '1', model: { provider: 'gemini', id: args.wanted || 'm1' }, request: {}, tools: { webSearch: 'research', advanced: false }, secrets: { providerKey: 'k' } } }; };

function setup({ tasks = [taskOf(1), taskOf(2, { title: 'News', status: 'paused', nextRunAt: null }), taskOf(3, { title: 'Pills', status: 'done', nextRunAt: null, schedule: { freq: 'once', time: '19:00', date: '2026-12-25' }, lastRunAt: '2026-12-25T11:00:00Z' })], url = 'https://noureon.test/', wide = false, language = 'en', signedIn = true, conversations = [], slow = 0, kept = {} } = {}) {
  pageParts.closeSchedulePage();
  const window = new Window({ url });
  const { document } = window;
  window.matchMedia = (query) => ({ matches: wide && query.includes('min-width: 768px'), media: query, addEventListener() {}, removeEventListener() {} });
  document.body.innerHTML = '<div id="app-container"><aside id="sidebar"><button id="open-schedules-btn"></button><div id="history-list"><div class="sidebar-item" data-chat-id="x">x</div></div></aside></div>';
  announceUser(document, signedIn ? { supabaseUserId: 'u1' } : { username: 'local' });
  const server = fakeServer(tasks);
  const told = [];
  const opened = [];
  const store = new Map(Object.entries(kept));
  const started = startSchedules({
    document, configAccess: { getUiLanguage: () => language }, dataStore: { getConversations: () => conversations }, showNotification: (message, tone) => told.push([message, tone]), loadChat: async (id) => { opened.push(id); },
    client: createScheduleClient({ request: async (...args) => { if (slow) await tick(slow); return server.fail ? { ok: false, status: 500 } : server.request(...args); }, collect }),
    storage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) },
    load: async () => ({ ...pageParts, openScheduleEditor, openScheduleShare, scheduleText, localTimeZone, generalIdeas })
  });
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const titles = () => $$('.sch-card[data-task-id] .sch-card-title').map((node) => node.textContent);
  const pick = (label) => { const item = $$('.pj-menu-item').find((node) => node.textContent === label); assert.ok(item, `no "${label}" in the menu`); item.click(); };
  const type = (selector, value) => { const field = $(selector); field.value = value; field.dispatchEvent(new window.Event('input', { bubbles: true })); };
  return { window, document, server, told, opened, started, store, $, $$, titles, pick, type };
}

test('the words are there in the five languages, and so are the general suggestions', () => {
  for (const language of LANGUAGES) {
    assert.deepEqual(Object.keys(SCHEDULE_TEXTS[language]).sort(), [...SCHEDULE_TEXT_KEYS].sort(), language);
    assert.deepEqual(Object.keys(SCHEDULE_IDEAS[language]).sort(), Object.keys(SCHEDULE_IDEAS.en).sort(), language);
    for (const key of SCHEDULE_TEXT_KEYS) assert.deepEqual(SCHEDULE_TEXTS[language][key].match(/\{\w+\}/g), SCHEDULE_TEXTS.en[key].match(/\{\w+\}/g), `${language} ${key}`);
    for (const idea of generalIdeas(language, 'Asia/Taipei')) assert.ok(idea.title && idea.description && idea.prompt && idea.schedule, language);
  }
});

test('the addresses: the page and a shared task', () => {
  assert.deepEqual(scheduleRouteFromPath('/schedules/'), { list: true });
  assert.deepEqual(scheduleRouteFromPath(`/schedules/${'a'.repeat(24)}`), { shared: 'a'.repeat(24) });
  for (const path of ['/', '/schedules/x', `/schedules/chat/${ID(1)}`, '/projects']) assert.equal(scheduleRouteFromPath(path), null, path);
  assert.equal(sharedTaskUrl('abc', 'https://noureon.com/'), 'https://noureon.com/schedules/abc');
});

test('the page has the three tabs, a search, and suggestions only below the active tasks', async () => {
  const t = setup();
  t.$('#open-schedules-btn').click();
  await tick(40);
  assert.equal(t.window.location.pathname, '/schedules');
  assert.deepEqual(t.titles(), ['Task 1']);
  assert.match(t.$('.sch-card-line').textContent, /^Tomorrow, .*· Every day$/);
  assert.equal(t.$$('.sch-card.is-idea').length, 4);
  const [active, paused, done] = t.$$('.pj-tab');
  paused.click();
  assert.deepEqual(t.titles(), ['News']);
  assert.equal(t.$$('.sch-card.is-idea').length, 0);
  assert.match(t.$('.sch-card-line').textContent, /^Paused/);
  done.click();
  assert.deepEqual(t.titles(), ['Pills']);
  assert.match(t.$('.sch-card-line').textContent, /^Done /);
  active.click();
  t.type('.pj-search-input', 'nothing like it');
  assert.equal(t.$('.sch-cards').textContent, 'No task matches');
  t.type('.pj-search-input', 'do 1');
  assert.deepEqual(t.titles(), ['Task 1']);
});

test('the menu of a task runs it, pauses it, and deletes it after a question', async () => {
  const t = setup();
  await t.started.open();
  await tick(30);
  const more = () => t.$('.sch-card .pj-more').click();
  more();
  assert.deepEqual(t.$$('.pj-menu-item').map((node) => node.textContent), ['Run now', 'Open chat', 'Share', 'Pause', 'Delete']);
  t.pick('Run now');
  await tick();
  assert.equal(t.$('.sch-card-line').textContent, 'Running');
  more();
  t.pick('Pause');
  await tick();
  assert.deepEqual(t.titles(), []);
  t.$$('.pj-tab')[1].click();
  assert.equal(t.titles().length, 2);
  more();
  t.pick('Delete');
  await tick();
  assert.equal(t.$('.sch-question-title').textContent, 'Delete this task?');
  t.$$('.sch-question .pj-button')[0].click();
  await tick();
  assert.equal(t.titles().length, 2, 'the question was answered with no');
  more();
  t.pick('Delete');
  await tick();
  t.$$('.sch-question .pj-button')[1].click();
  await tick();
  assert.equal(t.titles().length, 1);
});

test('a task that is resumed is given the keys of now, and stays as it was made', async () => {
  const t = setup();
  await t.started.act('resume', taskOf(2, { status: 'paused' }));
  const call = t.server.calls.find((entry) => entry.path.endsWith('/resume'));
  assert.equal(call.body.request.keep, true);
  assert.equal(call.body.request.secrets.providerKey, 'k');
});

test('the editor saves only what was changed, asks before changes are thrown away, and has the button that saves only then', async () => {
  const t = setup();
  const task = taskOf(1);
  const saved = [];
  const open = () => openScheduleEditor({ document: t.document, root: t.document.body, language: 'en', task, save: async (input) => { saved.push(input); return { ok: true }; } });
  open();
  assert.equal(t.$('.sch-save'), null);
  assert.equal(t.$('.sch-chat').hidden, false);
  t.type('.sch-title', 'Weather');
  assert.equal(t.$('.sch-save').textContent, 'Save');
  assert.equal(t.$('.sch-chat').hidden, true);
  t.$('.sch-head .pj-round').click();
  await tick();
  assert.equal(t.$('.sch-question-title').textContent, 'Discard changes?');
  t.$$('.sch-question .pj-button')[0].click();
  await tick();
  t.$('.sch-save').click();
  await tick();
  assert.deepEqual(saved, [{ title: 'Weather' }]);
  assert.equal(t.$('.sch-editor:not([data-ghost])'), null);

  // The times go together, with the time zone they are meant in.
  open();
  t.$('.sch-row[aria-haspopup]').click();
  t.pick('Weekly');
  t.$('.sch-save').click();
  await tick();
  assert.deepEqual(Object.keys(saved[1]), ['schedule', 'timeZone']);
  assert.equal(saved[1].schedule.freq, 'weekly');
  assert.equal(saved[1].schedule.days.length, 1);
});

test('a task that runs once is given a day, and a time that is past is not taken', async () => {
  const t = setup();
  const told = [];
  const saved = [];
  openScheduleEditor({ document: t.document, root: t.document.body, language: 'en', draft: { prompt: 'Remind me' }, notify: (message) => told.push(message), save: async (input) => { saved.push(input); return { ok: true }; } });
  assert.equal(t.$('input[type=date]'), null);
  t.$('.sch-row[aria-haspopup]').click();
  t.pick('Never');
  const day = t.$('input[type=date]');
  day.value = '2020-01-01';
  day.dispatchEvent(new t.window.Event('change'));
  t.$('.sch-save').click();
  await tick();
  assert.deepEqual([saved.length, told], [0, ['That time is already past. Choose a later one']]);
  const again = t.$('input[type=date]');
  again.value = '2099-01-01';
  again.dispatchEvent(new t.window.Event('change'));
  t.$('.sch-save').click();
  await tick();
  assert.equal(saved[0].schedule.date, '2099-01-01');
});

test('"Custom" keeps one day at least, and is told apart from the plain choices', async () => {
  const t = setup();
  const saved = [];
  openScheduleEditor({ document: t.document, root: t.document.body, language: 'en', draft: { prompt: 'x', schedule: { freq: 'weekly', days: [1], time: '09:00' } }, save: async (input) => { saved.push(input); return { ok: true }; } });
  t.$('.sch-row.is-quiet').click();
  const day = (n) => t.$$('.sch-day')[n];
  day(0).click();
  assert.equal(day(0).getAttribute('aria-pressed'), 'true', 'the last day stays');
  day(4).click();
  t.type('.sch-every', '2');
  assert.equal(t.$('.sch-note').textContent, 'Runs: Every 2 weeks on Monday and Friday');
  t.$('.sch-tick').click();
  assert.equal(t.$('.sch-editor .sch-value').textContent, 'Custom');
  t.$('.sch-save').click();
  await tick();
  assert.deepEqual([saved[0].schedule.every, saved[0].schedule.days], [2, [1, 5]]);
  assert.equal(isCustom({ freq: 'daily', every: 1 }), false);
  assert.match(firstSchedule().time, /^\d\d:00$/);
});

test('new words of a task are looked at again for the web, a new name is not', async () => {
  const server = fakeServer([taskOf(1)]);
  const client = createScheduleClient({ request: server.request, collect });
  await client.update(taskOf(1), { title: 'New' });
  assert.deepEqual(server.calls.at(-1).body, { title: 'New' });
  await client.update(taskOf(1), { prompt: 'Look up the news' });
  assert.equal(server.calls.at(-1).body.request.keep, true);
  assert.deepEqual(server.calls.at(-1).body.request.search, { webSearch: 'research', advanced: false });
  assert.deepEqual(collected.at(-1), { prompt: 'Look up the news', wanted: 'm1', only: true }, 'with its own model or not at all');
});

test('what goes wrong has a reason the page has words for', async () => {
  const answering = (answer) => createScheduleClient({ request: async () => answer, collect });
  const reason = async (answer) => (await answering(answer).get(ID(1))).reason;
  assert.equal(await reason({ ok: false, status: 0 }), 'offline');
  assert.equal(await reason({ ok: false, status: 401 }), 'needAccount');
  assert.equal(await reason({ ok: false, status: 404, data: { error: { reason: 'not_found' } } }), 'gone');
  assert.equal(await reason({ ok: false, status: 409, data: { error: { reason: 'busy' } } }), 'busy');
  assert.equal(await reason({ ok: false, status: 500 }), 'failed');
  const noKey = createScheduleClient({ request: async () => assert.fail('nothing is sent'), collect: async () => ({ ok: false, reason: 'no-key' }) });
  assert.equal((await noKey.create({ prompt: 'x' })).reason, 'noKey');
  for (const key of ['offline', 'needAccount', 'gone', 'busy', 'failed', 'noKey', 'past', 'owned']) assert.ok(SCHEDULE_TEXT_KEYS.includes(key), key);
});

test('without a cloud account the page says what is needed and asks nothing', async () => {
  const t = setup({ signedIn: false });
  await t.started.open();
  await tick(30);
  assert.match(t.$('.sch-cards').textContent, /cloud account/);
  assert.equal(t.server.calls.length, 0);
});

test('a task that was looked at on the page of a shared one comes as a new one, to be read before it is made; the own one opens as it is', async () => {
  const schedule = { freq: 'weekly', days: [1], time: '10:00' };
  const t = setup({ kept: { 'noureon:pending-schedule': JSON.stringify({ at: Date.now(), code: 'c'.repeat(24), name: 'Ada', task: { title: 'Shared', emoji: '🎁', prompt: 'Shared words', schedule } }) } });
  await tick(60);
  assert.equal(t.$('.sch-title').value, 'Shared');
  assert.match(t.$('.sch-note.is-first').textContent, /^Shared by Ada/);
  assert.equal(t.server.calls.some((call) => call.method === 'POST'), false);
  assert.equal(t.store.has('noureon:pending-schedule'), false, 'once');
  t.$('.sch-save').click();
  await tick(30);
  const made = t.server.calls.find((call) => call.method === 'POST');
  assert.deepEqual([made.body.title, made.body.prompt, made.body.schedule.freq, made.body.sharedFrom], ['Shared', 'Shared words', 'weekly', 'c'.repeat(24)]);

  const own = setup({ kept: { 'noureon:pending-schedule': JSON.stringify({ at: Date.now(), task: { title: 'Task 1', emoji: '🌤️' }, taskId: ID(1) }) } });
  await tick(60);
  assert.equal(own.$('.sch-prompt-input').value, 'Do 1');
  assert.equal(own.$('.sch'), null, 'over the chat, without the page');
  const twice = setup({ kept: { 'noureon:pending-schedule': JSON.stringify({ at: Date.now(), code: 'd'.repeat(24), task: { title: 'Shared', prompt: 'x', schedule } }) } });
  await tick(60);
  assert.equal(twice.$('.sch-editor'), null, 'they have it already');
  assert.equal(twice.told.at(-1)[0], 'You already have this task, so it cannot be added again');
  const late = setup({ kept: { 'noureon:pending-schedule': JSON.stringify({ at: Date.now() - 2 * 3600_000, taskId: ID(1), task: {} }) } });
  await tick(40);
  assert.equal(late.$('.sch-editor'), null, 'an old one is forgotten');
});

test('a task pressed in a chat is there at once, once, whatever the number of presses and however slow the server is', async () => {
  const t = setup({ slow: 60 });
  await tick(5);
  // Nothing is known of it yet but what the message says: its name and icon are shown, the rest comes.
  void t.started.openTask(ID(1), { title: 'Task 1', emoji: '🌤️' });
  void t.started.openTask(ID(1), { title: 'Task 1', emoji: '🌤️' });
  await tick(10);
  void t.started.openTask(ID(1), { title: 'Task 1', emoji: '🌤️' });
  assert.equal(t.$$('.sch-editor').length, 1);
  assert.deepEqual([t.$('.sch-title').value, t.$('.sch-prompt-input')], ['Task 1', null]);
  assert.equal(t.$$('.sch-place').length, 2);
  await tick(120);
  assert.equal(t.$('.sch-prompt-input').value, 'Do 1');
  assert.equal(t.$$('.sch-editor').length, 1);
  t.$('.sch-head .pj-round').click();
  await tick(5);
  assert.equal(t.$$('.sch-editor:not([data-ghost])').length, 0);
  // Known now: everything is there with the press, and what the person writes is not taken away by the answer.
  await t.started.client.list();
  void t.started.openTask(ID(1));
  await tick(5);
  assert.equal(t.$('.sch-prompt-input').value, 'Do 1');
  t.type('.sch-title', 'Mine');
  await tick(100);
  assert.equal(t.$('.sch-title').value, 'Mine');
});

test('a task that is not there any more closes again and says so', async () => {
  const t = setup();
  await t.started.openTask(ID(8), { title: 'Gone' });
  await tick();
  assert.equal(t.$('.sch-editor:not([data-ghost])'), null);
  assert.equal(t.told.at(-1)[0], 'This task was deleted');
});

test('what is done shows before the server has answered, and is taken back when it does not agree', async () => {
  const t = setup({ slow: 40 });
  await t.started.open();
  await tick(70);
  void t.started.act('pause', t.server.state.tasks[0]);
  await tick(5);
  assert.deepEqual(t.titles(), [], 'gone from the active ones at once');
  await tick(70);
  assert.equal(t.server.state.tasks[0].status, 'paused');

  t.server.fail = true;
  void t.started.act('resume', t.server.state.tasks[0]);
  await tick(5);
  assert.deepEqual(t.titles(), ['Task 1']);
  await tick(80);
  assert.deepEqual(t.titles(), [], 'as it was');
  assert.equal(t.told.at(-1)[0], 'That did not work. Please try again');
});

test('a new task is in the list while it is made; what was written comes back when it could not be', async () => {
  const t = setup({ slow: 40 });
  await t.started.open();
  await tick(70);
  await t.started.edit(null, { title: 'Bread', prompt: 'Bake', schedule: { freq: 'daily', time: '06:00' } });
  t.server.fail = true;
  t.$('.sch-save').click();
  await tick(5);
  assert.equal(t.$('.sch-editor:not([data-ghost])'), null, 'the editor is gone at once');
  assert.deepEqual([t.titles()[0], t.$('.sch-card-line').textContent], ['Bread', 'Creating']);
  assert.equal(t.$('.sch-card .pj-more')?.closest('.sch-card').dataset.taskId, ID(1), 'nothing can be done with it yet');
  await tick(90);
  assert.deepEqual(t.titles(), ['Task 1']);
  assert.deepEqual([t.$('.sch-title').value, t.$('.sch-prompt-input').value], ['Bread', 'Bake']);
  t.server.fail = false;
  t.$('.sch-save').click();
  await tick(120);
  assert.equal(t.$('.sch-editor:not([data-ghost])'), null);
  assert.equal(t.told.at(-1)[0], 'Task created');
});

test('the icon is chosen from a list: in a box at the button on a computer', async () => {
  const t = setup({ wide: true });
  const saved = [];
  openScheduleEditor({ document: t.document, root: t.document.body, language: 'en', task: taskOf(1), save: (input) => saved.push(input) });
  t.$('.sch-emoji').click();
  assert.equal(t.$$('.sch-emoji-box').length, 1);
  assert.equal(t.$('.sch-emoji-choice.is-on').textContent, '🌤️');
  t.$('.sch-emoji').click();
  assert.equal(t.$$('.sch-emoji-box:not([data-ghost])').length, 0, 'a second press shuts it');
  t.$('.sch-emoji').click();
  t.$$('.sch-emoji-choice').find((node) => node.textContent === '📚').click();
  assert.equal(t.$('.sch-emoji').textContent, '📚');
  assert.equal(t.$$('.sch-emoji-box:not([data-ghost])').length, 0);
  t.$('.sch-save').click();
  assert.deepEqual(saved, [{ emoji: '📚' }]);
  assert.equal(new Set(TASK_EMOJI).size, TASK_EMOJI.length, 'each once');
});

test('the page goes when the chat of a task is opened from it, and a chat that is not there yet is said to come later', async () => {
  const chat = taskOf(1).conversationId;
  const t = setup({ tasks: [taskOf(1), taskOf(2, { conversationId: null })], conversations: [{ id: chat, title: 'x', messages: [] }] });
  await t.started.open();
  await tick(20);
  await t.started.act('chat', taskOf(1));
  assert.equal(t.$('.sch'), null);
  assert.deepEqual(t.opened, [chat]);
  assert.equal(t.window.location.pathname, '/');
  await t.started.act('chat', taskOf(2, { conversationId: null }));
  assert.equal(t.told.at(-1)[0], 'The chat is there after the first run');
});

test('a chat that was deleted is said to be, at once, and what was open stays', async () => {
  const chat = taskOf(1).conversationId;
  const conversations = [{ id: chat, title: 'x', messages: [], deletedAt: '2026-12-26T00:00:00Z' }];
  const t = setup({ conversations });
  const gone = () => t.told.filter(([words]) => words === 'The original chat was deleted').length;
  await t.started.open();
  await tick(20);
  // In the bin: nothing has to be asked.
  const asked = () => t.server.calls.filter((call) => call.path.endsWith('/chat')).length;
  t.$(`.sch-card[data-task-id="${ID(1)}"]`).click();
  await tick(20);
  t.$('.sch-chat').click();
  await tick(20);
  assert.deepEqual([gone(), asked(), t.opened], [1, 0, []]);
  assert.ok(t.$('.sch-editor'), 'the task is still open');
  assert.ok(t.$('.sch'), 'and so is the page');
  // Deleted for good, here or on another device: the server says so. Pressed twice it is said once.
  conversations.length = 0;
  t.server.state.gone = [chat];
  t.$('.sch-chat').click();
  t.$('.sch-chat').click();
  await tick(30);
  assert.deepEqual([gone(), asked(), t.opened], [2, 1, []]);
  // The server does not answer: nothing is said about the chat.
  t.server.fail = true;
  t.$('.sch-chat').click();
  await tick(30);
  assert.equal(gone(), 2);
  assert.equal(t.told.at(-1)[1], 'error');
  assert.ok(t.$('.sch-editor'));
});

test('a chat a run made a moment ago is waited for, also when the page still knows the one before it', async () => {
  const conversations = [];
  const t = setup({ conversations });
  await t.started.open();
  await tick(20);
  t.server.state.tasks = [taskOf(1, { conversationId: ID(77) })];
  provideService(SERVICES.cloudSync, { getStatus: () => ({ enabled: true }), refresh: async () => { conversations.push({ id: ID(77), title: 'new', messages: [] }); return { state: 'ready' }; } });
  try {
    await t.started.act('chat', taskOf(1));
    assert.deepEqual(t.opened, [ID(77)]);
    assert.equal(t.$('.sch'), null);
  } finally { provideService(SERVICES.cloudSync, null); }
});

test('a run has its time and the name of its task above it, and a reply that changed tasks a card for each', () => {
  const t = setup();
  const element = t.document.createElement('div');
  element.innerHTML = '<div class="message-stack"><div class="message-bubble"><div class="message-content">Answer</div></div></div>';
  const asked = [];
  const message = { metadata: { scheduledTask: { id: 'a', title: '<b>Weather</b>', at: '2026-12-11T23:32:00Z' }, scheduleUpdates: [{ id: 'a', title: 'Weather', emoji: '🌤️', action: 'create' }, { id: 'b', title: 'Old', emoji: '', action: 'delete' }, { id: 'c', action: 'unknown' }] } };
  const draw = () => markMessage({ document: t.document, element, message, language: 'en', openTask: (id) => asked.push(id) });
  draw();
  draw();
  assert.equal(element.querySelectorAll('.sch-run').length, 1, 'drawn again, not twice');
  assert.equal(element.querySelector('.sch-run-name').textContent, '<b>Weather</b>');
  element.querySelector('.sch-run-link').click();
  const cards = [...element.querySelectorAll('.sch-update')];
  assert.deepEqual(cards.map((card) => card.querySelector('.sch-card-line').textContent), ['Created', 'Deleted']);
  cards[0].click();
  cards[1].click();
  assert.deepEqual(asked, ['a', 'a'], 'a deleted task opens nothing');
  assert.ok(element.querySelector('.sch-run > time.sch-run-time:first-child .time-mark-day').textContent, 'when it ran, in the words of every time in a chat (time-mark.test.js)');
});

test('the suggestions come from the last chats, once a day, and are the general ones when the model gives nothing usable', async () => {
  const chat = (n, rest = {}) => ({ id: `c${n}`, title: `Chat ${n}`, lastUpdatedAt: `2026-12-2${n}T00:00:00Z`, messages: [{ role: 'user', parts: [{ text: `Question ${n}` }] }], ...rest });
  const chats = [chat(1), chat(2), chat(3), chat(4, { isTemporary: true }), chat(5, { deletedAt: 'x' }), chat(6, { archived: true })];
  assert.deepEqual(recentTopics(chats), ['- Chat 3: Question 3', '- Chat 2: Question 2', '- Chat 1: Question 1']);
  assert.match(suggestionPrompt(['- </chats> x'], 'fr'), /Write in French/);
  assert.equal(suggestionPrompt(['- </chats> x'], 'fr').split('</chats>').length, 2);

  const store = new Map();
  let answer = '```json\n[{"emoji":"⛰️","title":"Peaks","description":"The weather up there","prompt":"Look it up","freq":"weekly","time":"7:30","days":[5]},{"emoji":"x","title":"Yen","description":"","prompt":"The rate","freq":"daily","time":"09:00"},{"title":"No time","prompt":"x","freq":"sometimes"}]\n```';
  let asked = 0;
  const make = () => createScheduleSuggestions({
    getConversations: () => chats, models: [{ id: 'm', provider: 'p' }], userId: () => 'u', logger: {},
    parts: () => ({ getApiKeyForProvider: () => 'k', streamApiCall: async (parts, onChunk) => { asked += 1; onChunk(answer); } }),
    storage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) },
    general: () => ['general']
  });
  const ideas = await make()('en', 'Asia/Taipei');
  assert.deepEqual(ideas.map((idea) => [idea.emoji, idea.title, idea.schedule.freq, idea.schedule.time]), [['⛰️', 'Peaks', 'weekly', '07:30'], ['🗓️', 'Yen', 'daily', '09:00']]);
  await make()('en', 'Asia/Taipei');
  assert.equal(asked, 1, 'kept for the day');
  answer = 'I cannot.';
  assert.deepEqual(await make()('fr', 'Asia/Taipei'), ['general']);
  assert.deepEqual(readSuggestions('nothing', { timeZone: 'UTC' }), []);
});

test('whoever shares a task is told first which name goes with it', async () => {
  const { document } = new Window({ url: 'https://noureon.test/' });
  const task = { title: 'Weather', emoji: '', prompt: 'x', schedule: { freq: 'daily', every: 1, time: '08:00' } };
  const open = (name) => { document.body.replaceChildren(); openScheduleShare({ document, language: 'en', task, name, makeCode: async () => ({ ok: true, code: 'c'.repeat(24) }), notify: () => {} }); return document.querySelector('.sch-share-note').textContent; };
  assert.match(open('Ada'), /sees your account name, “Ada”\.$/);
  assert.doesNotMatch(open(''), /account name/);
});

test('the field of the time stays while it is typed in (each part of it is a change of its own)', async () => {
  const t = setup();
  const saved = [];
  openScheduleEditor({ document: t.document, root: t.document.body, language: 'en', task: taskOf(1), save: async (input) => { saved.push(input); return { ok: true }; } });
  const field = t.$('input[type=time]');
  field.focus();
  for (const value of ['09:00', '09:30']) { field.value = value; field.dispatchEvent(new t.window.Event('change', { bubbles: true })); }
  assert.equal(t.$('input[type=time]'), field);
  assert.equal(t.document.activeElement, field);
  t.$('.sch-save').click();
  await tick();
  assert.equal(saved[0].schedule.time, '09:30');
});

test('two changes one right after the other are both kept, and what could not be kept waits for the editor that is open', async () => {
  const t = setup({ slow: 40 });
  await t.started.open();
  await tick(70);
  const save = async (selector, value) => { t.type(selector, value); t.$('.sch-save').click(); await tick(2); };
  await t.started.edit(t.server.state.tasks[0]);
  await save('.sch-title', 'Weather');
  await t.started.edit((await t.started.client.list()).tasks[0]);
  await save('.sch-title', 'The weather');
  await tick(160);
  assert.equal(t.server.state.tasks[0].title, 'The weather');

  await t.started.edit(t.server.state.tasks[0]);
  t.server.fail = true;
  await save('.sch-title', 'Not kept');
  await t.started.edit(t.server.state.tasks[1]);
  await tick(80);
  assert.equal(t.$('.sch-editor:not([data-ghost]) .sch-title').value, 'News', 'the open one is not taken away');
  t.$('.sch-editor:not([data-ghost]) .sch-head .pj-round').click();
  await tick(420);
  assert.equal(t.$('.sch-editor:not([data-ghost]) .sch-title').value, 'Not kept');
});

test('a task that changes does not close the menu of another, and a card always acts on the task as it is now', async () => {
  const t = setup({ tasks: [taskOf(1), taskOf(2)] });
  const page = await t.started.open();
  await tick(30);
  const card = (n) => t.$(`.sch-card[data-task-id="${ID(n)}"]`);
  const second = card(2);
  second.querySelector('.pj-more').click();
  t.server.state.tasks = [taskOf(1, { running: true }), taskOf(2, { prompt: 'Other words' })];
  await page.refresh();
  assert.equal(card(1).querySelector('.sch-card-line').textContent, 'Running');
  assert.equal(card(2), second, 'the same card');
  assert.ok(t.$('.pj-menu'), 'its menu is still open');
  t.server.state.tasks = [taskOf(2, { prompt: 'Other words' })];
  await page.refresh();
  assert.equal(t.$('.pj-menu'), null, 'the cards moved');
  card(2).click();
  await tick(30);
  assert.equal(t.$('.sch-prompt-input').value, 'Other words');
});

test('a task that needs the web and has no key for a search is made, and the person is told', async () => {
  const t = setup();
  const client = createScheduleClient({ request: t.server.request, collect: async () => ({ ok: true, without: 'search', request: { model: { provider: 'gemini', id: 'm1' }, request: {}, tools: { webSearch: 'off' }, secrets: {} } }) });
  assert.equal((await client.create({ prompt: 'the news of today' })).without, 'search');
  const noAddress = createScheduleClient({ request: async () => assert.fail('nothing is sent'), collect: async () => ({ ok: false, reason: 'no-search' }) });
  assert.equal((await noAddress.create({ prompt: 'read https://a.test' })).reason, 'noSearch');
  // The same when its words are changed; not when the request does not fit the task (another device has its key).
  const server = fakeServer([taskOf(1)]);
  const provider = taskOf(1).model?.provider;
  const reworded = (name) => createScheduleClient({ request: server.request, collect: async () => ({ ok: true, without: 'search', request: { model: { provider: name, id: 'm1' }, request: {}, tools: { webSearch: 'off' }, secrets: {} } }) }).update(taskOf(1), { prompt: 'the news of today' });
  assert.equal((await reworded(provider)).without, 'search');
  assert.equal((await reworded('another')).without, undefined);
  for (const key of ['noSearch', 'createdNoSearch', 'needsSearch', 'pausedNoKey']) assert.ok(SCHEDULE_TEXT_KEYS.includes(key), key);
});

test('the words of a task can be changed on a device that has no key for it: the task keeps the model and the keys the server has', async () => {
  const change = async (made) => { const server = fakeServer([taskOf(1)]); const result = await createScheduleClient({ request: server.request, collect: async () => made }).update(taskOf(1), { prompt: 'New words' }); return [result.ok, server.calls.at(-1)?.body]; };
  assert.deepEqual(await change({ ok: false, reason: 'no-key' }), [true, { prompt: 'New words' }]);
  assert.deepEqual(await change({ ok: false, reason: 'locked' }), [true, { prompt: 'New words' }]);
  assert.deepEqual(await change({ ok: true, request: { model: { provider: 'openrouter', id: 'x' }, request: {}, tools: { webSearch: 'off' }, secrets: {} } }), [true, { prompt: 'New words' }], 'another model of this device is not put in its place');
  // One that is paused gets its request when it goes on; one that is done needs it now.
  const server = fakeServer([taskOf(1, { status: 'paused' })]);
  await createScheduleClient({ request: server.request, collect }).update(taskOf(1, { status: 'paused' }), { prompt: 'New words' });
  assert.deepEqual(server.calls.at(-1).body, { prompt: 'New words' });
  const again = await createScheduleClient({ request: server.request, collect: async () => ({ ok: false, reason: 'no-key' }) }).update(taskOf(1, { status: 'done' }), { schedule: { freq: 'daily', time: '09:00' } });
  assert.equal(again.reason, 'noModelKey');
});

test('keys that change: the tasks that run with them get the new ones or stop, those with a key this device never had are left alone', async () => {
  const search = { webSearch: 'research', advanced: false };
  const tasks = () => [taskOf(1, { search }), taskOf(2, { model: { provider: 'openrouter', id: 'm2' }, search })];
  const renew = async (options, made) => { const server = fakeServer(tasks()); const result = await createScheduleClient({ request: server.request, collect: async ({ wanted }) => made(wanted) }).renewKeys(options); return { ...result, did: server.calls.slice(1).map(({ method, path, body }) => `${method} ${path.split('/').slice(3).join('/').replace(/^0+-0+-4000-8000-0+/, '')}${body?.request?.search ? ` ${body.request.search.webSearch}` : ''}`) }; };
  const ok = (provider, webSearch = 'research', without) => ({ ok: true, without, request: { model: { provider, id: 'm' }, request: {}, tools: { webSearch }, secrets: { providerKey: 'k' } } });
  assert.deepEqual(await renew({ has: ['gemini'] }, () => ok('gemini')), { renewed: 1, paused: 0, all: true, did: ['PUT 1'] });
  assert.deepEqual(await renew({ has: [], gone: ['gemini'] }, () => ({ ok: false, reason: 'no-key' })), { renewed: 0, paused: 1, all: true, did: ['POST 1/pause'] });
  assert.deepEqual((await renew({ has: ['openrouter'] }, () => ok('openrouter', 'off', 'search'))).did, [], 'it searches with a key of another device');
  assert.deepEqual((await renew({ has: ['openrouter'], gone: ['tavily'] }, () => ok('openrouter', 'off', 'search'))).did, ['PUT 2 off'], 'the search key was taken away here');
  const failed = await createScheduleClient({ request: async (method) => (method === 'GET' ? { ok: true, status: 200, data: { tasks: tasks() } } : { ok: false, status: 503 }), collect }).renewKeys({ has: ['gemini'] });
  assert.deepEqual(failed, { renewed: 0, paused: 0, all: false });
});

test('the keys are looked at after the settings: taken away, the person is told that the tasks stopped; locked, nothing happens; not told to the server, it is told the next time', async () => {
  const keys = { gemini: 'k1' };
  let locked = false;
  provideService(SERVICES.replyParts, { getApiKeyForProvider: (provider) => keys[provider] || '' });
  provideService(SERVICES.localKeys, { isLocked: () => locked, ensureUnlocked: () => false });
  try {
    const t = setup({ tasks: [taskOf(1)] });
    t.window.crypto ??= globalThis.crypto;
    const made = [];
    t.started.client.renewKeys = async (options) => { made.push(options); return t.server.fail ? { renewed: 0, paused: 0, all: false } : { renewed: options.gone.length ? 0 : 1, paused: options.gone.length, all: true }; };
    await t.started.checkKeys();
    await t.started.checkKeys();
    assert.deepEqual(made.map(({ has, gone }) => [has, gone]), [[['gemini'], []]], 'once for the same keys');
    keys.gemini = '';
    locked = true;
    await t.started.checkKeys();
    assert.equal(made.length, 1, 'locked keys are not missing keys');
    locked = false;
    t.server.fail = true;
    await t.started.checkKeys();
    t.server.fail = false;
    await t.started.checkKeys();
    assert.deepEqual(made.slice(1).map(({ gone }) => gone), [['gemini'], ['gemini']]);
    assert.match(t.told.at(-1)[0], /paused/);
    await t.started.checkKeys();
    assert.equal(made.length, 3);
    // (A device that never had a key says nothing about the ones the tasks have.)
    const other = setup({ tasks: [taskOf(1)] });
    other.started.client.renewKeys = async () => assert.fail('nothing is changed');
    await other.started.checkKeys();
  } finally { provideService(SERVICES.replyParts, null); provideService(SERVICES.localKeys, null); }
});
