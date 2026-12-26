import assert from 'node:assert/strict';
import test from 'node:test';

import { asksToSchedule } from '../src/app/runtime/schedule/schedule-intent.js';

test('words that ask for a task at a set time, in the five languages', () => {
  for (const text of ['每天早上八點幫我查氣象然後整理給我', '每週一寄一份報告給我', '提醒我明天晚上七點吃藥', '每兩小時檢查一次信箱', '幫我設定一個定時任務', '每 3 天幫我看一下價格',
    'every morning at 8 look up the weather for me', 'Remind me tomorrow at seven to take my medicine', 'Send me a weekly report on AI news', 'check my mailbox every 2 hours',
    'Chaque matin, envoie-moi la météo', 'Rappelle-moi demain à 19 h', 'Каждое утро присылай мне погоду', 'Напомни мне завтра в семь', 'Cada mañana dime el tiempo', 'Recuérdame mañana a las siete'])
    assert.equal(asksToSchedule(text), true, text);
});

test('a question about habits, the weather of today or a story is not one', () => {
  for (const text of ['今天天氣如何', '幫我查今天的新聞', '每天喝多少水才夠？', 'What do people eat every morning?', 'look up the weather', 'How often does the train run?', 'Quel temps fait-il ?', 'Какая сегодня погода?', '¿Qué tiempo hace hoy?', ''])
    assert.equal(asksToSchedule(text), false, text);
});
