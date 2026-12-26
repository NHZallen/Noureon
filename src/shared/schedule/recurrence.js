// When a scheduled task runs (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §2): the page and the server count with this same code, so what the page says ("tomorrow, 8:00") is what the
// server does. A schedule is { freq, every, days, monthDay, time, date }:
//   freq      'once', 'hourly', 'daily', 'weekdays' (Monday to Friday), 'weekly' or 'monthly'
//   every     every how many hours, days, weeks or months (1 when it is not said)
//   days      for 'weekly': the days of the week, 0 (Sunday) to 6
//   monthDay  for 'monthly': 1 to 31 (a month that is shorter runs on its last day)
//   time      'HH:MM', the time of day in the time zone of the task (for 'hourly', the time the hours are counted from)
//   date      'YYYY-MM-DD': for 'once' the day it runs; for the others the day it is counted from (every second week from here)
// The clock is the one of the time zone (a name such as "Asia/Taipei"): 8:00 stays 8:00 when the clocks change. No browser globals.

export const FREQUENCIES = Object.freeze(['once', 'hourly', 'daily', 'weekdays', 'weekly', 'monthly']);
export const MAX_EVERY = 99;
const HOUR = 3_600_000;
const DAY = 86_400_000;

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE = /^(\d{4})-(\d\d)-(\d\d)$/;

const formats = new Map();
function formatOf(timeZone) {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    formats.set(timeZone, format);
  }
  return format;
}

/** Whether the name is a time zone this machine knows. @param {unknown} timeZone */
export function isTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone || timeZone.length > 80) return false;
  try {
    formatOf(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** The clock and the calendar of a time zone at an instant (ms). @param {number} instant @param {string} timeZone */
export function wallClock(instant, timeZone) {
  const parts = Object.fromEntries(formatOf(timeZone).formatToParts(new Date(instant)).map((part) => [part.type, Number(part.value)]));
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute, second: parts.second };
}

// The days are counted as days since 1970 (a day has no time zone here), so that adding days and asking the day of the week need no clock.
const dayNumber = (year, month, day) => Math.round(Date.UTC(year, month - 1, day) / DAY);
const dayParts = (number) => {
  const date = new Date(number * DAY);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
};
// (1970-01-01 was a Thursday.)
const weekdayOf = (number) => (((number + 4) % 7) + 7) % 7;
const mondayOf = (number) => number - ((weekdayOf(number) + 6) % 7);
const daysInMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** The instant (ms) at which the clock of a time zone shows this day and time. A time that is skipped when the clocks go forward is the moment they do; one that comes twice is the first. */
function instantOf(number, hour, minute, timeZone) {
  const { year, month, day } = dayParts(number);
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  const offsetAt = (instant) => {
    const clock = wallClock(instant, timeZone);
    return Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second) - Math.floor(instant / 1000) * 1000;
  };
  // Tried with the offset of the day before and of the day after: around a change of the clocks they differ.
  const found = [offsetAt(wanted - DAY), offsetAt(wanted + DAY)].map((offset) => wanted - offset);
  const right = found.filter((instant) => instant + offsetAt(instant) === wanted);
  return right.length ? Math.min(...right) : Math.max(...found);
}

const parseDate = (value) => {
  const match = DATE.exec(String(value || ''));
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 2000 || year > 2200 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return dayNumber(year, month, day);
};

/** 'YYYY-MM-DD' of an instant in a time zone. @param {number} instant @param {string} timeZone */
export function dateIn(instant, timeZone) {
  const { year, month, day } = wallClock(instant, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** 'HH:MM' of an instant in a time zone. @param {number} instant @param {string} timeZone */
export function timeIn(instant, timeZone) {
  const { hour, minute } = wallClock(instant, timeZone);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * A schedule with only what belongs to it, or null when it says no time that can be counted. What is left out is filled in from `now`: the day it is counted from is today, the day of the week and
 * of the month are today's.
 * @param {any} value @param {{ timeZone: string, now?: number }} options
 */
export function normalizeSchedule(value, { timeZone, now = Date.now() }) {
  if (!value || typeof value !== 'object' || !FREQUENCIES.includes(value.freq) || !isTimeZone(timeZone)) return null;
  if (!TIME.test(String(value.time || ''))) return null;
  const today = dateIn(now, timeZone);
  const date = parseDate(value.date) === null ? (value.freq === 'once' ? '' : today) : String(value.date);
  if (!date) return null;
  const freq = value.freq;
  const every = freq === 'once' || freq === 'weekdays' ? 1 : Math.min(MAX_EVERY, Math.max(1, Math.round(Number(value.every) || 1)));
  const schedule = { freq, every, time: String(value.time), date };
  if (freq === 'weekly') {
    const days = [...new Set((Array.isArray(value.days) ? value.days : []).map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort((a, b) => a - b);
    return { ...schedule, days: days.length ? days : [weekdayOf(Number(parseDate(date)))] };
  }
  if (freq === 'monthly') {
    const monthDay = Math.round(Number(value.monthDay));
    return { ...schedule, monthDay: monthDay >= 1 && monthDay <= 31 ? monthDay : dayParts(Number(parseDate(date))).day };
  }
  return schedule;
}

/**
 * The next time (ms) after `after` that a schedule comes round, or null when it does not (a task that runs once and is past). `schedule` as `normalizeSchedule` gives it.
 * @param {any} schedule @param {string} timeZone @param {number} after
 * @returns {number | null}
 */
export function nextRun(schedule, timeZone, after) {
  const [, hourText, minuteText] = TIME.exec(schedule.time) || [];
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const start = parseDate(schedule.date);
  if (start === null || hourText === undefined) return null;
  const at = (number) => instantOf(number, hour, minute, timeZone);
  if (schedule.freq === 'once') {
    const instant = at(start);
    return instant > after ? instant : null;
  }
  const every = Math.max(1, schedule.every || 1);
  if (schedule.freq === 'hourly') {
    const first = at(start);
    if (first > after) {
      // Counted from a time later today: the hours before it belong to the same row (every hour at :30 does not wait for the evening).
      const steps = Math.floor((first - after - 1) / (every * HOUR));
      return first - steps * every * HOUR;
    }
    return first + (Math.floor((after - first) / (every * HOUR)) + 1) * every * HOUR;
  }
  const clock = wallClock(after, timeZone);
  const today = dayNumber(clock.year, clock.month, clock.day);
  if (schedule.freq === 'monthly') {
    const from = dayParts(start);
    for (let step = 0; step <= every + 1; step += 1) {
      const index = Math.max(clock.year * 12 + clock.month - 1, from.year * 12 + from.month - 1) + step;
      if ((index - (from.year * 12 + from.month - 1)) % every !== 0) continue;
      const year = Math.floor(index / 12);
      const month = (index % 12) + 1;
      const number = dayNumber(year, month, Math.min(schedule.monthDay, daysInMonth(year, month)));
      const instant = at(number);
      if (number >= start && instant > after) return instant;
    }
    return null;
  }
  const fits = (number) => {
    if (schedule.freq === 'weekdays') return weekdayOf(number) >= 1 && weekdayOf(number) <= 5;
    if (schedule.freq === 'weekly') return schedule.days.includes(weekdayOf(number)) && ((mondayOf(number) - mondayOf(start)) / 7) % every === 0;
    return (number - start) % every === 0;
  };
  const begin = Math.max(today, start);
  for (let number = begin; number <= begin + 7 * every + 7; number += 1) {
    if (!fits(number)) continue;
    const instant = at(number);
    if (instant > after) return instant;
  }
  return null;
}
