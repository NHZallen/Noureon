// How the times of a scheduled task are said in the language of the person: "every day", "tomorrow, 8:00". For the page (the list, the editor, the card in a chat) and the server (what the tool tells the model). The names of the
// days and the way a time is written come from Intl. No browser globals.

import { dateIn } from './recurrence.js';

const WORDS = Object.freeze({
  'zh-TW': { once: '一次', hourly: '每小時', hours: '每 {n} 小時', daily: '每天', dailyN: '每 {n} 天', weekdays: '平日', weekly: '每{days}', weeklyN: '每 {n} 週的{days}', monthly: '每月 {day} 日', monthlyN: '每 {n} 個月的 {day} 日', today: '今天', tomorrow: '明天', dayTime: '{day} {time}', join: '、' },
  en: { once: 'Once', hourly: 'Every hour', hours: 'Every {n} hours', daily: 'Every day', dailyN: 'Every {n} days', weekdays: 'Weekdays', weekly: 'Every {days}', weeklyN: 'Every {n} weeks on {days}', monthly: 'Monthly on day {day}', monthlyN: 'Every {n} months on day {day}', today: 'Today', tomorrow: 'Tomorrow', dayTime: '{day}, {time}' },
  fr: { once: 'Une fois', hourly: 'Toutes les heures', hours: 'Toutes les {n} heures', daily: 'Tous les jours', dailyN: 'Tous les {n} jours', weekdays: 'Du lundi au vendredi', weekly: 'Chaque {days}', weeklyN: 'Toutes les {n} semaines, {days}', monthly: 'Le {day} de chaque mois', monthlyN: 'Le {day}, tous les {n} mois', today: 'Aujourd’hui', tomorrow: 'Demain', dayTime: '{day}, {time}' },
  ru: { once: 'Один раз', hourly: 'Каждый час', hours: 'Раз в {n} ч', daily: 'Каждый день', dailyN: 'Раз в {n} дн.', weekdays: 'По будням', weekly: 'Еженедельно: {days}', weeklyN: 'Раз в {n} нед.: {days}', monthly: 'Каждый месяц, {day}-го числа', monthlyN: 'Раз в {n} мес., {day}-го числа', today: 'Сегодня', tomorrow: 'Завтра', dayTime: '{day}, {time}' },
  es: { once: 'Una vez', hourly: 'Cada hora', hours: 'Cada {n} horas', daily: 'Cada día', dailyN: 'Cada {n} días', weekdays: 'De lunes a viernes', weekly: 'Cada {days}', weeklyN: 'Cada {n} semanas: {days}', monthly: 'El día {day} de cada mes', monthlyN: 'El día {day}, cada {n} meses', today: 'Hoy', tomorrow: 'Mañana', dayTime: '{day}, {time}' }
});

const wordsOf = (language) => WORDS[language] || WORDS.en;
const languageOf = (language) => (WORDS[language] ? language : 'en');
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole));

/** The name of a day of the week (0 is Sunday). @param {number} day @param {string} language @param {'long' | 'short' | 'narrow'} [width] */
export function weekdayName(day, language, width = 'long') {
  // (2023-01-01 was a Sunday.)
  return new Intl.DateTimeFormat(languageOf(language), { weekday: width, timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + day)));
}

/** How often a schedule comes round: "Every day", "Every Monday and Friday". @param {any} schedule @param {string} language */
export function repeatLabel(schedule, language) {
  const words = wordsOf(language);
  const n = Math.max(1, schedule?.every || 1);
  switch (schedule?.freq) {
    case 'hourly': return n === 1 ? words.hourly : fill(words.hours, { n });
    case 'daily': return n === 1 ? words.daily : fill(words.dailyN, { n });
    case 'weekdays': return words.weekdays;
    case 'weekly': {
      // (Monday first, as calendars of most of these languages begin.)
      const names = [...(schedule.days || [])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((day) => weekdayName(day, language));
      const days = 'join' in words ? names.join(words.join) : new Intl.ListFormat(languageOf(language), { style: 'long', type: 'conjunction' }).format(names);
      return n === 1 ? fill(words.weekly, { days }) : fill(words.weeklyN, { n, days });
    }
    case 'monthly': return n === 1 ? fill(words.monthly, { day: schedule.monthDay }) : fill(words.monthlyN, { n, day: schedule.monthDay });
    default: return words.once;
  }
}

/** A time of day ('HH:MM') as it is written in a language: "上午8:00", "8:00 AM". @param {string} time @param {string} language */
export function timeLabel(time, language) {
  const [hour, minute] = String(time || '0:0').split(':').map(Number);
  return new Intl.DateTimeFormat(languageOf(language), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1, hour, minute)));
}

/** A day and a time near now: "Tomorrow, 8:00 AM", "Fri, Jan 1, 8:00 AM". @param {number} instant @param {{ timeZone: string, language: string, now?: number }} options */
export function whenLabel(instant, { timeZone, language, now = Date.now() }) {
  const words = wordsOf(language);
  const time = new Intl.DateTimeFormat(languageOf(language), { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(instant));
  const day = dateIn(instant, timeZone);
  const name = day === dateIn(now, timeZone) ? words.today
    : day === dateIn(now + 86_400_000, timeZone) ? words.tomorrow
      : new Intl.DateTimeFormat(languageOf(language), { month: 'short', day: 'numeric', weekday: 'short', timeZone, ...(day.slice(0, 4) === dateIn(now, timeZone).slice(0, 4) ? {} : { year: 'numeric' }) }).format(new Date(instant));
  return fill(words.dayTime, { day: name, time });
}

/** The name of a chat that holds one run: "News of the day · Dec 27" (`hours`: it runs more than once a day, so with the time). @param {string} title @param {number} instant @param {{ timeZone: string, language?: string, hours?: boolean }} options */
export function datedTitle(title, instant, { timeZone, language = 'en', hours = false }) {
  const date = new Intl.DateTimeFormat(languageOf(language), { month: language === 'zh-TW' ? 'long' : 'short', day: 'numeric', timeZone, ...(hours ? { hour: 'numeric', minute: '2-digit' } : {}) }).format(new Date(instant));
  return `${String(title).slice(0, 160)} · ${date}`;
}

/** The name of a time zone in a language: "台北時間", "Taipei Time" (its id when the language has none). @param {string} timeZone @param {string} language */
export function zoneLabel(timeZone, language) {
  try {
    return new Intl.DateTimeFormat(languageOf(language), { timeZone, timeZoneName: 'longGeneric' }).formatToParts(new Date()).find((part) => part.type === 'timeZoneName')?.value || timeZone;
  } catch { return timeZone; }
}
