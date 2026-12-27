// When the background program of a space runs (docs/superpowers/specs/2026-12-27-spaces-design.md, §6): every so many minutes ({ minutes }), or at the times of a scheduled task ({ schedule },
// src/shared/schedule/recurrence.js). Shared by the page and the server: no `window`, no `document`, no storage.

import { nextRun, normalizeSchedule, wallClock } from '../schedule/recurrence.js';

export const LEAST_MINUTES = 5;
const MOST_MINUTES = 7 * 24 * 60;
const MINUTE = 60_000;
const DAY_MINUTES = 24 * 60;

/** The times as they are kept, or null when there are none in what was given. Oftener than every five minutes becomes five minutes. */
export function normalizeJobTimes(input, { timeZone, now }) {
  if (!input || typeof input !== 'object') return null;
  if (input.schedule) {
    const schedule = normalizeSchedule(input.schedule, { timeZone, now });
    return schedule && schedule.freq !== 'once' ? { schedule } : null;
  }
  const minutes = Math.round(Number(input.minutes));
  return Number.isFinite(minutes) && minutes > 0 ? { minutes: Math.min(MOST_MINUTES, Math.max(LEAST_MINUTES, minutes)) } : null;
}

/** The next time after `now` (ms), or null. Minutes that divide a day fall on the clock of the person: every 60 is on the hour. */
export function nextJobTime(times, timeZone, now) {
  if (!times) return null;
  if (times.schedule) return nextRun(times.schedule, timeZone, now);
  const { minutes } = times;
  if (DAY_MINUTES % minutes) return now + minutes * MINUTE;
  const clock = wallClock(now, timeZone);
  const ahead = Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute, clock.second) - Math.floor(now / 1000) * 1000;
  const step = minutes * MINUTE;
  return (Math.floor((now + ahead) / step) + 1) * step - ahead;
}
