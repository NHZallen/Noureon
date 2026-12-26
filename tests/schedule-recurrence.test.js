import assert from 'node:assert/strict';
import test from 'node:test';

import { dateIn, isTimeZone, nextRun, normalizeSchedule, timeIn, wallClock } from '../src/shared/schedule/recurrence.js';

const TAIPEI = 'Asia/Taipei';
const NEW_YORK = 'America/New_York';
const at = (text) => Date.parse(text);
const iso = (instant) => (instant === null ? null : new Date(instant).toISOString().replace('.000Z', 'Z'));
/** The next `count` times of a schedule, as UTC. */
const times = (value, timeZone, from, count = 3) => {
  const schedule = normalizeSchedule(value, { timeZone, now: at(from) });
  const found = [];
  let after = at(from);
  for (let index = 0; index < count; index += 1) {
    after = nextRun(schedule, timeZone, after);
    found.push(iso(after));
    if (after === null) break;
  }
  return found;
};

test('every day at eight in the morning of the person, not of the server', () => {
  assert.deepEqual(times({ freq: 'daily', time: '08:00' }, TAIPEI, '2026-12-26T11:40:00Z'), ['2026-12-27T00:00:00Z', '2026-12-28T00:00:00Z', '2026-12-29T00:00:00Z']);
  // Asked a minute before: it is today's.
  assert.equal(times({ freq: 'daily', time: '08:00' }, TAIPEI, '2026-12-25T23:59:00Z', 1)[0], '2026-12-26T00:00:00Z');
  // Asked at that very moment: the next one.
  assert.equal(times({ freq: 'daily', time: '08:00' }, TAIPEI, '2026-12-26T00:00:00Z', 1)[0], '2026-12-27T00:00:00Z');
});

test('every third day is counted from the day it was made', () => {
  assert.deepEqual(times({ freq: 'daily', every: 3, time: '08:00', date: '2026-12-26' }, TAIPEI, '2026-12-27T03:00:00Z'), ['2026-12-29T00:00:00Z', '2027-01-01T00:00:00Z', '2027-01-04T00:00:00Z']);
});

test('once: the day and time it was set for, and nothing after that', () => {
  assert.deepEqual(times({ freq: 'once', time: '19:00', date: '2026-12-27' }, TAIPEI, '2026-12-26T11:40:00Z'), ['2026-12-27T11:00:00Z', null]);
  assert.equal(normalizeSchedule({ freq: 'once', time: '19:00' }, { timeZone: TAIPEI }), null);
});

test('the working days leave out Saturday and Sunday', () => {
  // 2026-12-26 is a Saturday.
  assert.deepEqual(times({ freq: 'weekdays', time: '09:00' }, TAIPEI, '2026-12-25T02:00:00Z'), ['2026-12-28T01:00:00Z', '2026-12-29T01:00:00Z', '2026-12-30T01:00:00Z']);
});

test('every week on the days chosen, and every second week', () => {
  assert.deepEqual(times({ freq: 'weekly', days: [5, 1], time: '18:30' }, TAIPEI, '2026-12-26T00:00:00Z'), ['2026-12-28T10:30:00Z', '2027-01-01T10:30:00Z', '2027-01-04T10:30:00Z']);
  assert.deepEqual(times({ freq: 'weekly', every: 2, days: [1], time: '08:00', date: '2026-12-21' }, TAIPEI, '2026-12-22T00:00:00Z', 2), ['2027-01-04T00:00:00Z', '2027-01-18T00:00:00Z']);
  // No day named: the day it was made.
  assert.deepEqual(normalizeSchedule({ freq: 'weekly', time: '08:00' }, { timeZone: TAIPEI, now: at('2026-12-26T00:00:00Z') }).days, [6]);
});

test('the 31st is the last day of a shorter month', () => {
  assert.deepEqual(times({ freq: 'monthly', monthDay: 31, time: '08:00' }, TAIPEI, '2027-01-15T00:00:00Z', 4), ['2027-01-31T00:00:00Z', '2027-02-28T00:00:00Z', '2027-03-31T00:00:00Z', '2027-04-30T00:00:00Z']);
  assert.deepEqual(times({ freq: 'monthly', every: 3, monthDay: 1, time: '08:00', date: '2026-12-26' }, TAIPEI, '2026-12-26T00:00:00Z', 2), ['2027-03-01T00:00:00Z', '2027-06-01T00:00:00Z']);
});

test('every hour at the minute that was set, counted from the first time', () => {
  assert.deepEqual(times({ freq: 'hourly', time: '21:30', date: '2026-12-26' }, TAIPEI, '2026-12-26T11:40:00Z'), ['2026-12-26T12:30:00Z', '2026-12-26T13:30:00Z', '2026-12-26T14:30:00Z']);
  assert.deepEqual(times({ freq: 'hourly', every: 6, time: '08:00', date: '2026-12-26' }, TAIPEI, '2026-12-26T01:00:00Z'), ['2026-12-26T06:00:00Z', '2026-12-26T12:00:00Z', '2026-12-26T18:00:00Z']);
});

test('when the clocks change, eight o\'clock stays eight o\'clock', () => {
  // New York goes forward on 2027-03-14 and back on 2027-11-07.
  assert.deepEqual(times({ freq: 'daily', time: '08:00' }, NEW_YORK, '2027-03-13T00:00:00Z', 2), ['2027-03-13T13:00:00Z', '2027-03-14T12:00:00Z']);
  assert.deepEqual(times({ freq: 'daily', time: '08:00' }, NEW_YORK, '2027-11-06T00:00:00Z', 2), ['2027-11-06T12:00:00Z', '2027-11-07T13:00:00Z']);
  // 2:30 does not exist on the day they go forward: it runs once that night, an hour late by the clock, and the next day at 2:30 again.
  assert.deepEqual(times({ freq: 'daily', time: '02:30' }, NEW_YORK, '2027-03-13T12:00:00Z', 2), ['2027-03-14T07:30:00Z', '2027-03-15T06:30:00Z']);
  // 1:30 comes twice on the day they go back: it runs at the first one only.
  assert.deepEqual(times({ freq: 'daily', time: '01:30' }, NEW_YORK, '2027-11-07T00:00:00Z', 2), ['2027-11-07T05:30:00Z', '2027-11-08T06:30:00Z']);
});

test('what makes no sense is not a schedule', () => {
  const options = { timeZone: TAIPEI, now: at('2026-12-26T00:00:00Z') };
  for (const value of [null, {}, { freq: 'sometimes', time: '08:00' }, { freq: 'daily' }, { freq: 'daily', time: '24:00' }, { freq: 'daily', time: '8' }, { freq: 'once', time: '08:00', date: '2026-02-30' }]) assert.equal(normalizeSchedule(value, options), null);
  assert.equal(normalizeSchedule({ freq: 'daily', time: '08:00' }, { timeZone: 'Moon/Base' }), null);
  assert.equal(normalizeSchedule({ freq: 'daily', every: 0, time: '08:00' }, options).every, 1);
  assert.equal(normalizeSchedule({ freq: 'daily', every: 5000, time: '08:00' }, options).every, 99);
  assert.equal(isTimeZone('Asia/Taipei'), true);
  assert.equal(isTimeZone(''), false);
});

test('the day and the time of a place', () => {
  const instant = at('2026-12-26T16:05:00Z');
  assert.equal(dateIn(instant, TAIPEI), '2026-12-27');
  assert.equal(timeIn(instant, TAIPEI), '00:05');
  assert.equal(wallClock(instant, NEW_YORK).hour, 11);
});
