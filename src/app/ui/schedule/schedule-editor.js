// The page where a scheduled task is written or changed (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md): its icon and name, what to do, how often and when, with which model, how deep it thinks and
// whether each run opens a chat; and the page of "Custom" (every how many hours, days, weeks or months, on which days). As in the recordings Allen gave: a page of its own on a phone, a dialog on a computer (§13),
// where the last three are folded away under "Advanced" (schedule-fields.js has the parts of both). The times are the ones of `shared/schedule/recurrence.js`, which the server counts with too.

import { dateIn, nextRun, normalizeSchedule, timeIn } from '../../../shared/schedule/recurrence.js';
import { repeatLabel, weekdayName } from '../../../shared/schedule/schedule-words.js';
import { ICONS, isWide, make, openMenu } from '../projects/project-parts.js';
import { MARKS, askQuestion, openPanel } from './schedule-parts.js';
import { openEmojiPicker } from './schedule-emoji.js';
import { pickButton, rowOf, switchOf, timeBox, timeField } from './schedule-fields.js';
import { openChoices } from './schedule-choices.js';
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

const cancelButton = (document, label, onClick) => { const button = make(document, 'button', 'sch-cancel', label); button.type = 'button'; button.addEventListener('click', onClick); return button; };

/** The page of "Custom". `onDone(schedule)` is told what was made. */
function openCustom({ document, root, language, schedule, timeZone, onDone }) {
  const t = (key, values) => scheduleText(language, key, values);
  const wide = isWide(document);
  let draft = { ...schedule, ...(schedule.freq === 'once' || schedule.freq === 'weekdays' ? { freq: 'daily', every: 1 } : {}) };
  const panel = openPanel({ document, root, title: t('customTitle'), closeLabel: t('close'), form: wide });
  const done = make(document, 'button', wide ? 'sch-save' : 'pj-round sch-tick', wide ? t('done') : null);
  done.type = 'button';
  done.setAttribute('aria-label', t('done'));
  if (!wide) done.innerHTML = ICONS.check(20);
  done.addEventListener('click', () => { panel.close(); onDone(draft); });
  if (wide) panel.setFoot(cancelButton(document, t('cancel'), panel.close), done);
  else panel.setRight(done);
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


// What of a task the editor shows.
const told = ({ title, emoji, prompt, schedule, timeZone, newChat, model }) => [title, emoji, prompt, schedule, timeZone, Boolean(newChat), model?.id, model?.effort];
const NO_CHOICES = Object.freeze({ first: { model: '', effort: '' }, groups: () => [], nameOf: () => '', providerOf: () => '', search: null, levels: () => [], effortFor: () => '' });

/**
 * Opens the editor. `task`: the one to change ({ loading: true } with what is known of it, its id, name and icon, when the rest is still on its way: `update` brings it), or null for a new one, which may
 * begin with `draft` ({ emoji, title, prompt, schedule }). `choices` (runtime/schedule/task-choice.js): { first: { model, effort } (what a new task begins with), groups(current) (the models), nameOf(id), providerOf(id), search ({ label, none }: the words of the search), levels(id),
 * effortFor(id, effort) }. `changes`: what the person had written already (a save that did not work comes back with it). `save(input)` is told what to keep and the editor
 * goes at once: whoever saves says how it ended. `menuItems(task)` are the items of the "⋯"; `openChat(task, leave)` goes to its chat (`leave` closes the panel, when there is one to go to); `notify(message, tone)` tells the person.
 * Returns { close, update(task) }.
 */
export function openScheduleEditor({ document, root, language, task = null, draft = null, changes = null, note = '', choices = NO_CHOICES, save, menuItems = () => [], openChat = () => {}, notify = () => {}, onClose = () => {}, now = Date.now }) {
  const t = (key, values) => scheduleText(language, key, values);
  const timeZone = localTimeZone();
  const wide = isWide(document);
  let unfolded = false;
  let shown = task;
  let zone = timeZone;
  let start = null;
  let state = null;
  const dirty = () => Boolean(state) && JSON.stringify(state) !== JSON.stringify(start);
  const panel = openPanel({
    document, root, title: t(task ? 'editTitle' : 'newTitle'), closeLabel: t('close'), className: 'sch-editor', form: wide, onClose,
    onLeave: async () => !dirty() || (!task && !state.prompt.trim()) || askQuestion({ document, root: document.body, title: t('discardTitle'), body: t('discardBody'), yes: t('discard'), no: t('keep') })
  });

  // ----- the head: "⋯" for a task as it is, the button that keeps it once something changed (in the head, where the keyboard of a phone does not cover it)
  const more = make(document, 'button', 'pj-round');
  more.type = 'button';
  more.setAttribute('aria-label', t('more'));
  more.setAttribute('aria-haspopup', 'menu');
  more.innerHTML = ICONS.dots(20);
  let menu = null;
  more.addEventListener('click', () => { if (menu) { menu.close(); return; } menu = openMenu({ document, root: over, anchor: more, items: menuItems(shown, panel), onClose: () => { menu = null; } }); });
  const keepButton = make(document, 'button', 'sch-save', t(task ? 'save' : 'create'));
  keepButton.type = 'button';
  const chatButton = make(document, 'button', wide ? 'sch-cancel is-first' : 'sch-chat', t('openChat'));
  chatButton.type = 'button';
  chatButton.addEventListener('click', () => openChat(shown, panel.close));
  // Where the lists of the rows are laid: over the whole screen on a computer (a list may be longer than the dialog).
  const over = wide ? panel.backdrop : panel.sheet;
  if (wide) panel.setFoot(chatButton, cancelButton(document, t('cancel'), () => { void panel.leave(); }), keepButton);
  const refresh = () => {
    const changed = Boolean(state) && (!task || dirty());
    chatButton.hidden = !state || !shown?.conversationId || changed;
    if (wide) { panel.setRight(...(task && state ? [more] : [])); keepButton.disabled = !changed || !state.prompt.trim(); return; }
    if (!state) { panel.setRight(); return; }
    panel.setRight(changed ? keepButton : more);
    keepButton.disabled = !state.prompt.trim();
  };
  const changed = (values) => { Object.assign(state, values); refresh(); };

  keepButton.addEventListener('click', () => {
    if (!state.prompt.trim()) { notify(t('needPrompt'), 'warning'); return; }
    const timed = !task || JSON.stringify(state.schedule) !== JSON.stringify(start.schedule);
    if (timed && state.schedule.freq === 'once' && nextRun(state.schedule, zone, now()) === null) { notify(t('past'), 'warning'); return; }
    const input = Object.fromEntries(['title', 'emoji', 'prompt', 'newChat', 'model', 'effort'].filter((name) => !task || state[name] !== start[name]).map((name) => [name, state[name]]));
    // (The depth goes with the model it was chosen for. A name that was wiped stays as it was.)
    if (input.model) input.effort = state.effort;
    if (task && input.title !== undefined && !input.title.trim()) delete input.title;
    panel.close();
    save({ ...input, ...(timed ? { schedule: state.schedule, timeZone: zone } : {}) }, shown);
  });

  // ----- the icon and the name
  const nameOf = (values) => {
    const row = make(document, 'div', 'sch-name');
    const emoji = make(document, 'button', 'sch-emoji', values.emoji || null);
    if (!values.emoji) emoji.innerHTML = MARKS.calendar;
    emoji.type = 'button';
    emoji.setAttribute('aria-label', t('emoji'));
    emoji.setAttribute('aria-haspopup', 'dialog');
    emoji.disabled = !state;
    let picker = null;
    emoji.addEventListener('click', () => {
      if (picker) { picker.close(); return; }
      picker = openEmojiPicker({ document, anchor: emoji, current: state.emoji, label: t('emoji'), onPick: (next) => { emoji.textContent = next; changed({ emoji: next }); }, onClose: () => { picker = null; } });
    });
    const title = make(document, 'input', 'sch-title');
    title.type = 'text';
    title.maxLength = 80;
    title.placeholder = t('name');
    title.setAttribute('aria-label', t('name'));
    title.value = values.title || '';
    title.disabled = !state;
    title.enterKeyHint = 'done';
    title.addEventListener('input', () => changed({ title: title.value }));
    title.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); title.blur(); } });
    row.append(emoji, title);
    return row;
  };

  // ----- what to do: as tall as its words, so the page scrolls and not the box
  const promptOf = () => {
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
    return box;
  };

  // ----- how often, and when
  const timesOf = () => {
    const repeat = make(document, 'div', 'sch-group');
    const when = make(document, 'div', 'sch-group');
    const keepSchedule = (values) => {
      const next = normalizeSchedule({ ...state.schedule, ...values }, { timeZone, now: now() });
      if (!next) return;
      zone = timeZone;
      changed({ schedule: next });
    };
    const setSchedule = (values) => { keepSchedule(values); draw(); };
    const custom = () => openCustom({ document, root, language, schedule: state.schedule, timeZone, onDone: (next) => setSchedule({ ...next, date: dateIn(now(), timeZone) }) });
    const repeats = (schedule) => [...REPEATS.map((freq) => ({ value: freq, label: t(NAMES[freq]) })), { value: 'custom', label: t('custom') }].map((entry) => ({ ...entry, on: entry.value === (isCustom(schedule) ? 'custom' : schedule.freq) }));
    const setRepeat = (freq) => (freq === 'custom' ? custom() : setSchedule({ freq, every: 1, days: undefined, monthDay: undefined, date: dateIn(now() + (freq === 'once' ? 3_600_000 : 0), timeZone) }));
    function drawWide() {
      const { schedule } = state;
      const own = isCustom(schedule);
      const choices = repeats(schedule);
      const { value: current, label: words } = choices.find((entry) => entry.on);
      const rows = [rowOf(document, t('repeat'), pickButton(document, words, t('repeat'), (anchor, onClose) => openChoices({ document, root: over, anchor, groups: [{ items: choices }], current, onPick: setRepeat, onClose })))];
      // (Which days it is: only where the word above does not say it.)
      if (own || schedule.freq === 'weekly' || schedule.freq === 'monthly') rows.push(rowOf(document, t('frequency'), pickButton(document, repeatLabel(schedule, language), t('frequency'), () => { custom(); return null; })));
      if (schedule.freq === 'once') rows.push(rowOf(document, t('date'), timeField(document, 'date', schedule.date, t('date'), (date) => { keepSchedule({ date }); return state.schedule.date; })));
      rows.push(rowOf(document, t('time'), timeBox(document, { root: over, value: schedule.time, label: t('time'), language, zone: () => zone, onChange: (time) => { keepSchedule({ time }); return state.schedule.time; } })));
      repeat.replaceChildren(...rows);
    }
    function draw() {
      if (wide) { drawWide(); return; }
      const { schedule } = state;
      const value = make(document, 'span', 'sch-value', t(isCustom(schedule) ? 'custom' : NAMES[schedule.freq]));
      value.insertAdjacentHTML('beforeend', MARKS.updown);
      const first = rowOf(document, t('repeat'), value, { button: true });
      first.setAttribute('aria-haspopup', 'menu');
      first.addEventListener('click', () => openMenu({
        document, root: panel.sheet, anchor: value,
        items: repeats(schedule).map((entry) => ({ label: entry.label, icon: entry.on ? 'check' : '', action: () => setRepeat(entry.value) }))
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
        ...(schedule.freq === 'once' ? [rowOf(document, t('date'), timeField(document, 'date', schedule.date, t('date'), (date) => { keepSchedule({ date }); return state.schedule.date; }))] : []),
        rowOf(document, t('time'), timeField(document, 'time', schedule.time, t('time'), (time) => { keepSchedule({ time }); return state.schedule.time; }))
      );
    }
    draw();
    return wide ? [repeat] : [repeat, when];
  };

  // ----- with which model, how deep it thinks, and whether each run opens a chat
  const howOf = () => {
    const box = make(document, 'div', wide ? 'sch-advanced' : 'sch-group');
    const choose = (label, words, open) => {
      if (wide) return rowOf(document, label, pickButton(document, [words].flat().filter(Boolean).join(' · '), label, open));
      // (A phone has the provider under the name: beside it there is no room.)
      const [name, ...note] = [words].flat().filter(Boolean);
      const value = make(document, 'span', 'sch-value', null);
      const told = make(document, 'span', 'sch-value-words', name || '');
      if (note.length) told.append(make(document, 'span', 'sch-value-note', note.join(' · ')));
      value.append(told);
      value.insertAdjacentHTML('beforeend', MARKS.updown);
      const row = rowOf(document, label, value, { button: true });
      row.setAttribute('aria-haspopup', 'listbox');
      row.addEventListener('click', () => open(value, () => {}));
      return row;
    };
    function draw() {
      const groups = choices.groups(state.model);
      const levels = choices.levels(state.model);
      const chat = switchOf(document, t('newChat'), state.newChat, (newChat) => changed({ newChat }));
      const model = choose(t('model'), [choices.nameOf(state.model) || shown?.model?.name || '', choices.providerOf(state.model)], (anchor, onClose) => openChoices({
        document, root: over, anchor, onClose, phone: !wide, title: t('model'), current: state.model, search: choices.search,
        groups: groups.map((group) => ({ label: group.label, items: group.models.map(({ id, name, provider, find }) => ({ value: id, label: name, note: provider, find })) })),
        onPick: (id) => { changed({ model: id, effort: choices.effortFor(id, state.effort) }); draw(); }
      }));
      const effort = choose(t('effort'), levels.find((level) => level.value === state.effort)?.label || '', (anchor, onClose) => openChoices({
        document, root: over, anchor, onClose, title: t('effort'), current: state.effort, groups: [{ items: levels }], onPick: (value) => { changed({ effort: value }); draw(); }
      }));
      const rows = [...(groups.length ? [model] : []), ...(levels.length ? [effort] : [])];
      box.replaceChildren(...(wide ? [chat, ...rows] : [...rows, chat]));
    }
    draw();
    if (!wide) return [box];
    const fold = make(document, 'button', 'sch-fold', t('advanced'));
    fold.type = 'button';
    fold.insertAdjacentHTML('beforeend', ICONS.chevron(16));
    const turn = (open) => { unfolded = open; fold.setAttribute('aria-expanded', String(open)); box.hidden = !open; };
    fold.addEventListener('click', () => { turn(!unfolded); if (unfolded) box.lastElementChild?.scrollIntoView?.({ block: 'nearest' }); });
    turn(unfolded);
    return [fold, box];
  };

  // (A task has its model with its depth; what was written before and a new one have the two beside each other.)
  const modelIn = (given) => {
    const own = typeof given.model === 'string' ? { model: given.model, effort: given.effort } : given.model?.id ? { model: given.model.id, effort: given.effort ?? given.model.effort } : choices.first;
    return { model: own.model, effort: choices.effortFor(own.model, own.effort) };
  };
  const valuesOf = (given) => ({
    emoji: given.emoji || '', title: given.title || '', prompt: given.prompt || '', newChat: given.newChat === true, ...modelIn(given),
    schedule: (given.schedule && normalizeSchedule(given.schedule, { timeZone: zone, now: now() })) || firstSchedule(now(), timeZone)
  });
  const fill = (given, written = null) => {
    // (A task of another time zone, made on a journey, keeps it until its times are changed.)
    zone = written?.timeZone || shown?.timeZone || timeZone;
    start = valuesOf(given);
    state = valuesOf({ ...given, ...written });
    panel.body.replaceChildren(...(note ? [make(document, 'p', 'sch-note is-first', note)] : []), nameOf(state), promptOf(), ...timesOf(), ...howOf());
    refresh();
  };
  if (!wide) panel.sheet.append(chatButton);
  if (task?.loading) {
    panel.body.append(nameOf(task), make(document, 'div', 'sch-place is-tall'), make(document, 'div', 'sch-place'));
    refresh();
  } else fill(task || draft || {}, changes);
  // (One writes at once on a computer; a phone's keyboard would hide half of the page.)
  if (wide && !task) panel.body.querySelector('.sch-prompt-input')?.focus?.({ preventScroll: true });

  return {
    close: panel.close,
    /** The task as the server has it now: shown unless the person has begun to change it. */
    update(next) {
      if (!next || dirty()) return;
      const same = state && JSON.stringify(told(shown)) === JSON.stringify(told(next));
      shown = next;
      if (same) { refresh(); return; }
      // (Somebody who has just gone into a field stays in it.)
      const field = panel.body.contains(document.activeElement) ? document.activeElement.className : '';
      fill(next);
      if (field) panel.body.getElementsByClassName(field)[0]?.focus?.({ preventScroll: true });
    }
  };
}
