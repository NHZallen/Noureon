// The automatic visual check of a presentation, made on the server after the reply that wrote it (the page's own check, in
// src/app/ui/files/vision/vision-check.js and vision-free-check.js, does the same in the page): the slides are drawn as pictures
// (server/slides/), the model looks at them, and when it finds problems the deck is corrected (the design system's spec by edits, a deck
// Python drew by asking the model to redo it in the sandbox) and the result is written into the conversation as a new reply.
//
// What happens is told as it happens, as the calls the page's progress line has (`progress.set`, `slideRendered`, …), so every page
// shows the same line (src/app/ui/files/vision/vision-progress.js); see `remoteProgress`.

import { modelSupportsVision } from '../src/app/runtime/shell/model-registry.js';
import { parseDocumentSpec } from '../src/shared/files/design/document-spec.js';
import { askVision } from '../src/shared/files/vision/vision-ask.js';
import { eligibleVisionFiles } from '../src/shared/files/vision/vision-eligibility.js';
import { buildFixRequest, buildFreeVisionMetadata, buildFreeVisionPrompt, buildFreeVisionResult } from '../src/shared/files/vision/vision-free.js';
import { createIssueStream } from '../src/shared/files/vision/vision-issue-stream.js';
import { buildVisionPrompt, INVALID_VISION_RESPONSE } from '../src/shared/files/vision/vision-prompt.js';
import { buildVisionMetadata, buildVisionResult } from '../src/shared/files/vision/vision-result.js';
import { applyVisionEdits } from '../src/shared/files/vision/vision-edits.js';
import { VISION_TEXTS, visionText } from '../src/shared/files/vision/vision-texts.js';
import { formatSandboxRunBlock } from '../src/shared/run-record/sandbox-run-block.js';
import { runSandboxReply } from '../src/app/runtime/sandbox/sandbox-reply.js';
import { NOURAS_REQUEST_PURPOSE } from '../src/app/runtime/nouras/nouras-policy.js';
import { collectInputFiles, createStepEvents, finishAdvancedReply } from './advanced-reply.js';
import { createModelAccess } from './model-access.js';
import { scrubMessage } from './executor.js';
import { noop } from '../src/app/runtime/utils/noop.js';

const REVIEW_TIMEOUT_MS = 480_000;
const FIX_TIMEOUT_MS = 1_200_000;

export class VisionRefused extends Error {}

/**
 * The files of a reply the check is for: designed decks (complete .pptx blocks of the text) and decks Python drew (parts holding a .pptx),
 * as the page's check finds them. `config.visionCheckEnabled` is true: the page asked. Returns [] when nothing is to be checked.
 */
export function visionFiles({ spec, text, parts }) {
  const model = spec.model.info;
  if (!spec.tools.visionCheck || !model || model.outputModality === 'image' || !modelSupportsVision(model)) return [];
  const message = { id: spec.assistantMessageId, role: 'model', parts: [{ text }, ...parts.filter((part) => part.sandboxFile)], metadata: {} };
  return eligibleVisionFiles({
    conversation: { id: spec.conversationId },
    message,
    model,
    config: { visionCheckEnabled: true, uiLanguage: spec.request.language },
    signal: null,
    responseUsesCouncil: false,
    modelSupportsVision
  });
}

/** The page's progress calls, told to those watching as events { m: method, a: arguments }. */
export function remoteProgress(emit, { language }) {
  const send = (m, ...a) => emit({ m, a });
  return {
    set: (key, values) => send('set', key, values),
    slideRendered: (event) => send('slide', event),
    sheetReady: (event) => send('sheet', event),
    thinking: (chunk) => { if (chunk) send('think', chunk); },
    showIssues: (issues) => send('issues', issues),
    // What the reply will say about the problems, known as soon as they are: the page types it in while the deck is redone.
    result: (draft) => send('result', draft),
    setText: (line) => send('text', line),
    python: () => {
      const steps = createStepEvents({ send: (event) => send('py', event) });
      return { event: (event) => steps.event(event), remove: () => { steps.flush(); send('pyEnd'); } };
    },
    remove: () => send('remove'),
    language
  };
}

/**
 * What a note of how a check ended carries (server/runs.js writes one too, when the check could not be made at all): the reply it is about and
 * the files, so the page can offer to check them again (the button of a note of a check that failed or was stopped).
 */
export function visionNoteMetadata({ spec, outcome, fileIds = [] }) {
  return {
    ...(spec.request.messageMetadata || {}),
    visionCheck: { note: outcome, ...(spec.source?.messageId ? { sourceMessageId: spec.source.messageId } : {}), ...(fileIds.length ? { fileIds } : {}) }
  };
}

const failureReason = ({ error, timedOut, language }) => {
  if (timedOut) return { code: 'timed_out', text: visionText(language, 'timedOut') };
  if (error?.code === INVALID_VISION_RESPONSE) return { code: 'invalid_response', text: visionText(language, 'invalidResponse') };
  return { code: 'failed', text: String(error?.message || error?.name || 'unknown error') };
};

/**
 * Runs the check of the files of one reply. `spec` is the run's request (the reply's, with `source`: { text, parts } the reply as written).
 * `onLive({ vc: event })` tells what happens; `writeMessage({ id, parts, metadata })` writes a corrected reply into the conversation;
 * `decks` maps the ids of the files Python made to their bytes (those not there are read from the person's storage).
 * Resolves { checked, written: [message ids] }.
 */
export async function executeVisionCheck({
  spec, secrets, signal, userId, files, sandboxHost = null, decks = new Map(), onLive = noop, writeMessage, getKit, fetchImpl = fetch,
  now = Date.now, createId = () => crypto.randomUUID(), onProblem = noop
}) {
  const language = spec.request.language;
  const model = spec.model.info;
  const config = { visionCheckEnabled: true, uiLanguage: language, aiDefaultLanguage: language };
  const access = createModelAccess({ spec, secrets, fetchImpl });
  const source = spec.source;
  // A check asked for again names its files (the others of the reply were checked already).
  const wanted = Array.isArray(source.fileIds) ? new Set(source.fileIds) : null;
  const targets = visionFiles({ spec, text: source.text, parts: source.parts }).filter((file) => !wanted || wanted.has(file.id));
  const emit = (event) => onLive({ vc: event });
  const written = [];
  const outcomes = [];
  // How each file ended, with the reason: kept with the run (the check leaves no other trace when nothing was corrected).
  const details = [];
  let checked = 0;
  // How a check ended, written into the conversation as a reply of its own (the same way a corrected reply is), so it is there on every
  // page and after a reload, not only as a notice that goes. Resolves its id, or '' when it could not be written (the notice remains).
  const note = async (text, outcome, detail = {}, fileIds = []) => {
    outcomes.push(outcome);
    details.push({ outcome, ...detail });
    try {
      const id = createId();
      await writeMessage({ id, parts: [{ text }], metadata: visionNoteMetadata({ spec, outcome, fileIds }) });
      return id;
    } catch (error) {
      onProblem('vision_note_failed', error);
      return '';
    }
  };

  // The first file not looked at to the end (a stop leaves it and those after it to be checked again).
  let next = 0;
  for (const [index, file] of targets.entries()) {
    if (signal?.aborted) break;
    emit({ m: 'begin', a: [{ name: file.name, free: Boolean(file.free) }] });
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener?.('abort', abort, { once: true });
    let timedOut = false;
    let timer = null;
    const arm = (ms) => {
      clearTimeout(timer);
      timer = setTimeout(() => { timedOut = true; controller.abort(); }, ms);
    };
    arm(REVIEW_TIMEOUT_MS);
    const progress = remoteProgress(emit, { language });
    // The id of the reply that will carry this file (the first takes the one the run reserved), given out when the page is told what it will say.
    let reserved = '';
    const reserveMessageId = () => (reserved ||= written.length ? createId() : spec.assistantMessageId);
    try {
      const outcome = file.free
        ? await checkFreeDeck({ file, spec, source, access, model, config, controller, language, progress, arm, userId, files, sandboxHost, decks, getKit, secrets, reserveMessageId })
        : await checkDesignedDeck({ file, spec, access, model, language, controller, progress, arm, getKit, source });
      if (outcome.revised) {
        const id = reserveMessageId();
        const { metadata } = outcome.revised;
        await writeMessage({ id, parts: outcome.revised.parts, metadata: source.messageId ? { ...metadata, visionCheck: { ...metadata.visionCheck, sourceMessageId: source.messageId } } : metadata });
        written.push(id);
        outcomes.push('fixed');
        details.push({ outcome: 'fixed', name: file.name });
        emit({ m: 'file-end', a: [{ outcome: 'fixed', messageId: id }] });
        checked += 1;
      } else if (outcome.clean) {
        const messageId = await note(visionText(language, 'clean'), 'clean', { name: file.name }, [file.id]);
        emit({ m: 'file-end', a: [{ outcome: 'clean', ...(messageId ? { messageId } : {}) }] });
        checked += 1;
      } else {
        // Left alone (the deck cannot be redone here): the person is told in the chat, not only by a notice that goes.
        progress.remove();
        const messageId = await note(outcome.found ? visionText(language, 'leftAlone', { found: outcome.found }) : visionText(language, 'failed', { reason: visionText(language, 'unreadable') }), 'left', { name: file.name, ...(outcome.found ? { found: outcome.found } : {}), ...(outcome.unreadable ? { reason: 'unreadable' } : { reason: 'no_python' }) }, [file.id]);
        emit({ m: 'file-end', a: [{ outcome: 'left', ...(outcome.found ? { found: outcome.found } : {}), ...(messageId ? { messageId } : {}) }] });
      }
    } catch (error) {
      progress.remove();
      // A stop: told below, for this file and those after it.
      if (controller.signal.aborted && !timedOut) break;
      const reason = failureReason({ error, timedOut, language });
      const reasonText = scrubMessage(reason.text, secrets);
      const messageId = await note(visionText(language, 'failed', { reason: reasonText }), 'failed', { name: file.name, code: reason.code, reason: reasonText.slice(0, 200) }, [file.id]);
      emit({ m: 'file-end', a: [{ outcome: 'failed', code: reason.code, reason: reasonText, ...(messageId ? { messageId } : {}) }] });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', abort);
    }
    if (controller.signal.aborted && !timedOut) break;
    next = index + 1;
  }
  // Stopped by the person (or the run's own time ran out) before every file was looked at: a note says so, and the files left can be checked
  // again from it. A run that is only moved to another server (a restart) says nothing: it is taken up again there.
  const left = targets.slice(next);
  if (left.length && (signal?.reason === 'stopped' || signal?.reason === 'time_limit')) {
    const stopped = signal.reason === 'stopped';
    const messageId = await note(stopped ? visionText(language, 'stopped') : visionText(language, 'failed', { reason: visionText(language, 'timedOut') }), stopped ? 'stopped' : 'failed', { names: left.map((file) => file.name).join(', ').slice(0, 200) }, left.map((file) => file.id));
    emit({ m: 'file-end', a: [{ outcome: 'stopped', ...(messageId ? { messageId } : {}) }] });
  }
  return { checked, written, outcomes, details };
}

// ------------------------------------------------------------ a deck from the design system

const imageResolver = (history, current) => {
  // "upload:N" is the Nth image attached to the conversation, from the first message.
  const images = [...history.flatMap((message) => (message.role === 'user' ? message.parts || [] : [])), ...current]
    .filter((part) => /^image\/(?:png|jpe?g)$/i.test(part?.inlineData?.mimeType || '') && typeof part.inlineData.data === 'string');
  return async (reference) => {
    if (reference?.kind !== 'upload' || !Number.isInteger(reference.index) || reference.index < 1) return null;
    const image = images[reference.index - 1]?.inlineData;
    if (!image) return null;
    try {
      const { loadImage } = await import('@napi-rs/canvas');
      const picture = await loadImage(Buffer.from(image.data, 'base64'));
      return { data: `data:${image.mimeType};base64,${image.data}`, pixels: { width: picture.width, height: picture.height } };
    } catch {
      return null;
    }
  };
};

async function checkDesignedDeck({ file, spec, access, model, language, controller, progress, arm, getKit, source }) {
  const [{ layoutDesignedDeck }, { renderContactSheets }, kit] = await Promise.all([import('./slides/designed-deck.js'), import('./slides/render.js'), getKit()]);
  const parsed = parseDocumentSpec(file.content, { uiLanguage: language });
  if (!parsed.ok) return { left: true, unreadable: true };
  const resolveImage = imageResolver(spec.request.history, spec.request.currentMessage.parts);
  const presentation = await layoutDesignedDeck(parsed.spec, { kit, language, resolveImage });
  controller.signal.throwIfAborted();
  progress.set('rendering');
  const sheets = await renderContactSheets(presentation, { kit, language, signal: controller.signal, onSlide: progress.slideRendered, onSheet: progress.sheetReady });
  progress.set('reviewing', { model: model.name || model.id });
  const prompt = buildVisionPrompt(parsed.spec, presentation.layout, { uiLanguage: language, deckDesign: spec.tools.visionCheck.deckDesign || 'auto', checkedSlides: sheets.checkedSlides });
  const images = sheets.images.map((data) => ({ inlineData: { mimeType: 'image/jpeg', data } }));
  const result = await askVision({ streamApiCall: access.streamApiCall, prompt, images, model, conversation: access.conversation, signal: controller.signal, progress, arm });
  if (!result.issues.length) {
    progress.remove();
    return { clean: true };
  }
  progress.showIssues(result.issues);
  progress.set('applying');
  const edits = applyVisionEdits(parsed.spec, result.edits);
  if (!edits.applied.length) throw new Error((VISION_TEXTS[language] || VISION_TEXTS.en).notFixed);
  // The corrected deck has to lay out before it is offered.
  await layoutDesignedDeck(edits.spec, { kit, language, resolveImage });
  controller.signal.throwIfAborted();
  const content = buildVisionResult({ result, edits, renderedSlides: presentation.layout.slides, file, language, checkedSlides: sheets.checkedSlides, totalSlides: sheets.totalSlides });
  progress.remove();
  return { revised: { parts: [{ text: content }], metadata: { ...(spec.request.messageMetadata || {}), visionCheck: buildVisionMetadata({ file, model, result, edits, checkedSlides: sheets.checkedSlides, totalSlides: sheets.totalSlides }) } } };
}

// ------------------------------------------------------------ a deck Python drew

async function checkFreeDeck({ file, spec, source, access, model, config, controller, language, progress, arm, userId, files, sandboxHost, decks, getKit, secrets, reserveMessageId = () => '' }) {
  const [{ buildFreePresentation }, { renderContactSheets }, kit] = await Promise.all([import('./slides/free-deck.js'), import('./slides/render.js'), getKit()]);
  let bytes = decks.get(file.id);
  if (!bytes) {
    const part = source.parts.find((entry) => entry.sandboxFile?.id === file.id)?.sandboxFile;
    if (!part) return { left: true, unreadable: true };
    bytes = typeof part.data === 'string' ? new Uint8Array(Buffer.from(part.data, 'base64')) : await files.load({ userId, marker: part.data });
  }
  const presentation = await buildFreePresentation(bytes, { kit });
  controller.signal.throwIfAborted();
  progress.set('rendering');
  const sheets = await renderContactSheets(presentation, { kit, language, signal: controller.signal, onSlide: progress.slideRendered, onSheet: progress.sheetReady });
  progress.set('reviewing', { model: model.name || model.id });
  const prompt = buildFreeVisionPrompt({ file, layout: presentation.layout, uiLanguage: language, checkedSlides: sheets.checkedSlides });
  const images = sheets.images.map((data) => ({ inlineData: { mimeType: 'image/jpeg', data } }));
  // Redoing the deck needs Python, which the person's conversation may not have (the page says: advanced) or the host may not answer: the deck stays as it is.
  const canRedo = Boolean(spec.tools.visionCheck.advanced && sandboxHost?.configured);
  // When the deck is going to be redone, what the reply says about the problems is told while the model writes them, so the page draws it as it is
  // written (the reply with the deck is written when the work is done, and takes the place of what was drawn).
  const live = canRedo ? createIssueStream({ language, checkedSlides: sheets.checkedSlides, totalSlides: sheets.totalSlides, send: (text) => progress.result({ id: reserveMessageId(), text }) }) : null;
  const result = await askVision({ streamApiCall: access.streamApiCall, prompt, images, model, conversation: access.conversation, signal: controller.signal, progress, arm, requireEdits: false, onAnswerText: live ? (answer) => live.feed(answer) : null });
  live?.flush();
  if (!result.issues.length) {
    progress.remove();
    return { clean: true };
  }
  progress.showIssues(result.issues);
  progress.set('fixing', { model: model.name || model.id });
  if (!canRedo) return { left: true, found: result.issues.length };
  // The words as the model finished them (a problem it left out is not in them): the page's words are made the same.
  progress.result({ id: reserveMessageId(), text: buildFreeVisionResult({ result, language, checkedSlides: sheets.checkedSlides, totalSlides: sheets.totalSlides }) });
  arm(FIX_TIMEOUT_MS);
  const steps = progress.python(language);
  let fix;
  try {
    fix = await redoDeck({ file, spec, source, access, model, config, controller, language, images, issues: result.issues, steps, userId, files, sandboxHost });
  } finally {
    steps.remove();
  }
  controller.signal.throwIfAborted();
  if (!fix.parts.some((part) => part.sandboxFile && part.sandboxFile.name === file.name)) throw new Error(visionText(language, 'freeNoFile'));
  const text = `${formatSandboxRunBlock(fix.run)}${buildFreeVisionResult({ result, language, checkedSlides: sheets.checkedSlides, totalSlides: sheets.totalSlides })}${fix.documents ? `\n\n${fix.documents}` : ''}`;
  progress.remove();
  return {
    revised: {
      parts: [{ text }, ...fix.parts],
      metadata: { ...(spec.request.messageMetadata || {}), visionCheck: buildFreeVisionMetadata({ file, model, result, checkedSlides: sheets.checkedSlides, totalSlides: sheets.totalSlides }) }
    }
  };
}

/** Asks the model to redo the deck with Python (the sandbox of the server), as the page's `runSandboxFix` does. */
async function redoDeck({ file, spec, source, access, model, config, controller, language, images, issues, steps, userId, files, sandboxHost }) {
  const history = [
    ...spec.request.history,
    { role: 'user', parts: spec.request.currentMessage.parts },
    { role: 'model', parts: [{ text: source.text }, ...source.parts.filter((part) => part.sandboxFile)] }
  ];
  let sandbox = null;
  const stepEvents = createStepEvents({ send: (event) => steps.event(event) });
  try {
    const result = await runSandboxReply({
      streamApiCall: access.streamApiCall,
      requestParts: [{ text: buildFixRequest({ issues, file, uiLanguage: language }) }, ...images],
      signal: controller.signal,
      requestOptions: {
        modelInfo: model,
        conversation: access.conversation,
        historyForApi: history,
        systemInstructionText: spec.request.systemInstruction,
        genConfig: spec.request.generation || undefined,
        reasoningEffort: spec.request.reasoningEffort,
        requestPurpose: NOURAS_REQUEST_PURPOSE.USER_VISIBLE_ANSWER
      },
      host: 'server',
      getSandbox: (options) => {
        sandbox = sandboxHost.getSandbox({ ...options, language, signal: controller.signal });
        return sandbox;
      },
      language,
      provider: model.provider,
      inputFiles: collectInputFiles({ history, current: [], sent: [], userId, files }),
      designs: spec.tools.designs || {},
      onEvent: stepEvents.event
    });
    stepEvents.flush();
    const finished = await finishAdvancedReply({ result: { ...result, text: result.answer ?? result.text }, run: result.run || { status: 'done', steps: [] }, userId, files });
    return { run: result.run || { status: 'done', steps: [] }, parts: finished.parts, answer: finished.answer, documents: finished.documents };
  } finally {
    await sandbox?.dispose().catch(() => {});
  }
}
