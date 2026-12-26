// The model somebody starts with who has never chosen one. The usual one is the first of the list (Gemini), and it stayed the model of a new person who had put in the key of another provider: the box of the
// first chat was shut and asked for a key. Such a person starts with the first model their keys can use (Allen, 2026-12-26). Whoever has chosen a model, or has a conversation, is left as they are.

import { messageCountOf } from '../kernel/conversation-stub.js';
import { keysSettled } from '../security/keys-settled.js';
import { SERVICES, getService } from '../services.js';
import { MODELS, getModelReasoningConfig, normalizeReasoningEffort } from './model-registry.js';
import { switchEffort } from './reasoning-memory.js';

export const isTextModel = (model) => Boolean(model) && model.category !== 'image_generation' && model.outputModality !== 'image';

/** The first model of the list that writes text and whose key is there, or null. One whose terms have to be accepted first is only ever chosen by the person. */
export const firstModelWithKey = (hasKey, models = MODELS) => models.find((model) => isTextModel(model) && !model.hiddenModel && !model.requiresStealthTermsAcknowledgement && hasKey(model.provider)) || null;

// Which providers have a key; null while that is not known yet (the sync, the unlock of the vault).
const keysNow = () => {
  const keyOf = getService(SERVICES.replyParts)?.getApiKeyForProvider;
  return keyOf && keysSettled() ? (provider) => Boolean(keyOf(provider)) : null;
};
// (A shared conversation that is being read is somebody else's.)
const isOwn = (conversation) => messageCountOf(conversation) > 0 && !conversation.sharedView;

/** The model a conversation starts with: `followed` (the id of the model of the last real one), else the one last chosen, else the usual one, or for a new person without a key for it the first they can use. */
export function startingModel({ config, conversations = [], followed = '', hasKey = keysNow(), models = MODELS }) {
  const known = (id) => models.find((model) => model.id === id);
  const usual = known(followed) || known(config.lastUsedModel) || known(config.defaultModel) || models[0];
  if (!hasKey || hasKey(usual.provider)) return usual;
  const chosen = usual !== models[0] || config.recentModelIds?.length > 0 || conversations.some(isOwn);
  return chosen ? usual : firstModelWithKey(hasKey, models) || usual;
}

/** The keys may have changed: the open conversation, when nothing of the person is in it yet, goes to the model a new one would start with. Returns whether it did (the picker is to be drawn again then). */
export function takeFirstModel(conversation, { config, conversations, hasKey = keysNow(), models = MODELS }) {
  if (!conversation || !hasKey || conversation.archived || conversation.council?.enabled || isOwn(conversation) || conversation.model !== models[0].id) return false;
  const model = startingModel({ config, conversations, hasKey, models });
  if (model.id === conversation.model) return false;
  switchEffort(conversation, model, { getModelReasoningConfig, normalizeReasoningEffort });
  conversation.model = model.id;
  conversation.provider = model.provider;
  return true;
}
