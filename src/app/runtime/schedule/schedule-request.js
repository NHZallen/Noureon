// The request a scheduled task runs with, put together on the page (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §2): the same request the page would send for that text in a new chat, with its
// tools and its keys, only not sent (`collect`). The server keeps it, the keys sealed. A task made in a chat needs none of this: the server takes the request of that reply.

import { shouldAutoEnableWebSearch } from '../features/auto-web-search.js';
import { handOverToServer } from '../reply/single-model-reply-server.js';
import { prepareReply } from '../reply/single-model-reply-prepare.js';
import { SERVICES, getService } from '../services.js';
import { MODELS, getCanonicalModelId } from '../shell/model-registry.js';

const isTextModel = (model) => Boolean(model) && model.category !== 'image_generation' && model.outputModality !== 'image';

/** The model a new task runs with: the one asked for, else the one of the open chat, else the one of the settings; one that writes text and whose key is there. Null when there is none. */
export function modelForTask({ wanted = '', active = '', config, hasKey }) {
  const usable = (id) => { const model = MODELS.find((entry) => entry.id === getCanonicalModelId(id)); return isTextModel(model) && hasKey(model.provider) ? model : null; };
  return usable(wanted) || usable(active) || usable(config.defaultModel) || MODELS.find((model) => isTextModel(model) && hasKey(model.provider)) || null;
}

/**
 * Resolves { ok: true, request } ({ clientVersion, model, request, tools, secrets }) or { ok: false, reason }: 'no-key' (no model of the person can write it), 'unavailable' (the reply parts are not there, or
 * the server does not make replies for this person: the setting, or no cloud account).
 */
export async function collectTaskRequest({ prompt, wanted = '', active = '' }) {
  const parts = getService(SERVICES.replyParts);
  // (Just after the page came up the sync that carries what is made to the server may still be on its way.)
  if (!parts?.serverReply?.hasAccount?.() && !await parts?.serverReply?.untilSynced?.()) return { ok: false, reason: 'unavailable' };
  const { getConfig, getApiKeyForProvider, webResearch, serverReply } = parts;
  const modelInfo = modelForTask({ wanted, active, config: getConfig(), hasKey: (provider) => Boolean(getApiKeyForProvider(provider)) });
  if (!modelInfo) return { ok: false, reason: 'no-key' };
  const userParts = [{ text: prompt }];
  const conversation = { id: crypto.randomUUID(), model: modelInfo.id, provider: modelInfo.provider, messages: [{ role: 'user', parts: userParts }], isTemporary: false };
  // A model that searches by itself has the search at hand; for the others the text says whether the web is needed.
  const webSearchEnabled = Boolean(webResearch?.canUse(modelInfo)) || shouldAutoEnableWebSearch(prompt);
  const request = { userParts, requestParts: userParts, modelInfo, conversation, webSearchEnabled, uiLanguage: getConfig().uiLanguage, assistantMessageId: crypto.randomUUID(), sequence: 1, getHistorySourceIds: () => [], onMemoryContextResolved: () => {}, collect: true };
  const prep = await prepareReply(parts, request);
  if (!prep.plan?.ok) return { ok: false, reason: 'unavailable' };
  let collected = null;
  await handOverToServer({ ...parts, serverReply: { ...serverReply, notify: () => {}, start: async (args) => { collected = await serverReply.start(args); return { ok: false, notify: false }; } } }, request, prep);
  if (!collected?.ok) return { ok: false, reason: collected?.reason === 'no-key' ? 'no-key' : 'unavailable' };
  const { clientVersion, model, request: words, tools, secrets } = collected.spec;
  return { ok: true, request: { clientVersion, model, request: words, tools, secrets } };
}
