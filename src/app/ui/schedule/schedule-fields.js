// The rows of the editor of a scheduled task (schedule-editor.js) and what stands at their right: a value that opens a list, a switch, the time. On a computer the time is written or chosen from the quarters of an hour
// (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §13); a phone has its own wheels for it.

import { timeLabel, zoneLabel } from '../../../shared/schedule/schedule-words.js';
import { ICONS, make } from '../projects/project-parts.js';
import { openChoices, readTime } from './schedule-choices.js';

/** A row of a group: words at the left, what is given at the right. */
export function rowOf(document, label, right, { button = false } = {}) {
  const row = make(document, button ? 'button' : 'div', 'sch-row');
  if (button) row.type = 'button';
  const words = make(document, 'span', 'sch-row-label', label);
  row.append(words, right);
  return row;
}

/**
 * A native field for a time or a day: the phone brings its own wheels. It tells every step (a wheel that stops, the hour before the minute), so it is never drawn anew while it is used: that shut the wheels and
 * took the keyboard away. `onChange` gives the value that holds now.
 */
export function timeField(document, type, value, label, onChange) {
  const input = make(document, 'input', 'sch-when');
  input.type = type;
  input.value = value;
  input.required = true;
  input.setAttribute('aria-label', label);
  let held = value;
  input.addEventListener('change', () => { if (input.value) held = onChange(input.value); });
  // (Left empty, or in the middle of a year: what holds is shown again.)
  input.addEventListener('blur', () => { if (input.value !== held) input.value = held; });
  return input;
}

/** What is chosen, with the arrow of a list. `open(button)` opens it (once: a second press shuts it). */
export function pickButton(document, words, label, open) {
  const button = make(document, 'button', 'sch-pick');
  button.type = 'button';
  button.setAttribute('aria-label', `${label}: ${words}`);
  button.setAttribute('aria-haspopup', 'listbox');
  button.append(make(document, 'span', 'sch-pick-words', words));
  button.insertAdjacentHTML('beforeend', ICONS.chevron(16));
  let list = null;
  button.addEventListener('click', () => {
    if (list) { list.close(); return; }
    button.setAttribute('aria-expanded', 'true');
    list = open(button, () => { list = null; button.removeAttribute('aria-expanded'); }) || null;
  });
  return button;
}

/** A row with a switch: a press anywhere in it turns it. */
export function switchOf(document, label, on, onChange) {
  const knob = make(document, 'span', 'sch-switch');
  const row = rowOf(document, label, knob, { button: true });
  row.setAttribute('role', 'switch');
  row.setAttribute('aria-checked', String(on));
  row.addEventListener('click', () => { const next = row.getAttribute('aria-checked') !== 'true'; row.setAttribute('aria-checked', String(next)); onChange(next); });
  return row;
}

const QUARTERS = Array.from({ length: 96 }, (_, index) => `${String(Math.floor(index / 4)).padStart(2, '0')}:${String((index % 4) * 15).padStart(2, '0')}`);

/**
 * The time on a computer: written by hand ("8:37", "3 pm") or chosen from the quarters of an hour. `zone()`: the time zone it is counted in, shown behind it. `onChange(time)` gives the time that holds now.
 */
export function timeBox(document, { root, value, label, language, zone, onChange }) {
  const box = make(document, 'span', 'sch-time');
  const input = make(document, 'input', 'sch-time-input');
  const where = make(document, 'span', 'sch-time-zone');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-label', label);
  input.setAttribute('aria-expanded', 'false');
  box.append(input, where);
  box.insertAdjacentHTML('beforeend', ICONS.chevron(16));
  let held = value;
  let written = false;
  let list = null;
  const show = () => { written = false; input.value = timeLabel(held, language); where.textContent = `[${zoneLabel(zone(), language)}]`; };
  const take = (time) => { if (time) held = onChange(time); show(); };
  const open = () => {
    if (list) return;
    // (A time between the quarters stands among them while it holds.)
    const times = QUARTERS.includes(held) ? QUARTERS : [...QUARTERS, held].sort();
    input.setAttribute('aria-expanded', 'true');
    box.classList.add('is-open');
    list = openChoices({ document, root, anchor: box, typed: true, current: held, groups: [{ items: times.map((time) => ({ value: time, label: timeLabel(time, language) })) }], onPick: take, onClose: () => { list = null; input.setAttribute('aria-expanded', 'false'); box.classList.remove('is-open'); } });
  };
  box.addEventListener('pointerdown', (event) => { if (event.target !== input) event.preventDefault(); });
  box.addEventListener('click', () => { input.focus(); open(); });
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => { written = true; open(); const time = readTime(input.value); if (time) list?.show(time); });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && written) { event.preventDefault(); take(readTime(input.value)); list?.close(); return; }
    if (event.key === 'Escape' && (list || written)) { event.preventDefault(); event.stopPropagation(); list?.close(); show(); return; }
    if (list?.onKey(event)) return;
    if (['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) { event.preventDefault(); open(); }
  });
  input.addEventListener('blur', () => { list?.close(); if (written) take(readTime(input.value)); });
  show();
  return box;
}
