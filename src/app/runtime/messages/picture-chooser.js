// Who chooses among the pictures that were found for a panel (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §27; Allen, 2026-12-25): the decision model, when the person has a
// key for it, because it is the quickest; else the model of the answer, when it sees pictures; else nobody looks, and the order our server gave them is kept (its rules: server/pictures.js).
// Whoever is asked and does not answer in time is passed over. Loaded with the first picture.

import { createDecisionService } from '../decisions/decision-client.js';
import { decisionModelOf } from '../decisions/decision-model-list.js';
import { buildPictureDecisionRequest, parsePictureDecisionResponse } from '../decisions/picture-decisions.js';
import { modelSupportsVision } from '../shell/model-registry.js';
import { askWhichFit } from './picture-judge.js';

const DECISION_MS = 5000;
const MODEL_MS = 12_000;
/** What is found within this time is put to the model of the answer in one question. */
const TOGETHER_MS = 1200;
/** The sheets of one question at most. */
const SHEETS = 6;
/** A model that failed or was too slow is not asked again for so long: every picture would wait for it. */
const QUIET_MS = 5 * 60_000;

export function createPictureChooser({ getConfig, getApiKeyForProvider, streamApiCall, fetchImpl, setTimer = setTimeout, clearTimer = clearTimeout, now = () => Date.now(), logger = null }) {
  // Its own service: when pictures cannot be judged, the judgements made for a message go on.
  const decisions = createDecisionService({ ...(fetchImpl ? { fetchImpl } : {}), getApiKey: (provider) => getApiKeyForProvider(provider), getModel: () => getConfig()?.decisionModel, now, logger });
  const decides = () => Boolean(String(getApiKeyForProvider(decisionModelOf(getConfig()?.decisionModel).provider) || '').trim()) && !decisions.isPaused();
  const quiet = new Map();
  const sees = (modelInfo) => Boolean(modelInfo && streamApiCall && modelSupportsVision(modelInfo) && now() >= (quiet.get(modelInfo.id) || 0));

  // ---- the model of the answer: one question for all that is waiting ----
  let waiting = [];
  let timer = 0;
  let coming = 0;
  const ask = async (rows) => {
    const [{ modelInfo, question }] = rows;
    let fits = null;
    try { fits = await askWhichFit({ streamApiCall, modelInfo, question, rows, signal: AbortSignal.timeout(MODEL_MS) }); } catch (error) { logger?.warn?.('The pictures for a panel could not be shown to the model.', error); }
    if (!fits) quiet.set(modelInfo.id, now() + QUIET_MS);
    rows.forEach((row, i) => row.answer(fits?.[i] ?? null));
  };
  const flush = () => {
    clearTimer(timer);
    timer = 0;
    const groups = new Map();
    for (const row of waiting) { const key = `${row.modelInfo.id}\n${row.question}`; groups.set(key, [...(groups.get(key) || []), row]); }
    waiting = [];
    for (const rows of groups.values()) while (rows.length) void ask(rows.splice(0, SHEETS));
  };
  const plan = () => { if (waiting.length) { if (!coming) flush(); else timer ||= setTimer(flush, TOGETHER_MS); } };
  const byModel = (row) => new Promise((answer) => { waiting.push({ ...row, answer }); plan(); });

  return {
    /** Whether somebody can look at a sheet; without one the server need not make it. */
    canLook: (modelInfo) => decides() || sees(modelInfo),
    /** `work` brings one more sheet (or none): the question to the model waits for it a little. */
    async bringing(work) {
      coming += 1;
      try { return await work(); } finally { coming -= 1; setTimer(plan, 30); }
    },
    /** `found`: { pictures, sheet } for the words `find`. Resolves with the pictures that show it, the best first; with all of them, as they are, when nobody can say. */
    async choose({ find, found: { pictures, sheet }, modelInfo, question = '' }) {
      if (!sheet || !pictures.length) return pictures;
      const row = { find, titles: pictures.map((one) => one.title), sheet };
      const fit = (decides() ? (await decisions.ask(buildPictureDecisionRequest, parsePictureDecisionResponse, row, { timeoutMs: DECISION_MS }))?.fit : null) ?? (sees(modelInfo) ? await byModel({ ...row, modelInfo, question }) : null);
      return fit ? fit.map((at) => pictures[at]).filter(Boolean) : pictures;
    }
  };
}
