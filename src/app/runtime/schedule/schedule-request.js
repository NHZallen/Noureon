// The request a scheduled task runs with, put together on the page (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §2): the same request the page would send for that text in a new chat, with its
// tools and its keys, only not sent (`collect`). The server keeps it, the keys sealed. A task made in a chat needs none of this: the server takes the request of that reply.

import { createDecisionService, verdictOf } from '../decisions/decision-client.js';
import { buildTaskDecisionRequest, parseTaskDecisionResponse } from '../decisions/task-decisions.js';
import { shouldAutoEnableWebSearch } from '../features/auto-web-search.js';
import { handOverToServer } from '../reply/single-model-reply-server.js';
import { prepareReply } from '../reply/single-model-reply-prepare.js';
import { projectOf } from '../projects/project-instructions.js';
import { SERVICES, getService } from '../services.js';
import { firstModelWithKey, isTextModel } from '../shell/first-model.js';
import { MODELS, getCanonicalModelId } from '../shell/model-registry.js';

/** The model a new task runs with: the one asked for (`only`: that one or none), else the one of the open chat, else the one of the settings; one that writes text and whose key is there. Null when there is none. */
export function modelForTask({ wanted = '', active = '', only = false, config, hasKey }) {
  const usable = (id) => { const model = MODELS.find((entry) => entry.id === getCanonicalModelId(id)); return isTextModel(model) && hasKey(model.provider) ? model : null; };
  if (only) return usable(wanted);
  return usable(wanted) || usable(active) || usable(config.defaultModel) || firstModelWithKey(hasKey);
}

// What is the person's own, at a service they connected: the task has to reach it with a tool. (Read when the decision model cannot be asked.)
const OWN_THINGS = /信箱|郵件|信件|未讀|回信|寄信|行事曆|日曆|行程|雲端硬碟|試算表|e-?mails?\b|\bmails?\b|gmail|inbox|calendar|agenda|calendario|correos?\b|courriels?|bo[iî]te de réception|почт|письм|календар|\bdrive\b|spreadsheets?|google (?:docs|sheets|slides)|notion|linear|github|supabase|vercel|canva|miro/i;

/**
 * Whether a task made on the page has the web at hand. A model that is given the search as a tool always has (`byTool`). Gemini's own search cannot stand beside a tool: it has the search unless the task is
 * about the person's own things (mail, calendar, …), which need the tools. For the others a search is made before each run, so only when the task needs it. `judged`: what the decision model said of the task
 * (decisions/task-decisions.js); without an answer the word lists decide.
 */
export function taskSearches({ prompt, modelInfo, byTool = false, judged = null }) {
  if (byTool) return true;
  return modelInfo?.provider === 'gemini' ? !(verdictOf(judged, 'own') ?? OWN_THINGS.test(prompt)) : verdictOf(judged, 'search') ?? shouldAutoEnableWebSearch(prompt);
}

// Nobody waits for it: the task stands in the list while it is being made.
const JUDGE_MS = 4000;
const decisions = createDecisionService({
  getApiKey: (provider) => getService(SERVICES.replyParts)?.getApiKeyForProvider(provider),
  getModel: () => getService(SERVICES.replyParts)?.getConfig()?.decisionModel,
  logger: console
});

// What a chat gives a reply that is not its messages: its Noura, its project, its settings of the model.
const settingOf = (chat) => (chat && !chat.deletedAt && !chat.sharedView ? { astrasId: chat.astrasId || null, folderId: chat.folderId || null, ...(chat.sharedProject ? { sharedProject: chat.sharedProject } : {}), ...(chat.genConfig ? { genConfig: chat.genConfig } : {}) } : {});

/**
 * `wanted`: the model that was chosen, `only`: no other will do; `active`: the one of the open chat; `effort`: how deep it thinks ('' for its usual depth); `chat`: the conversation the task was made in, whose Noura
 * and project it keeps when it gets another model.
 * Resolves { ok: true, request } ({ clientVersion, model, request, tools, secrets }), with `without: 'search'` when the task needs the web and there is no key to search with; or { ok: false, reason }:
 * 'locked' (the keys of this device are locked), 'no-key' (no model of the person can write it), 'no-model' (this page does not know the one asked for), 'no-search' (it reads an address, which needs the key of a search source), 'unavailable' (the reply parts are not there, or the server does not make replies
 * for this person: the setting, or no cloud account).
 */
export async function collectTaskRequest({ prompt, wanted = '', active = '', only = false, effort = '', chat = null }) {
  const parts = getService(SERVICES.replyParts);
  // (Just after the page came up the sync that carries what is made to the server may still be on its way.)
  if (!parts?.serverReply?.hasAccount?.() && !await parts?.serverReply?.untilSynced?.()) return { ok: false, reason: 'unavailable' };
  if (getService(SERVICES.localKeys)?.isLocked()) return { ok: false, reason: 'locked' };
  const { getConfig, getApiKeyForProvider, webResearch, serverReply } = parts;
  if (only && !MODELS.some((model) => model.id === getCanonicalModelId(wanted))) return { ok: false, reason: 'no-model' };
  const modelInfo = modelForTask({ wanted, active, only, config: getConfig(), hasKey: (provider) => Boolean(getApiKeyForProvider(provider)) });
  if (!modelInfo) return { ok: false, reason: 'no-key' };
  const userParts = [{ text: prompt }];
  const conversation = { ...settingOf(chat), id: crypto.randomUUID(), model: modelInfo.id, provider: modelInfo.provider, messages: [{ role: 'user', parts: userParts }], isTemporary: false, ...(effort ? { reasoningEffort: effort } : {}) };
  const byTool = Boolean(webResearch?.canUse(modelInfo));
  const question = modelInfo.provider === 'gemini' ? 'own' : 'search';
  const judged = byTool ? null : await decisions.ask(buildTaskDecisionRequest, parseTaskDecisionResponse, { prompt, question }, { timeoutMs: JUDGE_MS });
  const wantsWeb = taskSearches({ prompt, modelInfo, byTool, judged });
  const put = async (webSearchEnabled) => {
    // (A task of a project looks into its files, as a reply of a chat in it does.)
    const projectFiles = projectOf(conversation)?.sources?.length
      ? await (await import('../projects/project-files-access.js')).createProjectFilesAccess({ conversation, toolsAllowed: Boolean(parts.supportsToolCalling?.(modelInfo)) && !(webSearchEnabled && !byTool), canViewPictures: Boolean(parts.supportsVision?.(modelInfo)) })
      : null;
    const request = { projectFiles, userParts, requestParts: userParts, modelInfo, conversation, webSearchEnabled, uiLanguage: getConfig().uiLanguage, assistantMessageId: crypto.randomUUID(), sequence: 1, getHistorySourceIds: () => [], onMemoryContextResolved: () => {}, collect: true };
    const prep = await prepareReply(parts, request);
    if (!prep.plan?.ok) return null;
    let collected = null;
    await handOverToServer({ ...parts, serverReply: { ...serverReply, notify: () => {}, start: async (args) => { collected = await serverReply.start(args); return { ok: false, notify: false }; } } }, request, prep);
    return collected;
  };
  let collected = await put(wantsWeb);
  // (It needs the web and there is no key of a search source: the task is made all the same, and the person is told.)
  const without = wantsWeb && collected?.reason === 'packet-search';
  if (without) collected = await put(false);
  if (!collected?.ok) return { ok: false, reason: { 'no-key': 'no-key', 'packet-search': 'no-search' }[collected?.reason] || 'unavailable' };
  const { clientVersion, model, request: words, tools, secrets } = collected.spec;
  return { ok: true, request: { clientVersion, model, request: words, tools, secrets }, ...(without ? { without: 'search' } : {}) };
}
