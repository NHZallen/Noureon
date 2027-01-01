// The replies the server is running: accepting one, running it in the background, keeping its record alive, stopping it, and
// taking up the ones that lost their process (a restart, an update, a crash). See the design, §3, §6 and §6a.

import { withoutNote } from '../src/shared/run-record/narration.js';
import { cutToShown } from './stop-cut.js';
import { createBrowserWorkRuns } from './browser-work-runs.js';
import { executeCouncil } from './council-run.js';
import { executeReply, ReplyError, scrubMessage } from './executor.js';
import { errorText, errorWords } from './error-texts.js';
import { executeImage } from './image-run.js';
import { createRunNaming } from './conversation-naming.js';
import { createMessageWriter } from './message-writer.js';
import { ERROR_CODES, LIMITS } from './protocol.js';
import { createResearchControls, executeResearch } from './research.js';
import { runStartErrorCode } from './run-store.js';
import { executeVisionCheck, visionFiles, visionNoteMetadata } from './vision-check.js';
import { visionText } from '../src/shared/files/vision/vision-texts.js';
import { MAX_ROUND_TIMES } from './round-times.js';
import { createSteerQueue } from '../src/app/runtime/reply/steer-queue.js';
import { SteerMessageError, readSteerMessage } from './steer-message.js';
import { isQuietAnswer } from './schedules/template.js';
import { noop } from '../src/app/runtime/utils/noop.js';

const HEARTBEAT_MS = 15_000;
// How long the learning of the memory after a reply may take before the run is let go.
const CURATOR_MS = 30_000;
// A run whose heartbeat is older than this has no process: the next sweep takes it up.
const STALE_SECONDS = 45;
const SWEEP_MS = 30_000;
// The record that a run is over is tried again this many times (a moment apart, longer each time).
const CLOSE_RETRIES = 3;
const RESTART = Symbol('restart');
// Pages open on the same account (tabs, devices) may watch replies live; not more than this many at once.
const MAX_WATCHERS_PER_USER = 12;
// What a page that joins late is told of the steps of a reply with Python (their events, joined where they follow each other).
const MAX_MIRRORED_STEP_CHARS = 600_000;
const MAX_MIRRORED_STRETCH_CHARS = 12_000;
// The same for the visual check: its pictures (small slides and sheets) make it larger.
const MAX_MIRRORED_VISION_CHARS = 1_500_000;
// A deep research's activity list, as far back as a page that joins late is told.
const MAX_MIRRORED_ACTIVITY = 300;

export class RunError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RunError';
    this.code = code;
  }
}

export function createRunManager({
  store,
  db,
  vault,
  // Where Python runs and where the files it makes are kept ({ host, files }, see server/sandbox-client.js and file-store.js), or null.
  sandbox = null,
  // The person's secure credentials for CLI tools (server/cli-credentials.js), or null.
  credentials = null,
  // The text of the skills a reply may load (server/skills.js), or null: then the skills of a reply are not offered to the model.
  skills = null,
  // The services a person has logged in to (server/mcp/connections.js), or null: then no connector is offered to a reply.
  connectors = null,
  // The browser agent (server/browser-service.js), or null: then no browser is offered to a reply.
  browser = null,
  // The person's memory of notes (server/memory-records.js), or null: then a reply is given no memory tools.
  memory = null,
  // The scheduled tasks (server/schedules/service.js), or null: their runs are ordinary replies with `spec.schedule`, and a reply may be given the tool that keeps them.
  schedules = null,
  // The spaces (server/spaces/service.js), or null: a reply may be given the tools that make them.
  spaces = null,
  // Where the pictures an image run makes are kept (server/file-store.js), or null: then images are not made here.
  files = null,
  // The visual check that follows a reply with a presentation (server/vision-check.js): whether the server can draw slides, and how.
  vision = { available: async () => false, execute: executeVisionCheck, getKit: async () => null },
  limits = LIMITS,
  fetchImpl = fetch,
  log = noop,
  now = Date.now,
  execute = executeReply,
  executeDeepResearch = executeResearch,
  executeImageRun = executeImage,
  executeCouncilRun = executeCouncil,
  heartbeatMs = HEARTBEAT_MS,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  setRepeating = setInterval,
  clearRepeating = clearInterval,
  closeWait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
}) {
  const active = new Map();
  // Runs that are over here but could not be recorded as over: { how they ended }. They are recorded at the next sweep, never made again.
  const unclosed = new Map();
  const watchers = new Map();
  let draining = false;
  let sweeper = null;

  /** What a person is told when a reply cannot be made: a code and a message with no key in it. */
  const failureOf = (error, secrets) => {
    if (error instanceof ReplyError) return { code: error.code, message: scrubMessage(error.message, secrets) };
    return { code: ERROR_CODES.internal, message: 'The reply could not be made on the server.' };
  };

  /** What goes to the log when a run fails: where it went wrong, with no key in it (the person is told only the code). */
  const diagnosis = (error, secrets) => ({
    name: String(error?.name || '').slice(0, 60),
    message: scrubMessage(error?.message, secrets),
    at: scrubMessage(String(error?.stack || '').split('\n').slice(1, 5).map((line) => line.trim()).join(' | '), secrets).slice(0, 300),
    ...(error?.cause ? { cause: scrubMessage(error.cause?.message || error.cause, secrets) } : {})
  });

  // What those watching a reply live are given: every small piece as it comes. The mirror is what a page that comes in late is
  // given first, so it sees the reply as it is now (see executor.js for the events).
  const applyLive = (live, event) => {
    if (event.r) {
      live.answer = String(event.r.answer || '');
      // (How long it has been thinking already stays counted: a reply taken up after a restart says so, and pages that join are told it.)
      const thought = { kind: event.r.thought?.kind || 'model', ended: Boolean(event.r.thought?.ended), ms: Number(event.r.thought?.ms) || 0 };
      live.thought = { ...thought, first: !thought.ended && thought.ms > 0 ? now() - thought.ms : null };
      live.sources = Array.isArray(event.r.sources) ? event.r.sources : [];
      live.elapsedFrom = Number(event.r.elapsedMs) || 0;
      live.elapsedAt = now();
    } else if (typeof event.tm === 'number') {
      // The reply's clock was set back (time spent waiting for the person is not counted): every page is told how long it has gone on.
      live.elapsedFrom = event.tm;
      live.elapsedAt = now();
    } else if (event.seg) {
      // The reply goes on in a new message: what the mirror holds is the new one's (the pages that join now are given that).
      live.answer = '';
      live.thought = { kind: live.thought.kind, ended: false, ms: 0, first: null };
      live.steps = { events: [], chars: 0 };
      live.elapsedFrom = 0;
      live.elapsedAt = now();
    } else if (typeof event.a === 'string') live.answer += event.a;
    else if (typeof event.th === 'string') {
      live.thought.first ??= now();
      if (event.k) live.thought.kind = event.k;
      // The thinking is kept with the steps, where it happened among them, so a page that joins late draws it in its place.
      mirrorStepEvent(live, { type: 'stretch', text: event.th, kind: live.thought.kind, t: Math.max(0, live.elapsedFrom + now() - live.elapsedAt) });
    } else if (typeof event.te === 'number') {
      live.thought.ended = true;
      live.thought.ms = event.te;
    } else if (Array.isArray(event.src)) live.sources = event.src;
    else if (event.ev) {
      // (Words that became a note are taken out of what a late page is given as the answer.)
      if (event.ev.type === 'note') live.answer = withoutNote(live.answer, event.ev.chars);
      mirrorStepEvent(live, event.ev);
    }
    else if (event.vc) mirrorVisionEvent(live, event.vc);
    else if (event.cs) {
      live.council = event.cs;
      live.councilAt = now();
    }
    else if (typeof event.ss === 'string') live.searching = event.ss;
    else if (typeof event.dp === 'string') live.documents = event.dp;
    else if (event.rs) live.research.state = event.rs;
    else if (event.ra) {
      live.research.activity.push(event.ra);
      if (live.research.activity.length > MAX_MIRRORED_ACTIVITY) live.research.activity.splice(0, live.research.activity.length - MAX_MIRRORED_ACTIVITY);
    }
  };
  // The events of the visual check, kept so that a page that joins late draws the same line. The model's thinking is joined, and so are
  // the small pieces of the Python steps of a redoing (see mirrorStepEvent).
  const mirrorVisionEvent = (live, event) => {
    const events = live.vision.events;
    const last = events[events.length - 1];
    if (last && event.m === 'think' && last.m === 'think') {
      last.a = [`${last.a[0]}${event.a[0]}`];
      live.vision.chars += String(event.a[0]).length;
      return;
    }
    // The words of the reply being told again as the model writes them: each replaces the one before (the last is what a late page needs).
    if (event.m === 'result') {
      const earlier = events.findLast((entry) => entry.m === 'result' && entry.a?.[0]?.id === event.a?.[0]?.id);
      if (earlier) {
        live.vision.chars += JSON.stringify(event.a).length - JSON.stringify(earlier.a).length;
        earlier.a = structuredClone(event.a);
        return;
      }
    }
    if (last && event.m === 'py' && last.m === 'py') {
      const before = last.a[0];
      const next = event.a[0];
      if (next.type === 'code' && before.type === 'code') {
        live.vision.chars += String(next.text || '').length - String(before.text || '').length;
        last.a = [next];
        return;
      }
      if ((next.type === 'thinking' && before.type === 'thinking' && before.kind === next.kind) || (next.type === 'output' && before.type === 'output' && before.n === next.n && before.stream === next.stream)) {
        before.text = `${before.text || ''}${next.text || ''}`;
        live.vision.chars += String(next.text || '').length;
        return;
      }
    }
    const size = JSON.stringify(event).length;
    if (live.vision.chars + size > MAX_MIRRORED_VISION_CHARS) return;
    live.vision.chars += size;
    events.push({ m: event.m, a: structuredClone(event.a), ...(Number.isFinite(event.t) ? { t: event.t } : {}) });
  };
  // The events of the steps, kept so that a page that joins late can draw the same step list. Neighbours of one kind are joined (the
  // thinking and what the code prints arrive in small pieces, and each version of the program replaces the one before).
  const mirrorStepEvent = (live, event) => {
    const events = live.steps.events;
    const last = events[events.length - 1];
    // Where a space that is being made is (server/spaces/tool.js): kept for whoever asks without following the reply (spacesBeingMade), and of its words while it is written only the last one.
    if (event.type === 'space' && event.event === 'stage') {
      const { id, name, icon, written } = event;
      live.space = { ...live.space, stage: event.stage, ...(event.stage === 'writing' ? { id: id || '' } : id ? { id } : {}), ...(name ? { name } : {}), ...(icon ? { icon } : {}), ...(written ? { written } : {}) };
      const earlier = event.stage === 'writing' ? events.findIndex((entry) => entry.type === 'space' && entry.stage === 'writing') : -1;
      if (earlier >= 0) events.splice(earlier, 1);
      events.push({ ...event });
      return;
    }
    // (A page that comes later was not there to be asked.)
    if (event.type === 'space' && event.event === 'check') return;
    if (event.type === 'code' && last?.type === 'code') {
      live.steps.chars += String(event.text || '').length - String(last.text || '').length;
      events[events.length - 1] = event;
      return;
    }
    if (last && event.type === 'thinking' && last.type === 'thinking' && last.kind === event.kind) {
      last.text = `${last.text || ''}${event.text || ''}`;
      live.steps.chars += String(event.text || '').length;
      return;
    }
    // (Of one stretch of a reply's thinking, no more than a page shows.)
    if (last && event.type === 'stretch' && last.type === 'stretch' && last.kind === event.kind) {
      const more = String(event.text || '').slice(0, Math.max(0, MAX_MIRRORED_STRETCH_CHARS - last.text.length));
      last.text += more;
      live.steps.chars += more.length;
      return;
    }
    if (last && event.type === 'output' && last.type === 'output' && last.n === event.n && last.stream === event.stream) {
      last.text = `${last.text || ''}${event.text || ''}`;
      live.steps.chars += String(event.text || '').length;
      return;
    }
    const size = JSON.stringify(event).length;
    // Past the limit a late page misses the rest of the steps; pages that were there all along still get everything.
    if (live.steps.chars + size > MAX_MIRRORED_STEP_CHARS) return;
    live.steps.chars += size;
    events.push({ ...event });
  };
  // What a page that comes in late is given first: the reply as it is now, with the times as they are now.
  const snapshot = (live) => ({
    r: {
      // Which message the reply is being written into (a reply that takes messages can be cut): a page that joins, or joins again, after a cut knows by it that its own message is over.
      ...(live.messageId ? { m: live.messageId } : {}),
      answer: live.answer,
      // (The words of the thinking are among the steps.)
      thought: { text: '', kind: live.thought.kind, ended: live.thought.ended, ms: live.thought.ended ? live.thought.ms : (live.thought.first ? now() - live.thought.first : live.thought.ms) },
      sources: live.sources,
      // A search the reply is making first (a packet): the source it uses, so a page that joins late shows "Searching with ..." too.
      ...(live.searching ? { ss: live.searching } : {}),
      // The step the message's files, documents and addresses are at (reading, translating, links), so a page that joins late shows it too.
      ...(live.documents ? { dp: live.documents } : {}),
      // A council: how it stands (the stage, each model's state, the search), so a page that joins late draws the same panel.
      ...(live.council ? { cs: { ...live.council, elapsedMs: (Number(live.council.elapsedMs) || 0) + (now() - live.councilAt) } } : {}),
      elapsedMs: live.elapsedFrom + (now() - live.elapsedAt),
      ...(live.steps.events.length ? { events: live.steps.events } : {}),
      ...(live.vision.events.length ? { vc: live.vision.events } : {}),
      // A deep research: where it stands and what it has done, and the server's clock (the times in them are the server's).
      ...(live.research.state ? { rs: live.research.state, ra: live.research.activity, serverNow: now() } : {})
    }
  });
  const fan = (live, event) => {
    // Between the cut of a reply and the word that the next message is there, what comes is in the mirror (the next message's page is given it), and not told to a page that is still on the old one.
    if (live.holding && !event.seg && !event.done) return;
    for (const watcher of [...live.subscribers]) {
      try {
        watcher.send(event);
      } catch {
        live.subscribers.delete(watcher);
      }
    }
  };
  const closeWatchers = (live) => {
    for (const watcher of [...live.subscribers]) {
      try {
        watcher.close();
      } catch {
        // Gone already.
      }
    }
    live.subscribers.clear();
  };

  // The work of the browser agent beside the talk (browser-work-runs.js).
  const browserWork = createBrowserWorkRuns({
    active, browser, db, log, now, scrub: scrubMessage, restarting: RESTART,
    begin: (args) => begin(args),
    write: (args) => execute({ fetchImpl, now, ...args }),
    keep: (runId, messageId, spec) => store.goOnIn(runId, messageId, spec),
    close: (runId, ending) => close(runId, ending),
    tell: (runId, event) => { const live = active.get(runId)?.live; if (live) { applyLive(live, event); fan(live, event); } },
    // Told to the pages that watch now, and not kept: the words of the result while they are written.
    show: (runId, event) => { const live = active.get(runId)?.live; if (live) fan(live, event); }
  });

  /** Records that a run is over. Never throws: the message is written by now, and a record that fails must not touch it. */
  const close = async (runId, ending) => {
    await active.get(runId)?.opened;
    for (let attempt = 0; ; attempt += 1) {
      try {
        await store.finish(runId, ending);
        unclosed.delete(runId);
        return;
      } catch (error) {
        log('finish_failed', { runId, attempt, message: String(error?.message || '').slice(0, 160) });
        if (attempt >= CLOSE_RETRIES) break;
        await closeWait(500 * 2 ** attempt);
      }
    }
    unclosed.set(runId, ending);
  };

  /** A message with files (or a quote) added to a reply that is being made (server/steer-message.js). The files are read first: the reply may be over by then. */
  async function addWithFiles({ entry, userId, runId, message, id }) {
    try {
      const read = await readSteerMessage({ message, userId, files: sandbox?.files });
      if (active.get(runId) !== entry || entry.closed) return { ok: false, reason: 'not_running' };
      return entry.steer.push(String(message.text ?? ''), id, read) ? { ok: true } : { ok: false, reason: 'too_many' };
    } catch (error) {
      if (!(error instanceof SteerMessageError)) log('steer_failed', { runId, message: String(error?.message || '').slice(0, 160) });
      return { ok: false, reason: error?.reason || 'bad_message' };
    }
  }

  // (`saved`: the request being written into the record of the run, which the model does not wait for.)
  async function run({ runId, userId, spec, secrets, resume, since = 0, decks = new Map(), saved = null }) {
    const isVision = spec.kind === 'vision';
    const isResearch = spec.kind === 'research';
    const isImage = spec.kind === 'image';
    const isCouncil = spec.kind === 'council';
    // The work of the browser agent (browser-work.js): no message until it is over; the model that talks with the person writes that one.
    const isWork = spec.kind === 'browser';
    // A run of a scheduled task: nobody is there, and the person may be writing in the same chat at that moment. Its message is written once, whole, when it is over (the database gives it the next place
    // then), and not at all when there is nothing to tell.
    const task = spec.schedule || null;
    const scheduleOut = [];
    const spaceOut = [];
    const taskEnd = { status: 'failed', code: '' };
    if (task) schedules?.runBegan?.(task.id);
    // How a person's requests reach a deep research that is running (start, pause, stop and the rest).
    const controls = isResearch ? createResearchControls() : null;
    const controller = new AbortController();
    // How long the start took: on the page first (the numbers it sent: c_…), then here (executor.js).
    const times = [];
    const opens = [];
    const marks = Object.fromEntries(Object.entries(spec.clientMarks && typeof spec.clientMarks === 'object' ? spec.clientMarks : {}).map(([label, ms]) => [`c_${label}`, Math.round(Number(ms) || 0)]));
    // How the person's answer to a question about a site gets to the sandbox that asked (the reply sets `answer` when it has one).
    const netControl = { answer: null };
    // The same for the window that asks the person for a login a tool needs (executor.js).
    const credentialControl = { answer: null };
    // And for the question about whether a tool of a connector may run (server/mcp/ask.js).
    const connectorControl = { answer: null };
    const spaceControl = { answer: null };
    const memoryOut = { used: [], events: [] };
    // And for the question a text model's picture tool asks (whether it may draw): server/image-ask.js.
    const imageControl = { answer: null };
    const browserControl = { answer: null, end: null };
    // How a person's request to let one model of a council leave reaches the council (it sets `exit`).
    const councilControl = { exit: null };
    // The title of the conversation, when the page may be closed before it makes one (server/conversation-naming.js): the page asks once the reply is taken, it is done
    // a little later or when the reply ends, with the model and the key of this reply. Not for a visual check, a picture or a council (their model or key is not one that writes a title).
    const naming = isVision || isImage || isCouncil || isWork || task ? null : createRunNaming({ db, userId, spec, secrets, fetchImpl, setTimer, clearTimer, log });
    const live = { holding: false, answer: '', thought: { kind: 'model', ended: false, ms: 0, first: null }, sources: [], elapsedFrom: 0, elapsedAt: now(), steps: { events: [], chars: 0 }, vision: { events: [], chars: 0 }, research: { state: null, activity: [] }, searching: '', documents: '', council: null, councilAt: 0, subscribers: new Set() };
    // (Taken up again after a restart: the steps kept with its note are there again for the pages that join, as they were.)
    for (const event of Array.isArray(resume?.steps) ? resume.steps : []) mirrorStepEvent(live, event);
    // What the person adds while an ordinary reply is made is taken at the next boundary of its loop (reply/steer-queue.js), where the reply is cut (below).
    const steer = isVision || isResearch || isImage || isCouncil || task ? null : createSteerQueue({ now });
    // (Those a restart found still waiting wait again.)
    if (spec.waiting) {
      for (const item of spec.waiting) steer?.push(item.text, item.id, item.given ? { parts: item.parts, given: item.given, media: item.media } : null);
      spec = { ...spec, waiting: undefined };
    }
    // The record says that the run is under way, and holds the request. Nothing waits for that but what is written into the record after it (it would be written over).
    const opened = Promise.all([saved, store.markRunning(runId).catch((error) => log('mark_running_failed', { runId, message: String(error?.message || '').slice(0, 160) }))]);
    active.set(runId, { opened, steer, controller, userId, conversationId: spec.conversationId, startedAt: now(), live, controls, netControl, credentialControl, connectorControl, imageControl, browserControl, spaceControl, councilControl, naming, ...(isWork ? { work: browserWork.stateOf(spec) } : {}) });
    let over = noop;
    active.get(runId).over = new Promise((resolve) => { over = /** @type {any} */ (resolve); });
    let finalStatus = 'error';
    // The message the reply is being written into now. A reply that takes messages of the person is cut at the boundary that took them: the message so far is finished,
    // the person's messages are written after it, and the rest of the reply goes into a new message (`cut`). Writes into the new message wait until the cut is whole.
    const cursor = { messageId: spec.assistantMessageId, sequence: spec.sequence };
    const newWriter = (messageId, sequence) => browserWork.watched(messageId, createMessageWriter({
      store: db,
      userId,
      conversationId: spec.conversationId,
      messageId,
      sequence,
      metadata: spec.request.messageMetadata || null,
      onError: (error) => log('message_write_failed', { runId, code: error?.code || '', message: scrubMessage(error?.message, secrets).slice(0, 200) }),
      onWritten: (status, attempt) => log('message_written', { runId, status, attempt })
    }));
    if (steer && !isWork) live.messageId = cursor.messageId;
    let segment = { writer: newWriter(cursor.messageId, cursor.sequence), ready: Promise.resolve(), isReady: true, latest: null };
    const writer = {
      update(parts) {
        if (task || isWork) return;
        const current = segment;
        if (current.isReady) {
          current.writer.update(parts);
          return;
        }
        current.latest = parts;
        void current.ready.then(() => { if (current.latest === parts) current.writer.update(parts); });
      },
      async finish(parts, status, extra) {
        const current = segment;
        await current.ready;
        await current.writer.finish(parts, status, extra);
      }
    };
    // What it takes to go on after a restart, as it is kept with the run: the request, and after a cut the request as it goes on from there.
    let kept = spec;
    let checkpointing = Promise.resolve();
    let wasCut = false;
    const isUuid = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
    const cut = ({ items, finishing }) => {
      const previous = segment;
      // (`parts`: a message with files, as the conversation keeps it.)
      const users = items.map((item, index) => ({ id: isUuid(item.id) ? item.id : crypto.randomUUID(), text: item.text, sequence: cursor.sequence + 1 + index, ...(item.parts ? { parts: item.parts } : {}) }));
      const media = items.flatMap((item) => item.media || []);
      const next = { messageId: crypto.randomUUID(), sequence: cursor.sequence + 1 + users.length };
      cursor.messageId = next.messageId;
      live.messageId = next.messageId;
      cursor.sequence = next.sequence;
      const note = { next: next.messageId, sequence: next.sequence, users };
      let open;
      segment = { writer: newWriter(next.messageId, next.sequence), ready: new Promise((resolve) => { open = resolve; }), isReady: false, latest: null };
      const current = segment;
      live.holding = true;
      wasCut = true;
      applyLive(live, { seg: note });
      void (async () => {
        try {
          let parts = [{ text: '' }];
          try {
            parts = await finishing;
          } catch (error) {
            log('segment_text_failed', { runId, ...diagnosis(error, secrets) });
          }
          await previous.ready;
          await previous.writer.finish(parts, 'complete', { segment: note });
          for (const user of users) {
            await db.rpc('server_upsert_workspace_message', { p_user_id: userId, p_row: { id: user.id, conversation_id: spec.conversationId, role: 'user', parts: user.parts || [{ text: user.text }], metadata: { steer: true }, status: 'complete', sequence: user.sequence, created_at: new Date(now()).toISOString() } });
          }
          kept = {
            ...kept,
            // (The keys were sealed for the message the reply began in.)
            sealedFor: kept.sealedFor || spec.assistantMessageId,
            assistantMessageId: next.messageId,
            sequence: next.sequence,
            // (The new message's clock began now.)
            since: now(),
            request: {
              ...kept.request,
              history: [...(kept.request.history || []), { role: 'user', parts: kept.request.currentMessage.parts }, { role: 'model', parts }],
              currentMessage: { parts: items.some((item) => item.given) ? items.flatMap((item) => item.given || [{ text: item.text }]) : [{ text: users.map((user) => user.text).join('\n\n') }] },
              memorySlip: undefined
            },
            // What came with these messages can still be looked at after a restart.
            ...(media.length ? { tools: { ...kept.tools, projectFiles: { entries: [], ...kept.tools?.projectFiles, media: [...(kept.tools?.projectFiles?.media || []), ...media], canView: true } } } : {})
          };
          await opened;
          await checkpointing;
          await store.goOnIn(runId, next.messageId, kept);
        } catch (error) {
          log('segment_write_failed', { runId, ...diagnosis(error, secrets) });
        } finally {
          current.isReady = true;
          open();
          live.holding = false;
          fan(live, { seg: note });
        }
      })();
    };
    let beat = null;
    let limit = null;
    let limitAt = 0;
    // Time the reply spent waiting for the person is given back to its time limit.
    const extendLimit = (ms) => {
      if (!limit || !(ms > 0)) return;
      clearTimer(limit);
      limitAt += ms;
      limit = setTimer(() => abort('time_limit'), Math.max(0, limitAt - now()));
    };
    let ended = false;
    let visionNext = null;
    const abort = (reason) => {
      if (!controller.signal.aborted) controller.abort(reason);
    };
    try {
      beat = setRepeating(async () => {
        try {
          if (await store.heartbeat(runId)) abort('stopped');
        } catch (error) {
          log('heartbeat_failed', { runId, message: String(error?.message || '').slice(0, 160) });
        }
      }, heartbeatMs);
      const limitMs = isResearch ? limits.maxResearchRunMs : isImage ? limits.maxImageRunMs : limits.maxRunMs;
      limitAt = now() + limitMs;
      limit = setTimer(() => abort('time_limit'), limitMs);

      const result = isVision ? await runVisionStage({ runId, userId, spec, secrets, controller, live, decks }) : isImage ? await executeImageRun({
        spec,
        secrets,
        signal: controller.signal,
        userId,
        files,
        fetchImpl,
        now,
        onUpdate: (parts) => writer.update(parts),
        onProblem: (what, error) => log(what, { runId, ...diagnosis(error, secrets) })
      }) : isCouncil ? await executeCouncilRun({
        spec,
        secrets,
        signal: controller.signal,
        resume,
        userId,
        skills,
        connectors,
        memory,
        // The synthesis is made as a reply: Python, the CLI tools and the answers of the person are the reply's.
        sandboxHost: sandbox?.host || null,
        files: sandbox?.files || null,
        credentials,
        netControl,
        credentialControl,
        connectorControl,
        onPaused: extendLimit,
        control: councilControl,
        fetchImpl,
        now,
        onUpdate: (parts) => writer.update(parts),
        onProblem: (what, error) => log(what, { runId, ...diagnosis(error, secrets) }),
        onLive: (event) => {
          applyLive(live, event);
          if (!event.r) fan(live, event);
        },
        // Each call that finished is kept, and counts as progress (so a long council is not given up after a few restarts).
        onCheckpoint: async (checkpoint) => {
          try {
            await store.saveCheckpoint(runId, checkpoint, { progress: true });
          } catch (error) {
            log('checkpoint_failed', { runId, message: String(error?.message || '').slice(0, 160) });
          }
        }
      }) : isWork && spec.done ? spec.done : await (isResearch ? executeDeepResearch : isWork ? (args) => browserWork.work(runId, execute, args) : execute)({
        spec,
        secrets,
        signal: controller.signal,
        resume,
        ...(since ? { since } : {}),
        userId,
        ...(isResearch ? { controls } : {}),
        ...(steer ? { steer, ...(isWork ? {} : { onSegment: cut }) } : {}),
        sandboxHost: sandbox?.host || null,
        files: sandbox?.files || null,
        credentials,
        skills,
        connectors,
        browser,
        browserDesk: browser && !task && !isWork && spec.tools?.browserApart ? browserWork.deskFor({ userId, spec, secrets, runId, messageId: () => cursor.messageId }) : null,
        // How long each part before the first word took, said in the log (so a slow start can be told from a slow model).
        onMark: (label, ms) => { marks[label] = Math.round(ms); log('run_timing', { runId, label, ms: Math.round(ms) }); },
        // How long each turn of the model and the tools between took (only times).
        onRoundTime: (time) => { if (times.length < MAX_ROUND_TIMES) times.push(time); },
        // How long each page the browser opened took (only times).
        onOpenTime: (time) => { if (opens.length < MAX_ROUND_TIMES) opens.push(time); },
        memory,
        memoryOut,
        schedules,
        scheduleOut,
        spaces,
        spaceOut,
        spaceControl,
        netControl,
        credentialControl,
        connectorControl,
        imageControl,
        browserControl,
        onPaused: extendLimit,
        // A page is watching: it can take over a reply whose Python was lost.
        watching: () => live.subscribers.size > 0,
        fetchImpl,
        now,
        onUpdate: (parts) => writer.update(parts),
        // Something that went wrong without ending the reply: only the log hears of it.
        onProblem: (what, error) => log(what, { runId, ...diagnosis(error, secrets) }),
        onLive: (event) => {
          applyLive(live, event);
          if (isWork && event.ev) active.get(runId)?.work?.note(event.ev);
          if (!event.r) fan(live, event);
        },
        onCheckpoint: (checkpoint) => {
          // After a cut the note would be of the whole reply, and the message it goes on in is only the rest: a restart begins the rest again (goOnIn).
          if (wasCut) return checkpointing;
          // The steps the pages were told go with the note, so that after a restart they are all still there (a note too large for them is kept without).
          const steps = isResearch || !live.steps.events.length ? null : structuredClone(live.steps.events);
          checkpointing = Promise.resolve(store.saveCheckpoint(runId, steps ? { ...checkpoint, steps } : checkpoint, { progress: isResearch }))
            .then((kept) => (kept === false && steps ? store.saveCheckpoint(runId, checkpoint, { progress: isResearch }) : kept))
            .catch((error) => log('checkpoint_failed', { runId, message: String(error?.message || '').slice(0, 160) }));
          return checkpointing;
        }
      });
      if (controller.signal.reason === RESTART) return;
      ended = true;
      if (isWork) {
        finalStatus = await browserWork.finish({ runId, userId, spec, secrets, controller, result, usage: { ...(times.length ? { times } : {}), ...(opens.length ? { opens } : {}) } });
        return;
      }
      if (isVision) {
        // The corrected replies were written as they were made; the run only says how it ended.
        finalStatus = 'complete';
        // How each file ended is kept with the run and in the log: the check leaves no other trace when nothing was corrected.
        log('vision_ended', { runId, outcomes: (result.outcomes || []).join(','), details: JSON.stringify(result.details || []).slice(0, 600) });
        await close(runId, { status: controller.signal.aborted ? 'stopped' : 'done', usage: { checked: result.checked, outcomes: result.outcomes || [], details: result.details || [] } });
        return;
      }
      if (task) taskEnd.status = 'done';
      if (controller.signal.reason === 'time_limit') {
        // What was written in that time stays, and says why it ends there; with nothing written it is an error.
        const words = String(result.parts[0]?.text || '').trim() || result.parts.length > 1;
        const failure = { code: ERROR_CODES.timeLimit, message: 'The reply took too long.' };
        if (words) await writer.finish(result.parts, 'complete', { replyNotice: { kind: 'time_limit' } });
        else await writer.finish([{ text: errorText(spec.request.language, failure) }], 'error', { serverError: failure, replyNotice: { kind: 'failed', detail: errorWords(spec.request.language, failure) } });
        if (words) finalStatus = 'complete';
        else Object.assign(taskEnd, { status: 'failed', code: ERROR_CODES.timeLimit });
        await close(runId, { status: 'failed', errorCode: ERROR_CODES.timeLimit, usage: { toolCalls: result.toolCalls } });
        return;
      }
      // What the person added that no boundary of the reply took: the page sends it as the next message (what the model did see is in the reply's run record).
      // What the memory did in this reply (the notes it looked up, the changes it made) stays with the message.
      // (From here on nothing more is taken: it would be in neither place.)
      const entry = active.get(runId);
      if (entry) entry.closed = true;
      if (task && isQuietAnswer(live.answer)) {
        taskEnd.status = 'quiet';
        finalStatus = 'quiet';
        await close(runId, { status: 'done', usage: { toolCalls: result.toolCalls, elapsedMs: result.run?.elapsedMs, quiet: true } });
        return;
      }
      const extras = { ...(scheduleOut.length ? { scheduleUpdates: scheduleOut.slice(0, 10) } : {}), ...(spaceOut.length ? { spaceUpdates: spaceOut.slice(0, 10) } : {}), ...(result.notice ? { replyNotice: result.notice } : {}), ...(steer?.left().length ? { steersLeft: steer.left() } : {}), ...(memoryOut.used.length ? { memoryUsed: memoryOut.used.slice(0, 20) } : {}), ...(memoryOut.events.length ? { memoryUpdated: memoryOut.events.slice(0, 20) } : {}), ...(memoryOut.history?.length ? { memoryHistory: memoryOut.history.slice(0, 5) } : {}), ...(memoryOut.files?.length ? { projectFilesUsed: memoryOut.files.slice(0, 20) } : {}) };
      // (`shown`: the person's own Stop ends an ordinary reply at the last word they saw.)
      const parts = steer && result.status === 'stopped' ? cutToShown(result.parts, live.answer, entry?.shown) : result.parts;
      await writer.finish(parts, 'complete', Object.keys(extras).length ? extras : null);
      finalStatus = 'complete';
      await close(runId, { status: result.status === 'stopped' ? 'stopped' : 'done', usage: { toolCalls: result.toolCalls, elapsedMs: result.run?.elapsedMs, ...(Object.keys(marks).length ? { marks } : {}), ...(result.rounds?.length ? { rounds: result.rounds } : {}), ...(times.length ? { times } : {}), ...(opens.length ? { opens } : {}) } });
      // A reply that wrote a presentation is looked at next, as a run of its own (recorded before the page is told this one is over).
      if (result.status === 'done' && !controller.signal.aborted && result.notice?.kind !== 'interrupted') visionNext = await planVision({ userId, spec: cursor.messageId === spec.assistantMessageId ? spec : { ...spec, assistantMessageId: cursor.messageId, sequence: cursor.sequence }, secrets, result }).catch((error) => {
        log('vision_not_started', { runId, message: String(error?.message || '').slice(0, 160) });
        return null;
      });
    } catch (error) {
      if (controller.signal.reason === RESTART) return;
      const failure = failureOf(error, secrets);
      Object.assign(taskEnd, { status: 'failed', code: failure.code });
      log('run_failed', { runId, code: failure.code, ...diagnosis(error, secrets) });
      if (isWork) {
        finalStatus = await browserWork.finish({ runId, userId, spec, secrets, controller, failure });
        return;
      }
      if (isVision) {
        // The check could not be made at all: a note says so in the conversation (it can be checked again from there), and the page is told.
        const reason = scrubMessage(failure.message, secrets);
        const fileIds = spec.source ? visionFiles({ spec, text: spec.source.text, parts: spec.source.parts }).map((file) => file.id).filter((id) => !spec.source.fileIds || spec.source.fileIds.includes(id)) : [];
        let messageId = '';
        try {
          messageId = crypto.randomUUID();
          await writeVisionMessage({ userId, spec, id: messageId, parts: [{ text: visionText(spec.request.language, 'failed', { reason }) }], metadata: visionNoteMetadata({ spec, outcome: 'failed', fileIds }) });
        } catch (writeError) {
          messageId = '';
          log('vision_note_failed', { runId, message: String(writeError?.message || '').slice(0, 160) });
        }
        const end = { vc: { m: 'file-end', a: [{ outcome: 'failed', code: 'failed', reason, ...(messageId ? { messageId } : {}) }] } };
        applyLive(live, end);
        fan(live, end);
      } else try {
        // A research that failed keeps its plan and what it had found on the card (the error carries the message as it stood).
        await writer.finish(isResearch && Array.isArray(error?.parts) ? error.parts : [{ text: errorText(spec.request.language, failure) }], 'error', { serverError: failure, ...(isResearch ? {} : { replyNotice: { kind: 'failed', detail: errorWords(spec.request.language, failure) } }) });
      } catch (writeError) {
        log('final_write_failed', { runId, message: String(writeError?.message || '').slice(0, 160) });
      }
      await close(runId, { status: 'failed', errorCode: failure.code });
    } finally {
      // Those watching are told it is over only once the finished message is written, so what they read then is whole.
      if (controller.signal.reason === RESTART) closeWatchers(live);
      else {
        fan(live, { done: finalStatus, ...(visionNext ? { vision: visionNext.runId } : {}) });
        closeWatchers(live);
      }
      if (beat) clearRepeating(beat);
      if (limit) clearTimer(limit);
      active.delete(runId);
      over();
      if (task && controller.signal.reason !== RESTART) void schedules?.runEnded({ userId, taskId: task.id, due: task.due, ...taskEnd });
      if (naming && controller.signal.reason !== RESTART) void naming.flush();
      if (!ended && controller.signal.reason !== RESTART && !controller.signal.aborted) log('run_left_open', { runId });
      if (visionNext && controller.signal.reason !== RESTART) void run(visionNext);
      // A model with no memory tools is followed by the curator: it reads the turn once the reply is written and the page is told it is over (the key is still held for this).
      if (memoryOut.afterReply && finalStatus === 'complete' && !controller.signal.aborted && controller.signal.reason !== RESTART) await curateAfterReply(memoryOut.afterReply, runId);
    }
  }

  /** Accepts a reply: seals its keys, records it (the limit and the conversation are checked in the database), and starts it. Resolves its id. */
  async function begin({ userId, spec }) {
    if (draining) throw new RunError(ERROR_CODES.runsUnavailable, 'The server is restarting; try again in a moment.');
    const { secrets, ...rest } = spec;
    const { envelope, keyVersion } = vault.seal(secrets, { userId, messageId: spec.assistantMessageId });
    let runId;
    const research = spec.kind === 'research';
    const image = spec.kind === 'image';
    try {
      runId = await store.start({
        userId,
        conversationId: spec.conversationId,
        messageId: spec.assistantMessageId,
        model: spec.model,
        envelope,
        keyVersion,
        // A deep research may wait a day (paused), so its keys are kept longer.
        ...(research ? { keyTtlMs: limits.researchKeyTtlMs } : image ? { keyTtlMs: limits.imageKeyTtlMs } : {}),
        // (A page looks for the reply of a conversation that is under way, and leaves out the runs of this kind: the work of the browser is none, the person goes on talking beside it.)
        flags: spec.kind === 'browser' ? { kind: 'schedule', work: 'browser' } : spec.schedule ? { kind: 'schedule' } : research ? { kind: 'research' } : image ? { kind: 'image' } : spec.kind === 'council' ? { kind: 'council' } : spec.kind === 'vision' ? { kind: 'vision' } : spec.tools.visionCheck ? { vision: true } : null
      });
    } catch (error) {
      const code = runStartErrorCode(error);
      if (code === ERROR_CODES.internal) log('start_failed', { message: String(error?.message || '').slice(0, 160) });
      throw new RunError(code, code === ERROR_CODES.internal ? 'The reply could not be started.' : String(error.message || code));
    }
    // What a run needs to be taken up again (everything but the keys). Written while the model is already asked.
    const saved = db.update('server_runs', { id: `eq.${runId}` }, { spec: rest })
      .catch((error) => log('spec_save_failed', { runId, message: String(error?.message || '').slice(0, 160) }));
    void run({ runId, userId, spec: rest, secrets, resume: null, saved });
    return runId;
  }

  // The learning of the memory after a reply (memory-curator.js): it may not hold the run longer than this, and a failure is only logged.
  async function curateAfterReply(curate, runId) {
    let timer = null;
    try {
      await Promise.race([curate(), new Promise((resolve) => { timer = setTimer(resolve, CURATOR_MS); })]);
    } catch (error) {
      log('memory_curator_failed', { runId, message: String(error?.message || '').slice(0, 160) });
    } finally {
      if (timer) clearTimer(timer);
    }
  }

  // The check of the presentations a reply wrote: a run of its own (its own record, its own key), started with what the reply made.
  async function planVision({ userId, spec: runSpec, secrets: runSecrets, result }) {
    // A council's presentations are its synthesizer's: the check is made with the synthesis, as the reply it was (server/council-run.js).
    const { spec, secrets } = runSpec.kind === 'council' ? (result.visionSource || { spec: { tools: {} }, secrets: null }) : { spec: runSpec, secrets: runSecrets };
    if (!spec.tools.visionCheck || spec.kind === 'vision' || draining || !(await vision.available())) return null;
    const text = result.parts[0]?.text || '';
    const fileParts = result.parts.filter((part) => part.sandboxFile);
    if (!visionFiles({ spec, text, parts: fileParts }).length) return null;
    const { secrets: _keys, ...own } = spec;
    const visionSpec = {
      kind: 'vision',
      protocol: spec.protocol,
      clientVersion: spec.clientVersion,
      conversationId: spec.conversationId,
      assistantMessageId: crypto.randomUUID(),
      sequence: 0,
      model: spec.model,
      request: { history: own.request.history, currentMessage: own.request.currentMessage, systemInstruction: own.request.systemInstruction, language: own.request.language, ...(own.request.generation ? { generation: own.request.generation } : {}), ...(own.request.reasoningEffort ? { reasoningEffort: own.request.reasoningEffort } : {}) },
      tools: own.tools,
      source: { messageId: spec.assistantMessageId, text, parts: fileParts }
    };
    const { envelope, keyVersion } = vault.seal(secrets, { userId, messageId: visionSpec.assistantMessageId });
    const runId = await store.start({ userId, conversationId: spec.conversationId, messageId: visionSpec.assistantMessageId, model: spec.model, envelope, keyVersion, flags: { kind: 'vision' } });
    try {
      await db.update('server_runs', { id: `eq.${runId}` }, { spec: visionSpec });
    } catch (error) {
      log('spec_save_failed', { runId, message: String(error?.message || '').slice(0, 160) });
    }
    return { runId, userId, spec: visionSpec, secrets, resume: null, decks: result.artifacts?.decks || new Map() };
  }

  async function runVisionStage({ runId, userId, spec, secrets, controller, live, decks }) {
    // Every call says when it happened (ms since the check's run began, the clock a page that joins late is given), so every page draws the
    // same seconds, whenever it joined.
    const began = live.elapsedAt;
    const result = await vision.execute({
      spec,
      secrets,
      signal: controller.signal,
      userId,
      files: sandbox?.files || null,
      sandboxHost: sandbox?.host || null,
      decks,
      getKit: vision.getKit,
      fetchImpl,
      now,
      onProblem: (what, error) => log(what, { runId, ...diagnosis(error, secrets) }),
      onLive: (event) => {
        const stamped = event.vc ? { ...event, vc: { ...event.vc, t: Math.max(0, now() - began) } } : event;
        applyLive(live, stamped);
        fan(live, stamped);
      },
      writeMessage: ({ id, parts, metadata }) => writeVisionMessage({ userId, spec, id, parts, metadata })
    });
    return result;
  }

  // A reply that goes after everything in the conversation comes with no sequence: the database takes the next place under its lock (the
  // server may call that function but cannot read the message table).
  async function writeVisionMessage({ userId, spec, id, parts, metadata }) {
    await db.rpc('server_upsert_workspace_message', {
      p_user_id: userId,
      p_row: { id, conversation_id: spec.conversationId, role: 'model', parts, status: 'complete', ...(metadata ? { metadata } : {}) }
    });
  }

  return {
    get activeCount() { return active.size; },
    get draining() { return draining; },
    /** Whether the server can draw slides, so a reply with a presentation gets its visual check here (asked when a reply is accepted). */
    async visionAvailable() {
      try {
        return Boolean(await vision.available());
      } catch {
        return false;
      }
    },
    /** Whether a reply that runs Python can be taken now: the sandbox host is set and answers (it is not asked more than every so often). */
    async advancedAvailable() {
      if (!sandbox?.host?.configured) return false;
      try {
        return (await sandbox.host.ready()).ok === true;
      } catch {
        return false;
      }
    },

    /** What the sandbox host was found to be the last time it was asked, for /healthz (it is not asked now): 'ok', 'down', 'unknown' or 'off' (not set). */
    sandboxState() {
      if (!sandbox?.host?.configured) return 'off';
      const last = sandbox.host.lastState?.();
      return !last ? 'unknown' : last.ok ? 'ok' : 'down';
    },

    /** How long the last asking of the sandbox host took, for /healthz (null before the first). */
    sandboxCheckMs() {
      return sandbox?.host?.lastCheckMs?.() ?? null;
    },

    /** Whether images can be made here: the store that keeps the pictures is there. */
    imageAvailable: () => Boolean(files),

    /** Accepts a reply: seals its keys, records it (the limit and the conversation are checked in the database), and starts it. */
    start: (args) => begin(args),

    /**
     * A person's request to stop their own reply. Returns whether there was one live. A deep research that is asked to write its report from
     * what it has found (`mode: 'report'`) is told so and goes on; any other stop ends it.
     */
    async stop({ userId, runId, mode = null, shown = null }) {
      const entry = active.get(runId);
      if (mode === 'report' && entry?.controls && entry.userId === userId) return entry.controls.send('stop', { mode }).ok;
      // The reply here is stopped first, the record of the stop is written after (a round trip to the database is not waited for before the model and the browser let go).
      const local = active.get(runId);
      if (local && local.userId === userId && !local.controller.signal.aborted) {
        local.shown = shown;
        local.controller.abort('stopped');
      }
      return await store.requestStop({ userId, runId });
    },

    get: (args) => store.get(args),

    /**
     * A person's request to a deep research of theirs that is running here: start, hold, release, plan {instruction}, pause, resume.
     * Resolves { ok: true }, or { ok: false, reason }: 'not_running' (not run by this process), 'wrong_phase', 'empty', 'ended'.
     */
    control({ userId, runId, action, payload = {} }) {
      const entry = active.get(runId);
      if (!entry || entry.userId !== userId) return { ok: false, reason: 'not_running' };
      if (entry.controls) return entry.controls.send(action, payload);
      // A message added to an ordinary reply that is being made: kept until the next boundary of its loop. Not for a council, a picture or a visual check.
      if (action === 'steer') {
        if (entry.closed) return { ok: false, reason: 'not_running' };
        if (!entry.steer?.supported()) return { ok: false, reason: 'unsupported' };
        const { message = null, instruction = '', id = '' } = /** @type {any} */ (payload);
        if (message) return addWithFiles({ entry, userId, runId, message, id });
        const text = String(instruction ?? '').trim();
        if (!text) return { ok: false, reason: 'empty' };
        return entry.steer.push(text, id) ? { ok: true } : { ok: false, reason: 'too_many' };
      }
      return { ok: false, reason: 'not_running' };
    },

    /**
     * A person's answer ('once', 'always' or 'deny') to the question a tool's command put about a site, in a reply of theirs that is running here.
     * Resolves { ok: true, answered } (answered: false when the question was no longer open), or { ok: false, reason: 'not_running' }.
     */
    async answerNet({ userId, runId, askId, decision }) {
      const entry = active.get(runId);
      if (!entry || entry.userId !== userId || !entry.netControl.answer) return { ok: false, reason: 'not_running' };
      try {
        const result = await entry.netControl.answer(askId, decision);
        return { ok: true, answered: Boolean(result?.answered) };
      } catch (error) {
        log('net_answer_failed', { runId, message: String(error?.message || '').slice(0, 160) });
        return { ok: false, reason: 'not_running' };
      }
    },

    /**
     * A person's request to let a model of their council leave it (docs/superpowers/specs/2026-10-08-server-council-design.md), in a council of
     * theirs that is running here. Resolves { ok: true, exited } (exited: false when that model could not leave: it is done, or too few would be left),
     * or { ok: false, reason: 'not_running' }.
     */
    async exitCouncilMember({ userId, runId, modelId }) {
      const entry = active.get(runId);
      if (!entry || entry.userId !== userId || !entry.councilControl?.exit) return { ok: false, reason: 'not_running' };
      return { ok: true, exited: Boolean(entry.councilControl.exit(modelId)) };
    },

    /**
     * A person's answer ('saved', 'cancel') to the window that asked for a login a tool needs, in a reply of theirs that is running here (the
     * values themselves were saved by the person through the credentials endpoint; they never pass here).
     * Resolves { ok: true, answered } or { ok: false, reason: 'not_running' }.
     */
    async answerCredential({ userId, runId, askId, decision }) {
      const entry = active.get(runId);
      if (!entry || entry.userId !== userId || !entry.credentialControl.answer) return { ok: false, reason: 'not_running' };
      return { ok: true, answered: Boolean(entry.credentialControl.answer(askId, decision)?.answered) };
    },

    /**
     * A person's answer ('once', 'always' or 'deny') to the question whether a tool of a connector may run, in a reply of theirs that is running here.
     * Resolves { ok: true, answered } or { ok: false, reason: 'not_running' }.
     */
    /** What a page that is watching says of the space it has just run ({ errors, picture }, server/spaces/tool.js). */
    async answerSpace({ userId, runId, checkId, report }) {
      const entry = active.get(runId);
      if (!entry || entry.userId !== userId || !entry.spaceControl?.answer) return { ok: false, reason: 'not_running' };
      return { ok: true, answered: Boolean(entry.spaceControl.answer(checkId, report)?.answered) };
    },
    async answerConnector({ userId, runId, askId, decision }) {
      const entry = active.get(runId);
      if (!entry || entry.userId !== userId || !entry.connectorControl?.answer) return { ok: false, reason: 'not_running' };
      return { ok: true, answered: Boolean(entry.connectorControl.answer(askId, decision)?.answered) };
    },

    /** A person's answer to a question the browser agent asks (a confirmation, how to log in, a code): { ok: true, answered } or { ok: false, reason: 'not_running' }. */
    /** The person pressed the cross of the browser card: the browser of the reply ends, the reply does not. */
    async endBrowser({ userId, runId }) {
      const entry = active.get(runId);
      // (The browser agent's work is nothing but the browser: with it the work is over, and nothing is told about it.)
      if (entry?.work && entry.userId === userId) return { ok: true, ended: await browserWork.end(runId) };
      if (!entry || entry.userId !== userId || !entry.browserControl?.end) return { ok: false, reason: 'not_running' };
      return { ok: true, ended: Boolean(await entry.browserControl.end()) };
    },
    async answerBrowser({ userId, runId, askId, answer }) {
      const entry = active.get(runId);
      if (!entry || entry.userId !== userId || !entry.browserControl?.answer) return { ok: false, reason: 'not_running' };
      return { ok: true, answered: Boolean(entry.browserControl.answer(askId, answer)?.answered) };
    },

    /**
     * A person's answer to a question a text model's picture tool asks ('once', 'always' or 'deny' to whether it may draw), in a reply of theirs that is running here.
     * Resolves { ok: true, answered } or { ok: false, reason: 'not_running' }.
     */
    async answerImage({ userId, runId, askId, answer }) {
      const entry = active.get(runId);
      if (!entry || entry.userId !== userId || !entry.imageControl?.answer) return { ok: false, reason: 'not_running' };
      return { ok: true, answered: Boolean(entry.imageControl.answer(askId, answer)?.answered) };
    },

    /** The page asks that the conversation of a reply be named if it is still called `placeholder` in a little while (server/conversation-naming.js). */
    async name({ userId, runId, prompt, placeholder }) {
      const entry = active.get(runId);
      if (!entry || entry.userId !== userId || !entry.naming) return { ok: false, reason: 'not_running' };
      return entry.naming.request({ prompt, placeholder }) ? { ok: true } : { ok: false, reason: 'not_taken' };
    },

    /** Whether this person's reply is being made by this process (so it can be watched live). */
    isLive: ({ userId, runId }) => active.get(runId)?.userId === userId,

    /** The spaces the replies of a person are making now, for a page that does not follow those replies (it was loaded anew): [{ runId, conversationId, startedAt, stage, id, name, icon, written }]. */
    spacesBeingMade: (userId) => [...active].filter(([, entry]) => entry.userId === userId && entry.live.space && !entry.controller.signal.aborted)
      .map(([runId, entry]) => ({ runId, conversationId: entry.conversationId, startedAt: entry.startedAt, ...entry.live.space })),

    /**
     * Watches a reply live: `send(event)` is given the reply as it is now, then every small piece as it comes, then { done }; `close()`
     * when it is over. Returns a function that stops watching, or null (not live here, or too many watchers on the account).
     */
    watch({ userId, runId, send, close }) {
      const entry = active.get(runId);
      if (!entry || entry.userId !== userId) return null;
      if ((watchers.get(userId) || 0) >= MAX_WATCHERS_PER_USER) return null;
      const watcher = { send, close };
      entry.live.subscribers.add(watcher);
      watchers.set(userId, (watchers.get(userId) || 0) + 1);
      send(snapshot(entry.live));
      let stopped = false;
      return () => {
        if (stopped) return;
        stopped = true;
        entry.live.subscribers.delete(watcher);
        watchers.set(userId, Math.max(0, (watchers.get(userId) || 1) - 1));
      };
    },

    /** Takes up the runs that lost their process; also deletes keys past their time. Run at start and every half minute. */
    async sweep() {
      if (draining) return 0;
      try {
        await store.purgeExpiredKeys();
      } catch (error) {
        log('purge_failed', { message: String(error?.message || '').slice(0, 160) });
      }
      let taken = [];
      try {
        // The database was away longer than a run may go without a sign of life: the runs of this process say that they are here before anyone looks for the ones that lost theirs.
        await store.touch([...active.keys()]);
        taken = await store.claimStale({ staleSeconds: STALE_SECONDS, maxAttempts: limits.maxResumes, limit: 5 });
      } catch (error) {
        log('claim_failed', { message: String(error?.message || '').slice(0, 160) });
        return 0;
      }
      for (const claimed of Array.isArray(taken) ? taken : []) {
        // Being made here (its sign of life came too late), or over here and only its record is missing: it is not made a second time.
        if (active.has(claimed.id)) continue;
        if (unclosed.has(claimed.id)) {
          await close(claimed.id, unclosed.get(claimed.id));
          continue;
        }
        let spec = null;
        try {
          const rows = await db.select('server_runs', { filters: { id: `eq.${claimed.id}` }, select: 'spec', limit: 1 });
          spec = rows?.[0]?.spec;
          if (!spec) throw new Error('no request was kept for this run');
          const secrets = vault.open(claimed.key_envelope, claimed.key_version, { userId: claimed.user_id, messageId: spec.sealedFor || spec.assistantMessageId || claimed.message_id });
          const checkpoint = claimed.checkpoint && typeof claimed.checkpoint === 'object' ? claimed.checkpoint : null;
          log('run_resumed', { runId: claimed.id, attempts: claimed.attempts, fromCheckpoint: Boolean(checkpoint) });
          // (Its clock goes on from when it began: after a cut, when the message it writes now did.)
          void run({ runId: claimed.id, userId: claimed.user_id, spec, secrets, resume: checkpoint, since: Number(spec.since) || Date.parse(claimed.created_at) || 0 });
        } catch (error) {
          log('resume_failed', { runId: claimed.id, message: String(error?.message || '').slice(0, 160) });
          try {
            await store.finish(claimed.id, { status: 'failed', errorCode: ERROR_CODES.serverRestarted });
            if (spec?.schedule) void schedules?.runEnded({ userId: claimed.user_id, taskId: spec.schedule.id, due: spec.schedule.due, status: 'failed', code: ERROR_CODES.serverRestarted });
          } catch {
            // The next sweep tries again.
          }
        }
      }
      return Array.isArray(taken) ? taken.length : 0;
    },

    /** Starts the periodic sweep (and one now). */
    startSweeping() {
      void this.sweep();
      sweeper = setRepeating(() => { void this.sweep(); }, SWEEP_MS);
      sweeper?.unref?.();
    },

    /**
     * The process is ending (an update, a restart): no new replies; the running ones are put down where they are, with their
     * last checkpoint, and handed over at once for the next process to take up.
     */
    async shutdown() {
      draining = true;
      if (sweeper) clearRepeating(sweeper);
      const ids = [...active.keys()];
      const opening = [...active.values()].map((entry) => entry.opened);
      // (What the person added and nothing has taken yet is only in memory: it goes into the record of its run.)
      const waiting = [...active].filter(([, entry]) => entry.steer?.has()).map(([id, entry]) => [id, entry.steer.waiting()]);
      for (const [, entry] of active) entry.controller.abort(RESTART);
      if (ids.length) {
        try {
          // (A record still being opened would be made "alive" again after it was handed over.)
          await Promise.race([Promise.all(opening), closeWait(2000)]);
          await Promise.all(waiting.map(([id, messages]) => store.keepWaiting(id, messages).catch((error) => log('keep_waiting_failed', { runId: id, message: String(error?.message || '').slice(0, 160) }))));
          await store.release(ids);
        } catch (error) {
          log('release_failed', { message: String(error?.message || '').slice(0, 160) });
        }
      }
      return ids.length;
    }
  };
}
