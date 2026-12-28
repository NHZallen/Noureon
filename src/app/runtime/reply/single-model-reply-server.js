// A reply of one model that the server makes (single-model-response-lifecycle.js): it is handed over (runtime/server-reply/server-reply.js),
// then followed, its words, thinking and steps drawn as they come, until the server has written it. When the server does not take it, the
// reply is made on this device (and says so when that is worth knowing).

import { NOURAS_REQUEST_PURPOSE } from '../nouras/nouras-policy.js';
import { getRuntimeText } from '../i18n/runtime-texts.js';
import { cliIdsForReply } from '../cli/cli-state.js';
import { connectorProblem } from '../connector/connector-chosen.js';
import { registerSandboxFileParts } from '../../../shared/sandbox/sandbox-files.js';
import { recordEvent, recordFiles, recordHistory, recordSchedules, recordSpaces, recordUsed } from '../memory-store/memory-trace.js';
import { announceSpaceEvent, spaceRequest } from '../../ui/spaces/space-events.js';

// What the server says it is doing with the message's files and addresses, as the stage the wait row draws (the page's own names for them).
const DOCUMENT_STAGES = { reading: 'fileReading', pdf: 'makingPdf', translating: 'documentTranslation', links: 'linkedPages' };

/**
 * Asks the server to make the reply (when `prep.plan` says it can). Resolves { serverRun, madeHere }: the run to follow, or null, and
 * whether the server was asked and did not take it (the reply is then made here, and its line says so).
 */
export async function handOverToServer({ serverReply, getConfig, supportsVision }, request, prep) {
  const { conversation, modelInfo, userParts, uiLanguage, assistantMessageId, sequence, onMemoryContextResolved, getHistorySourceIds, requestParts } = request;
  const { plan, canCallTools, cli, replyMode, ownSearchReply, availableSkills, memoryAccess, memoryTools, panels, serverPrepares, hasAddresses, skillOptions } = prep;
  // A tool was chosen but cannot be used for this reply: the person is told (the reply is made without it).
  if (!canCallTools && cliIdsForReply(getConfig(), userParts).chosen.length) serverReply.notify('cli-tool-model', uiLanguage);
  else if (!plan.ok && cli.chosen.length) serverReply.notify('cli-local', uiLanguage);
  else {
    const problem = connectorProblem(userParts, { canCallTools, ownSearchReply, onServer: plan.ok });
    if (problem) serverReply.notify(problem, uiLanguage);
  }
  if (!plan.ok) return { serverRun: null, madeHere: false };
  // A video the model looks at with the tool is read by the server from the copy kept in the person's cloud: the copy is made first (a reply the server cannot read it for is made here).
  for (const part of request.chatVideoParts || []) {
    const path = await serverReply.keepFile?.({ mimeType: part.inlineData.mimeType, data: part.inlineData.data });
    if (!path || !path.endsWith(`/${part.mediaInfo?.hash}`)) return { serverRun: null, madeHere: false };
  }
  // Its pictures go with the request; the copies the tool enlarges are made meanwhile (nothing waits for them: without one, the model is told that part cannot be shown now).
  for (const part of request.chatPictureParts || []) if (typeof part.inlineData.data === 'string') void Promise.resolve(serverReply.keepFile?.({ mimeType: part.inlineData.mimeType, data: part.inlineData.data })).catch(() => {});
  const started = await serverReply.start({
    conversation,
    modelInfo,
    requestParts,
    webSearch: plan.webSearch,
    // Python runs on the server too: with the Design menu's choices and the files attached to this message.
    advanced: Boolean(plan.advanced),
    // The check of a presentation the reply writes: asked of the server when the page's setting is on and the model can see images.
    visionCheck: getConfig().visionCheckEnabled !== false && modelInfo?.outputModality !== 'image' && supportsVision?.(modelInfo)
      ? { deckDesign: conversation?.deckDesign || 'auto', advanced: replyMode.advanced }
      : null,
    designs: { deck: conversation?.deckDesign || 'auto', document: conversation?.documentDesign || 'auto' },
    cli: cli.ids,
    cliChosen: cli.chosen,
    skills: ownSearchReply ? [] : availableSkills,
    // The connectors of the person (a model that calls tools, not with the provider's own search): the server reads which ones are connected.
    connectors: canCallTools && !ownSearchReply,
    // The interactive panels as a tool: the server gives the guide when the model asks for it.
    panels: panels || null,
    // The scheduled tasks: a model that calls tools may make them. How it searches when a task runs, and whether it has Python then.
    schedules: canCallTools && !ownSearchReply ? { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, webSearch: prep.searchesByTool ? 'research' : modelInfo?.provider === 'gemini' ? 'grounding' : 'off', advanced: replyMode.advanced } : null,
    // The spaces: a model that calls tools may make and change them. (Which one is open beside the chat goes along.)
    spaces: canCallTools && !ownSearchReply ? spaceRequest({ make: conversation?.__astraPendingResponse?.makesSpace === true, inProject: Boolean(conversation?.folderId) }) : null,
    collect: request.collect,
    // The memory of notes: whether the reply may write to it and what the person said in this conversation (the server reads the notes from the person's table).
    memory: memoryAccess ? memoryAccess.snapshot({ curator: !memoryTools }) : null,
    // The files of the project the model may look into by itself (the server reads them from the cloud).
    projectFiles: request.projectFiles?.snapshot() || null,
    // Speech to text made by the server (so that the reply goes on when the page is closed), when the person turned it on and the message has a file to do.
    transcription: request.serverTranscription || null,
    // The message goes as the person sent it; the server prepares its files and addresses (the translator is the one set in Settings).
    documents: serverPrepares ? { linkedPages: hasAddresses } : null,
    // A video that is looked at with the tool is not sent as a file: the server reads the copy in the cloud.
    inputs: userParts.filter((part) => part?.inlineData?.data && !request.chatVideoParts?.includes(part)).map((part) => ({
      name: part.inlineData.name || `attachment.${String(part.inlineData.mimeType || '').split('/')[1] || 'bin'}`,
      mimeType: part.inlineData.mimeType || '',
      data: part.inlineData.data
    })),
    assistantMessageId,
    sequence,
    signal: request.signal,
    uiLanguage,
    config: getConfig(),
    requestOptions: { onMemoryContextResolved, requestPurpose: NOURAS_REQUEST_PURPOSE.USER_VISIBLE_ANSWER, panelTool: Boolean(panels), projectFilesCatalog: request.projectFiles?.catalogText || '', ...skillOptions },
    getHistorySourceIds
  });
  if (started.ok) return { serverRun: started.run, madeHere: false };
  // Not taken because it could not be reached or was busy: the reply is made here, and its line says so (no notice over the page). Its sandbox
  // down: said over the page too (nothing else would tell why closing the page ends a reply with Python).
  if (started.notify === 'unreachable' || started.notify === 'busy' || started.notify === 'sandbox') {
    if (started.notify === 'sandbox') serverReply.notify('sandbox', uiLanguage);
    return { serverRun: null, madeHere: true };
  }
  if (started.notify) serverReply.notify(started.notify, uiLanguage);
  return { serverRun: null, madeHere: false };
}

/**
 * Follows the reply the server makes, drawing its words (`onChunk`), thinking and steps as they come. `reply` is the reply's own record
 * (sources, run, files); `view` is single-model-reply-live-view.js; `progress(stage, message)` draws the wait row. `runHere(onChunk)` makes
 * the reply on this device instead, when the server lost its Python before it had an answer. Resolves the text of the answer.
 */
export async function followServerReply({ serverReply, now, setRunStartedAt, getRunStartedAt }, { serverRun, reply, view, progress, signal, uiLanguage, assistantMessageId, targetElement, conversationId = '', advanced, runHere }, onChunk) {
  let documentStageShown = false;
  try {
    const outcome = await serverRun.follow({
      signal,
      onRun: (run) => { reply.searchSources = run.sources; },
      // The seconds are the server's.
      onTiming: (elapsedMs) => {
        setRunStartedAt(now() - elapsedMs);
        view.setStartedAt(getRunStartedAt());
      },
      // What the model thinks is shown as it thinks, as in a reply made here.
      onThought: (chunk, kind, soFarMs) => view.showThinking(chunk, kind === 'summary' ? 'summary' : undefined, soFarMs),
      onThoughtEnd: (ms) => view.endThinking(ms),
      // The server is searching first (for a model that cannot search): the line the page shows when it does that itself.
      onSearching: (source) => {
        if (source && !view.answered) progress('searchTranslation', getRuntimeText(uiLanguage, source === 'tinyfish' ? 'searchingTinyfish' : 'searchingTavily'));
      },
      // The server is preparing the message's files and addresses: the same lines the page shows when it does that itself.
      onDocumentPhase: (phase) => {
        if (view.answered) return;
        // The server is turning the speech of the recordings and videos into text.
        if (phase === 'transcribing') { progress('preparing', getRuntimeText(uiLanguage, 'transcribingSpeech')); documentStageShown = true; return; }
        const stage = DOCUMENT_STAGES[phase];
        if (stage) progress(stage);
        else if (documentStageShown) progress('preparing', 'Checking model capabilities');
        documentStageShown = Boolean(stage);
      },
      // The steps of Python (and the pages it searched) as they happen, in the same step list as a reply made here.
      // Each event says when it happened on the server, so every page draws the same times.
      onEvent: (event) => {
        if (event.type === 'reset') {
          view.resetSteps();
          return;
        }
        // (The page of a space as it is being written, and the question how it looks: the card under the reply takes them.)
        if (event.type === 'space' && event.event) { announceSpaceEvent(targetElement, { ...event, runId: serverRun.runId, conversationId }); return; }
        const at = Number.isFinite(event.t) ? getRunStartedAt() + event.t : null;
        view.noteOwnSearch(event, { at });
        view.event(at !== null ? { ...event, at } : event);
      },
      onText: (delta) => {
        view.serverText(delta);
        onChunk(delta);
      },
      onCut: (chars) => onChunk.cut?.(chars)
    });
    if (outcome.run) {
      reply.sandboxRun = outcome.run;
      if (outcome.run.sources?.length) reply.searchSources = outcome.run.sources;
    }
    reply.steersLeft = outcome.steersLeft || [];
    reply.notice = outcome.notice || null;
    // What the server's memory did for this reply goes where the page's own would (the message takes it from there when it is saved).
    if (outcome.memory) {
      recordUsed(conversationId, outcome.memory.used);
      (outcome.memory.events || []).forEach((id) => recordEvent(conversationId, id));
      recordHistory(conversationId, outcome.memory.history);
      recordFiles(conversationId, outcome.memory.files);
      recordSchedules(conversationId, outcome.memory.schedules);
      recordSpaces(conversationId, outcome.memory.spaces);
    }
    reply.cut = outcome.segment || null;
    if (outcome.rewritten && targetElement?.dataset) targetElement.dataset.streamRendered = 'false';
    // The server may check the presentations of the reply too: the page then follows that check and makes none of its own.
    serverReply.noteVision?.(assistantMessageId, { vision: Boolean(serverRun.vision), visionRunId: outcome.visionRunId });
    // The files the reply made are parts of its message (their bytes are in the person's cloud storage; they are brought here).
    if (outcome.extraParts?.length) {
      reply.sandboxParts = outcome.extraParts;
      reply.pictureOffsets = outcome.pictureOffsets || [];
      registerSandboxFileParts(reply.sandboxParts);
    }
    return outcome.text;
  } catch (error) {
    // The server lost its Python before it had an answer, and this page was there: the reply is made here, with the page's own Python.
    if (error?.code === 'sandbox_unavailable' && advanced) {
      reply.sandboxRun = null;
      return runHere(onChunk);
    }
    throw serverReply.localizeError(error, uiLanguage);
  } finally {
    // (A space that was being made is over with the reply, however it ended.)
    announceSpaceEvent(targetElement, { event: 'over', runId: serverRun.runId, conversationId });
  }
}
