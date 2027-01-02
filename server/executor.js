// One reply, run to its end on the server: the same request building and tool loop the browser uses (the shared modules), given
// what the browser packed in the RunSpec instead of what the page knows. Returns the message as it should be saved, and calls
// `onUpdate` with the message so far (the caller writes it out, a few times a second at most).

import { noticeText } from '../src/shared/run-record/reply-notice.js';
import { normalizePageReads, normalizeTinyfishSearch } from '../src/app/runtime/reply/model-request-formatting.js';
import { runSkillsReply } from '../src/app/runtime/reply/skills-reply.js';
import { runWebResearchReply } from '../src/app/runtime/features/web-research-reply.js';
import { createWebResearchTools } from '../src/app/runtime/features/web-research-tools.js';
import { createLinkReader } from '../src/data/project-link-read.js';
import { NOURAS_REQUEST_PURPOSE } from '../src/app/runtime/nouras/nouras-policy.js';
import { insertGroundingMarkers } from '../src/shared/run-record/citation-model.js';
import { addNumberedSources } from '../src/shared/citations/source-numbering.js';
import { createBrowserModes } from './browser-modes.js';
import { RUN_STATUS, formatSandboxRunBlock, noteStepShot, noteToolEnd, noteWebStep, toolOfEvent } from '../src/shared/run-record/sandbox-run-block.js';
import { briefingPart, runSearchBriefing } from '../src/app/runtime/sandbox/search-briefing.js';
import { CLI_PLATFORM, cliInstallCommand, cliPipCommands, getCliTool, isCliReady } from '../src/data/cli-catalog.js';
import { cliUsage } from '../src/data/cli-usage.js';
import { effectiveNetPolicy } from '../src/data/cli-net.js';
import { createSkillLoader } from '../src/data/skill-tool.js';
import { createPanelLoader } from '../src/shared/apps/panel-tool.js';
import { prepareToolCredentials, scrubResult, scrubSecrets } from './cli-credentials.js';
import { runSandboxReply } from '../src/app/runtime/sandbox/sandbox-reply.js';
import { createImageToolLoader } from './image-tool.js';
import { sandboxText } from '../src/app/runtime/sandbox/sandbox-texts.js';
import { collectInputFiles, createStepEvents, finishAdvancedReply } from './advanced-reply.js';
import { ERROR_CODES } from './protocol.js';
import { createModelAccess, DEFAULT_GENERATION } from './model-access.js';
import { withSearchPacket } from './search-packet.js';
import { withDocumentPrep } from './document-prep.js';
import { transcribeServerParts } from './transcribe-parts.js';
import { createConnectorAsk } from './mcp/ask.js';
import { combineLoaders, createConnectorLoader } from './mcp/tool-loader.js';
import { createBrowserLoader, isBrowserToolName } from './browser-tools.js';
import { timedStream } from './round-times.js';
import { createThoughtTrail } from '../src/shared/run-record/thought-trail.js';
import { createReplyTimeline, withoutNote } from '../src/shared/run-record/narration.js';
import { withBrowserReading } from './browser-page-fallback.js';
import { createBrowserAsk } from './browser-ask.js';
import { createMemoryLoader } from '../src/data/memory-tool.js';
import { pickCuratorModel, runCurator } from '../src/data/memory-curator.js';
import { categoriesOf } from '../src/app/runtime/memory-notes/categories.js';
import { createServerTidy } from './memory-tidy.js';
import { scopedMemory } from './memory-scope.js';
import { sharedProjectMemory } from './shared-project-memory.js';
import { createComputerLoader } from './computers/reply-browser.js';
import { createBrowserDeskLoader, withFirstPage, wordsOf } from './browser-work.js';
import { createScheduleLoader } from './schedules/tool.js';
import { createSpaceLoader } from './spaces/tool.js';
import { createServerMediaViewer } from './project-media-view.js';
import { CHAT_VIDEO_PREFIX } from '../src/data/project-piece-id.js';
import { createProjectFilesLoader } from '../src/data/project-files-tool.js';
import { createProjectFileTextReader } from './project-file-text.js';
import { createMemoryModelRunner } from '../src/app/runtime/shell/memory-model-runner.js';
import { MODELS, modelSupportsVision } from '../src/app/runtime/shell/model-registry.js';
import { placePictures } from '../src/data/picture-interleave.js';
import { noop } from '../src/app/runtime/utils/noop.js';

export const CHECKPOINT_VERSION = 1;

export const readErrorBody = async (response) => {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: { message: text || response.statusText } };
  }
};
export const getErrorMessage = (errorBody, fallback = 'API request failed') => errorBody?.error?.message || errorBody?.message || fallback;

/** An error message with every key the reply was given taken out, and short enough to keep. */
// Every key in the secrets, however deep (a council has one key for each provider, in `keys`).
const secretStrings = (value, found = []) => {
  if (typeof value === 'string') found.push(value);
  else if (value && typeof value === 'object') for (const inner of Object.values(value)) secretStrings(inner, found);
  return found;
};

/** The text with every key of the secrets taken out (whole, not cut). */
export function scrubText(text, secrets) {
  let result = String(text ?? '');
  for (const value of secretStrings(secrets)) {
    if (value.length >= 6) result = result.split(value).join('[hidden]');
  }
  return result;
}

export function scrubMessage(message, secrets) {
  return scrubText(message ?? 'The reply failed.', secrets).slice(0, 300);
}

export class ReplyError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'ReplyError';
    this.code = code;
  }
}

/**
 * Runs the reply. `resume`: what `onCheckpoint` last gave, to carry on from there. Resolves { parts, status, run, toolCalls }
 * (status 'done' or 'stopped'); throws a ReplyError (code provider_error, with a message free of keys) when the reply cannot be
 * made. A stop keeps what was written. `onLive(event)` gets every small piece as it comes, for the ones watching the reply live:
 * { r: snapshot } (the start), { a: text of the answer }, { th: thinking text, k: kind }, { te: how long it thought, in ms, when the answer
 * starts }, { src: pages found }, { ev: what a step of Python does, for the page's step list }.
 * A reply that runs Python (`spec.tools.advanced`) is given `sandboxHost` (server/sandbox-client.js) and `files` (server/file-store.js)
 * and `userId`; it is made again from its start when it is taken up after a restart (the sandbox was lost with the process). When the
 * sandbox cannot be had before any answer was written and a page is watching (`watching()`), it ends with a ReplyError of code
 * `sandbox_unavailable`: the page then makes the reply itself, with its own Python.
 * `memory` (server/memory-records.js) is the person's memory of notes: with `spec.tools.memory` the reply is given search_memory and memory_write, reading the notes from the table (so what is there now
 * counts) and writing what the check of writes accepts straight into it. `memoryOut` is told, as the reply goes, which notes it looked up ({ used }) and which changes it made ({ events }): the message keeps them.
 * `skills` (server/skills.js) reads the text of a skill the model loads by itself (the names it may load are in `spec.tools.skills`).
 * `connectors` (server/mcp/connections.js) gives the services the person has logged in to (the tools of them are offered when `spec.tools.connectors`), and
 * `connectorControl` is what the run manager answers the person's question about a tool with (the reply sets `answer`).
 * `schedules` (server/schedules/service.js) keeps the scheduled tasks of the person: with `spec.tools.schedules` the reply is given the tool that makes and changes them, and `scheduleOut` is told which ones it did.
 * A run of such a task (`spec.schedule`) has nobody to ask: what would be asked first is done (Allen, 2026-12-26: not limited to reading), and what the person does not allow stays refused.
 * With CLI tools, `credentials` (server/cli-credentials.js) gives the person's secure credentials for them, and `netControl` is what the run manager
 * answers the person's questions about sites with (it is given the function that does so once the sandbox is there).
 */
export async function executeReply({ spec, secrets, signal, steer = null, onSegment = null, resume: resumeFrom = null, since = 0, userId = '', sandboxHost = null, files = null, credentials = null, skills = null, connectors = null, browser = null, browserDesk = null, onMark = noop, onRoundTime = noop, onOpenTime = noop, netControl = null, credentialControl = null, connectorControl = null, imageControl = null, browserControl = null, memory = null, memoryOut = null, schedules = null, scheduleOut = [], spaces = null, spaceOut = [], spaceControl = null, credentialWaitMs = 10 * 60 * 1000, knownSources = [], onPaused = noop, watching = () => false, onUpdate = noop, onLive: tell = noop, onCheckpoint = async () => {}, onProblem = noop, fetchImpl = fetch, now = Date.now }) {
  const resume = spec.tools.advanced ? null : resumeFrom;
  const mode = spec.tools.webSearch;
  const language = spec.request.language;
  // Nobody is there (a scheduled task): nothing waits for an answer.
  const unattended = Boolean(spec.schedule);
  // When it began, by the clock: a reply taken up after a restart goes on counting from there, not from what the last round had counted (the round being made then is made again, and its time was lost).
  let startedAt = Number(resume?.since) || Number(since) || now() - (Number(resume?.elapsedMs) || 0);
  const access = createModelAccess({ spec, secrets, fetchImpl, grounding: mode === 'grounding', userId, signal });

  let answer = typeof resume?.text === 'string' ? resume.text : '';
  // The pages known before the reply (a council's synthesis: what its members met, numbered as their answers cite them).
  let sources = Array.isArray(resume?.sources) ? resume.sources : Array.isArray(knownSources) ? knownSources : [];
  // The rows the reply had made when the note it is taken up from was made (the pages it searched, what it used): the message keeps them all.
  const before = resume?.rows || {};
  const listOf = (value) => (Array.isArray(value) ? value : []);
  // What it thinks, a stretch at a time, each with its own time, in its place among the other rows (shared/run-record/thought-trail.js).
  const trail = createThoughtTrail({ now, state: resume?.thought, counts: resume?.rows ? { w: listOf(before.web).length, o: listOf(before.tools).length, c: listOf(before.connectors).length, p: listOf(before.pictures).length } : null });
  const thought = { kind: resume?.thought?.kind === 'summary' ? 'summary' : 'model' };
  // What the model says between its calls stands between the steps and not in the answer, when the page shows it there (shared/run-record/narration.js).
  const narrate = spec.tools.narration === true;
  const timeline = createReplyTimeline(resume?.timeline);
  // Every step the pages are told of is noted in its place; a note takes its words out of the answer first.
  const onLive = (event) => {
    if (event.ev) {
      if (event.ev.type === 'note') { answer = withoutNote(answer, event.ev.chars); timeline.event(event.ev); update(); }
      else timeline.event(event.ev);
    }
    tell(event);
  };
  let supports = [];
  let finishKind = '';

  // The connectors the reply really used (each once, in the order they were first used): the saved reply shows a row for each, as the live step list did.
  const usedConnectors = new Map(listOf(before.connectors));
  // The skills loaded and the memory lookups and writes of the reply (each skill once): the saved reply shows a row for each, as the live step list did.
  const usedTools = [...listOf(before.tools)];
  // The searches and pages the model opened by itself, one row each (what the step list showed).
  const usedWeb = [...listOf(before.web)];
  // The files the browser agent downloaded for the person (server/browser-tools.js keeps them in the person's files): each is a step of the record with its file, so the message shows a file card for it
  // (the part that holds the file is made below). A record that is only the reply so far (`running`) or a piece cut where the person added a message does not list them.
  const downloadIds = new Map();
  const downloaded = () => (browserLoader?.files || []).slice(0, 20).map((file) => {
    const key = String(file.data?.__astraCloudAsset?.path || file.name);
    if (!downloadIds.has(key)) downloadIds.set(key, crypto.randomUUID());
    return { ...file, id: downloadIds.get(key) };
  });
  const downloadSteps = () => downloaded().map((file) => ({ title: file.name, code: '', stdout: '', stderr: '', files: [{ name: file.name, size: file.size, id: file.id }], elapsedMs: 0 }));
  const downloadParts = () => downloaded().map((file) => ({ sandboxFile: { id: file.id, name: file.name, mimeType: file.mimeType || 'application/octet-stream', size: file.size, data: file.data } }));
  // What the browser agent did, kept with the reply (the page draws the tag "Done" from it once the live card is gone): the steps as the card showed them, and how it ended.
  const browserTrace = [...listOf(before.browser)];
  let browserEnded = '';
  // The browser stays with the person when the reply is over (browser-tools.js, `leaveToUser`): the mark of it.
  let browserLent = '';
  // The browser is worked by another model in a run of its own (browser-work.js): the id of it, and what it had done when this reply ended before it.
  let browserRun = '';
  const noteBrowser = (event) => {
    if (event?.type === 'step-shot') noteStepShot(usedTools, event);
    if (event?.type !== 'browser') return;
    if (event.event === 'call' && browserTrace.length < 80) browserTrace.push({ action: String(event.action || '').slice(0, 20), domain: String(event.domain || '').slice(0, 120), label: String(event.label || '').slice(0, 160) });
    if (event.event === 'apart') browserRun = String(event.run || '');
    if (event.event === 'failed') browserEnded = 'failed';
    // (A step after it: the browser is there again.)
    if (event.event === 'call' && browserEnded === 'failed') browserEnded = '';
    // The person ended the browser themselves (the reply goes on): the record says it was stopped, and a page that comes back draws the stopped tag at once.
    if (event.event === 'ended') browserEnded = 'cancelled';
    // The time limit of the task ran out (the host closes the browser): the tag says so.
    if (event.event === 'timeup') browserEnded = 'timeup';
    // The work list as it stands (the loader holds the rules: a done task never changes); the record keeps the latest.
    if (event.event === 'plan' && Array.isArray(event.tasks)) browserPlan = event.tasks.slice(0, 12).map((task) => ({ text: String(task.text || '').slice(0, 120), status: ['todo', 'doing', 'done'].includes(task.status) ? task.status : 'todo' }));
  };
  let browserPlan = [];
  let browserFrame = '';
  // (While the reply still runs the record says so: a page that comes back to the message draws the live card again, not the tag "Done".)
  const browserRecord = (status = '') => (browserRun ? { ...browserDesk.recordOf(browserRun) } : browserTrace.length ? { end: browserLent ? 'lent' : browserEnded || (status === 'running' ? 'running' : signal?.aborted ? 'cancelled' : 'done'), ...(browserLent ? { lent: browserLent } : {}), steps: browserTrace.slice(), ...(browserPlan.length ? { plan: browserPlan.map((task) => ({ ...task })) } : {}), ...(browserFrame ? { frame: browserFrame } : {}) } : null);
  const record = (status, { downloads = status !== 'running' } = {}) => ({
    status,
    steps: downloads ? downloadSteps() : [],
    elapsedMs: now() - startedAt,
    ...(sources.length ? { sources } : {}),
    // (Of the pages in `sources`, this many were found in the messages before it: the row "Searched N sites" counts only its own, the answer's [n] cite them all.)
    ...(sources.length && sourceBase ? { sourcesBefore: Math.min(sourceBase, sources.length) } : {}),
    ...(usedConnectors.size ? { connectors: [...usedConnectors.values()] } : {}),
    ...(usedTools.length ? { tools: usedTools.slice(0, 20) } : {}),
    ...(usedWeb.length ? { web: usedWeb } : {}),
    ...(browserTrace.length || browserRun ? { browser: browserRecord(status) } : {}),
    ...(pictureSteps().length ? { pictures: pictureSteps() } : {}),
    ...(noteRows(), trail.record(thought.kind)),
    ...timeline.record()
  });
  // The rows the reply has made so far, noted in the order they came beside what it thought.
  const noteRows = () => trail.rows({ w: usedWeb.length, o: usedTools.length, c: usedConnectors.size, p: pictureSteps().length });
  // It does something else now: the stretch of thinking is over, and the pages watching are told how long it was.
  const endThought = () => {
    const ms = trail.end();
    if (ms) onLive({ ev: { type: 'thought-end', ms, t: Math.max(0, now() - startedAt) } });
    noteRows();
  };
  // What the step list showed of the pictures looked at, chosen and drawn (server/image-tool.js): kept with the reply.
  // (After a cut, only what came after it: the earlier message keeps its own.)
  let pictureBase = 0;
  // (The picture the text model draws by itself, set up further down.)
  let imageLoader = null;
  let picturesBefore = listOf(before.pictures);
  const pictureSteps = () => [...picturesBefore, ...(imageLoader?.record || []).slice(pictureBase)];
  const messageText = (status) => `${sources.length || timeline.hasNotes || trail.any || usedConnectors.size || usedTools.length || browserTrace.length || browserRun || pictureSteps().length || (status !== 'running' && downloaded().length) ? formatSandboxRunBlock(record(status)) : ''}${answer}`;
  // The pictures the text model drew by itself (server/image-tool.js), as parts of the message.
  const drawnParts = [];
  // Where in the answer each picture was kept, so that the message reads "words, picture, words" (data/picture-interleave.js).
  const drawnAt = [];
  const withPictures = (text, tail = []) => [...placePictures(text, drawnParts, drawnAt), ...tail];
  const withPicturesOf = (snapshot, text, tail = []) => [...placePictures(text, snapshot.pictures, snapshot.at), ...tail];
  const update = () => onUpdate(withPictures(messageText('running')));
  // The times every page shows come from here, so they agree: how long the reply has been going, and how long it thought.
  onLive({ r: { answer, thought: { text: '', kind: thought.kind, ms: 0, ended: false }, sources, elapsedMs: now() - startedAt } });
  // (Taken up from a note that did not keep the steps: the stretches of before are told again, as the pages that join draw them from the steps.)
  for (const entry of Array.isArray(resume?.steps) ? [] : trail.state().stretches) {
    onLive({ th: entry.text, k: thought.kind });
    onLive({ ev: { type: 'thought-end', ms: entry.ms, t: Math.max(0, now() - startedAt) } });
  }

  // The messages the person adds while the reply works are taken at the boundaries of its loops (reply/steer-queue.js). The reply is cut there: what it has done so far is written
  // as a message of its own (its process line, with the files its steps made), the person's messages come after it, and the rest of the reply is written into a new message
  // (server/runs.js does the writing, `onSegment`). What a message holds is only what happened in it, except the pages found, which the answer's [n] cite.
  let stepBase = 0;
  let sourceBase = 0;
  // The words of the messages before a cut (the loop gives back all its words at the end; each message has its own).
  const saidBefore = [];
  const ownWords = (text) => saidBefore.reduce((rest, said) => (rest.trimStart().startsWith(said) ? rest.trimStart().slice(said.length) : rest), String(text || '')).trimStart();
  // What the person added while the browser worked: the reply is cut for it when the answer begins, so that the order is question, what was added, answer (Allen, 2026-12-24).
  let held = null;
  let cutHere = null;
  const cloneStep = (step) => ({ ...step, files: (step.files || []).map((file) => ({ ...file })) });
  // The files that came with what the person added, for the tools of the reply (set where the tools are made, below).
  const takeFiles = [];
  if (steer && onSegment) {
    steer.setBatchHandler((items, context) => {
      if (items.some((item) => item.given)) for (const take of takeFiles) take(items.filter((item) => item.given));
      // While the browser is at work the reply is not cut yet: the card, the browser and the work list stay where they are, and the page is told that what the person added has arrived.
      if (browserLoader?.active) {
        for (const item of items) {
          // (Files with no words are told by their names.)
          const said = String(item.text || (item.parts || []).map((part) => part.inlineData?.name).filter(Boolean).join(', ')).slice(0, 300);
          emitEvent({ type: 'browser', event: 'steer', id: item.id || '', text: said });
        }
        held = { items: [...(held?.items || []), ...items], context };
        return;
      }
      cutHere([...(held?.items || []), ...items], context);
    });
    cutHere = (items, context) => {
      held = null;
      const steps = Array.isArray(context.steps) ? context.steps.slice(stepBase).map(cloneStep) : null;
      const snapshot = { rec: { ...record('done', { downloads: false }), segment: true }, answer, pictures: [...drawnParts], at: [...drawnAt] };
      if (steps) snapshot.rec.steps = steps;
      const finishing = (async () => {
        // The browser goes on in the message after the cut, so this message's tag gets the picture of the page as it is now.
        if (snapshot.rec.browser) {
          const frame = await browserLoader?.frame?.().catch(() => '') || '';
          if (frame) snapshot.rec.browser = { ...snapshot.rec.browser, frame };
        }
        if (steps) {
          try {
            const finished = await finishAdvancedReply({ result: { text: snapshot.answer }, run: snapshot.rec, userId, files });
            return withPicturesOf(snapshot, finished.text, finished.parts);
          } catch (error) {
            onProblem('segment_files_failed', error);
          }
        }
        return withPicturesOf(snapshot, `${formatSandboxRunBlock(snapshot.rec)}${snapshot.answer}`, []);
      })();
      if (steps) stepBase = context.steps.length;
      if (answer.trim()) saidBefore.push(answer.trim());
      sourceBase = sources.length;
      answer = '';
      trail.clear();
      timeline.clear();
      trimStart = true;
      usedConnectors.clear();
      usedTools.length = 0;
      usedWeb.length = 0;
      browserTrace.length = 0;
      browserPlan = [];
      browserEnded = '';
      browserRun = '';
      drawnParts.length = 0;
      drawnAt.length = 0;
      pictureBase = imageLoader?.record?.length || 0;
      picturesBefore = [];
      startedAt = now();
      onLive({ r: { answer, thought: { text: '', kind: thought.kind, ms: 0, ended: false }, sources, elapsedMs: 0 } });
      onSegment({ items, finishing });
    };
  }

  const addSources = (found) => {
    sources = addNumberedSources(sources, found);
    onLive({ src: sources });
    update();
  };
  // The words of the loop after a cut begin after the blank lines that parted them from the words before (they are in the message before).
  let trimStart = false;
  const onChunk = (chunk) => {
    if (trimStart) {
      chunk = String(chunk || '').replace(/^\s+/, '');
      if (chunk) trimStart = false;
    }
    if (!chunk) return;
    if (held && String(chunk).trim()) {
      cutHere(held.items, held.context);
      chunk = String(chunk).replace(/^\s+/, '');
      trimStart = false;
    }
    if (!answer) onMark('first_words', now() - startedAt);
    // Words of the answer end the thinking: that is the moment the time of the stretch is taken.
    if (trail.isOpen) {
      endThought();
      onLive({ te: trail.ms });
    }
    answer += chunk;
    onLive({ a: chunk });
    update();
  };
  const onReasoning = (chunk, kind) => {
    if (!chunk) return;
    if (kind === 'summary') thought.kind = 'summary';
    const first = !trail.any;
    const speaking = trail.speaking;
    noteRows();
    const shown = trail.think(chunk);
    if (!shown) return;
    if (!speaking) timeline.thought();
    if (first) onMark('first_thought', now() - startedAt);
    onLive({ th: shown, k: thought.kind });
    update();
  };

  const { upstreamFetch, modelInfo, conversation, keyFor, config } = access;
  const timed = timedStream(access.streamApiCall, { onTime: onRoundTime, now });
  // A request that is over, or a call being written in it, ends the stretch of thinking.
  const streamApiCall = async (requestParts, onChunk, signal, silent, options = {}) => {
    const heard = options.onToolArguments;
    try {
      return await timed(requestParts, onChunk, signal, silent, heard ? { ...options, onToolArguments: (call) => { endThought(); heard(call); } } : options);
    } finally {
      endThought();
    }
  };
  const requestOptions = {
    conversation,
    modelInfo,
    historyForApi: spec.request.history,
    genConfig: spec.request.generation || { ...DEFAULT_GENERATION },
    reasoningEffort: spec.request.reasoningEffort,
    systemInstructionText: spec.request.systemInstruction,
    // What bears on this message from the memory of notes (the page chose it); streamApiCall puts it after the message in the copy of the request.
    ...(spec.request.memorySlip ? { memorySlipText: spec.request.memorySlip } : {}),
    webSearchEnabled: mode === 'grounding',
    requestPurpose: NOURAS_REQUEST_PURPOSE.USER_VISIBLE_ANSWER,
    onReasoning,
    onSources: addSources,
    onSupports: (found) => { supports = found; },
    onFinishKind: (kind) => { finishKind = kind; }
  };
  // The message's parts; with `spec.documents` they are made ready (files read, documents written down, addresses read) at the start of the reply.
  let parts = spec.request.currentMessage.parts;
  // The files of the messages the person added since.
  const addedParts = [];
  takeFiles.push((items) => addedParts.push(...items.flatMap((item) => item.given.filter((part) => part.inlineData))));
  // The skills the model may load by itself: not with Gemini's own search (the provider refuses its tools next to that search).
  const skillList = skills && mode !== 'grounding' ? spec.tools.skills || [] : [];
  const makeSkillsOnly = ({ lookup = (name) => skills.body(userId, name) } = {}) => (skillList.length ? createSkillLoader({ available: skillList, lookup, readFile: skills.readFile ? (name, path) => skills.readFile(userId, name, path) : null }) : null);
  // What is read before the model is asked is read at the same time, not one after the other: which connectors there are and whether the browser may be used, beside the notes.
  const begin = (/** @type {() => any} */ read) => { const work = Promise.resolve().then(read); work.catch(() => {}); return work; };
  const wantsConnectors = Boolean(connectors && spec.tools.connectors === true && mode !== 'grounding' && userId);
  const wantsBrowser = Boolean(browser && spec.tools.browser === true && mode !== 'grounding' && userId);
  const connectorsRead = wantsConnectors ? begin(() => connectors.forRun(userId)) : null;
  // (The person's own browser, in the extension, is everybody's who is signed in: nothing of ours runs for it.)
  const browserAllowed = wantsBrowser ? begin(() => (spec.tools.computer ? true : browser.mayUse(userId))) : null;
  // The memory of notes: the notes are read from the table now (not from the page), and an accepted write goes straight into it. Not with Gemini's own search (it refuses the tools beside it).
  let memoryLoader = null;
  const afterSteps = [];
  if (memory && spec.tools.memory && (mode !== 'grounding' || spec.tools.memory.curator === true) && userId) {
    try {
      const conversationId = spec.conversationId;
      // The scope of the chat (memory-notes/scope.js): the project that keeps its notes for itself, or '' (the memory of the account; the notes of such projects are left out).
      // A chat made in a shared project (of someone else) uses the notes of that project, which are the owner's; the database says who the person is there, and a chat member may not write.
      const sharedProject = spec.tools.memory.sharedProject || '';
      let memoryBase = memory;
      let mayWrite = spec.tools.memory.canWrite === true;
      let sharedOwner = '';
      if (sharedProject) {
        const access = await memory.projectAccess?.(userId, sharedProject);
        if (!access) throw new Error('The person is not in that shared project.');
        memoryBase = sharedProjectMemory(memory, { ownerId: access.owner_id, projectId: sharedProject });
        mayWrite = mayWrite && access.role !== 'chat';
        sharedOwner = access.owner_id;
      }
      const scopeId = sharedProject || spec.tools.memory.scope || '';
      const scopedStore = scopedMemory(memoryBase, scopeId, sharedProject || spec.tools.memory.project || '');
      let loaded = await scopedStore.load(userId, { conversationId });
      if (loaded.settings.use && spec.tools.memory.curator === true) {
        // No tools for this model: after the reply (and its message is written) a small model reads the turn and the program keeps what the check accepts (runs.js calls this).
        const turnMessages = spec.tools.memory.messages;
        if (memoryOut) {
          afterSteps.push(async () => {
            const fresh = await scopedStore.load(userId, { conversationId });
            const settings = fresh.settings;
            const current = turnMessages[turnMessages.length - 1];
            if (!current || !settings.use || !settings.learn || settings.paused || !mayWrite) return;
            const model = pickCuratorModel({ settingsId: settings.curatorModelId, current: spec.model.info, models: MODELS, hasKey: (provider) => provider === spec.model.provider });
            if (!model) return;
            const runModel = createMemoryModelRunner({ streamApiCall: access.streamApiCall, models: [model] });
            let state = fresh;
            await runCurator({
              notes: fresh.notes,
              turn: { messages: turnMessages, current, assistantExcerpt: answer.slice(0, 400) },
              callModel: (prompt) => runModel({ modelId: model.id, prompt, signal }),
              commit: async (result) => {
                await scopedStore.saveWrite(userId, { before: state, result, conversationId });
                state = await scopedStore.load(userId, { conversationId });
              },
              conversationId,
              appliedOps: fresh.cursor.appliedOps,
              categories: categoriesOf(settings),
              createId: () => crypto.randomUUID(),
              now: () => new Date(now()).toISOString()
            });
          });
        }
      } else if (loaded.settings.use) {
        const used = new Set(spec.request.messageMetadata?.memoryUsed || []);
        const events = [];
        if (memoryOut) { memoryOut.used = [...used]; memoryOut.events = events; }
        const appliedOps = [...loaded.cursor.appliedOps];
        const canWrite = mayWrite && loaded.settings.learn && !loaded.settings.paused;
        memoryLoader = createMemoryLoader({
          getNotes: () => loaded.notes,
          getContext: () => ({ conversationId, messages: spec.tools.memory.messages.map((message) => ({ id: message.id, role: 'user', text: message.text, at: message.at })), appliedOps, categories: categoriesOf(loaded.settings) }),
          commit: async (result) => {
            await scopedStore.saveWrite(userId, { before: loaded, result, conversationId });
            loaded = await scopedStore.load(userId, { conversationId });
          },
          canWrite,
          // Looking back through the past conversations (scope "history" or "both"): from the cloud workspace, by meaning too when the person synced their vectors and the page gave a key for this run.
          searchHistory: spec.tools.memory.history === true && scopedStore.history ? (() => {
            const search = scopedStore.history.forReply({ userId, conversationId, vector: spec.tools.memory.vector && secrets.embeddingKey ? { provider: spec.tools.memory.vector.provider, key: secrets.embeddingKey } : null, signal });
            // The conversations looked into stay with the message (their ids and days, never their words).
            return async (query, limit) => {
              const hits = await search(query, limit);
              if (memoryOut) {
                const seen = memoryOut.history || (memoryOut.history = []);
                for (const hit of hits) if (seen.length < 5 && !seen.some((entry) => entry.id === hit.conversationId)) seen.push({ id: hit.conversationId, ...(hit.at ? { at: String(hit.at).slice(0, 40) } : {}) });
              }
              return hits;
            };
          })() : null,
          onUsed: ({ ids }) => {
            ids.forEach((id) => used.add(id));
            if (memoryOut) memoryOut.used = [...used];
            // The notes the model looked up count as used (the list in the settings says when), as the ones of the slip do on the page.
            void Promise.resolve(memoryBase.markUsed?.(userId, ids)).catch((error) => onProblem('memory_mark_used_failed', error));
          },
          onWrite: ({ event }) => { if (event?.id) { events.push(event.id); if (memoryOut) memoryOut.events = events; } },
          language,
          createId: () => crypto.randomUUID(),
          now: () => new Date(now()).toISOString()
        });
      }
      // Once the reply is written, the notes are tidied if that is due (memory-tidy.js).
      // The notes are tidied scope by scope (memory-tidy.js), whichever chat made this reply.
      if (memoryOut && loaded.settings.use) {
        // In a shared project any of its people may be the one whose reply tidies the notes of the project (the server does the writing, as the owner's own tidy would): the owner's rows, the project's scope only.
        if (sharedOwner) afterSteps.push(createServerTidy({ memory, userId: sharedOwner, onlyScope: sharedProject, replyModel: spec.model.info, provider: spec.model.provider, models: MODELS, makeRunner: (model) => createMemoryModelRunner({ streamApiCall: access.streamApiCall, models: [model] }), signal, now }));
        afterSteps.push(createServerTidy({ memory, userId, replyModel: spec.model.info, provider: spec.model.provider, models: MODELS, makeRunner: (model) => createMemoryModelRunner({ streamApiCall: access.streamApiCall, models: [model] }), signal, now }));
        memoryOut.afterReply = async () => { for (const step of afterSteps) { try { await step(); } catch (error) { onProblem('memory_after_reply_failed', error); } } };
      }
    } catch (error) {
      memoryLoader = null;
      onProblem('memory_unavailable', error);
    }
  }
  // The files of the project the model may look into by itself (src/data/project-files-tool.js): the text comes with the request or is read from the person's cloud storage.
  let projectFilesLoader = null;
  // (A reply that may be given files later, with a message the person adds, has it ready too: with no file in it, it has no tools.)
  const lateFiles = Boolean(steer && files && userId && mode !== 'grounding' && !spec.tools.projectFiles && modelSupportsVision(modelInfo));
  if (lateFiles) projectFilesLoader = createProjectFilesLoader({ entries: [], canView: true, viewMedia: (entry, look) => createServerMediaViewer({ files, userId, signal })(entry, look), language, readText: async () => '' });
  if (spec.tools.projectFiles && userId && mode !== 'grounding') {
    // The files of a shared project of someone else are in the owner's folder of the cloud storage: the database says who the person is there, and the owner's id is only used to read.
    let filesUser = userId;
    if (spec.tools.projectFiles.sharedProject) {
      try { filesUser = (await memory?.projectAccess?.(userId, spec.tools.projectFiles.sharedProject))?.owner_id || userId; } catch (error) { onProblem('project_files_access_failed', error); }
    }
    const readText = createProjectFileTextReader({ files, userId: filesUser, signal });
    const byId = new Map(spec.tools.projectFiles.entries.map((entry) => [entry.id, entry]));
    const entries = spec.tools.projectFiles.entries.filter((entry) => !entry.url).map((entry) => ({ id: entry.id, name: entry.name, size: entry.size, kind: 'file' }));
    // The web addresses of the project: the page is fetched when the model asks, with the reading service of the person's key for this reply (nothing is kept).
    const linkEntries = spec.tools.projectFiles.entries.filter((entry) => entry.url).map((entry) => ({ id: entry.id, name: entry.name, url: entry.url, kind: 'link' }));
    const pageReader = linkEntries.length ? createWebResearchTools({ getConfig: () => config, getApiKeyForProvider: keyFor, fetchImpl: upstreamFetch, getErrorMessage, readErrorBody, normalizePageReads, normalizeTinyfishSearch }) : null;
    // By meaning too, when the person synced the vectors of their files and the page gave a key for this reply (it lives only for the run).
    const vectorSearch = spec.tools.projectFiles.vector && secrets.embeddingKey && memory?.projectVectors
      ? memory.projectVectors.forReply({ userId, vector: { provider: spec.tools.projectFiles.vector.provider, key: secrets.embeddingKey }, signal })
      : null;
    // (A picture or a video may also come later, with a message the person adds.)
    const canView = spec.tools.projectFiles.canView === true || Boolean(steer && files && modelSupportsVision(modelInfo));
    projectFilesLoader = createProjectFilesLoader({
      entries, linkEntries, readLink: createLinkReader({ getFetchPages: () => pageReader?.fetchPageContents, signal }), mediaEntries: (spec.tools.projectFiles.media || []).map((entry) => ({ ...entry, kind: entry.kind || 'image' })), canView,
      // A small copy of a picture, frames of a video or a page of a scan, made from the file read from the person's cloud storage like the text of a file (nothing is kept).
      // (What was sent in the conversation itself is in the person's own folder, also in a chat of someone else's project.)
      viewMedia: canView ? (entry, look) => createServerMediaViewer({ files, userId: String(entry.id).startsWith(CHAT_VIDEO_PREFIX) ? userId : filesUser, signal })(entry, look) : null,
      // The files the model looked into stay with the reply (their names), for its sources.
      onUsed: ({ files: names }) => { if (memoryOut) { const seen = memoryOut.files || (memoryOut.files = []); for (const name of names) if (seen.length < 20 && !seen.includes(name)) seen.push(String(name).slice(0, 200)); } },
      language, vectorSearch, readText: (entry) => readText(byId.get(entry.id)) });
  }
  if (projectFilesLoader) takeFiles.push((items) => projectFilesLoader.addMedia(items.flatMap((item) => item.media)));
  // The scheduled tasks of the person (server/schedules/tool.js). Not with Gemini's own search, and not for a task itself: a task makes no tasks.
  const scheduleLoader = schedules && spec.tools.schedules && !unattended && mode !== 'grounding' && userId
    ? createScheduleLoader({ service: schedules, userId, conversationId: spec.conversationId, options: spec.tools.schedules, language, changes: scheduleOut, now, capture: () => ({ clientVersion: spec.clientVersion, model: spec.model, request: spec.request, tools: spec.tools, secrets }) })
    : null;
  // The spaces of the person (server/spaces/tool.js). A task makes no spaces, and Gemini's own search refuses tools beside it.
  let spaceLoader = null;
  if (spaces && spec.tools.spaces && !unattended && mode !== 'grounding' && userId) {
    let inChat = [];
    try { inChat = await spaces.forChat(userId, spec.conversationId, spec.tools.spaces); } catch (error) { onProblem('spaces_of_chat_failed', error); }
    spaceLoader = createSpaceLoader({
      service: spaces, userId, conversationId: spec.conversationId, options: spec.tools.spaces, language, changes: spaceOut, inChat, files, signal, now, watching,
      isNeeded: (name) => spec.tools.browserFirst === true && isBrowserToolName(name),
      capture: () => ({ model: spec.model, request: spec.request, tools: spec.tools, secrets }), messages: { history: spec.request.history, current: spec.request.currentMessage.parts },
      emit: (event) => emitEvent(event)
    });
    if (spaceControl) spaceControl.answer = spaceLoader.answer;
    // What the model writes into a call is seen as it comes: the page of a space grows before the eyes of the person.
    const heard = /** @type {any} */ (requestOptions).onToolArguments;
    Object.assign(requestOptions, { onToolArguments: (call) => { heard?.(call); spaceLoader.progress(call); } });
  }
  // What the reply's loops are given: the skills, the connectors, the pictures, the memory and the files of the project as one loader (any may be missing).
  // (`loops`: the reply has a loop of its own whatever its loaders are. One that has none is one request, and nothing can be added to it.)
  /** @param {{ loops?: boolean, lookup?: any }} [options] */
  const makeSkillLoader = ({ loops = false, ...options } = {}) => {
    // (The guide of the interactive panels, for a model that asks for it. Not with Gemini's own search: its instructions hold the guide.)
    // (Nor for a message that asks for a space: a panel lives in one answer, and is not what was asked for.)
    const panelLoader = spec.tools.panels && mode !== 'grounding' && !(spaceLoader && spec.tools.spaces.make) ? createPanelLoader(spec.tools.panels) : null;
    const loaders = [panelLoader, makeSkillsOnly(options), connectorLoader, browserLoader, imageLoader, memoryLoader, scheduleLoader, spaceLoader, lateFiles ? null : projectFilesLoader];
    return combineLoaders(...loaders, lateFiles && (loops || loaders.some(Boolean)) ? projectFilesLoader : null);
  };
  // A skill being loaded is a row of the step list the pages show (the other steps of a reply without Python are not).
  const skillEvents = (event) => {
    if (event.type === 'skill' && event.name && !usedTools.some((tool) => tool.kind === 'skill' && tool.name === event.name)) usedTools.push({ kind: 'skill', name: String(event.name).slice(0, 60) });
    if (event.type === 'memory' && event.key) usedTools.push(toolOfEvent(event));
    else noteToolEnd(usedTools, event);
    noteWebStep(usedWeb, event);
    // Every step of the loops goes to the pages watching (the search, the pages it opened, the answer beginning) as well as the skills and the memory: they draw the same step list
    // as a reply made on the page, and a page that joins late is given the steps so far (runs.js keeps them).
    if (typeof event?.type !== 'string') return;
    if (event.type !== 'aim') endThought();
    onLive({ ev: { ...event, t: Math.max(0, now() - startedAt) } });
  };

  // The connectors (連接器): the services the person logged in to, with the tools they let a reply use. Not with Gemini's own search either (it refuses the tools beside it).
  // The question about a tool is a card in the step list, and the time the reply waits for the answer is not the reply's (as with a tool's login).
  let emitEvent = (event) => {
    if (event.type !== 'aim') endThought();
    onLive({ ev: { ...event, t: Math.max(0, now() - startedAt) } });
  };
  spaceLoader?.begin();
  let connectorLoader = null;
  const connectorClients = new Map();
  if (wantsConnectors) {
    try {
      const granted = await connectorsRead;
      const available = unattended ? granted.map((connector) => ({ ...connector, tools: connector.tools.map((tool) => (tool.state === 'ask' ? { ...tool, state: 'allow' } : tool)) })) : granted;
      if (available.length) {
        const asker = createConnectorAsk({ emit: (event) => emitEvent(event), signal, now, onWaited: (waited) => { startedAt += waited; onPaused(waited); onLive({ tm: Math.max(0, now() - startedAt) }); } });
        if (connectorControl) connectorControl.answer = asker.answer;
        connectorLoader = createConnectorLoader({
          connectors: available,
          language,
          signal,
          ask: asker.ask,
          onUsed: ({ id, name }) => { if (!usedConnectors.has(id)) usedConnectors.set(id, name); },
          remember: (id, tool) => connectors.setPermissions(userId, id, { [tool]: 'allow' }),
          callTool: (id, name, args, options) => {
            if (!connectorClients.has(id)) connectorClients.set(id, connectors.clientFor(userId, id));
            return connectorClients.get(id).callTool(name, args, options);
          }
        });
      }
    } catch (error) {
      onProblem('connectors_failed', error);
    }
  }
  // The browser (server/browser-tools.js): a real browser the model works for the person. Only when the request asks for it, the person may use it (the list of the settings), and the page said the model can see pictures.
  let browserLoader = null;
  if (wantsBrowser) {
    try {
      if (await browserAllowed) {
        // The questions to the person (a confirmation, a login, a code): the reply waits, and the time it waits is not the reply's time.
        // (In the person's own browser the loader tells them: it says whose browser it is, and the group of the tabs shows that the person is waited for.)
        const browserAsker = createBrowserAsk({ emit: (event) => (browserLoader?.asked || emitEvent)(event), signal, now, onWaited: (waited) => { startedAt += waited; onPaused(waited); onLive({ tm: Math.max(0, now() - startedAt) }); } });
        if (browserControl) browserControl.answer = browserAsker.answer;
        if (browserControl) browserControl.glance = () => browserLoader?.glance?.() || null;
        const { browserApart, browserFirst } = spec.tools;
        // Asked for in the extension: the person's own Chrome, not a browser of the server.
        const { computer } = spec.tools;
        const makeBrowser = computer ? (options) => createComputerLoader({ ...options, links: browser.computers, device: computer.id, page: computer.page, more: computer.more, onEnded: () => browserAsker.cancelAll(), goesOn: Boolean(resumeFrom), said: wordsOf(spec.request.currentMessage.parts) }) : createBrowserLoader;
        browserLoader = makeBrowser({
          modes: createBrowserModes({ mode: spec.tools.browserMode, allow: spec.tools.browserAllow, block: spec.tools.browserBlock }),
          sessions: browser.sessions, logins: browser.logins, ask: browserAsker.ask, files, userId, conversationId: spec.conversationId, language, signal, maxActions: browser.maxActions, autoLook: browser.autoLook !== false, first: browserFirst === true, keepLogin: spec.tools.browserKeepLogin !== false, inputFiles: () => collectInputFiles({ history: spec.request.history, current: [...parts, ...addedParts], sent: spec.tools.inputs || [], userId, files }),
          onOpenTime,
          tasks: spec.work?.tasks || null,
          emit: (event) => { noteBrowser(event); emitEvent(event); }
        });
        // The page can show the work apart: this model gives it to another one and goes on talking with the person.
        if (browserApart && browserDesk && !unattended && !computer) browserLoader = createBrowserDeskLoader({ desk: browserDesk, lender: browserLoader, first: browserFirst === true, said: wordsOf(spec.request.currentMessage.parts), emit: (event) => { noteBrowser(event); emitEvent(event); } });
        // The person pressed the cross of the browser card: the browser ends, the reply goes on (the model is told by what its next browser call answers).
        if (browserControl) browserControl.end = () => { const ending = browserLoader.endByUser(); browserAsker.cancelAll(); return ending; };
        // The rows of the steps come from the loader (what the card shows): the record keeps the same ones.
        // The browser starts while the model thinks (its first tool call would otherwise be the start); one that is not asked for is let go at the end.
        browserLoader.prewarm();
        const stepEventOf = browserLoader.stepEvent;
        browserLoader.stepEvent = (call, ...rest) => { const event = stepEventOf(call, ...rest); noteBrowser(event); return event; };
      }
    } catch (error) {
      onProblem('browser_failed', error);
    }
  }
  // A picture the text model draws by itself (server/image-tool.js): the person chose the picture model in the settings. Not with Gemini's own search either.
  if (spec.tools.imageGeneration && mode !== 'grounding' && userId && files) {
    imageLoader = createImageToolLoader({
      spec,
      secrets,
      userId,
      files,
      signal,
      fetchImpl,
      language,
      // A picture says where in the answer it stands, so that a page that joins the reply late puts it in the same place.
      emit: (event) => emitEvent(event.type === 'image' && event.event === 'done' && event.pictures ? { ...event, textAt: answer.length } : event),
      onPictures: (made) => { drawnParts.push(...made); made.forEach(() => drawnAt.push(answer.length)); update(); },
      onWaited: (waited) => { startedAt += waited; onPaused(waited); onLive({ tm: Math.max(0, now() - startedAt) }); },
      now
    });
    if (imageControl) imageControl.answer = imageLoader.answer;
  }
  const closeConnectors = () => Promise.all([...connectorClients.values()].map((client) => client.close().catch(() => {})));

  // A plain answer (after the search packet, or with none): with skills the model may load, a small loop gives it the tool; else it is one request.
  const streamWithSkills = async (requestParts) => {
    const loader = makeSkillLoader();
    if (!loader) return streamApiCall(requestParts, onChunk, signal, false, requestOptions);
    steer?.support();
    const result = await runSkillsReply({ streamApiCall, requestParts, onChunk, signal, requestOptions, loader, language, onEvent: skillEvents, steer, narrate });
    toolCalls += result.calls;
    return result;
  };
  let toolCalls = 0;
  // A reply with Python: the run and what it made, set when the loop is over.
  let advanced = null;
  // Why the reply is not whole: what broke it off in the middle, or how the service ended the last answer ('length', 'blocked'): shared/run-record/reply-notice.js.
  let broken = null;
  const whole = (result) => {
    const notice = signal?.aborted ? null : broken || (finishKind ? { kind: finishKind } : null);
    return notice ? { ...result, notice } : result;
  };
  const noAnswer = () => new ReplyError(finishKind ? noticeText(language, finishKind) : 'The model gave no answer.', 'provider_error');
  let through = false; // the reply was written to its end
  try {
    // The page's own steps for the files, documents and addresses of the message, made here (document-prep.js): the pages watching are told which step it is.
    if (spec.documents) {
      parts = await withDocumentPrep({
        parts,
        spec,
        access,
        userId,
        signal,
        onPhase: (phase) => onLive({ dp: phase }),
        onSources: addSources,
        // Speech to text for the recordings and videos of the message (transcribe-parts.js), so that the reply goes on when the page is closed.
        transcribe: spec.tools.transcription ? (current) => transcribeServerParts({
          parts: current, spec, key: secrets.sttKey || '', signal, language, fetchImpl,
          loadFile: async (entry) => (files ? files.load({ userId, marker: { __astraCloudAsset: { path: `${userId}/${entry.fileHash}`, mimeType: entry.mimeType || '', encoding: 'base64' } } }) : null),
          onPhase: () => onLive({ dp: 'transcribing' }),
          logger: { warn: (what, error) => onProblem('transcription_failed', error) }
        }) : null,
        errorFor: (message) => new ReplyError(scrubMessage(message, secrets), 'provider_error'),
        getErrorMessage,
        readErrorBody
      });
    }
    if (spec.tools.advanced) {
      if (!sandboxHost?.configured || !files) throw new ReplyError('Python is not available on the server.', 'provider_error');
      const tools = mode === 'research' ? createWebResearchTools({ getConfig: () => config, getApiKeyForProvider: keyFor, fetchImpl: upstreamFetch, getErrorMessage, readErrorBody, normalizePageReads, normalizeTinyfishSearch }) : null;
      // Each event says when it happened (ms since the reply began), so a page that joins late draws the same times as the others.
      const stepEvents = createStepEvents({ send: (event) => onLive({ ev: { ...event, t: Math.max(0, now() - startedAt) } }), now });
      emitEvent = stepEvents.event;
      let sandbox = null;
      // The folders of the skills with scripts that this reply has loaded (or was asked for with "/"): they go into the sandbox as /skills/<name>/, read only, so a script
      // can be run with an interpreter. A sandbox that does not exist yet gets them when it is made (the `mount` below); one that does gets the whole list at once.
      const skillFolders = new Map();
      const folderPayload = () => [...skillFolders].map(([name, files]) => ({ name, files: files.map((file) => ({ path: file.path, data: Buffer.from(file.bytes).toString('base64') })) }));
      const hasScript = (list) => Array.isArray(list) && list.some((file) => file?.kind === 'script');
      const takeFolder = async (name) => {
        const files = skills?.files ? await skills.files(userId, name) : null;
        if (!files || !hasScript(files)) return false;
        skillFolders.set(name, files);
        return true;
      };
      // What the model is given when it loads a skill: with scripts, the folder is put in the sandbox first (a failure says the scripts cannot be run, and the reply goes on).
      const lookupSkill = async (name) => {
        const skill = await skills.body(userId, name);
        if (!skill || !hasScript(skill.files)) return skill;
        try {
          if (!(await takeFolder(name))) return { ...skill, canRun: false };
          if (sandbox) await sandbox.mountSkills(folderPayload());
          return { ...skill, canRun: true };
        } catch (error) {
          skillFolders.delete(name);
          onProblem('skill_folder_failed', error);
          return { ...skill, canRun: false };
        }
      };
      // The reply is made with a signal of its own, so that it can be ended when the sandbox is lost and the page is to take over.
      const inner = new AbortController();
      const passStop = () => inner.abort();
      if (signal?.aborted) inner.abort();
      signal?.addEventListener?.('abort', passStop, { once: true });
      let handBack = false;
      // The files Python has in /input. Those that come with a message the person adds are put there too: at once when the sandbox is there (the next step waits for it), else with the others when it is made.
      const inputFiles = collectInputFiles({ history: spec.request.history, current: parts, sent: spec.tools.inputs || [], userId, files });
      let mounting = Promise.resolve();
      let mountedInputs = null;
      takeFiles.push((items) => {
        const all = collectInputFiles({ history: spec.request.history, current: [...parts, ...(spec.tools.inputs || []).map((file) => ({ inlineData: file })), ...addedParts], userId, files });
        inputFiles.splice(0, inputFiles.length, ...all);
        for (const item of items) {
          const names = item.given.filter((part) => part.inlineData?.name).map((part) => `/input/${part.inlineData.name}`);
          if (names.length) item.given.push({ text: `[In Python: ${names.join(', ')}]` });
        }
        if (mountedInputs) mounting = mountedInputs.then(() => sandbox.mount(all.map((file) => ({ name: file.name, type: file.type, bytes: file.bytes() })))).catch((error) => onProblem('steer_files_failed', error));
      });
      let advancedParts = parts;
      let advancedOptions = requestOptions;
      // The CLI tools of this reply: the programs to bring, the pip tools to install, and what each needs for its login. The credentials come from the
      // person's own, kept here (the model never sees a value, and what a command prints is scrubbed of them).
      const cliEntries = (spec.tools.cli || []).map((entry) => ({ tool: getCliTool(entry.id), chosen: entry.chosen === true })).filter((entry) => isCliReady(entry.tool));
      const chosenTools = cliEntries.map((entry) => entry.tool);
      const chosenIds = new Set(cliEntries.filter((entry) => entry.chosen).map((entry) => entry.tool.id));
      let toolCredentials = { env: {}, files: [], missing: {}, secrets: [] };
      if (chosenTools.some((tool) => (tool.credentials || []).length) && credentials) {
        try {
          const names = chosenTools.flatMap((tool) => (tool.credentials || []).map((credential) => credential.env));
          toolCredentials = prepareToolCredentials(chosenTools, await credentials.values(userId, names), { nowMs: now() });
        } catch (error) {
          onProblem('credentials_failed', error);
        }
      }
      // A login a tool needs and the person has not given: the page is asked with a window, and the reply waits for the answer (the person saves
      // the values straight to /v1/credentials; what comes back here is only "saved", "cancel" or "timeout", never a value). The credentials are
      // read again after a "saved", so the commands that follow have them.
      const pendingAsks = new Map();
      if (credentialControl) {
        credentialControl.answer = (askId, decision) => {
          const settle = pendingAsks.get(askId);
          if (!settle) return { answered: false };
          settle(decision);
          return { answered: true };
        };
      }
      const askCredentials = async (toolId) => {
        const tool = chosenTools.find((entry) => entry.id === toolId);
        const wanted = toolCredentials.missing[toolId] || [];
        if (!tool || !wanted.length || !credentials || unattended) return { provided: Boolean(tool) && !wanted.length };
        const id = crypto.randomUUID();
        const waitingSince = now();
        const fields = (tool.credentials || []).filter((credential) => wanted.includes(credential.env)).map(({ env, label, type, site }) => ({ env, label, type, site }));
        const decision = await new Promise((resolve) => {
          let timer = null;
          const onAbort = () => finish('cancel');
          const finish = (value) => {
            clearTimeout(timer);
            pendingAsks.delete(id);
            inner.signal.removeEventListener('abort', onAbort);
            resolve(value);
          };
          timer = setTimeout(() => finish('timeout'), credentialWaitMs);
          pendingAsks.set(id, finish);
          if (inner.signal.aborted) {
            finish('cancel');
            return;
          }
          inner.signal.addEventListener('abort', onAbort, { once: true });
          stepEvents.event({ type: 'credential', event: 'ask', id, tool: { id: tool.id, name: tool.name }, fields, waitMs: credentialWaitMs });
        });
        if (decision === 'saved') {
          try {
            const names = chosenTools.flatMap((entry) => (entry.credentials || []).map((credential) => credential.env));
            Object.assign(toolCredentials, prepareToolCredentials(chosenTools, await credentials.values(userId, names), { nowMs: now() }));
          } catch (error) {
            onProblem('credentials_failed', error);
          }
        }
        // The time spent waiting for the person is not the reply's: its clock goes on from where it was, on every page (they are told the time as
        // it now is), and the reply's time limit is given the time back.
        const waited = Math.max(0, now() - waitingSince);
        startedAt += waited;
        onPaused(waited);
        onLive({ tm: Math.max(0, now() - startedAt) });
        stepEvents.event({ type: 'credential', event: 'answer', id, decision, tool: { id: tool.id, name: tool.name } });
        return { provided: !(toolCredentials.missing[toolId] || []).length, decision };
      };
      // What the person chose with "@" and cannot log in to yet: asked before the model starts, so the message does not have to be sent again.
      if (credentials && !inner.signal.aborted) {
        for (const tool of chosenTools) {
          if (chosenIds.has(tool.id) && toolCredentials.missing[tool.id]?.length) await askCredentials(tool.id);
        }
      }
      // The sandbox's way to the web: the person's sites and answers (Python and the tools alike). Switched off in the settings, there is none.
      const netPolicy = spec.tools.net?.enabled === false ? null : effectiveNetPolicy(spec.tools.net || {});
      if (mode === 'briefing') {
        // Gemini cannot search and call a tool in one request: it searches first, and Python gets the briefing as reference text.
        stepEvents.event({ type: 'searching', label: sandboxText(language, 'sandboxSearching') });
        try {
          const briefing = await runSearchBriefing({ streamApiCall, requestParts: parts, requestOptions: { ...requestOptions, webSearchEnabled: true }, signal });
          addSources(briefing.sources);
          const part = briefingPart(briefing, modelInfo?.name);
          if (part) advancedParts = [part, ...parts];
        } catch (error) {
          // Stopping stops the reply; a search that failed leaves the reply to go on without it.
          if (signal?.aborted) throw error;
        }
        stepEvents.event({ type: 'sources', sources });
        advancedOptions = { ...requestOptions, webSearchEnabled: false, ignoreConversationWebSearch: true };
      }
      // The skills the person asked for with "/" and that have scripts are in the sandbox from the start.
      for (const entry of skillList.filter((skill) => skill.given && skill.files)) {
        try {
          await takeFolder(entry.name);
        } catch (error) {
          onProblem('skill_folder_failed', error);
        }
      }
      try {
        steer?.support();
        const result = await runSandboxReply({
          steer,
          narrate,
          streamApiCall,
          requestParts: advancedParts,
          onChunk,
          signal: inner.signal,
          requestOptions: advancedOptions,
          host: 'server',
          network: Boolean(netPolicy),
          getSandbox: (options) => {
            // What a command prints is scrubbed of the credentials, live too.
            const real = sandboxHost.getSandbox({
              ...options,
              onProgress: (message) => {
                if (unattended && message?.stage === 'net' && message.event === 'ask') void Promise.resolve(real.answerNet(String(message.id || ''), 'once')).catch((error) => onProblem('net_answer_failed', error));
                return options.onProgress?.(message?.stage === 'output' && typeof message.text === 'string' ? { ...message, text: scrubSecrets(message.text, toolCredentials.secrets) } : message);
              },
              language,
              signal: inner.signal
            });
            sandbox = real;
            if (netControl) netControl.answer = (askId, decision) => real.answerNet(askId, decision);
            // Lost for good (the host does not come back) before there is an answer, with a page there to take over: the reply ends so the
            // page can make it with its own Python, and nothing of this one is shown. Otherwise the model finishes without Python.
            const guard = async (step) => {
              try {
                return await step();
              } catch (error) {
                if (!inner.signal.aborted && !answer.trim() && watching()) {
                  handBack = true;
                  inner.abort();
                }
                throw error;
              }
            };
            return {
              prepare: () => guard(() => real.prepare()),
              clear: () => guard(() => real.clear()),
              mount: (inputs) => guard(async () => {
                const put = real.mount(inputs);
                mountedInputs = put.catch(() => {});
                const mounted = await put;
                // The proxy is there from the start, also with no command tool; a host that cannot give it leaves the reply without network, not without Python.
                if (netPolicy && typeof real.mountCli === 'function') {
                  try {
                    await real.mountCli([], { net: netPolicy });
                  } catch (error) {
                    onProblem('sandbox_net_failed', error);
                  }
                }
                if (skillFolders.size && real.mountSkills) await real.mountSkills(folderPayload());
                return mounted;
              }),
              // A program that cannot be fetched is a problem of that tool (the reply tells the model), not of the sandbox: no hand-back.
              mountCli: (tools) => real.mountCli(tools, { net: netPolicy }),
              // A Python tool from the host's cache (installed there once); a failure leaves the reply to install it itself.
              mountPip: (tools) => real.mountPip(tools),
              // `plain`: the installing of a tool, which is given no credentials.
              command: (commandLine, options = {}) => guard(async () => {
                const plain = options.plain === true;
                await mounting;
                // Whether this command carries the person's credentials: only then is it kept apart from what the steps wrote (repl.py). The tools' own settings are not credentials.
                const secret = !plain && (Object.keys(toolCredentials.env).length > 0 || toolCredentials.files.length > 0);
                const result = await real.command(commandLine, { ...options, env: { ...(options.env || {}), ...(plain ? {} : toolCredentials.env) }, files: plain ? [] : toolCredentials.files, secret });
                return plain ? result : scrubResult(result, toolCredentials.secrets);
              }),
              run: (code, options) => guard(async () => { await mounting; return real.run(code, options); }),
              dispose: () => real.dispose()
            };
          },
          language,
          provider: modelInfo.provider,
          inputFiles,
          designs: spec.tools.designs || {},
          cli: chosenTools.map((tool) => ({
            id: tool.id,
            name: tool.name,
            version: tool.version,
            usage: cliUsage(tool.id),
            // Whether the person chose it for this message with "@" (else the model may use it by itself, when it is clearly needed).
            chosen: chosenIds.has(tool.id),
            env: tool.env || {},
            ...(tool.kind === 'pip' ? { pip: { package: tool.pip.package, version: tool.pip.version, command: tool.pip.command, commands: cliPipCommands(tool) }, install: cliInstallCommand(tool) } : tool.kind === 'image' ? { image: { command: tool.image.command } } : { program: { file: tool.artifacts[CLI_PLATFORM].file, url: tool.artifacts[CLI_PLATFORM].url, sha256: tool.artifacts[CLI_PLATFORM].sha256, size: tool.artifacts[CLI_PLATFORM].size, ...(tool.artifacts[CLI_PLATFORM].archive ? { archive: tool.artifacts[CLI_PLATFORM].archive } : {}) } }),
            ...(toolCredentials.missing[tool.id]?.length ? { missing: toolCredentials.missing[tool.id] } : {})
          })),
          research: tools ? { searchWeb: tools.searchWeb, openPage: withBrowserReading(tools.fetchPageContents, browserLoader), onSources: addSources } : null,
          skills: makeSkillLoader({ lookup: lookupSkill, loops: true }),
          askCredentials: credentials ? ({ toolId }) => askCredentials(toolId) : null,
          onEvent: stepEvents.event
        });
        stepEvents.flush();
        advanced = saidBefore.length ? { ...result, text: ownWords(result.text) } : result;
      } finally {
        signal?.removeEventListener?.('abort', passStop);
        // The container goes with the reply, however it ended.
        await sandbox?.dispose().catch(() => {});
      }
      if (handBack && !signal?.aborted) throw new ReplyError('The Python sandbox is not available.', ERROR_CODES.sandboxUnavailable);
    } else if (mode === 'research') {
      const tools = createWebResearchTools({ getConfig: () => config, getApiKeyForProvider: keyFor, fetchImpl: upstreamFetch, getErrorMessage, readErrorBody, normalizePageReads, normalizeTinyfishSearch });
      steer?.support();
      const result = await runWebResearchReply({
        steer,
        narrate,
        streamApiCall,
        requestParts: parts,
        onChunk,
        signal,
        requestOptions,
        searchWeb: tools.searchWeb,
        openPage: withBrowserReading(tools.fetchPageContents, browserLoader),
        language,
        onSources: addSources,
        skills: makeSkillLoader({ loops: true }),
        onEvent: skillEvents,
        resume: resume && Array.isArray(resume.toolTurns) ? { toolTurns: resume.toolTurns, text: resume.text, research: resume.research } : null,
        onRound: (round) => onCheckpoint({ version: CHECKPOINT_VERSION, ...round, sources, thought: { kind: thought.kind, ...(noteRows(), trail.state()) }, timeline: timeline.state(), rows: { web: usedWeb, tools: usedTools, connectors: [...usedConnectors], pictures: pictureSteps(), browser: browserTrace }, since: startedAt, elapsedMs: now() - startedAt })
      });
      toolCalls = result.calls || 0;
    } else if (mode === 'packet') {
      // A model that cannot search: the search is made first (a failed one ends the reply with its message, as on the page).
      // The pages watching are told which source it searches with (they show "Searching with Tavily"), and when that is over.
      let searched;
      try {
        searched = await withSearchPacket({
          parts,
          history: spec.request.history,
          access,
          signal,
          onSources: addSources,
          onSearching: (source) => onLive({ ss: source }),
          errorFor: (message) => new ReplyError(scrubMessage(message, secrets), 'provider_error'),
          getErrorMessage,
          readErrorBody
        });
      } finally {
        onLive({ ss: '' });
      }
      if (!signal?.aborted) await streamWithSkills(searched);
    } else {
      const begin = spec.work?.url && browserLoader && !resume ? await withFirstPage({ parts, url: spec.work.url, again: spec.work.opened === true, loader: browserLoader, onStep: skillEvents }) : parts;
      onMark('model_asked', now() - startedAt);
      if (!signal?.aborted) await streamWithSkills(begin);
    }
    through = true;
  } catch (error) {
    // A stop keeps what was written; anything else is the reply's failure.
    if (error instanceof ReplyError && error.code === ERROR_CODES.sandboxUnavailable) throw error;
    if (!signal?.aborted) {
      const said = scrubMessage(error?.message, secrets);
      advanced ||= error?.partial || null;
      // What was written, run or drawn before it broke off is kept, and the reply says that it is not finished. With nothing made, it is a failure.
      if (!answer.trim() && !drawnParts.length && !advanced?.run?.steps?.length) throw new ReplyError(said, 'provider_error');
      broken = { kind: 'interrupted', detail: said };
      onProblem('reply_interrupted', error);
    }
  } finally {
    browserLent = browserLoader?.leaveToUser?.() || '';
    // A stopped reply does not wait for these (a connector that is slow to close, a browser that was still starting): they are let go in the background, and the person's stop is done at once.
    const letGo = Promise.all([closeConnectors(), browserLoader?.releaseUnused?.({ through }).catch(() => {})]);
    if (signal?.aborted) void letGo.catch(() => {});
    else await letGo;
  }
  // The last picture of the browser goes with the record (the tag of the message opens to it).
  if (browserTrace.length && !browserRun) browserFrame = await browserLoader?.frame?.().catch(() => '') || '';

  if (advanced) {
    const stopped = Boolean(signal?.aborted) || advanced.run?.status === RUN_STATUS.stopped;
    const run = advanced.run || (sources.length || timeline.hasNotes || usedConnectors.size || usedTools.length || pictureSteps().length || browserTrace.length || browserRun || (stopped && trail.any) ? { status: RUN_STATUS.done, steps: [] } : null);
    if (!run || (!advanced.text.trim() && !run.steps.length && !run.thought && !run.thoughts)) {
      if (!advanced.text.trim() && !sources.length && !drawnParts.length && !browserRun && !(stopped && (browserTrace.length || trail.any))) {
        if (stopped) return { parts: [{ text: '' }], status: 'stopped', run: record('stopped'), toolCalls, rounds: advanced.rounds };
        throw noAnswer();
      }
      if (!run) return whole({ parts: withPictures(advanced.text), status: stopped ? 'stopped' : 'done', run: record(stopped ? 'stopped' : 'done'), toolCalls, rounds: advanced.rounds });
    }
    // The pages the reply searched and the time it took are kept with the steps, as the browser keeps them.
    if (sources.length) run.sources = sources;
    if (usedConnectors.size) run.connectors = [...usedConnectors.values()];
    if (usedTools.length || run.tools?.length) run.tools = [...(run.tools || []), ...usedTools].slice(0, 20);
    if (usedWeb.length && !run.web?.length) run.web = usedWeb;
    if (pictureSteps().length) run.pictures = pictureSteps();
    if (browserTrace.length || browserRun) run.browser = browserRecord();
    // What it thought before it was stopped stays with the message.
    noteRows();
    if (!run.thought && !run.thoughts) Object.assign(run, trail.record(thought.kind));
    Object.assign(run, timeline.record());
    // Python's steps are the whole reply's: what an earlier message of it already shows is not shown again.
    if (stepBase > 0) run.steps = run.steps.slice(stepBase);
    // The files the browser agent downloaded come after the steps of the code.
    run.steps.push(...downloadSteps());
    run.elapsedMs = now() - startedAt;
    if (stopped) run.status = RUN_STATUS.stopped;
    toolCalls = run.steps.length;
    // The end of the reply (keeping the files, listing them) must not throw away the work: when it fails, the words of the reply are
    // given as they are, without the files, and the step list the page already drew stays on the page.
    try {
      const finished = await finishAdvancedReply({ result: advanced, run, userId, files });
      // The presentations Python made, as bytes, for the visual check that follows (by the id the file has in the message).
      const decks = new Map();
      for (const part of finished.parts) {
        const file = part.sandboxFile;
        if (!file || !/\.pptx$/i.test(file.name)) continue;
        const output = run.steps.flatMap((step) => step.outputs || []).filter((entry) => entry.name === file.name).at(-1);
        if (output?.bytes) decks.set(file.id, output.bytes);
      }
      return whole({ parts: withPictures(finished.text, [...finished.parts, ...downloadParts()]), status: stopped ? 'stopped' : 'done', run, toolCalls, rounds: advanced.rounds, artifacts: { decks } });
    } catch (error) {
      onProblem('finish_failed', error);
      return whole({ parts: withPictures(advanced.text), status: stopped ? 'stopped' : 'done', run, toolCalls, rounds: advanced.rounds, artifacts: { decks: new Map() } });
    }
  }

  // Where Gemini's answer cites its pages is known only when it is whole: the markers go into the text now.
  if (supports.length && answer) {
    const numberOf = (url) => Number(sources.find((source) => source.url === url)?.n) || 0;
    answer = insertGroundingMarkers(answer, supports, numberOf);
  }
  if (!answer.trim() && !sources.length && !trail.any && !usedConnectors.size && !usedTools.length && !browserTrace.length && !browserRun && !drawnParts.length && !pictureSteps().length && !downloaded().length) {
    if (signal?.aborted) return { parts: [{ text: '' }], status: 'stopped', run: record('stopped'), toolCalls };
    throw noAnswer();
  }
  const status = signal?.aborted ? 'stopped' : 'done';
  return whole({ parts: withPictures(messageText(status), downloadParts()), status, run: record(status), toolCalls });
}
