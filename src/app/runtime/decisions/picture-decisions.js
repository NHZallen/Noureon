// The question put to the Decisions API about pictures that were found on the web for an interactive panel (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §27): our server
// puts them on one sheet, small and numbered; of each it is asked whether it shows what was looked for, and of all of them which is the best. Typed questions, so the answer is there in a
// fraction of the time a model that writes needs. How a picture travels: openrouter.ai/docs/guides/community/multimodal-decisions, aistudio.google.com/docs/decisions-api#media.

import { DECISION_MODEL } from './decision-client.js';

/** From here on a picture shows what was looked for. */
const SHOWS = 0.5;
const COLUMNS = 3;
const TITLE_CHARS = 80;
const PLACES = ['left', 'middle', 'right'];

const clip = (text, length) => { const value = String(text ?? '').replace(/\s+/g, ' ').trim(); return value.length > length ? `${value.slice(0, length)}…` : value; };
const placeOf = (at, all) => `the picture with the number ${at + 1} in its corner (${all > COLUMNS ? `${at < COLUMNS ? 'upper' : 'lower'} row, ` : ''}${PLACES[at % COLUMNS]})`;

/** `titles`: the title of the page each picture is from, in the order of the sheet (a JPEG as base64). */
export function buildPictureDecisionRequest({ find, titles = [], sheet, model = DECISION_MODEL } = {}) {
  if (!find || !sheet || !titles.length) return null;
  const wanted = `"${clip(find, 160)}"`;
  const places = titles.map((_title, at) => placeOf(at, titles.length));
  return {
    model,
    state: [
      `Pictures were looked for on the web with the words ${wanted}, to show somebody what that looks like. The ${titles.length} that were found are on this sheet, each with its number in the corner.`,
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${sheet}` } },
      `The pages they are from: ${titles.map((title, at) => `${at + 1} ${clip(title, TITLE_CHARS) || '-'}`).join('; ')}`
    ],
    questions: {
      ...Object.fromEntries(places.map((place, at) => [`shows_${at + 1}`, { type: 'noul', instructions: `Look at ${place}: it is a picture of ${wanted} itself, so that somebody who has never seen it would know it by this picture. It is not if it shows something else, only a small detail, or is a logo, a map, a poster or a card with writing (unless that is what was looked for).` }])),
      // Google takes no choice of one.
      ...(places.length > 1 ? { best: { type: 'choice', instructions: `Which of the pictures shows ${wanted} best? Clear, whole, typical and beautiful is better than dark, cut off or crowded.`, criteria: Object.fromEntries(places.map((place, at) => [`picture_${at + 1}`, place])) } } : {})
    }
  };
}

/** The places (from 0) of the pictures that show it, the best first, as an object the service can hand on: { fit: [2, 0] }; null when there is no answer in it. */
export function parsePictureDecisionResponse(body) {
  const answers = body?.answers;
  if (!answers || typeof answers !== 'object') return null;
  const shows = Object.entries(answers).map(([name, answer]) => [Number(/^shows_(\d+)$/.exec(name)?.[1]) - 1, Number(answer?.noul)]).filter(([at, much]) => at >= 0 && Number.isFinite(much));
  if (!shows.length) return null;
  const best = (at) => Number(answers.best?.probabilities?.[`picture_${at + 1}`]) || (answers.best?.choice === `picture_${at + 1}` ? 1 : 0);
  return { fit: shows.filter(([, much]) => much >= SHOWS).sort(([one, much], [other, less]) => best(other) - best(one) || less - much).map(([at]) => at) };
}
