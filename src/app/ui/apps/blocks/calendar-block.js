// A month to look at and to choose a day from. A day is a text like 2026-12-24.

import { tone } from './colours.js';
import { button, clamp, el, flag, headline, MARKS, mark } from './dom.js';

const two = (number) => String(number).padStart(2, '0');

export function calendar(app) {
  const dom = el('div', 'aa-month');
  const head = el('div', 'aa-month-head');
  const [name, back, on, week, days] = [headline('aa-month-name', 4), button('aa-month-turn'), button('aa-month-turn'), el('div', 'aa-week'), el('div', 'aa-days')];
  back.append(mark(MARKS.back));
  on.append(mark(MARKS.on));
  back.setAttribute('aria-label', app.words.monthBefore);
  on.setAttribute('aria-label', app.words.monthAfter);
  head.append(name, back, on);
  dom.append(head, week, days);
  const inWords = (options, ...date) => new Intl.DateTimeFormat(app.language, { timeZone: 'UTC', ...options }).format(Date.UTC(...date));
  // A week starts on Sunday where the page's Chinese and English are read, on Monday in the others.
  const first = /^(?:zh|en)/.test(app.language) ? 0 : 1;
  week.append(...Array.from({ length: 7 }, (_, i) => el('span', '', inWords({ weekday: 'narrow' }, 2023, 0, 1 + first + i))));

  let p = {};
  let [year, month] = [0, 0];
  let asked = null;
  const paint = () => {
    const now = new Date();
    const today = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
    const marks = Array.isArray(p.marks) ? Object.fromEntries(p.marks.map((day) => [day, true])) : p.marks || {};
    const chosen = [].concat(p.value ?? []);
    const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    name.textContent = inWords({ year: 'numeric', month: 'long' }, year, month, 1);
    while (days.childElementCount > count) days.lastElementChild.remove();
    while (days.childElementCount < count) days.append(button('aa-day'));
    [...days.children].forEach((node, i) => {
      const day = `${year}-${two(month + 1)}-${two(i + 1)}`;
      node.textContent = i + 1;
      node.style.gridColumnStart = i ? '' : ((new Date(Date.UTC(year, month, 1)).getUTCDay() - first + 7) % 7) + 1;
      node.setAttribute('aria-pressed', String(chosen.includes(day)));
      node.setAttribute('aria-label', inWords({ month: 'long', day: 'numeric', weekday: 'long' }, year, month, i + 1));
      flag(node, 'today', day === today);
      flag(node, 'dot', marks[day]);
      node.style.setProperty('--dot', typeof marks[day] === 'string' ? tone(marks[day], 'var(--aa-accent)') : 'var(--aa-accent)');
      node.disabled = !p.onChange;
      node.onclick = () => app.press(p.onChange, day);
    });
  };
  const turn = (by) => {
    const next = new Date(Date.UTC(year, month + by, 1));
    [year, month] = [next.getUTCFullYear(), next.getUTCMonth()];
    paint();
  };
  back.onclick = () => turn(-1);
  on.onclick = () => turn(1);
  return {
    dom,
    set: (props) => {
      p = props;
      // The person turns the pages; only a month the program names anew turns them too.
      const wanted = String(p.month || [].concat(p.value ?? [])[0] || '').slice(0, 7);
      if (wanted !== asked) {
        asked = wanted;
        const found = /^(\d{4})-(\d{1,2})/.exec(wanted);
        const now = new Date();
        [year, month] = found ? [Number(found[1]), clamp(Number(found[2]) - 1, 0, 11)] : [now.getFullYear(), now.getMonth()];
      }
      paint();
    }
  };
}
