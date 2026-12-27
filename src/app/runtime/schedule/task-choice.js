// Which models a scheduled task can run with and how deep each can think, for its editor (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §13): the models of the picker of a chat that write text and
// whose key is there, in the same order and the same groups. A new task begins with the model of the open chat and its depth.

import { buildModelGroups } from '../../ui/model-picker/model-picker-groups.js';
import { prepareModelSwitcherModels } from '../features/model-switcher-lifecycle.js';
import { isTextModel } from '../shell/first-model.js';
import { MODELS, getCanonicalModelId, getModelApiId, getModelReasoningConfig, getModelTiers, getProviderLabel, getReasoningEffortLabel, normalizeReasoningEffort } from '../shell/model-registry.js';
import { rememberedEffort } from '../shell/reasoning-memory.js';
import { modelForTask } from './schedule-request.js';

const modelOf = (id) => MODELS.find((model) => model.id === getCanonicalModelId(id)) || null;

/** The depths of thinking of a model, the one it takes by itself marked: [{ value, label, usual }] ([] when it has no choice). */
export function levelsOf(modelId, language) {
  const reasoning = getModelReasoningConfig(modelOf(modelId));
  return reasoning?.options?.length > 1 ? reasoning.options.map((value) => ({ value, label: getReasoningEffortLabel(value, language), usual: value === reasoning.defaultEffort })) : [];
}

/** The depth a task with this model has when `effort` was chosen ('' when the model has no choice). */
export const effortFor = (modelId, effort) => (levelsOf(modelId, 'en').length ? normalizeReasoningEffort(modelOf(modelId), effort) || '' : '');

export const modelNameOf = (modelId) => modelOf(modelId)?.name || '';
/** Who gives the model: two of them may have a model of the same name. */
export const modelProviderOf = (modelId) => { const model = modelOf(modelId); return model ? getProviderLabel(model.provider) : ''; };

/** The models to choose from: [{ label, models: [{ id, name, provider, find }] }] (`find`: what the search looks in, in the order of model-search.js: the name, the ids, the maker and the provider). `current`: the one the task has; it is listed also without a key, so that what is chosen can be seen. */
export function modelGroups({ config, hasKey, current = '', recentLabel = '', betaLabel = '' }) {
  const { visibleModels, betaModels } = prepareModelSwitcherModels({ currentModelId: current, getModelApiId, getModelTiers, modelSettings: config.modelSettings, models: MODELS });
  // (One whose terms have to be accepted is chosen in a chat first: the picker shows the terms there.)
  const accepted = new Set(config.acknowledgedStealthModelTerms || []);
  const usable = [...visibleModels.filter((model) => !model.isBeta), ...betaModels].filter((model) => isTextModel(model) && (model.id === getCanonicalModelId(current) || (hasKey(model.provider) && (!model.requiresStealthTermsAcknowledgement || accepted.has(model.stealthTermsAcknowledgementId || model.id)))));
  const recent = (config.recentModelIds || []).map(getCanonicalModelId).filter((id) => usable.some((model) => model.id === id)).slice(0, 3);
  return buildModelGroups(usable, { decorate: (model) => { const { id, name, company } = model; const provider = getProviderLabel(model.provider); return { id, name, company, provider, find: [name, `${getModelApiId(model)} ${id}`, `${company || ''} ${provider}`] }; }, recentIds: usable.length > 8 ? recent : [], recentLabel, betaLabel });
}

/** What a new task begins with: { model, effort } of the open chat (or the first the person can use). */
export function firstChoice({ chat = null, config, hasKey }) {
  const model = modelForTask({ active: chat?.model || '', config, hasKey });
  return model ? { model: model.id, effort: effortFor(model.id, rememberedEffort(chat, model.id)) } : { model: '', effort: '' };
}
