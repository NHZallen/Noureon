// Whether a message asks, in words, for something to be done later or again and again ("every morning at eight look up the weather for me", "提醒我明天七點吃藥"): the model then makes a scheduled task
// (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §5). Needed only for a model whose own search cannot stand beside a tool. A time that comes back and somebody asked to do something: a
// question about habits ("what do people eat every morning?") is not one. Pure.

const TIMES = [
  /每(?:個|个|隔)?(?:天|日|早|晚|週|周|月|年|小時|小时|星期|禮拜|礼拜|平日|\s*(?:\d+|[一二兩两三四五六七八九十半]+)\s*(?:個|个)?\s*(?:天|日|週|周|月|小時|小时|分鐘|分钟|星期|禮拜|礼拜))|平日|定時|定时|固定時間|固定时间|排程/,
  /\b(?:every|each)\s+(?:single\s+|other\s+|\d+\s+)?(?:day|morning|afternoon|evening|night|week|weekday|weekend|month|hour|hours|days|weeks|months|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\b(?:daily|weekly|monthly|hourly)\b|\bon a schedule\b/i,
  /\b(?:chaque|tou(?:s|tes) les)\s+(?:\d+\s+)?(?:jours?|matins?|soirs?|semaines?|mois|heures?|lundis?|mardis?|mercredis?|jeudis?|vendredis?|samedis?|dimanches?)/i,
  /кажд(?:ый|ую|ое|ые)\s+(?:\d+\s+)?(?:день|утро|вечер|недел|месяц|час|понедельник|вторник|сред|четверг|пятниц|суббот|воскресень)|ежедневно|еженедельно|ежемесячно|по будням/i,
  /\b(?:cada|todos los|todas las)\s+(?:\d+\s+)?(?:días?|mañanas?|noches?|tardes?|semanas?|mes(?:es)?|horas?|lunes|martes|miércoles|jueves|viernes|sábados?|domingos?)/i
];
const ASKS = [
  /幫我|帮我|給我|给我|替我|為我|为我|通知|提醒|告訴我|告诉我|傳|寄|整理|檢查|检查|查一下|看一下|產生|报告|報告|彙整|摘要|追蹤|追踪|監控|监控/,
  /\b(?:tell|send|give|remind|check|look|make|write|summari[sz]e|report|notify|e-?mail|track|watch|monitor|prepare|find|search|let me know)\b/i,
  /\b(?:dis|envoie|envoyer|donne|rappelle|vérifie|regarde|fais|écris|résume|préviens|surveille|cherche|prépare)\b/i,
  /(?:скажи|присылай|пришли|дай|напомин|напомни|проверяй|проверь|смотри|сделай|пиши|напиши|сообщай|следи|ищи|готовь)/i,
  /\b(?:dime|envíame|manda|mándame|dame|recuérdame|revisa|mira|haz|escribe|resume|avísame|vigila|busca|prepara)/i
];
// A reminder is one whatever the time is called ("remind me tomorrow at seven").
const REMINDER = /提醒我|\bremind me\b|\brappelle(?:-| )moi\b|напомни(?:те)?\s+мне|\brecuérdame\b|\b(?:schedule|set up)\s+(?:a|an|the)\s+(?:task|reminder|report)|(?:設|设|建|加|開|开|新增)(?:定|立|一)?(?:個|个)?\s*(?:定時|定时|排程|提醒)/i;

/** True when the words ask for a task at a set time. @param {string} text */
export function asksToSchedule(text) {
  const value = String(text ?? '').slice(0, 2000);
  return REMINDER.test(value) || (TIMES.some((pattern) => pattern.test(value)) && ASKS.some((pattern) => pattern.test(value)));
}
