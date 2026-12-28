// A reply of one model, from the message sent to the text saved. The stages, each a module of its own:
//   single-model-reply-prepare.js     what kind of reply it is (Advanced mode, who searches, tools, skills, whether the server makes it)
//   single-model-reply-server.js      handed over to the server and followed
//   single-model-reply-local.js       made on this device (Python in the browser, or a stream of words)
//   single-model-reply-live-view.js   the step list and the thinking while it is made
//   single-model-reply-finish.js      the run record and the text saved
// This file joins them, and draws the wait row before the first words.

import { sendMarks } from './send-marks.js';
import { hasLookable, lookableVideoParts } from '../messages/lookable-videos.js';
import { getPageTranscription } from '../memory-store/memory-ref.js';
import { addNumberedSources } from '../../../shared/citations/source-numbering.js';
import { watchCitations } from '../../ui/citations/citation-pills.js';
import { patchHTML } from '../../ui/dom/patch-html.js';
import { getRuntimeText } from '../i18n/runtime-texts.js';
import { NOURAS_REQUEST_PURPOSE } from '../nouras/nouras-policy.js';
import { looksLikeFileTask, prepareReply } from './single-model-reply-prepare.js';
import { followServerReply, handOverToServer } from './single-model-reply-server.js';
import { createLocalReply } from './single-model-reply-local.js';
import { createReplyLiveView } from './single-model-reply-live-view.js';
import { composeReplyText, recordReplyRun } from './single-model-reply-finish.js';
import { replySteering } from '../features/reply-steering.js';
import { untilStopped } from './until-stopped.js';
import { replyCut } from './reply-cut.js';
import { liftSandboxRunBlock } from '../../../shared/run-record/sandbox-run-block.js';
import { withoutNote } from '../../../shared/run-record/narration.js';
import { SERVICES, provideService } from '../services.js';
import { projectOf } from '../projects/project-instructions.js';

// What a reply makes as it goes: the request as it stands, the pages searched (kept with the reply, shown as "Searched N sites"), its run record,
// its files and documents, and where the provider's own search cites its pages.
const createReplyRecord = ({ userParts, synthesis, replyMode }) => {
  const reply = {
    requestParts: userParts,
    searchSources: Array.isArray(synthesis?.sources) ? [...synthesis.sources] : [],
    // The provider's own web search (Gemini) reports the pages it used as the answer streams; rounds add to them. A page that was found
    // and then read is both, so each is kept once.
    addSearchSources: (found) => {
      reply.searchSources = addNumberedSources(reply.searchSources, found);
    },
    groundingSupports: [],
    // The run record (or the reason for Standard mode) kept above the answer.
    sandboxRun: !replyMode.advanced && replyMode.reason && looksLikeFileTask(userParts)
      ? { status: 'done', steps: [], fallback: replyMode.reason }
      : null,
    // Files the run made, kept as parts of the reply message, and documents the code handed to the design system, as file blocks.
    sandboxParts: [],
    // Where in the answer each picture a text model drew stood (data/picture-interleave.js).
    pictureOffsets: [],
    sandboxDocuments: '',
    // Why it is not whole: what broke it off ({ kind, detail }), and how the service ended the last answer ('length', 'blocked' or ''): shared/run-record/reply-notice.js.
    notice: null,
    finishKind: ''
  };
  return reply;
};

export function createSingleModelResponseLifecycle({
  now = () => Date.now(),
  getOutputMode,
  renderSingleModelProgress,
  startProgressTicker,
  stopProgressTicker,
  buildSingleModelTranslatedRequestParts,
  streamApiCall,
  streamMarkdownResponse,
  playbackStreamingMarkdownResponse,
  renderIncrementalResponse,
  getOpenCouncilDetailKeys,
  restoreOpenCouncilDetails,
  getConfig = () => ({}),
  // Without it (older callers, tests) replies never use Advanced mode.
  supportsToolCalling = null,
  // (modelInfo) => whether the model can look at images: the automatic visual check of presentations is asked of the server for those.
  supportsVision = null,
  // The keys the person has set: whether photos can be looked for on the web (the panels of an answer).
  getApiKeyForProvider = () => '',
  // The model's own web searching ({ canUse(modelInfo), searchWeb, openPage }, see web-research-reply.js). Without it a search is
  // a packet in front of the request.
  webResearch = null,
  // Replies run by the server ({ plan, start, notify, localizeError }, see runtime/server-reply/server-reply.js). Without it every reply is made here.
  serverReply = null,
  getWindow = () => globalThis.window,
  getDocument = () => globalThis.document,
  // ({ parts, firstNumber }) => the nodes of the cards of pictures a text model drew, bound and numbered: they are put in the reply as soon as they are made.
  mountPictures = null
}) {
  // The person stopped the reply that is being made: the wait row is not drawn again.
  let halted = false;
  let progressTimer = null;
  let latestProgress = null;
  // The step list is there ("Working · thinking"): it says the reply is under way, so the waiting dot is no longer drawn.
  let stepsShown = false;
  // When the reply began, for the seconds shown. For a reply the server makes it is moved to the server's own clock, so every page
  // that shows the reply shows the same seconds.
  let runStartedAt = 0;

  const stop = () => {
    if (!progressTimer) return;
    stopProgressTicker(progressTimer);
    progressTimer = null;
  };

  const renderProgress = (targetElement, startedAt, stage, message, extra = {}) => {
    if (halted) return latestProgress;
    latestProgress = {
      ...latestProgress,
      stage,
      message,
      elapsedMs: now() - runStartedAt,
      ...extra
    };
    if (!stepsShown) patchHTML(targetElement, renderSingleModelProgress(latestProgress));
    return latestProgress;
  };

  const startTicker = (targetElement) => {
    progressTimer = startProgressTicker(() => {
      if (stepsShown) return;
      latestProgress = {
        ...latestProgress,
        elapsedMs: now() - runStartedAt
      };
      // Only the numbers change in place: see patch-html.js.
      patchHTML(targetElement, renderSingleModelProgress(latestProgress));
    });
  };

  replyCut.bringFilesWith(serverReply?.hydrateParts);
  provideService(SERVICES.replyParts, { streamApiCall, getConfig, getApiKeyForProvider, supportsToolCalling, supportsVision, webResearch, serverReply, getWindow });

  const run = async ({
    targetElement,
    userParts,
    modelInfo,
    conversation,
    webSearchEnabled = false,
    onMemoryContextResolved = () => {},
    signal,
    uiLanguage,
    // For a reply the server makes: the id and place of the message it writes, and the conversations the memory drew on.
    assistantMessageId = null,
    sequence = 0,
    getHistorySourceIds = () => [],
    // A reply the server is still making, picked up again after the page was closed or left: it is only followed.
    resumeRun = null,
    // The synthesis of a council (docs/superpowers/specs/2026-10-19-council-tools-design.md, §2.2): a reply like any other, made here, to a request
    // put together by the council: { instruction, sources } (what the synthesizer is told, and the pages the members met). It searches nothing and
    // reads no address of its request (the members did); it has no history (the request says what it needs). With `resumeRun`, the council the
    // server holds, followed from its synthesis on.
    synthesis = null
  }) => {
    if (synthesis) webSearchEnabled = false;
    // A model that calls tools looks into the files of the project by itself (project-files-access.js): the texts, and the pictures (found by their vectors, looked at with view_project_file).
    // Nothing of the media of a project goes with the message: it is too big for a model to take whole.
    let projectFiles = !synthesis && !resumeRun && projectOf(conversation)?.sources?.length ? await (await import('../projects/project-files-access.js')).createProjectFilesAccess({ conversation, toolsAllowed: Boolean(supportsToolCalling?.(modelInfo)) && !(webSearchEnabled && !webResearch?.canUse(modelInfo)), canViewPictures: Boolean(supportsVision?.(modelInfo)) }) : null;
    // Before the server (or the model) has the reply nothing of it exists: the person's Stop ends the waiting at once. (A reply that is picked up again, and the synthesis of a council, are
    // followed to their end.)
    const until = (work) => (resumeRun || synthesis ? work : untilStopped(work, signal));
    halted = false;
    stepsShown = false;
    stop();
    const startedAt = now();
    runStartedAt = startedAt;
    latestProgress = {
      stage: 'preparing',
      message: getRuntimeText(uiLanguage, 'preparingRequest'),
      modelName: modelInfo?.name || conversation.model,
      startedAt,
      elapsedMs: 0,
      receivedChars: 0
    };
    const request = { userParts, modelInfo, conversation, webSearchEnabled, onMemoryContextResolved, signal, uiLanguage, assistantMessageId, sequence, getHistorySourceIds, resumeRun, synthesis, projectFiles };
    const progress = (stage, message, extra) => renderProgress(targetElement, startedAt, stage, message, extra);
    // A recording or a video attached to this message gets the words said in it written down, when the person turned speech to text on (transcription/page-transcription.js): by the server when it makes
    // the reply (so that it goes on when the page is closed), else here before the request is put together. The text is kept with the message, and the request puts it in place of the file for a model that
    // cannot take the file itself (provider-request-support.js).
    const transcription = !synthesis && !resumeRun ? getPageTranscription() : null;
    const wantsSpeech = Boolean(transcription?.isEnabled() && userParts.some((part) => transcription.needs(part)));
    request.transcribes = wantsSpeech;
    const speechHere = async () => {
      if (!wantsSpeech) return;
      stop();
      progress('preparing', getRuntimeText(uiLanguage, 'transcribingSpeech'));
      startTicker(targetElement, startedAt);
      await transcription.ensureParts(userParts, { signal, onProgress: ({ name, done, total, file, files }) => progress('preparing', `${getRuntimeText(uiLanguage, 'transcribingSpeech')}${files > 1 ? ` (${file}/${files})` : ''}${name ? ` — ${name}` : ''}${total ? ` ${done}/${total}` : ''}`) });
      // The note for a video that is looked at with the tool has the words said in it.
      if (chatVideos) request.requestUserParts = chatVideos.withNotes(userParts);
    };
    // What was sent in the conversation and the model may look at with view_project_file (messages/chat-video.js), for a model that sees pictures and calls tools, whoever serves it: a video it cannot take
    // whole (it is told what the video is; the message keeps the video and the request has a note in its place), and the pictures, to enlarge a part of one. For a reply the server makes, the copies kept in
    // the person's cloud are what the tool reads.
    const filesToolsAllowed = Boolean(supportsToolCalling?.(modelInfo)) && !(webSearchEnabled && !webResearch?.canUse(modelInfo));
    let chatVideos = null;
    let chatPictures = [];
    if (!synthesis && !resumeRun && hasLookable(conversation, userParts, modelInfo, filesToolsAllowed && supportsVision?.(modelInfo))) {
      if (lookableVideoParts(userParts, modelInfo, true).length) {
        stop();
        progress('preparing', getRuntimeText(uiLanguage, 'readingVideo'));
        startTicker(targetElement, startedAt);
      }
      const prepared = await until(import('../messages/chat-video.js').then(({ prepareChatMedia }) => prepareChatMedia({ conversation, userParts, modelInfo })));
      if (prepared.parts.length) chatVideos = prepared;
      if (prepared.entries.length) {
        chatPictures = prepared.pictures;
        projectFiles = await (await import('../projects/project-files-access.js')).createProjectFilesAccess({ conversation, toolsAllowed: filesToolsAllowed, canViewPictures: true, attachments: prepared.entries });
        request.projectFiles = projectFiles;
      }
    }
    // What the request is made from: the message with a note in place of each video that is looked at with the tool.
    request.requestUserParts = chatVideos ? chatVideos.withNotes(userParts) : userParts;
    request.chatVideoParts = chatVideos?.parts || [];
    request.chatPictureParts = chatPictures;
    // The wait row while the files, the search packet and the addresses of the message are prepared on this page.
    const prepareHere = (options) => {
      stop();
      progress('preparing', 'Checking model capabilities');
      startTicker(targetElement, startedAt);
      return buildSingleModelTranslatedRequestParts(request.requestUserParts, modelInfo, signal, (stage, message) => progress(stage, message), { conversation, onSources: reply.addSearchSources, ...options });
    };

    // 1. What kind of reply this is.
    const prep = await until(prepareReply({ getConfig, getApiKeyForProvider, supportsToolCalling, webResearch, serverReply, getWindow }, request));
    sendMarks.mark('prepared');
    const { replyMode, researchByModel, serverSearches, serverPrepares } = prep;
    // The server makes the speech into text when it makes the reply and prepares the files; the videos looked at with the tool are then done from the copy in the cloud.
    if (wantsSpeech && serverPrepares) {
      request.serverTranscription = transcription.serverAccess();
      for (const entry of chatVideos?.entries || []) if (!chatVideos.parts.find((part) => chatVideos.byPart.get(part) === entry)?.transcript) entry.transcribe = Boolean(request.serverTranscription);
    } else await until(speechHere());
    const reply = createReplyRecord({ userParts: request.requestUserParts, synthesis, replyMode });
    if (prep.hasTranslationInputs) {
      reply.requestParts = await until(prepareHere({
        webSearchEnabled: webSearchEnabled && !researchByModel && !serverSearches,
        readLinkedPages: prep.readsAddresses
      }));
    }

    // 2. The server makes the reply when it can (settings, the kind of reply and the account allow it, and it takes it); the page then only
    // follows what the server writes. Otherwise it is made here, as always.
    let serverRun = resumeRun;
    // The server was asked and did not take the reply: it is made on this device, and the reply says so.
    let madeHere = false;
    if (!serverRun && prep.plan) {
      ({ serverRun, madeHere } = await until(handOverToServer({ serverReply, getConfig, supportsVision }, { ...request, requestParts: reply.requestParts }, prep)));
      // The server has the reply: what is waited for now is the model (the line beside the dot says so).
      if (serverRun) progress('waitingModel');
    }
    // The server did not take the reply (or there is no account to make it with): the search it was to make, and the files and addresses it
    // was to prepare, are done here, as before (the files not yet prepared: the message is prepared whole, not added to).
    const preparesHere = serverPrepares && !serverRun;
    if (preparesHere) { request.serverTranscription = null; await until(speechHere()); }
    if ((serverSearches || preparesHere) && !serverRun) {
      reply.requestParts = await until(prepareHere({
        webSearchEnabled: Boolean(webSearchEnabled && !researchByModel),
        readLinkedPages: prep.readsAddresses,
        ...(preparesHere ? {} : { baseParts: reply.requestParts })
      }));
    }

    const view = createReplyLiveView({
      targetElement,
      getDocument,
      getConfig,
      language: uiLanguage,
      now,
      serverReply,
      serverRun,
      madeHere,
      getRunStartedAt: () => runStartedAt,
      onStepsShown: () => { stepsShown = true; },
      // How many other rows the record of a reply made here has so far, to keep its thinking in its place among them.
      rowsOf: () => ({ w: reply.webSteps?.length, o: reply.usedTools?.length })
    });
    // Stopped while it is made: the screen stops at the press. The server is told by `follow`, and what is kept of the reply comes a moment later.
    signal?.addEventListener?.('abort', () => {
      halted = true;
      stop();
      view.freeze();
      targetElement.querySelectorAll?.('.reply-wait, .reply-wait-step').forEach((node) => node.remove());
    }, { once: true });
    const streamOptions = { panelTool: Boolean(prep.panels), projectFilesCatalog: projectFiles?.catalogText || '', modelInfo, conversation, webSearchEnabled, onMemoryContextResolved, onSources: reply.addSearchSources, onSupports: (supports) => { reply.groundingSupports = supports; }, onFinishKind: (kind) => { reply.finishKind = kind; }, requestPurpose: NOURAS_REQUEST_PURPOSE.USER_VISIBLE_ANSWER, ...prep.skillOptions,
      ...(synthesis ? { historyForApi: [], ignoreConversationWebSearch: true, requestPurpose: NOURAS_REQUEST_PURPOSE.COUNCIL_SYNTHESIS, additionalSystemInstruction: [prep.skillOptions.additionalSystemInstruction, synthesis.instruction].filter(Boolean).join('\n\n') } : {}) };
    // 3. Made here, or followed from the server.
    if (!serverRun) await prep.panelsReady;
    const local = createLocalReply({ streamApiCall, buildSingleModelTranslatedRequestParts, getConfig, webResearch, now }, { request, prep, reply, view, streamOptions, narrate: !synthesis });
    // A text model that may draw pictures: the words before a picture, the picture and the words after it are drawn in that order as they come (picture-flow.js).
    // (A page that joins the reply late is told where each picture stands, so it draws the same.)
    const flow = serverRun && !synthesis && mountPictures && serverReply?.hydrateParts && getConfig().toolModels?.image
      ? (await import('./picture-flow.js')).createPictureFlow({ document: getDocument(), targetElement, streamMarkdownResponse, signal, hydrateParts: (parts) => serverReply.hydrateParts(parts), mountPictures, getStage: () => view.stageElement() })
      : null;
    if (flow) {
      view.setStagePlace(flow.lastElement);
      const showEvent = view.event;
      view.event = (event) => {
        flow.handle(event);
        return showEvent(event);
      };
    }
    const runApiStream = serverRun
      ? (onChunk) => followServerReply(
        { serverReply, now, setRunStartedAt: (value) => { runStartedAt = value; }, getRunStartedAt: () => runStartedAt },
        { serverRun, reply, view, progress, signal, uiLanguage, assistantMessageId, targetElement, conversationId: conversation?.id, advanced: replyMode.advanced, runHere: local.runAdvanced },
        flow ? flow.wrap(onChunk) : onChunk
      )
      : replyMode.advanced ? local.runAdvanced : local.runStandard;
    // The [n] an answer writes become small labels as it streams (and in the final view, from the saved sources).
    const stopCitations = watchCitations(targetElement, () => reply.searchSources, { document: getDocument(), language: uiLanguage });

    let fullResponse;
    let responseRenderedInRealtime = false;
    let flowResult = null;
    // What the person adds in the box while a reply the server makes goes into it (features/reply-steering.js): its bubble stands under the reply until the reply takes the message and is cut
    // there (reply-cut.js). A reply made here, and a council's synthesis, take none.
    const steerSink = synthesis || !serverRun?.steer ? null : {
      show: (message) => {
        message.id ||= crypto.randomUUID();
        replyCut.pending.setPlace(() => targetElement.closest?.('.message-item') || null);
        // It waits at the end of the chat, seen; the reply being written is not pushed away for it, and no room is opened under it.
        replyCut.pending.add(message)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      },
      push: async (message) => {
        if (!message.id) steerSink.show(message);
        try {
          // One with files or a quote is made ready as any message is, and its files are kept in the person's cloud first.
          const whole = message.parts?.some((part) => part?.inlineData || part?.quoteContext)
            ? await (await import('./steer-message.js')).steerMessageFor(message, { modelInfo, conversation, canLook: filesToolsAllowed && Boolean(supportsVision?.(modelInfo)), keepFile: serverReply.keepFile, buildRequestParts: buildSingleModelTranslatedRequestParts, transcription: getPageTranscription(), signal })
            : null;
          if (!signal?.aborted && (await serverRun.steer(message.text, message.id, whole))?.ok === true) return true;
        } catch (error) {
          console.warn('The message could not be put into the reply.', error);
        }
        replyCut.pending.remove([message.id]);
        return signal?.aborted ? 'stopped' : false;
      }
    };
    if (steerSink) {
      replySteering.attach(steerSink);
      // While the browser works the reply is not cut for a message: when it is taken, its bubble stays under the reply (a message of the person once the reply is over) and the card shows it as a line of the work too.
      const showEvent = view.event;
      view.event = (event) => {
        if (event?.type === 'browser' && event.event === 'steer' && event.id) replyCut.settle([event.id]);
        return showEvent(event);
      };
    }
    try {
      if (getOutputMode() === 'realtime' || flow) {
        stop();
        const realtimeProgress = {
          ...latestProgress,
          // (The line beside the dot says "waiting for the model" once the server has the reply: going back to "preparing" made the words come back a second time.)
          stage: latestProgress.stage === 'waitingModel' ? 'waitingModel' : 'streaming',
          message: undefined,
          elapsedMs: now() - runStartedAt
        };
        latestProgress = realtimeProgress;
        patchHTML(targetElement, renderSingleModelProgress(realtimeProgress));
        startTicker(targetElement, startedAt);
        fullResponse = await streamMarkdownResponse(
          targetElement,
          runApiStream,
          signal,
          {
            placeholderHTML: stepsShown ? '' : renderSingleModelProgress(realtimeProgress),
            onFirstChunk: stop,
            // A council's synthesis writes folded blocks (its comparison, the members' answers): one not yet closed is drawn closed, and one the
            // person opened stays open, instead of the text flickering in and out of it.
            preserveCouncilDetails: Boolean(synthesis)
          }
        );
        responseRenderedInRealtime = true;
      } else {
        fullResponse = await streamWithWaitRow(targetElement, startedAt, runApiStream, signal);
      }
    } finally {
      if (steerSink) {
        replySteering.detach(steerSink);
        // A reply that was cut goes on in a new message, and what is still waiting waits on. At the end of the reply, what was added and never taken goes as the next message
        // (features/reply-steering.js).
        if (!reply.cut || signal?.aborted) {
          const left = await replyCut.leftWithFiles(reply.steersLeft || []);
          replyCut.pending.remove();
          replySteering.hold(left.filter((message) => message.isMine), { stopped: Boolean(signal?.aborted), elsewhere: left.filter((message) => !message.isMine), conversation });
        }
      }
      // The last bubble is finished and every picture is in place before the step list goes.
      if (flow) flowResult = await flow.finish();
      stop();
      stopCitations();
      view.close();
      // 4. What was thought, searched and run is kept with the reply (the run record), so it is still there after a reload.
      recordReplyRun({
        reply,
        thinking: view.thoughtRecord(),
        timeline: view.timelineRecord(),
        answered: view.answered,
        advanced: replyMode.advanced,
        serverRun,
        madeHere,
        aborted: Boolean(signal?.aborted),
        elapsedMs: now() - runStartedAt
      });
    }

    const drewHere = Boolean(flowResult?.pictures.length);
    const composed = composeReplyText({ reply, fullResponse: drewHere ? flowResult.text : fullResponse, targetElement, aborted: Boolean(signal?.aborted), uiLanguage });
    // What the first bubble shows (the record above the words before the first picture): the rest is in the bubbles after the pictures.
    const answerStart = composed.length - liftSandboxRunBlock(composed).text.length;
    return {
      fullResponse: composed,
      viewResponse: drewHere ? composed.slice(0, answerStart + flowResult.headText.length) : null,
      picturesShown: drewHere && flowResult.shownAll,
      responseRenderedInRealtime,
      extraParts: reply.sandboxParts,
      notice: signal?.aborted ? null : reply.notice || (reply.finishKind ? { kind: reply.finishKind } : null),
      // The reply was cut where the person's messages were taken: the message it goes on in (reply-cut.js).
      cut: signal?.aborted ? null : reply.cut || null,
      serverRun,
      pictureOffsets: drewHere ? flowResult.offsets : reply.pictureOffsets
    };
  };

  // A reply shown only when it is whole (not as it streams): the wait row counts what arrived. Stopped by the person, what arrived is the reply.
  const streamWithWaitRow = async (targetElement, startedAt, runApiStream, signal) => {
    if (!progressTimer) {
      renderProgress(targetElement, startedAt, 'streaming', undefined);
      startTicker(targetElement, startedAt);
    }
    let receivedChars = 0;
    let bufferedResponse = '';
    let lastProgressAt = 0;
    const updateStreamingProgress = (chunk) => {
      const text = String(chunk || '');
      bufferedResponse += text;
      receivedChars += text.length;
      const currentTime = now();
      if (currentTime - lastProgressAt > 700) {
        lastProgressAt = currentTime;
        renderProgress(targetElement, startedAt, 'streaming', undefined, { receivedChars });
      }
    };
    // Words that were said between calls, not the answer.
    updateStreamingProgress.cut = (chars) => {
      bufferedResponse = withoutNote(bufferedResponse, chars);
      receivedChars = bufferedResponse.length;
    };
    try {
      return await runApiStream(updateStreamingProgress);
    } catch (error) {
      if (!signal?.aborted) throw error;
      return bufferedResponse;
    }
  };

  const completeView = async ({
    targetElement,
    fullResponse,
    signal,
    responseRenderedInRealtime
  }) => {
    if (responseRenderedInRealtime && targetElement.dataset.streamRendered === 'true') {
      restoreOpenCouncilDetails(targetElement, getOpenCouncilDetailKeys(targetElement));
      return;
    }
    if (responseRenderedInRealtime) {
      renderIncrementalResponse(targetElement, fullResponse, {
        final: true,
        preserveCouncilDetails: false
      });
      return;
    }
    if (signal?.aborted) {
      renderIncrementalResponse(targetElement, fullResponse, {
        final: true,
        preserveCouncilDetails: false
      });
      return;
    }
    await playbackStreamingMarkdownResponse(
      targetElement,
      fullResponse,
      signal,
      false
    );
  };

  return {
    completeView,
    getLatestProgress() {
      return latestProgress;
    },
    run,
    stop
  };
}
