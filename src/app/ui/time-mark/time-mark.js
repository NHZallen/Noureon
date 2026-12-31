// The time above a message that comes an hour or more after the one before it (Allen, 2026-12-31): a chat shows when it was taken up again, and no time under every reply. The first message of a chat has none,
// and neither has a reply under its question, however long it took. The result of a scheduled task says when it ran in the same words (ui/schedule/schedule-marks.js), so it has no mark of its own.
// The words are those of ChatGPT: "today", "yesterday" and the day of the week for the days just gone, the date before that, and then the time.

import { html } from '../dom/safe-html.js';

const GAP_MS = 60 * 60 * 1000;
const DAY_MS = 24 * GAP_MS;

// (A message that came without a time has the beginning of 1970, or none.)
const timeOf = (message) => Math.max(0, Date.parse(message?.createdAt || '') || 0);

/** The moment to show above `message` (ms), or 0 for none. `before`: the message above it. */
export function markedTime(before, message) {
  const [then, at] = [timeOf(before), timeOf(message)];
  if (!then || !at || at - then < GAP_MS) return 0;
  if (message.metadata?.scheduledTask || (message.role !== 'user' && before.role === 'user')) return 0;
  return at;
}

const startOfDay = (at) => new Date(at).setHours(0, 0, 0, 0);

/** { day: "Today", time: "7:32 AM" } */
export function timeWords(at, language, now = Date.now()) {
  const say = (options) => new Intl.DateTimeFormat(language, options).format(at);
  // (Rounded: a day on which the clocks are changed is an hour longer or shorter.)
  const ago = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);
  const day = ago === 0 || ago === 1 ? new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(-ago, 'day')
    : ago > 1 && ago < 7 ? say({ weekday: 'long' })
      : say({ month: 'long', day: 'numeric', ...(new Date(at).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) });
  // Chinese has a word for every part of the day (清晨7:32); the others say AM and PM, or count to 24.
  return { day: day.charAt(0).toLocaleUpperCase(language) + day.slice(1), time: say({ hour: 'numeric', minute: '2-digit', ...(/^zh/.test(language || '') ? { dayPeriod: 'short' } : {}) }) };
}

const insideOf = (at, language, now) => {
  const { day, time } = timeWords(at, language, now);
  return html`<span class="time-mark-day">${day}</span> ${time}`;
};

/** A time as markup ('' for one that is none). `className`: of the place it stands in. */
export function timeHTML(at, language, className) {
  const time = new Date(at);
  return Number.isNaN(time.getTime()) ? '' : String(html`<time class="time-mark ${className}" datetime="${time.toISOString()}">${insideOf(time.getTime(), language)}</time>`);
}

/** The mark of a message as markup ('' for none). One that is not among `messages` (yet) stands after the last of them. */
export function timeMarkHTML({ messages = [], message, language }) {
  const index = messages.indexOf(message);
  const at = markedTime(messages[index < 0 ? messages.length - 1 : index - 1], message);
  return at ? timeHTML(at, language, 'message-time-mark') : '';
}

/** The page may stay open over midnight: what was "today" is said anew then, and when the page is looked at again. */
export function keepTimeMarksCurrent({ document, getLanguage }) {
  const win = document.defaultView;
  if (!win?.setTimeout) return;
  let day = startOfDay(Date.now());
  let timer = 0;
  const look = () => {
    win.clearTimeout(timer);
    timer = win.setTimeout(look, new Date().setHours(24, 0, 1, 0) - Date.now());
    timer?.unref?.();
    if (startOfDay(Date.now()) === day) return;
    day = startOfDay(Date.now());
    for (const mark of document.querySelectorAll('time.time-mark')) mark.innerHTML = String(insideOf(Date.parse(mark.getAttribute('datetime')), getLanguage()));
  };
  look();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
}
