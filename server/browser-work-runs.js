// The runs of the browser agent beside the talk (NOU-291, docs/superpowers/specs/2026-12-31-browser-two-models-design.md): what the run manager (runs.js) does for them. A reply gives work to the browser (`deskFor`);
// the work is a run of its own in the same conversation, found by nobody as "the reply that is being made"; when it is over (`finish`) the card in the message of that reply gets its record, and the model that
// talks with the person writes the result as a new message, after whatever is being written in the conversation at that moment.

import { randomUUID } from 'node:crypto';
import { formatSandboxRunBlock, liftSandboxRunBlock } from '../src/shared/run-record/sandbox-run-block.js';
import { createWorkState, plainReport, reportSpecOf, withBrowserRecord, withFallback, workSpecOf } from './browser-work.js';
import { ERROR_CODES } from './protocol.js';

// How long the result waits for a reply that is being written in the conversation, and how long the telling of it may take.
const OTHERS_MS = 10 * 60_000;
const REPORT_MS = 5 * 60_000;
const MAX_FINALS = 200;

/**
 * `active` are the runs of this process (runId -> entry); `begin({ userId, spec })` starts one, `write(args)` makes a reply (executor.js), `keep(runId, messageId, spec)` keeps what it takes to go on after a
 * restart, `close(runId, ending)` records the end, `tell(runId, event)` tells the pages that watch it; `restarting` is the reason a run is put down with when the process ends.
 */
// How often the words of the result, as they are written, are sent to the pages that watch.
const DRAFT_EVERY_MS = 120;

export function createBrowserWorkRuns({ active, browser, db, log, now, scrub, restarting, begin, write, keep, close, tell, show = (_runId, _event) => {}, othersMs = OTHERS_MS, reportMs = REPORT_MS }) {
  // How the works ended that were over before the reply that gave them (its message is written after that).
  const finals = new Map();
  // The messages in which the card of a work stands: null until they are written, then their parts (the server cannot read the messages of a person, it only knows what it wrote itself).
  const cards = new Map();
  const workIn = (userId, conversationId) => {
    for (const [runId, entry] of active) if (entry.work && !entry.work.over && entry.userId === userId && entry.conversationId === conversationId) return { runId, entry };
    return null;
  };
  const within = (promise, ms) => {
    let timer = null;
    return Promise.race([promise, new Promise((resolve) => { timer = setTimeout(resolve, ms); })]).finally(() => clearTimeout(timer));
  };
  /** Resolves when no reply is being written in the conversation (or after a while). */
  async function quiet(userId, conversationId) {
    const until = now() + othersMs;
    for (;;) {
      const others = [...active.values()].filter((entry) => !entry.work && entry.userId === userId && entry.conversationId === conversationId && entry.over);
      if (!others.length || now() >= until) return;
      await within(Promise.all(others.map((entry) => entry.over)), Math.max(1, until - now()));
    }
  }

  async function end(runId) {
    const entry = active.get(runId);
    if (!entry?.work) return false;
    // The work is done and its result is being told: the person's stop ends the telling there (what is written stays).
    if (entry.work.over) {
      entry.work.stopTelling = true;
      entry.work.stopReport?.();
      return true;
    }
    entry.work.ended = true;
    await Promise.resolve(entry.browserControl?.end?.()).catch((error) => log('browser_work_end_failed', { runId, message: String(error?.message || '').slice(0, 160) }));
    if (!entry.controller.signal.aborted) entry.controller.abort('stopped');
    return true;
  }

  /** The record of the work as the message keeps it: what the reply of the worker recorded, or what was seen of it when it broke off. */
  function recordOf({ runId, entry, spec, result, status }) {
    const seen = entry?.work?.record?.() || { steps: [], plan: spec.work.tasks };
    const made = result?.run?.browser || null;
    return {
      ...seen, ...made, run: runId,
      end: made?.end === 'lent' ? 'lent' : status === 'ended' ? 'cancelled' : status === 'failed' ? (made?.end === 'timeup' ? 'timeup' : 'failed') : made?.end || 'done'
    };
  }

  /** The record of the work goes into the message its card stands in. */
  async function putRecord({ userId, spec, record }) {
    const id = spec.work.messageId;
    const parts = withBrowserRecord(cards.get(id) || spec.work.message, record);
    cards.delete(id);
    if (parts) await db.rpc('server_upsert_workspace_message', { p_user_id: userId, p_row: { id, conversation_id: spec.conversationId, role: 'model', parts, status: 'complete' } });
  }

  /** The message in which the model that talks tells the result: { parts }, or null when the process is going down. */
  async function report({ runId, userId, spec, secrets, controller, outcome, result }) {
    const chat = await db.rpc('server_schedule_conversation', { p_user_id: userId, p_conversation_id: spec.conversationId, p_max_messages: 12 });
    if (!chat?.exists) return { gone: true };
    const stop = new AbortController();
    const down = () => { if (controller.signal.reason === restarting) stop.abort(restarting); };
    controller.signal.addEventListener('abort', down);
    const timer = setTimeout(() => stop.abort('time_limit'), reportMs);
    const work = active.get(runId)?.work;
    if (work) work.stopReport = () => stop.abort('stopped');
    const stopped = () => Boolean(work?.stopTelling);
    let made = null;
    // The words so far, sent to the pages as they are written: the message itself comes only when they are whole.
    let written = '';
    let shownAt = 0;
    const draft = (parts) => {
      written = liftSandboxRunBlock(parts?.[0]?.text || '').text;
      if (!written.trim() || now() - shownAt < DRAFT_EVERY_MS) return;
      shownAt = now();
      show(runId, { ev: { type: 'browser', event: 'draft', conversationId: spec.conversationId, messageId: spec.assistantMessageId, text: written } });
    };
    if (stopped()) return {};
    try {
      made = await write({ spec: reportSpecOf({ spec, messages: chat.messages || [], outcome }), secrets: { providerKey: secrets.chatKey }, signal: stop.signal, userId, onUpdate: draft, onProblem: (what, error) => log(what, { runId, message: scrub(error?.message, secrets).slice(0, 200) }) });
    } catch (error) {
      log('browser_report_failed', { runId, message: scrub(error?.message, secrets).slice(0, 200) });
    } finally {
      clearTimeout(timer);
      controller.signal.removeEventListener('abort', down);
    }
    if (controller.signal.reason === restarting) return null;
    const lifted = liftSandboxRunBlock(made?.parts?.[0]?.text || '');
    // (Stopped by the person: what they saw is what stays; nothing is put in its place.)
    const words = lifted.text.trim() || (stopped() ? written.trim() : plainReport(spec.request.language, outcome));
    // The files the browser brought come with the result.
    const files = (result?.parts || []).filter((part) => part?.sandboxFile);
    const ids = new Set(files.map((part) => part.sandboxFile.id));
    const steps = (result?.run?.steps || []).filter((step) => (step.files || []).some((file) => ids.has(file.id)));
    if (stopped() && !words && !files.length) return {};
    const run = lifted.run || steps.length ? { status: 'done', ...lifted.run, steps } : null;
    return { parts: [{ text: `${run ? formatSandboxRunBlock(run) : ''}${words}` }, ...files] };
  }

  /** The work is over (`result` of the worker's reply, or `failure`): resolves the status its watchers are told. */
  async function finish({ runId, userId, spec, secrets, controller, result = null, failure = spec.done?.failure || null, usage = {} }) {
    const entry = active.get(runId);
    // (From here on nothing is added to it: a new wish is a new work.)
    if (entry?.work) entry.work.over = true;
    const down = () => controller.signal.reason === restarting;
    const ended = Boolean(entry?.work?.ended) || (!failure && result?.status === 'stopped' && controller.signal.reason !== 'time_limit');
    const text = liftSandboxRunBlock(result?.parts?.[0]?.text || '').text.trim();
    const late = controller.signal.reason === 'time_limit';
    const outcome = { text, status: failure ? 'failed' : late ? 'time_limit' : 'done', reason: failure ? failure.message : late ? 'the time for one piece of work was over' : '' };
    if (entry?.work) spec = { ...entry.work.spec, ...(spec.done ? { done: spec.done } : {}), work: { ...entry.work.spec.work, told: entry.work.told } };
    const record = spec.done?.record || recordOf({ runId, entry, spec, result, status: ended ? 'ended' : failure || late ? 'failed' : 'done' });
    finals.set(runId, record);
    if (finals.size > MAX_FINALS) finals.delete(finals.keys().next().value);
    let messageId = '';
    try {
      // (Told also after a restart: the page follows the telling with or without the card from here.)
      if (!ended) tell(runId, { ev: { type: 'browser', event: 'reporting', conversationId: spec.conversationId } });
      if (!ended && !spec.done) {
        // After a restart only the telling is made again.
        const { artifacts: _artifacts, ...kept } = result || {};
        await keep(runId, spec.assistantMessageId, { ...spec, done: { ...kept, record, ...(failure ? { failure } : {}) } }).catch((error) => log('browser_work_keep_failed', { runId, message: String(error?.message || '').slice(0, 160) }));
      }
      const giver = active.get(spec.work.runId);
      if (giver?.over) await within(giver.over, othersMs);
      if (down()) return 'error';
      await putRecord({ userId, spec, record }).catch((error) => log('browser_record_failed', { runId, message: String(error?.message || '').slice(0, 160) }));
      if (!ended) {
        await quiet(userId, spec.conversationId);
        if (down()) return 'error';
        const told = await report({ runId, userId, spec, secrets, controller, outcome, result });
        if (!told) return 'error';
        if (told.parts) {
          await db.rpc('server_upsert_workspace_message', { p_user_id: userId, p_row: { id: spec.assistantMessageId, conversation_id: spec.conversationId, role: 'model', parts: told.parts, status: 'complete' } });
          messageId = spec.assistantMessageId;
        }
      }
    } catch (error) {
      log('browser_work_failed', { runId, message: scrub(error?.message, secrets).slice(0, 200) });
    }
    tell(runId, { ev: { type: 'browser', event: 'over', record, ...(messageId ? { messageId } : {}) } });
    await close(runId, { status: ended ? 'stopped' : 'done', usage: { ...usage, work: outcome.status, ...(failure ? { reason: failure.code } : {}) } });
    return 'complete';
  }

  return {
    end,
    finish,
    /** Makes the reply of the worker (`args` of executor.js). */
    work: (runId, execute, args) => withFallback({
      write: execute,
      args,
      // (The page to begin at was opened by the server, not by the model.)
      began: () => (active.get(runId)?.work?.record().steps.length || 0) > (args.spec.work.url ? 1 : 0),
      onFallback: (name, error) => {
        log('browser_model_fallback', { runId, provider: args.spec.model.provider, code: error?.code || '', message: scrub(error?.message, args.secrets).slice(0, 160) });
        const event = { type: 'browser', event: 'fallback', name };
        active.get(runId)?.work?.note(event);
        tell(runId, { ev: event });
      }
    }),
    /** The writer of a message, listened to for its last write. */
    watched(messageId, writer) {
      return { ...writer, finish: async (parts, ...rest) => { this.wrote(messageId, parts); await writer.finish(parts, ...rest); } };
    },
    /** A message was written to its end: when the card of a work stands in it, what it says is kept with the work (its record is put into it when the work is over, also after a restart). */
    wrote(messageId, parts) {
      if (!cards.has(messageId)) return;
      cards.set(messageId, parts);
      const found = [...active].find(([, entry]) => entry.work?.spec.work.messageId === messageId);
      if (!found) return;
      const [runId, { work, opened }] = found;
      work.spec = { ...work.spec, work: { ...work.spec.work, message: parts } };
      void Promise.resolve(opened).then(() => (work.over ? null : db.update('server_runs', { id: `eq.${runId}` }, { spec: work.spec })))
        .catch((error) => log('browser_work_keep_failed', { runId, message: String(error?.message || '').slice(0, 160) }));
    },
    /** What the run manager keeps with a work that is going on. */
    stateOf(spec) {
      const state = createWorkState(spec.work);
      return { spec, ended: false, over: Boolean(spec.done), told: [...(spec.work.told || [])], note: state.note, record: state.record, state: () => state.now };
    },
    /** What the reply `runId` can do with the browser agent of its conversation (browser-work.js, `desk`). `messageId()`: the message the reply is written into now. */
    deskFor({ userId, spec, secrets, runId, messageId }) {
      const mine = () => workIn(userId, spec.conversationId);
      return {
        state() {
          const work = mine();
          if (!work) return null;
          const { entry } = work;
          return { ...entry.work.state(), held: Boolean(browser.sessions.heldByUser?.(userId)), page: entry.browserControl?.glance?.() || null, told: [...entry.work.told], minutes: Math.floor((now() - entry.startedAt) / 60_000) };
        },
        async start(order) {
          try {
            // The browser the person had to themselves goes on with the agent: their message asked for it.
            const open = browser.sessions.current(userId);
            if (open && browser.sessions.lentTo?.(userId) && open.conversationId === spec.conversationId) await browser.sessions.takeBack(open.sessionId, userId);
            const work = workSpecOf({ chat: spec, order, resultMessageId: randomUUID(), messageId: messageId(), runId, now: now() });
            cards.set(work.work.messageId, null);
            return { ok: true, conversationId: spec.conversationId, runId: await begin({ userId, spec: { ...work, secrets: { providerKey: secrets.browserKey || secrets.providerKey, chatKey: secrets.providerKey } } }) };
          } catch (error) {
            log('browser_work_not_started', { code: error?.code || '', message: String(error?.message || '').slice(0, 160) });
            return { ok: false, reason: error?.code === ERROR_CODES.tooManyRuns ? 'too_many' : 'failed' };
          }
        },
        /** `said`: the words of the person (what the model made of them is for the browser agent): what stands in the state of the work, and in the request of the result. */
        tell(text, said = '') {
          const work = mine();
          if (!work?.entry.steer?.push(text, randomUUID())) return false;
          work.entry.work.told.push(String(said || text).replace(/\s+/g, ' ').trim().slice(0, 300));
          return true;
        },
        /** Resolves 'work' (it was ended, its browser closes), 'browser' (no work was going on, but the browser it left open in this conversation is closed), or '' (nothing was open). */
        async stop() {
          const work = mine();
          if (work) return (await end(work.runId)) ? 'work' : '';
          const open = browser.sessions.current(userId);
          if (open?.conversationId !== spec.conversationId) return '';
          browser.sessions.closeSoon(open.sessionId, userId);
          return 'browser';
        },
        /** How the work stands, as the message of this reply keeps it. */
        recordOf(run) {
          const work = active.get(run)?.work;
          return finals.get(run) || { ...(work?.record() || { steps: [] }), run, end: work ? 'running' : 'done' };
        }
      };
    }
  };
}
