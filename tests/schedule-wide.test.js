import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';

import { createScheduleClient } from '../src/app/runtime/schedule/schedule-client.js';
import { startSchedules } from '../src/app/runtime/schedule/start-schedules.js';
import { effortFor, firstChoice, levelsOf, modelGroups } from '../src/app/runtime/schedule/task-choice.js';
import { namePrompt, readName } from '../src/app/runtime/schedule/task-name.js';
import { modelForTask } from '../src/app/runtime/schedule/schedule-request.js';
import { announceUser } from '../src/app/runtime/features/user-ready.js';
import { MODELS } from '../src/app/runtime/shell/model-registry.js';
import { openNestedMenu, readTime } from '../src/app/ui/schedule/schedule-choices.js';
import { localTimeZone, openScheduleEditor } from '../src/app/ui/schedule/schedule-editor.js';
import { orderTasks } from '../src/app/ui/schedule/schedule-order.js';
import * as pageParts from '../src/app/ui/schedule/schedule-page.js';
import { scheduleText } from '../src/app/ui/schedule/schedule-texts.js';
import { datedTitle, timeLabel } from '../src/shared/schedule/schedule-words.js';

// The scheduled tasks on a computer, the model of a task, its depth of thinking and a chat for each run (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §13).

const LANGUAGES = ['zh-TW', 'en', 'fr', 'ru', 'es'];
const ID = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
const taskOf = (n, extra = {}) => ({ id: ID(n), title: `Task ${n}`, emoji: '🌤️', prompt: 'Look up the weather', status: 'active', schedule: { freq: 'daily', every: 1, time: '08:00', date: '2026-12-26' }, timeZone: localTimeZone(), conversationId: null, newChat: false, nextRunAt: `2026-12-2${n}T00:00:00.000Z`, updatedAt: `2026-12-1${n}T00:00:00.000Z`, running: false, model: { provider: 'openrouter', id: 'a', name: 'Model A', effort: 'low' }, search: { webSearch: 'off', advanced: false }, ...extra });
const levels = { a: ['low', 'high'], b: ['medium', 'high'], c: [] };
const choices = {
  first: { model: 'a', effort: 'low' },
  groups: () => [{ label: 'One', models: [{ id: 'a', name: 'Model A', provider: 'OpenRouter', find: ['Model A', 'x/a', 'Acme OpenRouter'] }, { id: 'b', name: 'Model B', provider: 'OpenRouter', find: ['Model B', 'x/b', 'Acme OpenRouter'] }] }, { label: 'Two', models: [{ id: 'c', name: 'Model C', provider: 'NVIDIA', find: ['Model C', 'y/c', 'Other NVIDIA'] }] }],
  providerOf: (id) => (id === 'c' ? 'NVIDIA' : 'OpenRouter'),
  search: { label: 'Search models', none: 'No models found' },
  nameOf: (id) => `Model ${id.toUpperCase()}`,
  levels: (id) => levels[id].map((value) => ({ value, label: value.toUpperCase() })),
  effortFor: (id, effort) => (levels[id].includes(effort) ? effort : levels[id][0] || '')
};

function screen({ wide = true } = {}) {
  const window = new Window({ url: 'https://noureon.example/', width: wide ? 1280 : 390, height: 800 });
  const { document } = window;
  window.matchMedia = (query) => ({ matches: wide && query.includes('min-width: 768px'), media: query, addEventListener() {}, removeEventListener() {} });
  document.body.innerHTML = '<div id="app-container"><aside id="sidebar"><button id="open-schedules-btn"></button></aside></div>';
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const row = (label) => { const found = $$('.sch-row').find((node) => node.querySelector('.sch-row-label').textContent === label); assert.ok(found, `no row "${label}"`); return found; };
  const press = (node, key) => node.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const type = (node, value) => { node.value = value; node.dispatchEvent(new window.Event('input', { bubbles: true })); };
  /** Chooses in the list that is open. */
  const choose = (label) => { const option = $$('.sch-option').findLast((node) => node.querySelector('.sch-option-label').textContent === label); assert.ok(option, `no "${label}" in the list`); option.click(); };
  return { window, document, $, $$, row, press, type, choose };
}
function editor(options = {}) {
  const s = screen(options);
  const saved = [];
  const opened = openScheduleEditor({ document: s.document, root: s.document.body, language: 'en', choices, save: (input) => saved.push(input), ...options });
  return { ...s, saved, opened };
}

test('a time is read however it is written, also as each language writes it', () => {
  const times = { '8:37': '08:37', '0837': '08:37', 837: '08:37', 8: '08:00', '下午3:30': '15:30', '上午 12:05': '00:05', '中午12:00': '12:00', '3 pm': '15:00', '3:05 p. m.': '15:05', '12 am': '00:00', '18h30': '18:30', '7點': '07:00', '２１：１５': '21:15' };
  for (const [written, time] of Object.entries(times)) assert.equal(readTime(written), time, written);
  for (const wrong of ['', 'noon', '25:00', '9:75', '99']) assert.equal(readTime(wrong), '', wrong);
  for (const language of LANGUAGES) for (const time of ['00:00', '08:05', '12:00', '12:45', '13:30', '23:59']) assert.equal(readTime(timeLabel(time, language)), time, `${language} ${time}`);
});

test('the list of a computer: which tasks and in which order', () => {
  const tasks = [taskOf(1, { status: 'done', nextRunAt: null, title: 'b' }), taskOf(2, { title: 'C' }), taskOf(3, { status: 'paused', nextRunAt: null, title: 'a10' }), taskOf(4, { nextRunAt: '2026-12-21T00:00:00.000Z', title: 'a9' })];
  const ids = (options) => orderTasks(tasks, options).map((task) => Number(task.id.at(-1)));
  assert.deepEqual(ids(), [2, 4, 3, 1], 'the active ones first, else as they came');
  assert.deepEqual(ids({ sort: 'next' }), [4, 2, 1, 3], 'those without a next time at the end');
  assert.deepEqual(ids({ sort: 'updated' }), [4, 3, 2, 1]);
  assert.deepEqual(ids({ sort: 'name' }), [4, 3, 1, 2]);
  assert.deepEqual(ids({ status: 'active', sort: 'next' }), [4, 2]);
  assert.deepEqual(ids({ status: 'paused' }), [3]);
});

test('the dialog of a new task: what to do, when, and the rest folded away; it is made with all of it', () => {
  const t = editor();
  assert.equal(t.$('.sch-title').value, '', 'a name may be written, and an icon chosen');
  assert.equal(t.document.activeElement, t.$('.sch-prompt-input'));
  assert.equal(t.$('.sch-foot .sch-save').disabled, true);
  assert.equal(t.$('.sch-advanced').hidden, true);
  t.$('.sch-fold').click();
  assert.equal(t.$('.sch-advanced').hidden, false);
  assert.deepEqual(t.$$('.sch-advanced .sch-row-label').map((node) => node.textContent), ['Open a new chat for each run', 'Model', 'Thinking']);
  t.row('Open a new chat for each run').click();
  assert.equal(t.row('Open a new chat for each run').getAttribute('aria-checked'), 'true');
  // Another model: the depth goes to one it has, and is gone with a model that has none.
  t.row('Model').querySelector('button').click();
  assert.deepEqual(t.$$('.sch-options-label').map((node) => node.textContent), ['One', 'Two']);
  assert.equal(t.$('.sch-option.is-on').textContent, 'Model AOpenRouter', 'with who gives it');
  t.choose('Model C');
  assert.deepEqual(t.$$('.sch-advanced .sch-row-label').map((node) => node.textContent), ['Open a new chat for each run', 'Model']);
  t.row('Model').querySelector('button').click();
  t.choose('Model B');
  assert.match(t.row('Thinking').textContent, /MEDIUM/);
  t.row('Thinking').querySelector('button').click();
  t.choose('HIGH');
  t.type(t.$('.sch-prompt-input'), 'The news of the day');
  t.type(t.$('.sch-title'), 'My news');
  t.$('.sch-emoji').click();
  t.$$('.sch-emoji-choice').find((node) => node.textContent === '📚').click();
  t.$('.sch-foot .sch-save').click();
  const [{ schedule, timeZone, ...input }] = t.saved;
  assert.deepEqual(input, { title: 'My news', emoji: '📚', prompt: 'The news of the day', newChat: true, model: 'b', effort: 'high' });
  assert.equal(schedule.freq, 'daily');
  assert.equal(timeZone, localTimeZone());
});

test('the models are looked through as in the picker of a chat: the name, the provider, one letter wrong; the keys stay in the field', () => {
  const t = editor();
  t.$('.sch-fold').click();
  assert.match(t.row('Model').querySelector('button').textContent, /^Model A · OpenRouter$/);
  t.row('Model').querySelector('button').click();
  const field = t.$('.sch-options-field');
  assert.equal(t.document.activeElement, field, 'one writes at once');
  const shown = () => t.$$('.sch-option').map((node) => node.querySelector('.sch-option-label').textContent);
  t.type(field, 'nvidia');
  assert.deepEqual(shown(), ['Model C']);
  assert.equal(t.$$('.sch-options-label').length, 0, 'what fits is one list');
  t.type(field, 'openruter');
  assert.deepEqual(shown(), ['Model A', 'Model B']);
  t.type(field, 'zzz');
  assert.equal(t.$('.sch-options-none').textContent, 'No models found');
  t.press(field, 'Enter');
  assert.ok(t.$('.sch-options-field'), 'nothing is chosen where nothing fits');
  t.type(field, '');
  assert.deepEqual(shown(), ['Model A', 'Model B', 'Model C']);
  t.type(field, 'model b');
  t.press(field, ' ');
  t.press(field, 'Enter');
  assert.match(t.row('Model').querySelector('button').textContent, /^Model B · OpenRouter$/);
  // Two of one name are two, and one that stands among the last used too is found once.
  const twice = editor({ choices: { ...choices, groups: () => [{ label: 'Recent', models: [{ id: 'a', name: 'Same', provider: 'OpenRouter' }] }, { label: 'All', models: [{ id: 'a', name: 'Same', provider: 'OpenRouter' }, { id: 'b', name: 'Same', provider: 'OpenCode Go' }] }] } });
  twice.row('Model').querySelector('button').click();
  twice.type(twice.$('.sch-options-field'), 'same');
  assert.deepEqual(twice.$$('.sch-option-note').map((node) => node.textContent), ['OpenRouter', 'OpenCode Go']);
});

test('of a task that is there only what changed is told, and nothing can be saved before', () => {
  const t = editor({ task: taskOf(1, { conversationId: 'chat' }) });
  assert.equal(t.$('.sch-title').value, 'Task 1');
  assert.equal(t.$('.sch-foot .sch-save').disabled, true);
  assert.equal(t.$('.sch-cancel.is-first').hidden, false, 'its chat can be opened');
  t.row('Thinking').querySelector('button').click();
  t.choose('HIGH');
  assert.equal(t.$('.sch-foot .sch-save').disabled, false);
  t.$('.sch-foot .sch-save').click();
  assert.deepEqual(t.saved, [{ effort: 'high' }]);
  const other = editor({ task: taskOf(1) });
  other.row('Model').querySelector('button').click();
  other.choose('Model B');
  other.type(other.$('.sch-title'), '  ');
  other.$('.sch-foot .sch-save').click();
  assert.deepEqual(other.saved, [{ model: 'b', effort: 'medium' }], 'the depth goes with the model; a name that was wiped stays');
});

test('the time of a computer is written or chosen from the quarters of an hour', () => {
  const t = editor({ task: taskOf(1, { schedule: { freq: 'daily', every: 1, time: '08:37', date: '2026-12-26' } }) });
  const field = t.$('.sch-time-input');
  assert.equal(readTime(field.value), '08:37');
  t.$('.sch-time').click();
  assert.equal(t.$$('.sch-option').length, 97, 'the time that holds stands among them');
  assert.equal(readTime(t.$('.sch-option.is-on').textContent), '08:37');
  t.press(field, 'ArrowDown');
  t.press(field, 'Enter');
  assert.equal(readTime(field.value), '08:45');
  assert.equal(t.$('.sch-options:not([data-ghost])'), null);
  t.type(field, '21:05');
  t.press(field, 'Enter');
  assert.equal(readTime(field.value), '21:05');
  // Something that is no time, and Escape: what holds is shown again, and the dialog stays.
  t.type(field, 'soon');
  field.dispatchEvent(new t.window.Event('blur'));
  assert.equal(readTime(field.value), '21:05');
  t.type(field, '3');
  t.press(field, 'Escape');
  assert.equal(readTime(field.value), '21:05');
  assert.ok(t.$('.sch-editor'));
  t.$('.sch-foot .sch-save').click();
  assert.equal(t.saved[0].schedule.time, '21:05');
});

test('on a phone the three stand in a group of their own, the models in a sheet from below', async () => {
  const t = editor({ wide: false });
  assert.equal(t.$('.sch-fold'), null);
  assert.ok(t.$('.sch-title'), 'the name is asked for');
  t.row('Model').click();
  await tick(30);
  assert.ok(t.$('.bs-root .sch-options-field'), 'with the search at its top');
  assert.notEqual(t.document.activeElement, t.$('.sch-options-field'), 'the keyboard does not come by itself');
  assert.equal(t.row('Model').querySelector('.sch-value-note').textContent, 'OpenRouter');
  t.choose('Model B');
  assert.match(t.row('Model').textContent, /Model B/);
  t.row('Open a new chat for each run').click();
  t.type(t.$('.sch-prompt-input'), 'x');
  t.$('.sch-save').click();
  assert.deepEqual([t.saved[0].model, t.saved[0].effort, t.saved[0].newChat], ['b', 'medium', true]);
});

test('without a key there is no model to choose, and no row for it', () => {
  const t = editor({ choices: { ...choices, groups: () => [], levels: () => [] } });
  assert.deepEqual(t.$$('.sch-advanced .sch-row-label').map((node) => node.textContent), ['Open a new chat for each run']);
});

test('the menu that filters and sorts: a second list beside it, with the mouse and with the keys', () => {
  const s = screen();
  const picked = [];
  const anchor = s.document.createElement('button');
  s.document.body.append(anchor);
  const open = () => openNestedMenu({ document: s.document, root: s.document.body, anchor, parts: [{ heading: 'Filter by', label: 'Status', current: 'all', items: [{ value: 'all', label: 'All' }, { value: 'done', label: 'Done' }], onPick: (value) => picked.push(value) }, { label: 'Sort by', current: 'name', items: [{ value: 'name', label: 'Name' }], onPick: (value) => picked.push(value) }] });
  open();
  const menus = () => s.$$('.sch-nested:not([data-ghost])');
  assert.equal(menus().length, 1);
  menus()[0].querySelectorAll('button')[0].dispatchEvent(new s.window.PointerEvent('pointerenter', { pointerType: 'mouse' }));
  assert.deepEqual([...menus()[1].querySelectorAll('button')].map((node) => [node.textContent, node.getAttribute('aria-checked')]), [['All', 'true'], ['Done', 'false']]);
  menus()[0].querySelectorAll('button')[1].dispatchEvent(new s.window.PointerEvent('pointerenter', { pointerType: 'mouse' }));
  assert.equal(menus().length, 2, 'one at a time');
  assert.equal(menus()[1].textContent, 'Name');
  menus()[0].querySelectorAll('button')[0].focus();
  s.press(s.document.activeElement, 'ArrowRight');
  assert.equal(s.document.activeElement.textContent, 'All');
  s.press(s.document.activeElement, 'ArrowDown');
  s.document.activeElement.click();
  assert.deepEqual(picked, ['done']);
  assert.equal(menus().length, 0);
});

test('the page of a computer: a greeting without tasks, filtered and sorted with them', async () => {
  const page = async (tasks) => {
    const s = screen();
    globalThis.document = s.document;
    announceUser(s.document, { supabaseUserId: 'u1' });
    const request = async () => ({ ok: true, status: 200, data: { tasks: structuredClone(tasks) } });
    const started = startSchedules({ document: s.document, configAccess: { getUiLanguage: () => 'en' }, dataStore: { getConversations: () => [] }, client: createScheduleClient({ request, collect: async () => ({ ok: false }) }), storage: null, load: async () => ({ ...pageParts, openScheduleEditor, scheduleText, localTimeZone, generalIdeas: () => [{ emoji: '📰', title: 'News', description: 'The news', prompt: 'x', schedule: { freq: 'daily', time: '08:00' } }] }) });
    await started.open();
    await tick(40);
    return s;
  };
  const empty = await page([]);
  assert.equal(empty.$('.sch-hero').hidden, false);
  assert.equal(empty.$('.sch-suggested'), null, 'what could be scheduled stands right under it');
  assert.equal(empty.$$('.is-idea').length, 1);
  assert.equal(empty.$('.pj-tabs'), null);
  empty.$('.pj-head > .pj-round').click();
  assert.equal(empty.$('.sch'), null, 'the arrow at the title leaves the page');
  const s = await page([taskOf(1, { status: 'done', nextRunAt: null, lastRunAt: '2026-12-20T00:00:00.000Z' }), taskOf(2), taskOf(3, { status: 'paused' })]);
  const titles = () => s.$$('.sch-card[data-task-id] .sch-card-title').map((node) => node.textContent);
  assert.equal(s.$('.sch-hero').hidden, true);
  assert.equal(s.$('.sch-suggested').textContent, 'Suggested');
  assert.deepEqual(titles(), ['Task 2', 'Task 3', 'Task 1']);
  const pick = (part, label) => { s.$('.sch-filter').click(); s.$$('.sch-nested:not([data-ghost]) button').find((node) => node.textContent === part).click(); s.$$('.sch-nested:not([data-ghost]) button').find((node) => node.textContent === label).click(); };
  pick('Status', 'Paused');
  assert.deepEqual(titles(), ['Task 3']);
  assert.equal(s.$('.sch-filter').classList.contains('is-on'), true);
  assert.equal(s.$$('.is-idea').length, 0);
  pick('Status', 'All');
  pick('Sort by', 'Name');
  assert.deepEqual(titles(), ['Task 1', 'Task 2', 'Task 3']);
  pick('Sort by', 'Default');
  pageParts.closeSchedulePage();
  delete globalThis.document;
});

test('another model is another request, in the setting of the chat it was made in; the depth alone needs none', async () => {
  const calls = [];
  const asked = [];
  const chat = { id: 'c1', astrasId: 'noura', folderId: 'project' };
  const client = createScheduleClient({
    getChat: (id) => (id === 'c1' ? chat : null),
    request: async (method, path, { body } = {}) => { calls.push([method, body && JSON.parse(body)]); return { ok: true, status: 200, data: { task: taskOf(1) } }; },
    collect: async (args) => { asked.push(args); return args.wanted === 'nokey' ? { ok: false, reason: 'no-key' } : { ok: true, request: { model: { provider: 'gemini' }, tools: {} } }; }
  });
  const task = taskOf(1, { conversationId: 'c1' });
  await client.update(task, { effort: 'high', newChat: true });
  assert.deepEqual(calls.at(-1), ['PUT', { effort: 'high', newChat: true }]);
  assert.equal(asked.length, 0);
  await client.update(task, { model: 'b', effort: 'medium', title: 'New' });
  assert.deepEqual(asked.at(-1), { prompt: 'Look up the weather', wanted: 'b', only: true, effort: 'medium', chat });
  assert.deepEqual(calls.at(-1), ['PUT', { title: 'New', request: { model: { provider: 'gemini' }, tools: {} } }]);
  assert.deepEqual(await client.update(task, { model: 'nokey', effort: '' }), { ok: false, reason: 'noModelKey' });
  await client.create({ prompt: 'x', model: 'b', effort: 'high', newChat: true });
  assert.deepEqual(asked.at(-1), { prompt: 'x', active: '', effort: 'high', wanted: 'b', only: true });
  assert.deepEqual(calls.at(-1)[1], { prompt: 'x', newChat: true, request: { model: { provider: 'gemini' }, tools: {} } });
});

test('a task whose model has no key any more stops: no other model takes its place by itself', async () => {
  const model = MODELS.find((entry) => entry.provider === 'openrouter');
  const other = (provider) => provider !== 'openrouter';
  assert.equal(modelForTask({ wanted: model.id, only: true, config: {}, hasKey: other }), null);
  assert.ok(modelForTask({ wanted: model.id, config: {}, hasKey: other }), 'a new task has one all the same');
  const did = [];
  const client = (reason) => createScheduleClient({
    request: async (method, path) => { did.push(`${method} ${path.split('/').slice(4).join('/')}`); return { ok: true, status: 200, data: method === 'GET' ? { tasks: [taskOf(1)] } : { task: taskOf(1) } }; },
    collect: async () => ({ ok: false, reason })
  });
  assert.deepEqual(await client('no-key').renewKeys({ has: ['gemini'], gone: ['openrouter'] }), { renewed: 0, paused: 1, all: true });
  assert.deepEqual(did, ['GET ', 'POST pause']);
  did.length = 0;
  assert.deepEqual(await client('no-model').renewKeys({ has: ['openrouter'] }), { renewed: 0, paused: 0, all: true }, 'a model this page does not know is left alone');
  assert.deepEqual(did, ['GET ']);
  assert.equal((await client('no-key').resume(taskOf(1, { status: 'paused' }))).reason, 'noModelKey');
});

test('the models to choose from: those of the picker that write text and whose key is there, and the one the task has', () => {
  const config = { modelSettings: MODELS.map((model, order) => ({ id: model.id, order, hidden: false })), recentModelIds: [] };
  const ids = (options) => modelGroups({ config, ...options }).flatMap((group) => group.models.map((model) => model.id));
  const all = ids({ hasKey: (provider) => provider === 'gemini' });
  assert.ok(all.length > 0);
  assert.ok(modelGroups({ config, hasKey: (provider) => provider === 'gemini' }).every((group) => group.models.every((model) => model.provider === 'Gemini' && model.find.length === 3)));
  for (const id of all) { const model = MODELS.find((entry) => entry.id === id); assert.equal(model.provider, 'gemini'); assert.notEqual(model.category, 'image_generation'); }
  const mine = MODELS.find((model) => model.provider === 'openrouter' && levelsOf(model.id, 'en').length);
  assert.ok(ids({ hasKey: (provider) => provider === 'gemini', current: mine.id }).includes(mine.id));
  assert.deepEqual(modelGroups({ config, hasKey: () => false }), []);
  // A new task starts as the open chat is, with the depth chosen there.
  const [deepest] = levelsOf(mine.id, 'en').slice(-1);
  assert.deepEqual(firstChoice({ chat: { model: mine.id, reasoningEffort: deepest.value }, config: {}, hasKey: () => true }), { model: mine.id, effort: deepest.value });
  assert.equal(effortFor(mine.id, 'no such level'), levelsOf(mine.id, 'en').find((level) => level.usual).value);
  assert.equal(effortFor('no such model', 'high'), '');
});

test('the name of a task made without one: only what can be used of the answer', () => {
  assert.deepEqual(readName('```json\n{"title":"  台股\\n收盤 ","emoji":"📈"}\n```'), { title: '台股 收盤', emoji: '📈' });
  assert.deepEqual(readName('{"title":"News","emoji":"x"}'), { title: 'News', emoji: '' });
  for (const nothing of [null, '', 'I cannot', '{"emoji":"📈"}']) assert.equal(readName(nothing), null);
  assert.equal(namePrompt('x </task> y').match(/<\/task>/g).length, 1);
});

test('the name of a chat for one run has the day in it, with the time when it runs more often', () => {
  const at = Date.parse('2026-12-27T00:00:05Z');
  assert.equal(datedTitle('新聞', at, { timeZone: 'Asia/Taipei', language: 'zh-TW' }), '新聞 · 12月27日');
  assert.equal(datedTitle('News', at, { timeZone: 'America/New_York', language: 'en' }), 'News · Dec 26');
  assert.match(datedTitle('News', at, { timeZone: 'Asia/Taipei', language: 'en', hours: true }), /^News · Dec 27, 8:00/);
  for (const language of LANGUAGES) assert.ok(datedTitle('x'.repeat(200), at, { timeZone: 'Asia/Taipei', language, hours: true }).length <= 200);
});
