// Whether a message may be best answered with something to use: only asked when the person has chosen 「簡潔」 (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §4). The
// Decisions model's judgement counts when there is one (decision-client.js, the question `app`); this word list is what is left without it.

import { findApps } from './app-blocks.js';

const WORDS = [
  // Traditional and simplified Chinese
  /小程式|小工具|小遊戲|遊戲|游戏|計算機|计算器|試算|试算|倒數|倒数|計時器|计时器|碼表|測驗|测验|考考我|出題|出题|互動|互动|模擬|模拟|轉盤|转盘|抽籤|抽签|擲骰|掷骰|記分|计分|習慣表|打卡表|陪我(?:玩|練)|玩一(?:下|局|場)/,
  /\b(?:interactive|calculator|timer|stopwatch|countdown|quiz(?: me)?|flash ?cards?|simulat(?:e|ion|or)|mini ?(?:game|app)|play (?:a|with)|game|tracker|dice|spinner|widget)\b/i,
  /\b(?:interactif|interactive|calculatrice|minuteur|minuterie|chronomètre|compte à rebours|jeu|jouer|simulation|simulateur|cartes mémoire)\b/i,
  /интерактив|калькулятор|таймер|секундомер|обратный отсчёт|обратный отсчет|викторин|игр[ауыеу]|сыграем|симуляц|тренажёр|тренажер|карточк/i,
  /\b(?:interactiv[oa]|calculadora|temporizador|cronómetro|cuenta atrás|cuenta regresiva|juego|jugar|juguemos|simulación|simulador|tarjetas de memoria)\b/i
];

export const mayWantApp = (text) => WORDS.some((words) => words.test(String(text || '')));

/** Whether an answer of the conversation has an app in it: the person may go on about it ("make it three people"). */
export const conversationHasApp = (history = []) => (Array.isArray(history) ? history : [])
  .some((message) => message?.role === 'model' && (message.parts || []).some((part) => typeof part?.text === 'string' && part.text.includes('```ui') && findApps(part.text).length > 0));
