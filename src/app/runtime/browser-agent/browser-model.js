// The model that works the browser (NOU-291, docs/superpowers/specs/2026-12-31-browser-two-models-design.md, §5): the one the person chose in the settings (`config.browserModel`), when it can do the work and its key is there;
// else the model of the chat does it. It has to see pictures (a page is looked at) and to use tools.
import { MODELS, getCanonicalModelId, modelCanCallModels, modelSupportsToolCalling, modelSupportsVision } from '../shell/model-registry.js';
import { SERVICES, getService } from '../services.js';

export const canWorkBrowser = (model) => Boolean(modelCanCallModels(model));

/** The chosen model, or null when the model of the chat works the browser (nothing is chosen, it is the same, or it cannot be used now). */
export function browserModelOf({ config, chat = null, getApiKey }) {
  const id = config?.browserModel ? getCanonicalModelId(config.browserModel) : '';
  const model = id ? MODELS.find((entry) => entry.id === id) : null;
  if (!model || model.id === chat?.id || !canWorkBrowser(model) || !getApiKey(model.provider)) return null;
  return model;
}

/**
 * Whether a conversation with this model of the chat can have the browser, the one place that says so (the row of the menu, the chip of the box, the request): { ok, worker, why }.
 * The model of the chat gives the work and tells the result, so it always has to use tools; the one that works the browser has to see pictures. With nothing chosen in the settings that is the model of the chat itself.
 * `worker`: the chosen model, null when the one of the chat works it. `why`, when it cannot: 'tools', 'sight' (the chat's sees nothing and no other is chosen) or 'key' (one is chosen, but it cannot be used now, and the
 * chat's cannot stand in for it).
 */
export function browserReadiness({ config, chat, getApiKey }) {
  if (!modelSupportsToolCalling(chat)) return { ok: false, worker: null, why: 'tools' };
  const worker = browserModelOf({ config, chat, getApiKey });
  if (worker || modelSupportsVision(chat)) return { ok: true, worker, why: '' };
  return { ok: false, worker: null, why: config?.browserModel && getCanonicalModelId(config.browserModel) !== chat.id ? 'key' : 'sight' };
}

/** The same with the settings and the keys of the page (before they are there: as if nothing was chosen). */
export function pageBrowserReadiness(chat) {
  const parts = getService(SERVICES.replyParts);
  return browserReadiness({ config: parts?.getConfig() || null, chat, getApiKey: (provider) => parts?.getApiKeyForProvider(provider) || '' });
}
