// What a reply of one model shows while it is made (single-model-response-lifecycle.js): the step list above the answer ("Working", the runs of
// Python, the searches), the model's thinking as a step of it, and the notice that the model searches by itself. The same for a reply made
// here and one the server makes (then its times are the server's).

import { sandboxText } from '../sandbox/sandbox-texts.js';
import { createCredentialAnswerHandler } from '../cli/credential-answer.js';
import { createConnectorAnswerHandler } from '../connector/connector-answer.js';
import { createImageAnswerHandler } from '../image-tool/image-answer.js';
import { createNetAnswerHandler } from '../cli/net-answer.js';
import { createBrowserLiveHandler } from './browser-live-handler.js';
import { createSandboxLedger } from '../../ui/sandbox/sandbox-ledger.js';
import { createThoughtTrail } from '../../../shared/run-record/thought-trail.js';
import { MAX_NOTE_CHARS, createReplyTimeline } from '../../../shared/run-record/narration.js';
import { createDrawStage } from '../../ui/sandbox/draw-stage.js';
import { createFileSkeleton } from '../../ui/files/file-skeleton.js';

// Words longer than this are not one line said between two steps.
const LINE_CHARS = 140;

/**
 * `serverRun`: the run of the server when it makes the reply (its questions to the person are answered through it). `madeHere`: the server
 * did not take the reply, and its line says so. `getRunStartedAt`: when the reply began (the server's clock for a reply it makes).
 * `onStepsShown`: the step list is there, so the waiting dot is no longer drawn.
 */
export function createReplyLiveView({ targetElement, getDocument, getConfig, language, now, serverReply, serverRun, madeHere, getRunStartedAt, onStepsShown, rowsOf = () => ({}) }) {
  // The step list in the message, above the answer: what the model and Python are doing now.
  let liveRun = null;
  // What the model thinks, a stretch at a time, each a row of the step list in its place (ui/thinking/thinking-block.js); kept the same way for
  // the record of a reply made here (the server keeps its own). `rowsOf` says how many other rows the record has so far.
  const trail = createThoughtTrail({ now });
  let thought = { kind: 'raw' };
  // What the model says between its calls, and the order the rows came in, for the record of a reply made here (shared/run-record/narration.js).
  const timeline = createReplyTimeline();
  // How many letters of words have come since the last step: past what a line between steps may hold, they are the answer.
  let wordsSinceStep = 0;
  // Whether words have come since the last step (the step list was told, once).
  let writing = false;
  let written = 0;
  // What is said while it thinks: that it thinks, or what about (the server tells it for a reply that makes a space).
  let thinkingLabel = sandboxText(language, 'thinkingLive');
  // Whether any of the answer has arrived (stopping before it leaves the thinking interrupted).
  let answered = false;
  let answerStarted = false;
  let ownSearchNoticed = false;
  // The person pressed Stop: what is on the screen stays as it is until the reply is written down.
  let frozen = false;

  // The wait for a picture the model draws, under the words so far.
  // Where it goes is the bubble of the words so far; when pictures are drawn between the words, the one the words are in now (picture-flow.js tells).
  let stagePlace = null;
  const drawStage = createDrawStage({ document: getDocument(), language, place: () => stagePlace?.() || targetElement.closest?.('.message-bubble') || targetElement });

  const stepList = () => {
    if (!liveRun && targetElement.parentElement) {
      liveRun = createSandboxLedger({
        document: getDocument(),
        host: targetElement.parentElement,
        before: targetElement,
        language,
        summary: true,
        open: getConfig().processOpen === true,
        madeHere,
        clock: now,
        ...(serverRun ? {
          startedAt: getRunStartedAt(),
          onNetAnswer: createNetAnswerHandler({ getRun: () => serverRun }),
          onCredentialAnswer: createCredentialAnswerHandler({ getRun: () => serverRun }),
          onConnectorAnswer: createConnectorAnswerHandler({ getRun: () => serverRun }),
          onImageAnswer: createImageAnswerHandler({ getRun: () => serverRun }),
          // The cross of the card ends the browser only: the reply goes on and answers with what it found.
          onBrowserCancel: () => { void serverRun?.endBrowser?.()?.catch?.(() => {}); },
          onBrowserLive: createBrowserLiveHandler({ getRun: () => serverRun, getDocument }),
          onBrowserAnswer: (askId, answer) => serverRun?.answerBrowser?.(askId, answer)
        } : {})
      });
      // Its line says the reply is working: the dot (and its "still getting ready") under it would say it twice.
      onStepsShown();
      targetElement.querySelectorAll?.('.reply-wait, .reply-wait-step').forEach((node) => node.remove());
    }
    return liveRun;
  };

  // The model searches the web by itself (its own search or a page it opens): the person is told once per reply. A page that joined a reply the server
  // is making is sent the earlier events again (with their times): only one that happened a moment ago is news.
  const noteOwnSearch = (event, { at = null } = {}) => {
    if (frozen || ownSearchNoticed || event?.type !== 'searching') return;
    if (Number.isFinite(at) && now() - at > 15_000) return;
    ownSearchNoticed = true;
    serverReply?.notify?.('model-searches', language);
  };

  const showThinking = (chunk, kind) => {
    if (!chunk || frozen) return;
    thought = { kind: kind || thought.kind };
    trail.rows(rowsOf());
    const speaking = trail.speaking;
    const shown = trail.think(chunk);
    if (shown && !speaking) timeline.thought();
    // The thinking is a step of the work: a row of the list, after what was done before it.
    if (shown) stepList()?.event({ type: 'stretch', text: shown, kind, label: thinkingLabel });
  };

  // The answer has started: the thinking is over. (Each stretch of a reply the server makes has its time from the server: `thought-end`.)
  const endThinking = () => {
    trail.end();
    liveRun?.event({ type: 'thought-end' });
    liveRun?.activity('');
  };

  // More work after words that were taken for the answer: the line runs again.
  const workResumed = () => { answerStarted = false; };

  // Words written as text are the answer: what a model says between its calls goes in the calls (shared/run-record/narration.js). So the step list folds at the first
  // of them, however short the answer and however long it thought; one that wrote a line between steps all the same is told by the note that follows.
  const wrote = (chunk = '') => {
    if (frozen || (!writing && !String(chunk).trim())) return;
    const before = writing ? written : 0;
    written = before + String(chunk).length;
    const long = written > LINE_CHARS && before <= LINE_CHARS;
    if (!writing || long) liveRun?.event(long ? { type: 'answer-words', long } : { type: 'answer-words' });
    writing = true;
  };

  // Words of the answer arrived: the thinking is over, and (the first time) the "Working" line ends and says how long it took.
  const answering = (more = false) => {
    answered = true;
    endThinking();
    if (!answerStarted) {
      answerStarted = true;
      liveRun?.event(more ? { type: 'answering', more } : { type: 'answering' });
    }
  };

  return {
    stepList,
    // The wait for a picture the model draws, when it is on the page (the place for the picture is made around it).
    stageElement: () => drawStage.element,
    setStagePlace: (place) => { stagePlace = place; },
    // An event of the steps (a run, a search, a skill): drawn in the list.
    event: (event) => {
      if (frozen) return;
      timeline.event(event);
      if (event?.type !== 'sources' && event?.type !== 'answering') {
        wordsSinceStep = 0;
        writing = false;
      }
      if (event?.type === 'aim') {
        thinkingLabel = event.label || sandboxText(language, 'thinkingLive');
        liveRun?.event({ type: 'aim', label: thinkingLabel });
        return;
      }
      // Something else is done: the stretch of thinking is over.
      trail.end();
      trail.rows(rowsOf());
      drawStage.handle(event);
      // (A stretch told again to a page that joins late has no words of its own for the line: it says what the reply says now.)
      stepList()?.event(event?.type === 'stretch' ? { label: thinkingLabel, ...event } : event);
      // The words are done and the files are being kept: a grey card stands where they will be, so they do not appear out of nothing when the
      // reply ends (the reply is drawn again then, which takes the card away; finalizeAssistantResponse takes away any that is left).
      if (event?.type === 'finishing' && !targetElement.querySelector?.('.file-skeleton')) {
        targetElement.append(createFileSkeleton(getDocument(), event.label));
      }
    },
    /** Stopped by the person: the clocks and the moving parts end now, not when the server has let go. */
    freeze: () => {
      if (frozen) return;
      endThinking();
      liveRun?.event({ type: 'stopped' });
      drawStage.remove();
      frozen = true;
    },
    noteOwnSearch,
    showThinking,
    endThinking,
    workResumed,
    answering,
    // Words of the answer as they come (a reply made here; the server's come through `serverText`).
    wrote,
    // The server's answer arrived (its step list is the server's: no "answering" step of the page's own).
    serverText: (chunk = '') => {
      if (!answered) endThinking();
      answered = true;
      wrote(chunk);
      // Words too long to be a line between steps are the answer: the work in the browser is over, and its card says so.
      const before = wordsSinceStep;
      wordsSinceStep += chunk.length;
      if (before <= MAX_NOTE_CHARS && wordsSinceStep > MAX_NOTE_CHARS) liveRun?.browserDone?.();
    },
    // The channel was joined again (the server was replaced): the steps come again from their start, so the list is drawn afresh.
    resetSteps: () => {
      liveRun?.remove();
      liveRun = null;
      drawStage.remove();
      // (The thinking is told again with the steps.)
      trail.clear();
      timeline.clear();
    },
    setStartedAt: (startedAt) => liveRun?.setStartedAt?.(startedAt),
    get answered() { return answered; },
    /** What was thought, for the record of a reply made here. */
    thoughtRecord: () => trail.record(thought.kind === 'summary' ? 'summary' : 'model'),
    timelineRecord: () => timeline.record(),
    // The reply is over: the list leaves (what was thought is kept with the reply, in its run record).
    close: () => {
      endThinking();
      liveRun?.remove();
      drawStage.remove();
    }
  };
}
