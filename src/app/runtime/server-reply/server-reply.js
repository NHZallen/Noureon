// Replies run by the server (docs/superpowers/specs/2026-10-03-server-runtime-design.md). The browser is the brain: it puts the whole
// request together (history, system instruction, model, tools, keys) and hands it to the server, which makes the reply and writes it
// into the same message the app already syncs. This file is that hand-over and the following of the reply until it is done.

import { USAGE_NAMES, USAGE_PROVIDERS } from '../../../shared/spaces/usage-keys.js';
import { compactAppsForApi } from '../../../shared/apps/app-history.js';
import { normalizeNotice } from '../../../shared/run-record/reply-notice.js';
import { sendMarks } from '../reply/send-marks.js';
import { liftSandboxRunBlock } from '../../../shared/run-record/sandbox-run-block.js';
import { pictureOffsets } from '../../../data/picture-interleave.js';
import { withoutNote } from '../../../shared/run-record/narration.js';
import { serverReplyText } from './server-reply-texts.js';
import { DEFAULT_SERVER_API_URL, resolveServerApiUrl } from './server-url.js';
import { readRunStream } from './server-stream.js';
import { netPolicyForRun } from '../cli/net-state.js';
import { browserReadiness } from '../browser-agent/browser-model.js';
import { isBrowserOn } from './browser-switch.js';
import { modeOf } from '../../../shared/browser/asking.js';
import { takeTrace } from '../memory-store/memory-trace.js';
import { imageGenerationForReply } from '../tool-models/image-generation-request.js';
import { buildTitleSummaryPrompt } from '../settings/settings-title-summary-helpers.js';

export { DEFAULT_SERVER_API_URL, resolveServerApiUrl };
export const SERVER_PROTOCOL_VERSION = 4;
// The server's limit on a request is 25 MB; a request is kept well under it, and a larger one is made in the browser instead.
const MAX_REQUEST_CHARS = 20 * 1024 * 1024;
// How long the server is given to take a reply (the request and its files have to arrive within it), before the reply is made here.
const START_TIMEOUT_MS = 40_000;
const POLL_MS = 350;
const RUN_CHECK_EVERY = 5;
// Longer than the server's own limit of 2 hours, so the server's reason arrives first.
const FOLLOW_LIMIT_MS = (2 * 60 + 20) * 60 * 1000;
const STOP_GRACE_MS = 20_000;
// The answer of `begin` for a reply the person stopped before the server had it.
const STOPPED = Object.freeze({ ok: false, reason: 'stopped', notify: false });
// The live channel sends a line at least every 15 seconds; this long without anything and it is taken to be broken.
const LIVE_IDLE_MS = 40_000;
// The live channel is joined again at most this many times, this long apart, while the reply goes on.
const MAX_LIVE_JOINS = 60;
const LIVE_REJOIN_MS = 1500;
const LIVE_OVER_CHECK_MS = 3000;

// Why a reply is made in the browser, for the ones that are not a failure (nothing is said about these).
export const LOCAL_REASONS = Object.freeze({
  setting: 'setting',
  advanced: 'advanced',
  packetSearch: 'packet-search',
  noAccount: 'no-account',
  notSynced: 'not-synced',
  tooLarge: 'too-large'
});

/**
 * Whether a reply can be made by the server, and with which kind of web search. `documents` in the answer: the server also prepares the files and
 * addresses of the message (the message has some, and a translator model is set for what a model cannot read: docs/superpowers/specs/2026-10-20-server-document-prep-design.md;
 * or a Word or PowerPoint file goes to a model that reads it better as a PDF, `officeViaPdf`, which only the server can make: NOU-68).
 */
export function planServerReply({ documentsToPrepare = false, hasTranslator = false, officeViaPdf = false, transcribes = false, ...context } = {}) {
  const plan = planServerReplyKind(context);
  // Speech to text for the recordings and videos of the message is made by the server too (server/transcribe-parts.js), in the step that prepares the files.
  return plan.ok && documentsToPrepare && (hasTranslator || officeViaPdf || transcribes) ? { ...plan, documents: true } : plan;
}

// What the message was taken for while it was sent (submit-input-preparation-lifecycle.js): a task for the browser agent, which is on.
const browserFirst = (conversation) => conversation?.__astraPendingResponse?.browserFirst === true;

function planServerReplyKind({ config = {}, conversation = null, advanced = false, webSearchEnabled = false, researchByModel = false, provider = '', hasAccount = true } = {}) {
  if (config.replyRunLocation === 'local') return { ok: false, reason: LOCAL_REASONS.setting };
  // (A temporary chat is never in the cloud, so the server has nowhere to write the reply. Said before the account: nothing waits for the sync on its account.)
  if (conversation?.isTemporary || conversation?.retentionMode === 'ephemeral') return { ok: false, reason: LOCAL_REASONS.notSynced };
  if (!hasAccount) return { ok: false, reason: LOCAL_REASONS.noAccount };
  // A task for the browser: Gemini's own search cannot stand beside a tool, so the reply goes without it (the browser does the looking).
  if (browserFirst(conversation) && provider === 'gemini' && !researchByModel) webSearchEnabled = false;
  // A reply with Python: the server runs it in its sandbox, with the model's own web search next to it (or Gemini's briefing). A search
  // made as a packet in front of the request cannot go with Python (those models do not call tools, so there is no Python for them).
  if (advanced) {
    if (!webSearchEnabled) return { ok: true, webSearch: 'off', advanced: true };
    if (researchByModel) return { ok: true, webSearch: 'research', advanced: true };
    // Gemini cannot search and call a tool at once: it searches first, then Python gets the briefing.
    return provider === 'gemini' ? { ok: true, webSearch: 'briefing', advanced: true } : { ok: false, reason: LOCAL_REASONS.packetSearch };
  }
  if (!webSearchEnabled) return { ok: true, webSearch: 'off' };
  if (researchByModel) return { ok: true, webSearch: 'research' };
  // Gemini searches by itself; for the others the server searches first and puts what it found in front of the request (a packet).
  if (provider === 'gemini') return { ok: true, webSearch: 'grounding' };
  return { ok: true, webSearch: 'packet' };
}

/**
 * Whether an image can be made by the server: the same rules as for a reply (the setting, a cloud account, a chat that is kept in the cloud),
 * without the ones about search and Python. The picture is then followed here, and it is made here when the server cannot take it.
 */
export function planServerImage({ config = {}, conversation = null, hasAccount = true } = {}) {
  if (config.replyRunLocation === 'local') return { ok: false, reason: LOCAL_REASONS.setting };
  if (conversation?.isTemporary || conversation?.retentionMode === 'ephemeral') return { ok: false, reason: LOCAL_REASONS.notSynced };
  if (!hasAccount) return { ok: false, reason: LOCAL_REASONS.noAccount };
  return { ok: true };
}

/** Whether a council can be held by the server: the same rules as for an image (the setting, a cloud account, a chat that is kept in the cloud). */
export const planServerCouncil = planServerImage;

/** `ask` gives one of the answers above. When all that stands in the way is the sync still starting, it is waited for (server-reply-runtime.js) and `ask` asked again. */
export async function askAfterSync(serverReply, ask, signal = null) {
  const answer = ask();
  return answer?.reason === LOCAL_REASONS.noAccount && await serverReply.untilSynced?.(signal) ? ask() : answer;
}

const textOf = (parts) => (Array.isArray(parts) ? parts.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('') : '');

export class ServerReplyError extends Error {
  constructor(message, code = 'server_error') {
    super(message);
    this.name = 'ServerReplyError';
    this.code = code;
    // The reply was the server's: the message of the error has the same id as the one the server wrote.
    this.serverRun = true;
  }
}

/** The error of a reply the server could not finish, in the language of the page (the provider's own words stay as they are). */
export function localizeServerError(error, language) {
  const key = { time_limit: 'timeLimit', server_restarted: 'serverRestarted', sandbox_unavailable: 'sandboxUnavailable', image_not_saved: 'imageNotSaved', unknown: 'unknownError', internal_error: 'unknownError' }[error?.code];
  if (!key) return error;
  return new ServerReplyError(serverReplyText(language, key), error.code);
}

// A picture in the event of a finished step comes as base64 (small ones, to be shown while the step runs): the step list takes bytes.
/** The note a cut leaves in the message it ends (server/runs.js): { next, sequence, users: [{ id, text, sequence }] }, or null for a message that was not cut. */
export const cutOf = (note) => {
  if (!note || typeof note.next !== 'string' || !Array.isArray(note.users)) return null;
  const users = note.users.filter((user) => typeof user?.id === 'string' && typeof user.text === 'string').map((user) => ({ id: user.id, text: user.text, sequence: Number(user.sequence), ...(Array.isArray(user.parts) ? { parts: user.parts } : {}) }));
  return { next: note.next, sequence: Number(note.sequence), users };
};

export const withFileBytes = (event) => {
  if (event?.type !== 'step-end' || !Array.isArray(event.files)) return event;
  return {
    ...event,
    files: event.files.map(({ data, ...file }) => {
      if (typeof data !== 'string') return file;
      try {
        const binary = atob(data);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
        return { ...file, bytes };
      } catch {
        return file;
      }
    })
  };
};

const isTerminalRun = (status) => status === 'done' || status === 'failed' || status === 'stopped';

export function createServerReply({
  getBaseUrl = () => DEFAULT_SERVER_API_URL,
  // () => the access token of the signed-in cloud account, or '' when there is none
  getAccessToken,
  getApiKeyForProvider,
  getModelApiId,
  getDefaultGenConfig = () => ({}),
  // (parts, options) => { systemInstructionText }: stream-api-call with describeOnly
  describeRequest,
  // Writes what was changed locally to the cloud, so the conversation is there when the server starts.
  flushSync = async () => {},
  // (messageId) => { parts, status, metadata } | null: the message as the server has written it so far
  readMessage,
  // (parts) => parts: the files the server kept in the person's cloud storage, brought here (a file part holds a marker until then)
  hydrateParts = async (parts) => parts,
  // (parts) => parts: keeps the files of these parts in the person's cloud storage and gives markers in place of their bytes
  externalizeParts = async (parts) => parts,
  // (conversationId) => { id, message_id } | null: the reply of this conversation the server is still making
  findLiveRun = async () => null,
  // (conversationId) => { id, message_id, error_code, finished_at } | null: the latest run of this conversation that the server failed
  findFailedRun = async () => null,
  // ({ conversationId }) => { id, page?, more? } | null: the computer of the side panel this page is in (runtime/side-panel/panel-link.js)
  ownComputer = async () => null,
  // The page is that side panel: no browser of the server is used in it, also when the person cut their computer off.
  inSidePanel = false,
  fetchImpl = (...args) => fetch(...args),
  clientVersion = '',
  now = () => Date.now(),
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  // What the server wrote since the last look is handed over in small pieces over the time until the next look (0: all at once), so
  // the words come out smoothly and not once in a while.
  paceMs = 0,
  setTimer = (...args) => setTimeout(...args),
  clearTimer = (...args) => clearTimeout(...args),
  setRepeating = (...args) => setInterval(...args),
  clearRepeating = (...args) => clearInterval(...args),
  warn = () => {}
} = {}) {
  // The runs the person stopped on this page, and when.
  const stoppedHere = new Map();
  const request = async (method, path, { body, signal, timeoutMs = START_TIMEOUT_MS, bytes = false } = {}) => {
    const token = await getAccessToken();
    if (!token) return { ok: false, status: 401, code: 'unauthorized' };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener?.('abort', onAbort, { once: true });
    try {
      const response = await fetchImpl(`${getBaseUrl()}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body,
        signal: controller.signal
      });
      // (`bytes`: a file is asked for, not words.)
      if (bytes && response.ok) return { ok: true, status: response.status, code: null, data: await response.arrayBuffer(), type: response.headers.get('X-File-Type') || response.headers.get('Content-Type') || '' };
      const data = await response.json().catch(() => ({}));
      return { ok: response.ok, status: response.status, code: data?.error?.code || null, data };
    } catch {
      return { ok: false, status: 0, code: 'unreachable' };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
    }
  };

  const searchKeyFor = (config) => {
    const chosen = config?.searchProvider === 'tinyfish' ? 'tinyfish' : 'tavily';
    const other = chosen === 'tinyfish' ? 'tavily' : 'tinyfish';
    // The chosen source's key (the other's when there is none), and the other one's too: the search goes on with it when the first finds nothing.
    const [first, second] = [chosen, other].filter((name) => getApiKeyForProvider(name));
    if (!first) return null;
    return { searchProvider: first, searchKey: getApiKeyForProvider(first), ...(second ? { searchKeyAlt: getApiKeyForProvider(second) } : {}), searchDepth: config?.tavilySearchDepth === 'advanced' ? 'advanced' : 'basic' };
  };

  // The files earlier replies made are kept in the cloud (first, if they are not there yet); the request names where they are instead
  // of carrying them, so a long conversation of files does not outgrow it. A file that cannot be kept there stays in the request.
  // A picture drawn earlier keeps only its local copy on this page (the place in the cloud is dropped once it is brought here): the text model's picture
  // tool reads it from the cloud, so with that tool on, the request names the place again.
  const needsCloudFile = (part, pictures) => typeof part?.sandboxFile?.data === 'string' || (pictures && part?.generatedImage?.storageKey && !part.generatedImage.cloudAsset);
  // A file kept in the cloud on its own (a video a council's members look at with the tool): resolves where it is kept (`<user>/<hash of the bytes>`), or '' when it could not be kept.
  const keepFile = async ({ mimeType, data }) => {
    try {
      const [kept] = await externalizeParts([{ inlineData: { mimeType, data } }]);
      return String(kept?.inlineData?.data?.__astraCloudAsset?.path || '');
    } catch (error) {
      warn('Keeping a video in the cloud failed; the council looks at it no further.', error);
      return '';
    }
  };
  const withCloudFiles = async (history, { pictures = false } = {}) => {
    const result = [];
    for (const message of history) {
      if (!message.parts?.some((part) => needsCloudFile(part, pictures))) {
        result.push(message);
        continue;
      }
      const parts = [];
      for (const part of message.parts) {
        if (!needsCloudFile(part, pictures)) {
          parts.push(part);
          continue;
        }
        try {
          const [kept] = await externalizeParts([part]);
          parts.push(kept || part);
        } catch (error) {
          warn('Keeping a file in the cloud before the request failed; it goes with the request.', error);
          parts.push(part);
        }
      }
      result.push({ ...message, parts });
    }
    return result;
  };

  /**
   * Hands a reply to the server. Resolves { ok: true, run } when it was accepted (the server has it now) or { ok: false, reason,
   * notify } when it was not and the reply is to be made here ('notify' is true when the person should be told).
   */
  const begin = async (path, { conversation, modelInfo, requestParts, webSearch = 'off', advanced = false, designs = null, inputs = [], cli = [], cliChosen = [], skills = [], connectors = false, panels = null, memory = null, projectFiles = null, transcription = null, visionCheck = null, documents = null, schedules = null, spaces = null, collect = false, research = null, vision = null, assistantMessageId, sequence, uiLanguage, config = {}, requestOptions = {}, getHistorySourceIds = () => [], signal = null }) => {
    const providerKey = getApiKeyForProvider(modelInfo?.provider);
    if (!providerKey) return { ok: false, reason: 'no-key', notify: false };
    // The key for the question of a search by meaning goes in `secrets`, not in the memory part of the request.
    const { embeddingKey: memoryEmbeddingKey, ...memoryTools } = memory || {};
    // The files of the project may be searched by meaning too, with a key for this reply only (the page gives it with them).
    const { embeddingKey: filesEmbeddingKey, ...projectFilesTools } = projectFiles || {};
    const embeddingKey = memoryEmbeddingKey || filesEmbeddingKey;
    // Speech to text made by the server: the way, and the key of its provider for this reply only (Whisper on the server needs none).
    const { key: sttKey, ...transcriptionTools } = transcription || {};
    let search = null;
    // The addresses of the message are read with the search source's key too.
    if (webSearch === 'research' || webSearch === 'packet' || documents?.linkedPages) {
      search = searchKeyFor(config);
      if (!search) return { ok: false, reason: LOCAL_REASONS.packetSearch, notify: false };
    } else if (projectFiles?.entries?.some((entry) => entry.url)) {
      // The web addresses of the project are read, when the model asks, with the key of the search source (without one the model is told it cannot read them).
      search = searchKeyFor(config);
    }
    // (A task the reply makes may search when it runs, though the reply does not.)
    if (schedules?.webSearch === 'research') search ||= searchKeyFor(config);
    // (And a space it makes may search, though the reply does not.)
    if (spaces) search ||= searchKeyFor(config);
    // (A space that is about to be made may be about what is left of a credit: the calls are tried out in the reply.)
    const usage = spaces?.make ? USAGE_NAMES.map((name) => [name, getApiKeyForProvider(USAGE_PROVIDERS[name])]).filter(([, key]) => key) : [];
    const usageKeys = usage.length ? Object.fromEntries(usage) : null;
    // The model that writes down the documents the reply's model cannot read: with the key of its own provider when that is not the reply's.
    const translator = documents?.translator || null;
    const translatorKey = translator && translator.provider !== modelInfo?.provider ? getApiKeyForProvider(translator.provider) : '';
    if (translator && translator.provider !== modelInfo?.provider && !translatorKey) return { ok: false, reason: 'no-key', notify: false };
    // The browser: the switch of the conversation is on and there is a model that can work it, the chat's or (`worker`) the one the person chose.
    const { ok: canBrowse, worker: browserModel } = browserReadiness({ config: research || vision ? null : config, chat: modelInfo, getApiKey: getApiKeyForProvider });
    // (In the side panel of the extension it is the person's own browser, beside the chat: always there, and no switch for it.)
    const computer = canBrowse ? await ownComputer({ conversationId: conversation.id }) : null;
    const browsing = canBrowse && (Boolean(computer) || (!inSidePanel && isBrowserOn(conversation.id)));
    // How much the model may do there before it asks (the chat of the side panel may have its own choice), and the two lists of sites.
    const asking = browsing ? { browserMode: computer?.mode || modeOf(config?.browserMode), ...(config?.browserAllow?.length ? { browserAllow: config.browserAllow } : {}), ...(config?.browserBlock?.length ? { browserBlock: config.browserBlock } : {}) } : {};
    const browserKey = browsing && !computer && browserModel && browserModel.provider !== modelInfo.provider ? getApiKeyForProvider(browserModel.provider) : '';
    let described;
    try {
      described = await describeRequest(requestParts, { ...requestOptions, conversation, modelInfo, markMemoryUsed: !collect });
    } catch (error) {
      warn('Putting the request for the server together failed; the reply is made here.', error);
      return { ok: false, reason: 'prepare-failed', notify: false };
    }
    // The conversations the memory drew on are known once the request was put together.
    const historySourceIds = getHistorySourceIds();
    const history = await withCloudFiles(compactAppsForApi((conversation.messages || []).slice(0, -1)).map((message) => ({ role: message.role, parts: message.parts })), { pictures: Boolean(config?.toolModels?.image) });
    sendMarks.mark('history');
    // A text model that may draw pictures by itself (the picture model the person chose in the settings): not for a deep research or a visual check, nor with Gemini's own search.
    const drawing = research || vision || webSearch === 'grounding' ? null : imageGenerationForReply({ config, modelInfo, getApiKeyForProvider });
    // The notes of the memory given to the model for this reply (the slip) stay with the message; what the model looks up and writes the server adds when the reply ends.
    const memoryUsed = takeTrace(conversation.id).used;
    const metadata = historySourceIds.length || memoryUsed.length ? { ...(historySourceIds.length ? { historySourceConversationIds: historySourceIds } : {}), ...(memoryUsed.length ? { memoryUsed } : {}) } : null;
    const spec = {
      protocol: SERVER_PROTOCOL_VERSION,
      // A deep research: its topic is what the person typed (the server plans, searches and writes from it).
      ...(research ? { kind: 'research', research: { topic: research.topic } } : {}),
      // A visual check asked for again: the reply it is about and the files to look at (no reply is made).
      ...(vision ? { kind: 'vision', source: vision.source } : {}),
      clientVersion: String(clientVersion || '0'),
      // The time each part of sending took on the page (reply/send-marks.js): the server keeps them with the run.
      clientMarks: sendMarks.snapshot(),
      conversationId: conversation.id,
      assistantMessageId,
      sequence,
      model: { provider: modelInfo.provider, id: getModelApiId(modelInfo), info: modelInfo },
      request: {
        history,
        currentMessage: { parts: requestParts },
        systemInstruction: described.systemInstructionText || '',
        ...(described.memorySlipText ? { memorySlip: described.memorySlipText } : {}),
        generation: conversation.genConfig || getDefaultGenConfig(),
        ...(conversation.reasoningEffort ? { reasoningEffort: conversation.reasoningEffort } : {}),
        ...(metadata ? { messageMetadata: metadata } : {}),
        language: uiLanguage
      },
      // The files, documents and addresses of the message are prepared by the server (the request carries the message as the person sent it).
      ...(documents ? { documents: { linkedPages: documents.linkedPages === true, ...(translator ? { translator: { provider: translator.provider, id: getModelApiId(translator), info: translator } } : {}) } } : {}),
      tools: {
        webSearch,
        // What the model says between its calls is shown among the steps, not in the answer (shared/run-record/narration.js).
        ...(research || vision ? {} : { narration: true }),
        ...(search ? { searchProvider: search.searchProvider, searchDepth: search.searchDepth } : {}),
        advanced: Boolean(advanced),
        // What Python is given: the Design menu's choices, and the files attached to this message.
        ...(advanced && designs ? { designs } : {}),
        ...(advanced && inputs.length ? { inputs } : {}),
        // The CLI tools (命令工具) chosen for this reply: ids of tools in the store (they run in the same sandbox).
        ...(advanced && cli.length ? { cli: cli.map((id) => ({ id, chosen: cliChosen.includes(id) })) } : {}),
        // The sites the sandbox may reach (Python and the tools alike), and whether the web is switched off.
        ...(advanced ? { net: netPolicyForRun(config) } : {}),
        // The skills the model may load by itself (a name and when it applies): the server reads the text of the one it calls for.
        ...(skills.length ? { skills } : {}),
        // The connectors the person logged in to may be used (the server reads which ones from the person's own connections).
        ...(connectors ? { connectors: true } : {}),
        ...(panels ? { panels } : {}),
        // The scheduled tasks: the model may keep tasks for the person (server/schedules/tool.js).
        ...(schedules ? { schedules } : {}),
        // The spaces: the model may make small apps for the person (server/spaces/tool.js).
        ...(spaces ? { spaces } : {}),
        // The browser (a temporary switch for the test site; the server decides who may use it).
        ...asking,
        ...(computer ? { browser: true, computer: { id: computer.id, ...(computer.page ? { page: computer.page } : {}), ...(computer.more ? { more: computer.more } : {}) } } : browsing ? { browser: true, browserApart: true, ...(browserModel ? { browserModel: { provider: browserModel.provider, id: getModelApiId(browserModel), info: browserModel } } : {}), browserEffort: config?.browserEffort || 'low', ...(browserFirst(conversation) ? { browserFirst: true } : {}), ...(config?.browserKeepLogin === false ? { browserKeepLogin: false } : {}) } : {}),
        // The memory of notes: the server gives the model search_memory and memory_write (it reads the notes from the table, checks a write and saves it there).
        ...(memory ? { memory: memoryTools } : {}),
        // The files of the project the model may look into (data/project-files-tool.js): their names, and the text or where the server reads them from the cloud.
        ...(projectFiles ? { projectFiles: projectFilesTools } : {}),
        ...(transcription ? { transcription: transcriptionTools } : {}),
        // The check of a presentation the reply writes (the page's setting is on and the model can see images): the server makes it too.
        ...(visionCheck ? { visionCheck } : {}),
        ...(drawing ? { imageGeneration: drawing.imageGeneration } : {})
      },
      secrets: { providerKey, ...(browserKey ? { browserKey } : {}), ...(usageKeys ? { usageKeys } : {}), ...(embeddingKey ? { embeddingKey } : {}), ...(sttKey ? { sttKey } : {}), ...(search ? { searchKey: search.searchKey, ...(search.searchKeyAlt ? { searchKeyAlt: search.searchKeyAlt } : {}) } : {}), ...(translatorKey ? { translatorKey } : {}), ...(drawing ? { imageKey: drawing.imageKey } : {}) }
    };
    // Only what the request would be (a scheduled task keeps it): nothing is sent.
    if (collect) return { ok: true, spec };
    const body = JSON.stringify(spec);
    if (body.length > MAX_REQUEST_CHARS) return { ok: false, reason: LOCAL_REASONS.tooLarge, notify: false };

    // The person pressed Stop while the request was put together: nothing is sent.
    if (signal?.aborted) return STOPPED;
    // The conversation has to be in the cloud before the server writes into it.
    try {
      await flushSync(conversation);
    } catch (error) {
      warn('Saving the conversation before the server starts failed.', error);
    }
    if (signal?.aborted) return STOPPED;
    const result = await request('POST', path, { body });
    if (!result.ok) {
      const busy = result.code === 'too_many_runs' || result.code === 'rate_limited';
      const quiet = ['unsupported_mode', 'runs_unavailable', 'protocol_unsupported', 'conversation_not_found'].includes(result.code);
      // A reply with Python refused as "not run on the server" (the page never asks for the provider's own search next to Python): the server's sandbox
      // is down. The reply is made here, and the person is told, since closing the page now ends it (2026-10-20: a clean-up had deleted its image).
      const sandboxDown = result.code === 'unsupported_mode' && advanced && !vision;
      if (sandboxDown) warn('The server could not run Python (its sandbox is not available); the reply is made here.');
      else if (!busy && !quiet && result.code !== 'unreachable' && result.status !== 401) warn(`The server did not take the reply (${result.code || result.status}).`);
      return { ok: false, reason: result.code || `http-${result.status}`, notify: busy ? 'busy' : sandboxDown ? 'sandbox' : quiet ? false : 'unreachable' };
    }
    const runId = result.data?.runId;
    if (!runId) return { ok: false, reason: 'bad-answer', notify: 'unreachable' };
    // Pressed while the request was on its way: nobody waits for this reply any more, so the server is told to let it go.
    if (signal?.aborted) {
      void createRun({ runId, assistantMessageId }).stop({ shown: 0 }).catch(() => {});
      return STOPPED;
    }
    // The page names a new conversation itself, a moment after the first message. If the page is closed in that moment (the phone locks), the server names it with the model
    // and the key of this reply, but only if the conversation is still called what it is called now a little later (server/conversation-naming.js). Nothing happens if the server is older.
    if (!vision && conversation.isNaming && config.autoNaming !== false && conversation.title) {
      const prompt = buildTitleSummaryPrompt(conversation, { language: config.aiDefaultLanguage || config.uiLanguage });
      if (prompt && prompt.length <= 6000) void request('POST', `/v1/runs/${runId}/naming`, { body: JSON.stringify({ prompt, placeholder: conversation.title }) }).catch(() => {});
    }
    return { ok: true, run: createRun({ runId, assistantMessageId, kind: research ? 'research' : vision ? 'vision' : 'reply', vision: result.data?.vision === true }) };
  };
  const start = (args) => begin('/v1/runs', args);

  // A visual check asked for again (the button of the note of one that failed or was stopped): its code is loaded on the first press.
  const startVision = async (args) => (await import('./server-vision-start.js')).startVisionRun({ begin, withCloudFiles }, args);

  /**
   * Hands the making of an image to the server (docs/superpowers/specs/2026-10-06-server-image-generation-design.md). The code of it is loaded
   * when the first image is made (server-image.js). Resolves like `begin`: { ok: true, run } or { ok: false, reason, notify }.
   */
  const startImage = async (args) => (await import('./server-image.js')).startImageRun({
    getApiKeyForProvider, getModelApiId, flushSync, request, warn, clientVersion, createRun, reasons: LOCAL_REASONS, protocol: SERVER_PROTOCOL_VERSION, maxChars: MAX_REQUEST_CHARS
  }, args);
  /**
   * Hands a council to the server (docs/superpowers/specs/2026-10-08-server-council-design.md). The code of it is loaded when a council is first
   * held (server-council.js): most pages never hold one. Resolves like `begin`: { ok: true, run } or { ok: false, reason, notify }.
   */
  const startCouncil = async (args) => (await import('./server-council.js')).startCouncilRun({
    getApiKeyForProvider, describeRequest, searchKeyFor, withCloudFiles, keepFile, request, flushSync, warn, clientVersion, createRun, reasons: LOCAL_REASONS, protocol: SERVER_PROTOCOL_VERSION, maxChars: MAX_REQUEST_CHARS
  }, args);
  // A deep research: the server makes the plan, waits for the person, researches and writes the report (server/research.js).
  const startResearch = (args) => begin('/v1/research', { ...args, webSearch: 'research', advanced: false, visionCheck: null });

  const createRun = ({ runId, assistantMessageId, kind = 'reply', vision = false, startedAt = 0 }) => ({
    runId,
    assistantMessageId,
    // When the server began it (ms), for a run found again after the page was closed: the wait for a picture goes on from there.
    startedAt,
    // 'vision': the check of a presentation (not a reply); `vision`: the server makes the check of this reply's presentations.
    kind,
    vision,
    // `shown`: how many letters of the answer the person had on the screen (the message ends there).
    stop: ({ shown = null } = {}) => {
      stoppedHere.set(runId, now());
      return request('POST', `/v1/runs/${runId}/stop`, Number.isInteger(shown) ? { body: JSON.stringify({ shown }) } : {});
    },
    // The signed-in request of the page to the server's own routes (the live screen of the browser agent uses it): { ok, status, data }.
    api: (method, path, body) => request(method, path, { body: body === undefined ? undefined : JSON.stringify(body), timeoutMs: 20_000 }),
    // A message the person adds while the reply is made (features/reply-steering.js): kept until the reply's next tool answer, where the reply is cut (the message is written after what was
    // made so far, and the rest goes into a new message). `id` is the id the message will have. Not ok when this reply cannot take it.
    // `message`: one with files or a quote, made ready by reply/steer-message.js (the server reads the files from the person's cloud before it answers).
    steer: (text, id, message = null) => request('POST', `/v1/runs/${runId}/steer`, message ? { body: JSON.stringify({ message, id }), timeoutMs: 60_000 } : { body: JSON.stringify({ instruction: text, id }) }),
    // The same run, followed in the message the reply went on in after a cut.
    inMessage: (messageId) => createRun({ runId, assistantMessageId: messageId, kind, vision, startedAt }),
    // The person lets one model of a council leave it.
    exitMember: (modelId) => request('POST', `/v1/runs/${runId}/member`, { body: JSON.stringify({ modelId }) }),
    // The person's answer ('once', 'always' or 'deny') to the question a tool's command put about a site.
    answerNet: (askId, decision) => request('POST', `/v1/runs/${runId}/net`, { body: JSON.stringify({ askId, decision }) }),
    // The person's answer ('saved' or 'cancel') to the window that asked for the login a tool needs (the values were saved apart, through /v1/credentials).
    answerCredential: (askId, decision) => request('POST', `/v1/runs/${runId}/credential`, { body: JSON.stringify({ askId, decision }) }),
    // The person's answer ('once', 'always' or 'deny') to the question whether a tool of a connector may run.
    answerConnector: (askId, decision) => request('POST', `/v1/runs/${runId}/connector`, { body: JSON.stringify({ askId, decision }) }),
    // The person's answer to a question a text model's picture tool asks (whether it may draw): 'once', 'always' or 'deny'.
    answerImage: (askId, answer) => request('POST', `/v1/runs/${runId}/image`, { body: JSON.stringify({ askId, answer }) }),
    // The person's answer to what the browser agent asks (a confirmation, how to log in, a code): { decision } / { method, … }. The answer may hold a password; it goes to the server and nowhere else.
    // The cross of the browser card: the browser of the reply is ended, the reply goes on and answers with what it has.
    endBrowser: () => request('POST', `/v1/runs/${runId}/browser`, { body: JSON.stringify({ end: true }) }),
    answerBrowser: (askId, answer) => request('POST', `/v1/runs/${runId}/browser`, { body: JSON.stringify({ askId, answer }) }),
    /** Follows an image the server is making until it is over: resolves { parts } or throws a ServerReplyError (server-image.js). */
    async followImage(options) {
      return (await import('./server-image.js')).followImageRun({ stop: () => this.stop(), watchRun, readMessage, hydrateParts, wait, setTimer, clearTimer, warn, ServerReplyError, graceMs: STOP_GRACE_MS, runId, assistantMessageId }, options);
    },
    /**
     * Follows the reply until the server has finished it, the way a live broadcast is followed: the server pushes every small piece as
     * it is made, to every page watching, and a page that comes in late is given what there is so far (when the channel cannot be
     * had, the message is read instead, a few times a second). `onText(delta)` gets the answer as it grows, `onThought(text, kind, msSoFar)` the thinking, `onThoughtEnd(ms)` how long it thought, `onTiming(ms)` how long the reply has gone on. `onRun(run)` gets the run record when it has more pages, `onCut(chars)` that the last words shown were not the answer. Resolves { text, run, rewritten }
     * ('rewritten': the finished text is not just the streamed one with more at the end; `extraParts`: the files the reply made), or throws a ServerReplyError. `onEvent(event)` gets what the steps of a reply with Python do, for the step list.
     */
    // `handOver(councilState)`: true when another follower takes the run from here (a council's synthesis, followed as a reply): the following ends
    // with { handedOver: true }, and the run goes on.
    async follow({ onText = () => {}, onCut = () => {}, onRun = () => {}, onThought = () => {}, onThoughtEnd = () => {}, onTiming = () => {}, onEvent = () => {}, onSearching = () => {}, onDocumentPhase = () => {}, onCouncil = () => {}, handOver = null, signal } = {}) {
      const startedAt = now();
      let answerSoFar = '';
      let stopSent = false;
      let stopAt = 0;
      let polls = 0;
      let terminalRunSeen = 0;
      let lastRow = null;
      let sourceCount = 0;
      let visionRunId = null;
      // How many times the live channel was joined, and whether the reply began again after it was lost (the server was replaced).
      let connections = 0;
      let everJoined = false;
      let restarted = false;
      let queue = '';
      const emit = (delta) => {
        if (paceMs) queue += delta;
        else onText(delta);
      };
      const flush = () => {
        if (!queue) return;
        onText(queue);
        queue = '';
      };
      // Words already given that turned out to be said between calls: taken back, first from what still waits to be given.
      const takeBack = (chars) => {
        const count = Math.min(Math.max(0, Number(chars) || 0), answerSoFar.length);
        if (!count) return;
        answerSoFar = withoutNote(answerSoFar, count);
        const held = Math.min(count, queue.length);
        queue = queue.slice(0, queue.length - held);
        if (count > held) onCut(count - held);
      };
      // The words told while this page was not listening may hold less than was shown (some became notes): back to where the two still agree.
      const takeBackTo = (text) => {
        let same = 0;
        while (same < answerSoFar.length && same < text.length && answerSoFar[same] === text[same]) same += 1;
        takeBack(answerSoFar.length - same);
      };
      const idle = async (ms) => {
        if (!paceMs || !queue) {
          await wait(ms);
          return;
        }
        const ticks = Math.max(1, Math.round(ms / paceMs));
        for (let tick = 0; tick < ticks; tick += 1) {
          const piece = Math.ceil(queue.length / (ticks - tick));
          if (piece > 0) {
            onText(queue.slice(0, piece));
            queue = queue.slice(piece);
          }
          await wait(paceMs);
        }
      };
      // The live channel: nothing waits for a database or a poll, so every page watching has the same words at the same time.
      const handleLive = (event) => {
        // Stopped: nothing more is drawn, only the end is waited for.
        if (stopSent) return event.done ? 'done' : event.seg ? 'segment' : null;
        if (event.r) {
          // The reply was cut while this page was not listening (the phone was elsewhere, the line broke): what is told now is another message's. This one is whole, and the cut is read from it.
          if (event.r.m && event.r.m !== assistantMessageId) return 'segment';
          const text = String(event.r.answer || '');
          // Joined again after the channel was lost: the steps are told again from their start, so the list is drawn afresh; and a reply that
          // began again (its words are not those already shown) goes on in the step list only, the finished text replaces what was shown.
          if (connections > 1) {
            if (Array.isArray(event.r.events)) onEvent({ type: 'reset' });
            if (event.r.events?.some?.((step) => step?.type === 'note')) takeBackTo(text);
            if (!text.startsWith(answerSoFar)) restarted = true;
          }
          // A page that joins late is told first where the pictures of a text model stand in the answer, then given the words: they are drawn in that order.
          const picturesFirst = Array.isArray(event.r.events) && event.r.events.some((step) => step?.type === 'image' && step.event === 'done' && Array.isArray(step.pictures));
          if (picturesFirst) for (const step of event.r.events) onEvent(withFileBytes(step));
          if (text.startsWith(answerSoFar) && text.length > answerSoFar.length) {
            onText(text.slice(answerSoFar.length));
            answerSoFar = text;
          }
          // The times are the server's: how long the reply has gone on, and how long it thought, so every page shows the same.
          if (Number.isFinite(event.r.elapsedMs)) onTiming(event.r.elapsedMs);
          if (event.r.ss) onSearching(event.r.ss);
          if (event.r.dp) onDocumentPhase(event.r.dp);
          if (event.r.cs) {
            if (handOver?.(event.r.cs)) return 'handover';
            onCouncil(event.r.cs);
          }
          if (event.r.sources?.length > sourceCount) {
            sourceCount = event.r.sources.length;
            onRun({ sources: event.r.sources });
          }
          // A page that joins late is given the steps so far, to draw the same list. They come before the thinking: the thinking is a row under the line of the steps, which the first
          // step makes (told first, it was drawn outside the list and was gone from it).
          if (Array.isArray(event.r.events) && !picturesFirst) for (const step of event.r.events) onEvent(withFileBytes(step));
          if (event.r.thought?.text) onThought(event.r.thought.text, event.r.thought.kind, event.r.thought.ms);
          if (event.r.thought?.ended) onThoughtEnd(event.r.thought.ms);
        } else if (event.cs) {
          if (handOver?.(event.cs)) return 'handover';
          onCouncil(event.cs);
        } else if (typeof event.ss === 'string') onSearching(event.ss);
        else if (typeof event.dp === 'string') onDocumentPhase(event.dp);
        else if (Number.isFinite(event.tm)) onTiming(event.tm);
        else if (event.ev) {
          // (Words that move up among the steps stand there before they are taken from under them: the other way round the chat was shorter for a moment, fell down and was brought up again.)
          onEvent(withFileBytes(event.ev));
          if (event.ev.type === 'note') takeBack(event.ev.chars);
        }
        else if (event.seg) return 'segment';
        else if (typeof event.a === 'string') {
          answerSoFar += event.a;
          if (!restarted) onText(event.a);
        } else if (typeof event.th === 'string') onThought(event.th, event.k);
        else if (typeof event.te === 'number') onThoughtEnd(event.te);
        else if (Array.isArray(event.src) && event.src.length > sourceCount) {
          sourceCount = event.src.length;
          onRun({ sources: event.src });
        }
        if (event.vision) visionRunId = event.vision;
        return event.done ? 'done' : null;
      };
      let liveAbort = null;
      const readLive = async () => {
        const token = await getAccessToken();
        if (!token) return null;
        liveAbort = new AbortController();
        let lastData = now();
        const watchdog = setRepeating(() => { if (now() - lastData > LIVE_IDLE_MS) liveAbort.abort(); }, 5000);
        // A stop from another device (or any end the channel is slow to tell): the run itself is looked at every few seconds, and the channel is let go
        // when it is over, so this page does not wait for the channel's own end.
        let looking = false;
        const overWatch = setRepeating(() => {
          if (looking) return;
          looking = true;
          void request('GET', `/v1/runs/${runId}`, { timeoutMs: 6000 })
            .then((status) => { if (status.ok && isTerminalRun(status.data?.run?.status)) liveAbort.abort(); })
            .catch(() => {})
            .finally(() => { looking = false; });
        }, LIVE_OVER_CHECK_MS);
        try {
          const response = await fetchImpl(`${getBaseUrl()}/v1/runs/${runId}/stream`, { headers: { Authorization: `Bearer ${token}` }, signal: liveAbort.signal });
          if (!response.ok || !response.body) return null;
          everJoined = everJoined || /event-stream/i.test(response.headers?.get?.('content-type') || '');
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          for (;;) {
            const { done, value } = await reader.read();
            if (done) return null;
            lastData = now();
            buffer += decoder.decode(value, { stream: true });
            for (let end = buffer.indexOf('\n\n'); end >= 0; end = buffer.indexOf('\n\n')) {
              const line = buffer.slice(0, end).split('\n').find((text) => text.startsWith('data: '));
              buffer = buffer.slice(end + 2);
              if (!line) continue;
              let event = null;
              try {
                event = JSON.parse(line.slice(6));
              } catch {
                continue;
              }
              const outcome = handleLive(event);
              if (outcome) return outcome;
            }
          }
        } catch {
          // The reply is read from the message instead.
        } finally {
          clearRepeating(watchdog);
          clearRepeating(overWatch);
          liveAbort.abort();
        }
        return null;
      };
      // A stop: the server is told at once; the channel is given a little time to say it is over, then the message is read.
      const onStopAsked = () => {
        if (!stopSent) {
          stopSent = true;
          stopAt = now();
          void this.stop({ shown: restarted ? null : answerSoFar.length }).catch(() => {});
        }
        setTimer(() => liveAbort?.abort(), STOP_GRACE_MS);
      };
      if (signal?.aborted) onStopAsked();
      signal?.addEventListener?.('abort', onStopAsked, { once: true });
      // The channel is joined again when it breaks while the reply goes on (the server was replaced, the network dropped): the reply is
      // then followed live again, not only read from the message when it is over.
      for (let attempt = 0; attempt < MAX_LIVE_JOINS; attempt += 1) {
        connections += 1;
        const live = await readLive();
        if (live === 'handover' && !signal?.aborted) {
          signal?.removeEventListener?.('abort', onStopAsked);
          return { handedOver: true };
        }
        // A cut: the message is whole now (the server writes it before it says so), and is read like a finished reply.
        if (live === 'done' || live === 'segment' || signal?.aborted || stopSent) break;
        // A server that has no live channel is read from the message, as before: only a channel that worked and broke is joined again.
        if (!everJoined) break;
        let over = false;
        try {
          const status = await request('GET', `/v1/runs/${runId}`, { timeoutMs: 8000 });
          over = Boolean(status.ok && isTerminalRun(status.data?.run?.status));
        } catch {
          over = false;
        }
        if (over) break;
        await idle(LIVE_REJOIN_MS);
      }
      signal?.removeEventListener?.('abort', onStopAsked);
      for (;;) {
        if (signal?.aborted && !stopSent) {
          stopSent = true;
          stopAt = now();
          await this.stop({ shown: restarted ? null : answerSoFar.length }).catch(() => {});
        }
        if (now() - startedAt > FOLLOW_LIMIT_MS || (stopSent && now() - stopAt > STOP_GRACE_MS)) {
          if (lastRow) return await finish(lastRow, true);
          throw new ServerReplyError('The reply did not finish.', 'time_limit');
        }
        let row = null;
        try {
          row = await readMessage(assistantMessageId);
        } catch (error) {
          warn('Reading the reply failed; trying again.', error);
        }
        if (row) {
          lastRow = row;
          const lifted = liftSandboxRunBlock(textOf(row.parts));
          // The pages the search found, as they come: the [n] of the answer needs them.
          if (lifted.run?.sources?.length > sourceCount) {
            sourceCount = lifted.run.sources.length;
            onRun(lifted.run);
          }
          if (!stopSent && lifted.run?.notes) takeBackTo(lifted.text);
          if (!stopSent && lifted.text.startsWith(answerSoFar) && lifted.text.length > answerSoFar.length) {
            emit(lifted.text.slice(answerSoFar.length));
            answerSoFar = lifted.text;
          }
          if (row.status === 'complete' || row.status === 'error') return await finish(row, false);
        }
        polls += 1;
        if (polls % RUN_CHECK_EVERY === 0) {
          // The server could not write the end of the reply (the database was down): the run itself says it is over.
          const status = await request('GET', `/v1/runs/${runId}`, { timeoutMs: 8000 });
          if (status.ok && isTerminalRun(status.data?.run?.status)) {
            terminalRunSeen += 1;
            if (terminalRunSeen >= 3) {
              if (lastRow) return await finish({ ...lastRow, status: 'complete' }, true);
              throw new ServerReplyError('The server could not finish this reply.', status.data.run.error_code || 'unknown');
            }
          }
        }
        await idle(POLL_MS);
      }

      async function finish(row, partial) {
        if (row.status === 'error' && !partial) {
          const failure = row.metadata?.serverError || {};
          throw new ServerReplyError(failure.message || 'The server could not finish this reply.', failure.code || 'unknown');
        }
        const lifted = liftSandboxRunBlock(textOf(row.parts));
        if (lifted.run?.notes && !stopSent) takeBackTo(lifted.text);
        if (lifted.text.startsWith(answerSoFar) && lifted.text.length > answerSoFar.length) emit(lifted.text.slice(answerSoFar.length));
        flush();
        // The files of the reply, and the pictures the text model drew: kept in the person's storage by the server, brought here.
        const fileParts = (Array.isArray(row.parts) ? row.parts : []).filter((part) => part?.sandboxFile || part?.generatedImage);
        let extraParts = [];
        if (fileParts.length) {
          try {
            extraParts = await hydrateParts(fileParts);
          } catch (error) {
            warn('Bringing the files of the reply here failed.', error);
            extraParts = fileParts;
          }
        }
        // Where in the answer the pictures the model drew stood (the message reads words, picture, words).
        return { text: lifted.text, run: lifted.run, rewritten: !lifted.text.startsWith(answerSoFar), extraParts, pictureOffsets: pictureOffsets(row.parts).offsets, visionRunId,
          // What the person added that the reply never reached a boundary for (the page sends it as the next message).
          // The reply was cut after this message: the messages of the person that follow it, and the message the reply goes on in.
          segment: cutOf(row.metadata?.segment),
          // Why the reply is not whole (it was cut short), or null.
          notice: normalizeNotice(row.metadata?.replyNotice),
          steersLeft: (Array.isArray(row.metadata?.steersLeft) ? row.metadata.steersLeft : []).map((entry) => ({ id: String(entry?.id || ''), text: String(entry?.text ?? '').trim(), ...(Array.isArray(entry?.parts) ? { parts: entry.parts } : {}) })).filter((entry) => entry.text || entry.parts),
          // What the memory did on the server for this reply (the notes looked up, the changes it made, the conversations looked into): the message the page saves keeps it.
          memory: Object.fromEntries([['used', 'memoryUsed'], ['events', 'memoryUpdated'], ['history', 'memoryHistory'], ['files', 'projectFilesUsed'], ['schedules', 'scheduleUpdates'], ['spaces', 'spaceUpdates']].map(([key, name]) => [key, Array.isArray(row.metadata?.[name]) ? row.metadata[name] : []])) };
      }
    }
  });

  /** A reply of this conversation the server is still making (the page was closed or left meanwhile), to follow from here, or null. */
  const find = async (conversationId) => {
    const row = await findLiveRun(conversationId);
    // One the person has just stopped on this page is ending, not to be followed again.
    if (now() - (stoppedHere.get(row?.id) ?? -Infinity) < STOP_GRACE_MS) return null;
    return row?.id && row?.message_id ? createRun({ runId: row.id, assistantMessageId: row.message_id, kind: row.kind === 'vision' || row.kind === 'research' || row.kind === 'image' || row.kind === 'council' ? row.kind : 'reply', vision: row.vision === true || row.vision === 'true', startedAt: Date.parse(row.created_at) || 0 }) : null;
  };

  /**
   * Watches a run that makes no message of its own to follow (the visual check): `onEvent(event)` gets what the server tells, the run as it is
   * now first. Resolves when the server says it is over (or the run is seen to be over, when the channel cannot be had).
   */
  const watchRun = async (runId, { onEvent = () => {}, signal } = {}) => {
    for (let attempt = 0; attempt < MAX_LIVE_JOINS && !signal?.aborted; attempt += 1) {
      const token = await getAccessToken();
      if (!token) return false;
      const outcome = await readRunStream({ url: `${getBaseUrl()}/v1/runs/${runId}/stream`, token, fetchImpl, signal, onEvent: (event) => (onEvent(event) === 'done' || event.done ? 'done' : null), now, setRepeating, clearRepeating });
      if (outcome.done) return true;
      // The channel broke or never opened: the run may be over, or may go on and be joined again.
      const status = await request('GET', `/v1/runs/${runId}`, { timeoutMs: 8000 });
      if (status.ok && isTerminalRun(status.data?.run?.status)) return true;
      // A run that is not there (or not this person's) is not waited for.
      if (status.status === 404 || status.status === 403) return true;
      await wait(LIVE_REJOIN_MS);
    }
    return false;
  };

  /** The latest run of this conversation that failed on the server (a recent one), or null: for the chat that was left with no word of it. */
  const findFailure = (conversationId) => findFailedRun(conversationId);

  return { start, startResearch, startImage, startCouncil, startVision, find, findFailure, request, watchRun, readMessage };
}
