// The page where a scheduled task is written or changed (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md): its icon and name, what to do, whether to say when it is done, how often and when; and the
// page of "Custom" (every how many hours, days, weeks or months, on which days). As in the recording Allen gave. The times are the ones of `shared/schedule/recurrence.js`, which the server counts with too.

import { dateIn, nextRun, normalizeSchedule, timeIn } from '../../../shared/schedule/recurrence.js';
import { repeatLabel, weekdayName } from '../../../shared/schedule/schedule-words.js';
import { ICONS, make, openMenu } from '../projects/project-parts.js';
import { MARKS, askQuestion, openPanel } from './schedule-parts.js';
import { scheduleText } from './schedule-texts.js';

export const localTimeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
const REPEATS = ['once', 'hourly', 'daily', 'weekdays', 'weekly', 'monthly'];
const NAMES = { once: 'never', hourly: 'hourly', daily: 'daily', weekdays: 'weekdays', weekly: 'weekly', monthly: 'monthly' };

/** The times a new task begins with: every day, at the next full hour. */
export function firstSchedule(now = Date.now(), timeZone = localTimeZone()) {
  return normalizeSchedule({ freq: 'daily', time: `${timeIn(now + 3_600_000, timeZone).slice(0, 2)}:00` }, { timeZone, now });
}

/** Whether a schedule is one of the plain choices of the menu, or one the person made in "Custom". */
export const isCustom = (schedule) => (schedule.every || 1) > 1 || (schedule.freq === 'weekly' && schedule.days?.length > 1);

const lastEmoji = (value) => {
  const parts = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(String(value || ''))].map((part) => part.segment).filter((part) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(part));
  return parts.at(-1) || '';
};

/** A row of a group: words at the left, what is given at the right. */
function rowOf(document, label, right, { button = false, hint = '' } = {}) {
  const row = make(document, button ? 'button' : 'div', 'sch-row');
  if (button) row.type = 'button';
  const words = make(document, 'span', 'sch-row-label', label);
  if (hint) words.append(make(document, 'span', 'sch-row-hint', hint));
  row.append(words, right);
  return row;
}

/** A native field for a time or a day: the phone brings its own wheels. */
function timeField(document, type, value, label, onChange) {
  const input = make(document, 'input', 'sch-when');
  input.type = type;
  input.value = value;
  input.required = true;
  input.setAttribute('aria-label', label);
  input.addEventListener('change', () => { if (input.value) onChange(input.value); else input.value = value; });
  return input;
}

/** The page of "Custom". `onDone(schedule)` is told what was made. */
function openCustom({ document, root, language, schedule, timeZone, onDone }) {
  const t = (key, values) => scheduleText(language, key, values);
  let draft = { ...schedule, ...(schedule.freq === 'once' || schedule.freq === 'weekdays' ? { freq: 'daily', every: 1 } : {}) };
  const panel = openPanel({ document, root, title: t('customTitle'), closeLabel: t('close') });
  const done = make(document, 'button', 'pj-round sch-tick');
  done.type = 'button';
  done.setAttribute('aria-label', t('done'));
  done.innerHTML = ICONS.check(20);
  done.addEventListener('click', () => { panel.close(); onDone(draft); });
  panel.setRight(done);
  const note = make(document, 'p', 'sch-note');
  const extra = make(document, 'div', 'sch-extra');
  const group = make(document, 'div', 'sch-group');
  const change = (values) => { draft = normalizeSchedule({ ...draft, ...values }, { timeZone }) || draft; draw(); };
  const value = make(document, 'span', 'sch-value');
  const frequency = rowOf(document, t('frequency'), value, { button: true });
  frequency.setAttribute('aria-haspopup', 'menu');
  frequency.addEventListener('click', () => openMenu({ document, root: panel.sheet, anchor: value, items: ['hourly', 'daily', 'weekly', 'monthly'].map((freq) => ({ label: t(NAMES[freq]), icon: draft.freq === freq ? 'check' : '', action: () => change({ freq, days: undefined, monthDay: undefined }) })) }));
  const every = make(document, 'input', 'sch-every');
  every.type = 'number';
  every.inputMode = 'numeric';
  every.min = '1';
  every.max = '99';
  every.value = String(draft.every || 1);
  every.setAttribute('aria-label', t('every'));
  every.enterKeyHint = 'done';
  every.addEventListener('input', () => { if (Number(every.value) >= 1) change({ every: Number(every.value) }); });
  every.addEventListener('change', () => { every.value = String(draft.every); });
  every.addEventListener('keydown', (event) => { if (event.key === 'Enter') every.blur(); });
  group.append(frequency, rowOf(document, t('every'), every));

  function draw() {
    value.replaceChildren(t(NAMES[draft.freq]));
    value.insertAdjacentHTML('beforeend', MARKS.updown);
    note.textContent = t('happens', { repeat: repeatLabel(draft, language) });
    extra.replaceChildren();
    if (draft.freq === 'weekly') {
      const days = make(document, 'div', 'sch-days');
      days.setAttribute('role', 'group');
      days.setAttribute('aria-label', t('onDays'));
      for (const day of [1, 2, 3, 4, 5, 6, 0]) {
        const on = draft.days.includes(day);
        const button = make(document, 'button', `sch-day${on ? ' is-on' : ''}`, weekdayName(day, language, language === 'zh-TW' ? 'narrow' : 'short'));
        button.type = 'button';
        button.setAttribute('aria-pressed', String(on));
        button.setAttribute('aria-label', weekdayName(day, language));
        // (One day at least stays chosen.)
        button.addEventListener('click', () => change({ days: on && draft.days.length > 1 ? draft.days.filter((entry) => entry !== day) : [...draft.days, day] }));
        days.append(button);
      }
      extra.append(days);
    } else if (draft.freq === 'monthly') {
      const days = make(document, 'div', 'sch-month');
      days.setAttribute('role', 'group');
      days.setAttribute('aria-label', t('onDay'));
      for (let day = 1; day <= 31; day += 1) {
        const button = make(document, 'button', `sch-day${draft.monthDay === day ? ' is-on' : ''}`, String(day));
        button.type = 'button';
        button.setAttribute('aria-pressed', String(draft.monthDay === day));
        button.addEventListener('click', () => change({ monthDay: day }));
        days.append(button);
      }
      extra.append(days);
    }
  }
  draw();
  panel.body.append(group, note, extra);
  return panel;
}

/**
 * Opens the editor. `task`: the one to change, or null for a new one, which may begin with `draft` ({ emoji, title, prompt, schedule }). `save(input)` keeps it and resolves { ok, task?, reason? };
 * `menuItems(task)` are the items of the "⋯"; `openChat(task)` goes to its chat; `notify(message, tone)` tells the person. Returns { close }.
 */
export function openScheduleEditor({ document, root, language, task = null, draft = null, note = '', save, menuItems = () => [], openChat = () => {}, notify = () => {}, onClose = () => {}, now = Date.now }) {
  const t = (key, values) => scheduleText(language, key, values);
  const timeZone = localTimeZone();
  // (A task of another time zone, made on a journey, keeps it until its times are changed.)
  let zone = task?.timeZone || timeZone;
  const given = task || draft || {};
  const start = {
    emoji: given.emoji || '', title: given.title || '', prompt: given.prompt || '', notify: task ? task.notify : true,
    schedule: (given.schedule && normalizeSchedule(given.schedule, { timeZone: zone, now: now() })) || firstSchedule(now(), timeZone)
  };
  const state = structuredClone(start);
  let saving = false;
  const dirty = () => JSON.stringify(state) !== JSON.stringify(start);
  const panel = openPanel({
    document, root, title: t(task ? 'editTitle' : 'newTitle'), closeLabel: t('close'), className: 'sch-editor', onClose,
    onLeave: async () => saving ? false : !dirty() || (!task && !state.prompt.trim()) || askQuestion({ document, root: document.body, title: t('discardTitle'), body: t('discardBody'), yes: t('discard'), no: t('keep') })
  });

  // ----- the head: "⋯" for a task as it is, the button that keeps it once something changed (in the head, where the keyboard of a phone does not cover it)
  const more = make(document, 'button', 'pj-round');
  more.type = 'button';
  more.setAttribute('aria-label', t('more'));
  more.setAttribute('aria-haspopup', 'menu');
  more.innerHTML = ICONS.dots(20);
  more.addEventListener('click', () => openMenu({ document, root: panel.sheet, anchor: more, items: menuItems(task, panel) }));
  const keepButton = make(document, 'button', 'sch-save', t(task ? 'save' : 'create'));
  keepButton.type = 'button';
  const chatButton = make(document, 'button', 'sch-chat', t('openChat'));
  chatButton.type = 'button';
  chatButton.addEventListener('click', () => { panel.close(); openChat(task); });
  const refresh = () => {
    const changed = !task || dirty();
    panel.setRight(changed ? keepButton : more);
    keepButton.disabled = saving || !state.prompt.trim();
    chatButton.hidden = !task?.conversationId || changed;
  };
  const changed = (values) => { Object.assign(state, values); refresh(); };

  keepButton.addEventListener('click', async () => {
    if (saving) return;
    if (!state.prompt.trim()) { notify(t('needPrompt'), 'warning'); return; }
    if (state.schedule.freq === 'once' && nextRun(state.schedule, zone, now()) === null && (!task || JSON.stringify(state.schedule) !== JSON.stringify(start.schedule))) { notify(t('past'), 'warning'); return; }
    saving = true;
    refresh();
    const timed = !task || JSON.stringify(state.schedule) !== JSON.stringify(start.schedule);
    const input = Object.fromEntries(['title', 'emoji', 'prompt', 'notify'].filter((name) => !task || state[name] !== start[name]).map((name) => [name, state[name]]));
    const result = await save({ ...input, ...(timed ? { schedule: state.schedule, timeZone: zone } : {}) });
    saving = false;
    if (result.ok) { panel.close(); return; }
    refresh();
    notify(t(result.reason || 'failed'), 'error');
  });

  // ----- the icon and the name
  const nameRow = make(document, 'div', 'sch-name');
  const emoji = make(document, 'input', 'sch-emoji');
  emoji.type = 'text';
  emoji.value = state.emoji || '🗓️';
  emoji.setAttribute('aria-label', t('emoji'));
  emoji.addEventListener('focus', () => emoji.select());
  emoji.addEventListener('input', () => { const next = lastEmoji(emoji.value); if (next) { emoji.value = next; changed({ emoji: next }); emoji.blur(); } });
  emoji.addEventListener('blur', () => { emoji.value = state.emoji || '🗓️'; });
  const title = make(document, 'input', 'sch-title');
  title.type = 'text';
  title.maxLength = 80;
  title.placeholder = t('name');
  title.setAttribute('aria-label', t('name'));
  title.value = state.title;
  title.enterKeyHint = 'done';
  title.addEventListener('input', () => changed({ title: title.value }));
  title.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); title.blur(); } });
  nameRow.append(emoji, title);

  // ----- what to do: as tall as its words, so the page scrolls and not the box
  const box = make(document, 'div', 'sch-prompt');
  const prompt = make(document, 'textarea', 'sch-prompt-input');
  prompt.maxLength = 20000;
  prompt.placeholder = t('prompt');
  prompt.setAttribute('aria-label', t('prompt'));
  prompt.value = state.prompt;
  // (The words again behind the field give the box its height: nothing is measured while one types.)
  const mirror = make(document, 'div', 'sch-prompt-mirror', `${state.prompt}\n`);
  mirror.setAttribute('aria-hidden', 'true');
  prompt.addEventListener('input', () => { mirror.textContent = `${prompt.value}\n`; changed({ prompt: prompt.value }); });
  box.append(mirror, prompt);

  // ----- the mail when it is done
  const toggle = make(document, 'button', 'sch-switch');
  toggle.type = 'button';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-label', t('notify'));
  toggle.setAttribute('aria-checked', String(state.notify));
  toggle.append(make(document, 'span', 'sch-switch-dot'));
  toggle.addEventListener('click', () => { changed({ notify: !state.notify }); toggle.setAttribute('aria-checked', String(state.notify)); });
  const mail = make(document, 'div', 'sch-group');
  mail.append(rowOf(document, t('notify'), toggle, { hint: t('notifyBy') }));

  // ----- how often, and when
  const repeat = make(document, 'div', 'sch-group');
  const when = make(document, 'div', 'sch-group');
  const setSchedule = (values) => {
    const next = normalizeSchedule({ ...state.schedule, ...values }, { timeZone, now: now() });
    if (!next) return;
    zone = timeZone;
    changed({ schedule: next });
    drawTimes();
  };
  const custom = () => openCustom({ document, root, language, schedule: state.schedule, timeZone, onDone: (next) => setSchedule({ ...next, date: dateIn(now(), timeZone) }) });
  function drawTimes() {
    const { schedule } = state;
    const value = make(document, 'span', 'sch-value', t(isCustom(schedule) ? 'custom' : NAMES[schedule.freq]));
    value.insertAdjacentHTML('beforeend', MARKS.updown);
    const first = rowOf(document, t('repeat'), value, { button: true });
    first.setAttribute('aria-haspopup', 'menu');
    first.addEventListener('click', () => openMenu({
      document, root: panel.sheet, anchor: value,
      items: [...REPEATS.map((freq) => ({ label: t(NAMES[freq]), icon: !isCustom(schedule) && schedule.freq === freq ? 'check' : '', action: () => setSchedule({ freq, every: 1, days: undefined, monthDay: undefined, date: dateIn(now() + (freq === 'once' ? 3_600_000 : 0), timeZone) }) })), { label: t('custom'), icon: isCustom(schedule) ? 'check' : '', action: custom }]
    }));
    repeat.replaceChildren(first);
    if (schedule.freq !== 'once') {
      const arrow = make(document, 'span', 'sch-value');
      arrow.innerHTML = MARKS.right;
      const second = rowOf(document, repeatLabel(schedule, language), arrow, { button: true });
      second.classList.add('is-quiet');
      second.addEventListener('click', custom);
      repeat.append(second);
    }
    when.replaceChildren(
      ...(schedule.freq === 'once' ? [rowOf(document, t('date'), timeField(document, 'date', schedule.date, t('date'), (date) => setSchedule({ date })))] : []),
      rowOf(document, t('time'), timeField(document, 'time', schedule.time, t('time'), (time) => setSchedule({ time })))
    );
  }
  drawTimes();
  if (note) panel.body.append(make(document, 'p', 'sch-note is-first', note));
  panel.body.append(nameRow, box, mail, repeat, when);
  panel.sheet.append(chatButton);
  refresh();
  return panel;
}
