// The decision models the person may choose in Settings → Privacy (docs/superpowers/specs/2026-10-08-decisions-design.md, §8): the small models that answer the typed questions put while a message
// is sent (does it need the web, a file, a chart, a command tool...). The choice is the setting `decisionModel`. Only the ids are here, because the normalization of the settings loads this (it is
// also read on the server): the names, the provider and the texts of each are in decision-model-list.js, loaded by the card of the settings and by the call. No imports, no browser globals.

export const DEFAULT_DECISION_MODEL = 'typesafe/jev-1.16';
export const DECISION_MODEL_IDS = Object.freeze([DEFAULT_DECISION_MODEL, 'google/gemini-decision-2', 'gemini-decision-2']);
// Gemini Decision 2 took the place of 1 (2026-12-22) and Jev 1.16 that of 1.14 (2026-12-23): a choice of an old one goes to the new one at the same provider.
const REPLACED_DECISION_MODELS = Object.freeze({ 'typesafe/jev-1.14': 'typesafe/jev-1.16', 'google/gemini-decision-1': 'google/gemini-decision-2', 'gemini-decision-1': 'gemini-decision-2' });

/** The id of the model of this choice, or the default one (a choice that is no longer offered, or none). */
export const normalizeDecisionModel = (value) => {
  const id = Object.hasOwn(REPLACED_DECISION_MODELS, value) ? REPLACED_DECISION_MODELS[value] : value;
  return DECISION_MODEL_IDS.includes(id) ? id : DEFAULT_DECISION_MODEL;
};
