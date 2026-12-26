// The scheduled tasks that are suggested to a person whose chats say nothing yet (runtime/schedule/schedule-suggestions.js makes the others), in the five languages.

import { normalizeSchedule } from '../../../shared/schedule/recurrence.js';

export const SCHEDULE_IDEAS = {
  'zh-TW': {
    news: '每日新聞重點', newsLine: '早上看完今天最重要的五件事', newsPrompt: '查今天最重要的五則新聞（台灣和國際都要），每則用兩句話說明發生什麼、為什麼重要，附上來源連結。',
    mail: '信箱摘要', mailLine: '整理未讀的重要信件和要回的事', mailPrompt: '看我信箱裡昨天到現在的未讀信件，挑出重要的，列出每封要我做什麼、什麼時候前要做。廣告和通知信不用列。',
    week: '下週安排', weekLine: '週日晚上整理下一週的行程', weekPrompt: '看我行事曆下週的行程，依日期列出來，標出撞在一起或太趕的，再提醒我需要先準備的事。',
    word: '每天學一點英文', wordLine: '五個實用單字，附例句和小測驗', wordPrompt: '教我五個日常工作用得到的英文單字或片語，每個附意思、一個例句和中文翻譯，最後出三題小測驗。不要跟這則對話裡教過的重複。'
  },
  en: {
    news: 'Daily news brief', newsLine: 'The five things that matter this morning', newsPrompt: 'Look up the five most important news stories of today, at home and abroad. For each, say in two sentences what happened and why it matters, with a link to the source.',
    mail: 'Mailbox summary', mailLine: 'The unread mails that need something from you', mailPrompt: 'Go through my unread mails since yesterday, pick out the important ones and list for each what I have to do and by when. Leave out ads and notifications.',
    week: 'The week ahead', weekLine: 'Next week’s plans, sorted on Sunday evening', weekPrompt: 'Look at my calendar for next week, list the events day by day, point out what overlaps or is too tight, and remind me of what I should prepare.',
    word: 'A little Spanish each day', wordLine: 'Five useful words, examples and a quiz', wordPrompt: 'Teach me five Spanish words or phrases that are useful every day, each with its meaning, an example sentence and a translation, and end with a quiz of three questions. Do not repeat what was taught in this chat before.'
  },
  fr: {
    news: 'L’essentiel du jour', newsLine: 'Les cinq nouvelles qui comptent ce matin', newsPrompt: 'Cherche les cinq nouvelles les plus importantes du jour, en France et dans le monde. Pour chacune, dis en deux phrases ce qui s’est passé et pourquoi c’est important, avec un lien vers la source.',
    mail: 'Résumé des e-mails', mailLine: 'Les messages non lus qui attendent une réponse', mailPrompt: 'Parcours mes e-mails non lus depuis hier, retiens les importants et indique pour chacun ce que je dois faire et pour quand. Laisse de côté les publicités et les notifications.',
    week: 'La semaine à venir', weekLine: 'Le programme de la semaine, le dimanche soir', weekPrompt: 'Regarde mon agenda de la semaine prochaine, liste les rendez-vous jour par jour, signale ce qui se chevauche ou est trop serré, et rappelle-moi ce que je dois préparer.',
    word: 'Un peu d’anglais par jour', wordLine: 'Cinq mots utiles, des exemples et un quiz', wordPrompt: 'Apprends-moi cinq mots ou expressions d’anglais utiles au quotidien, chacun avec son sens, une phrase d’exemple et sa traduction, puis termine par un quiz de trois questions. Ne répète pas ce qui a déjà été vu dans cette conversation.'
  },
  ru: {
    news: 'Главное за день', newsLine: 'Пять важных новостей к утру', newsPrompt: 'Найди пять самых важных новостей сегодняшнего дня, в стране и в мире. О каждой скажи в двух предложениях, что произошло и почему это важно, со ссылкой на источник.',
    mail: 'Сводка почты', mailLine: 'Непрочитанные письма, на которые нужно ответить', mailPrompt: 'Просмотри мои непрочитанные письма со вчерашнего дня, выбери важные и для каждого напиши, что от меня нужно и к какому сроку. Рекламу и уведомления не перечисляй.',
    week: 'Неделя впереди', weekLine: 'Планы на неделю, в воскресенье вечером', weekPrompt: 'Посмотри мой календарь на следующую неделю, перечисли события по дням, отметь, что пересекается или идёт слишком плотно, и напомни, что нужно подготовить.',
    word: 'Английский понемногу', wordLine: 'Пять полезных слов, примеры и тест', wordPrompt: 'Научи меня пяти английским словам или выражениям, полезным каждый день: значение, пример и перевод, а в конце тест из трёх вопросов. Не повторяй то, что уже было в этом чате.'
  },
  es: {
    news: 'Resumen de noticias', newsLine: 'Las cinco cosas que importan esta mañana', newsPrompt: 'Busca las cinco noticias más importantes de hoy, del país y del mundo. De cada una, di en dos frases qué pasó y por qué importa, con un enlace a la fuente.',
    mail: 'Resumen del correo', mailLine: 'Los correos sin leer que te piden algo', mailPrompt: 'Revisa mis correos sin leer desde ayer, elige los importantes y di de cada uno qué tengo que hacer y para cuándo. Deja fuera la publicidad y las notificaciones.',
    week: 'La semana que viene', weekLine: 'Los planes de la semana, el domingo por la noche', weekPrompt: 'Mira mi calendario de la próxima semana, enumera los eventos día por día, señala lo que se solapa o va muy justo y recuérdame lo que debo preparar.',
    word: 'Un poco de inglés al día', wordLine: 'Cinco palabras útiles, ejemplos y un test', wordPrompt: 'Enséñame cinco palabras o expresiones de inglés útiles para el día a día, cada una con su significado, una frase de ejemplo y su traducción, y termina con un test de tres preguntas. No repitas lo que ya se vio en este chat.'
  }
};

/** The general suggestions, as those a model makes: [{ emoji, title, description, prompt, schedule }]. */
export function generalIdeas(language, timeZone, now = Date.now()) {
  const words = SCHEDULE_IDEAS[language] || SCHEDULE_IDEAS.en;
  return [
    ['news', '📰', { freq: 'daily', time: '08:00' }],
    ['mail', '📬', { freq: 'weekdays', time: '09:00' }],
    ['week', '🗓️', { freq: 'weekly', days: [0], time: '20:00' }],
    ['word', '📚', { freq: 'daily', time: '21:00' }]
  ].map(([key, emoji, schedule]) => ({ emoji, title: words[key], description: words[`${key}Line`], prompt: words[`${key}Prompt`], schedule: normalizeSchedule(schedule, { timeZone, now }) }));
}
