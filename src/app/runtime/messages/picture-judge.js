// A model that sees pictures chooses the ones of its panel itself (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §27): our server puts what was found for some words on one
// sheet, small and numbered, and the model that wrote the panel says which of them show the thing. One question for all that is there at that moment, without thinking, with the key of the
// person. Loaded with the first sheet.

import { NOURAS_REQUEST_PURPOSE } from '../nouras/nouras-policy.js';
import { getModelReasoningConfig } from '../shell/model-registry.js';

const QUESTION_CHARS = 600;
const TITLE_CHARS = 80;
const genConfig = { temperature: 0, topP: null, maxTokens: 4096 };

const ASK = `You put pictures from the web in your answer and gave the words to look for. For each search you now see what was found, small, on one sheet, each picture with its number in the corner.
Say which of them to show: those that show the very thing that was looked for, so that somebody who has never seen it knows it by this picture. Best first, at most three. Clear, whole, typical and beautiful is better than dark, cut off or crowded.
Leave out a picture of something else, a logo, a map, a poster or a card with writing (unless that was looked for), and one that only happens to be on such a page. If none is right, give an empty list: no picture is better than a wrong one.
Answer with JSON and nothing else, the number of each search and the numbers of its pictures: {"1":[2,5],"2":[]}`;

/** What is asked: `rows`: [{ find, titles, sheet }]. */
export function partsOf(rows, question = '') {
  return [
    { text: `${ASK}${question ? `\n\nThe person asked: ${question.slice(0, QUESTION_CHARS)}` : ''}` },
    ...rows.flatMap(({ find, titles = [], sheet }, i) => [
      { text: `Search ${i + 1}: "${find}". Found on: ${titles.map((title, at) => `${at + 1} ${String(title || '-').slice(0, TITLE_CHARS)}`).join('; ')}` },
      { inlineData: { mimeType: 'image/jpeg', data: sheet } }
    ])
  ];
}

/** For each row the places (from 0) of the pictures that fit, best first; null when the answer cannot be read. */
export function chosenIn(text, rows) {
  let said = null;
  try { said = JSON.parse(/\{[^{}]*\}/.exec(String(text).replace(/[\s\S]*<\/think>/i, ''))?.[0] || ''); } catch { return null; }
  return rows.map(({ titles }, i) => {
    const list = said[i + 1];
    if (list === undefined) return null;
    return [...new Set([list].flat().map((number) => Number(number) - 1))].filter((at) => Number.isInteger(at) && at >= 0 && at < titles.length);
  });
}

export async function askWhichFit({ streamApiCall, modelInfo, question = '', rows, signal }) {
  let text = '';
  const parts = partsOf(rows, question);
  await streamApiCall(parts, (chunk) => { text += chunk; }, signal, false, {
    modelInfo,
    conversation: { messages: [], astrasId: null, isWebSearchEnabled: false, genConfig },
    historyForApi: [],
    currentMessageForApi: { role: 'user', parts },
    genConfig,
    // The least the model can think: with its own depth it takes half a minute for what it sees at once (measured, §27).
    reasoningEffort: getModelReasoningConfig(modelInfo)?.options?.[0],
    ignoreConversationWebSearch: true,
    skipMemoryContext: true,
    skipConversationSystemContext: true,
    requestPurpose: NOURAS_REQUEST_PURPOSE.BACKGROUND_PANEL
  });
  return chosenIn(text, rows);
}
