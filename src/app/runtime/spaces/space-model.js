// Which model answers what a space asks (docs/superpowers/specs/2026-12-27-spaces-design.md, §4), for a space that was not made by a reply: one that somebody shared. The one of the open chat when it writes text and
// its key is here, else the one of the settings, else the first the person has a key for.

import { firstModelWithKey, isTextModel } from '../shell/first-model.js';
import { MODELS, getCanonicalModelId, getModelApiId } from '../shell/model-registry.js';

/** What the server keeps of it with the space: { model, request, tools, timeZone }. */
export function spaceModel({ service, active = '', language, models = MODELS }) {
  const config = service?.getConfig?.() || {};
  const hasKey = (provider) => Boolean(service?.getApiKeyForProvider?.(provider));
  const usable = (id) => { const model = models.find((one) => one.id === getCanonicalModelId(id)); return isTextModel(model) && hasKey(model.provider) ? model : null; };
  const model = usable(active) || usable(config.defaultModel) || firstModelWithKey(hasKey, models) || models.find(isTextModel);
  return {
    model: { provider: model.provider, id: getModelApiId(model), info: model },
    request: { language },
    tools: { searchProvider: config.searchProvider === 'tinyfish' ? 'tinyfish' : 'tavily', searchDepth: config.tavilySearchDepth === 'advanced' ? 'advanced' : 'basic' },
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
  };
}
