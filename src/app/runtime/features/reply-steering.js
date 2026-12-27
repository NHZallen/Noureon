// What the person's message does while a reply is still being made (docs/superpowers/specs/2026-10-26-reply-steering-design.md): with something in the box, "Send" steers, queues or
// sends now (the setting `replyInputMode`); with nothing in the box the button stops the reply. One object for the page, set up once with `configure` where the composer is bound
// (features/composer-input-bindings.js); the places that know when the box changes or when a reply ends tell it.
//   steer     the message, with its files and its quote, is put into the reply being made, and the model sees it after its next tool answer (the reply's sink: the server's /steer). When the
//             reply cannot take it (no loop with tools, a file that could not be kept in the cloud, the server says no), this is send-now; a reply that cannot be steered at all (a council,
//             a picture) queues the message instead, so that nothing is stopped by accident.
//   queue     the message stays in the box and goes when the reply ends (unless the person stops the reply or empties the box).
//   send-now  the reply is stopped (what was written stays) and the message goes at once.
// A message that is written somewhere else than in the box (under a picture that is looked at: messages/ask-about-picture.js) follows the same choice (`offer`).

import { replyUnderWay, stopReplyAndWait } from './reply-stop.js';
import { filesOfParts } from '../messages/files-of-parts.js';

export const REPLY_INPUT_MODES = Object.freeze(['steer', 'queue', 'send-now']);
export const normalizeReplyInputMode = (value) => (REPLY_INPUT_MODES.includes(value) ? value : 'steer');

const state = { deps: null, composer: null, draft: false, queued: false, waiting: [], sink: null, pushing: Promise.resolve(), takenAt: 0, left: [], leftStopped: false, elsewhere: null, sending: false, going: new Set() };

// A second press right after the first (a double tap) finds an empty box: it is not a wish to stop the reply.
const DOUBLE_PRESS_MS = 600;
// How long the page on which a message was written has to send it, before another page that followed the same reply does it (the first may be closed by then).
const ELSEWHERE_MS = 6000;

const sendNow = () => {
  const deps = state.deps;
  if (!deps || state.sending) return;
  state.sending = true;
  void stopReplyAndWait({ getAbortController: deps.getAbortController }).then(() => { state.sending = false; return deps.submitChatForm(); });
};

// The reply takes the message, or the reply is stopped and the message goes at once (the fall-back when nothing can take it). It is out of the box from the press on (its bubble stands under the reply while its
// files are kept in the cloud), and is put back when it was not taken. One after the other: a message with files does not arrive after a shorter one that was written later.
const steerOrSendNow = (message, sink) => {
  const before = state.pushing;
  sink.show?.(message);
  state.pushing = (async () => {
    await before;
    // (The reply may have gone on in a new message meanwhile.)
    const kept = await push(message, state.sink || sink);
    if (kept === true) {
      message.taken?.();
      return;
    }
    // ("Send now" was pressed on it meanwhile: it is on its way already.)
    if (state.going.has(message.id)) return;
    // (Its chat is not the one that is open any more: it stays the draft of that chat.)
    if (message.isOpen?.() === false) return;
    putInBox([message]);
    // The person stopped the reply meanwhile: the message is in the box again, to be sent or not.
    if (kept !== 'stopped') sendNow();
  })();
};
/** Messages put in front of what is in the box, with their files. */
const putInBox = (messages) => {
  const words = messages.map(({ text }) => String(text ?? '').trim()).filter(Boolean).join('\n\n');
  if (words) state.deps?.fillDraft?.(words);
  for (const message of messages) state.composer?.putBack?.(message);
  state.deps?.onChange?.();
};
const push = async (message, sink) => {
  try {
    return await sink.push(message);
  } catch {
    return false;
  }
};

export const replySteering = {
  /**
   * `getConfig()`, `getAbortController()` (the reply being made, or null), `submitChatForm()`, `isSteerable()` (a reply that a message may be put into), `onChange()` (draw the line and
   * the button again) and `fillDraft(text)` (puts words in front of what is in the box).
   */
  configure(deps) {
    state.deps = deps;
    state.draft = false;
    state.queued = false;
    state.waiting = [];
    state.sink = null;
    state.pushing = Promise.resolve();
    state.takenAt = 0;
    state.left = [];
    state.leftStopped = false;
    state.elsewhere = null;
    state.sending = false;
    state.going.clear();
  },
  /**
   * What makes a message out of what the person wrote (features/submit-input-preparation-lifecycle.js): `take()` takes the message out of the box ({ text, parts, taken(), isOpen() }; null when it cannot go to
   * this model: the person was told why), `putBack({ parts })` puts its files and its quote there again, and `compose(options)` makes one that was written somewhere else.
   */
  composeWith(composer) {
    state.composer = composer;
  },
  compose: (options) => state.composer?.compose(options) || null,
  /** The reply being made takes messages: `sink.show(message)` draws it as one that waits, `sink.push({ text, parts })` resolves true when the reply
   * kept it ('stopped' when the person stopped the reply). Told by the lifecycle of the reply; `detach` when it is over. */
  attach(sink) {
    state.sink = sink;
  },
  detach(sink) {
    if (state.sink === sink) state.sink = null;
  },
  /** Told by the box whenever it changes: whether it holds a message (text, a file or a quote). An emptied box also drops a queued message. */
  setDraft(present) {
    const value = Boolean(present);
    if (state.draft === value) return;
    state.draft = value;
    if (!value && state.queued) {
      state.queued = false;
      state.deps?.onChange?.();
    }
  },
  isQueued: () => state.queued || state.waiting.length > 0,
  /**
   * "Send now" under the messages that wait for the reply ([{ id, text, parts }]): the reply is stopped (what was written stays) and they go at once, as one message, with `send({ userMessage,
   * uploadedFiles, quoteReference, keepDraft })`. What is being written in the box stays there.
   */
  async sendWaitingNow(items, send) {
    const deps = state.deps;
    if (!deps || state.sending || !items.length) return;
    state.sending = true;
    // (Said before the reply ends: what the server says it never took is not put back in the box, and not sent a second time.)
    for (const item of items) state.going.add(item.id);
    const conversation = deps.getActiveConversation?.();
    await stopReplyAndWait({ getAbortController: deps.getAbortController });
    state.sending = false;
    if (deps.getActiveConversation?.() !== conversation) return;
    // (The reply may have taken one just before it stopped: it is in the conversation already.)
    const unsent = items.filter((item) => !conversation?.messages?.some((message) => message.id === item.id));
    if (!unsent.length) return;
    const parts = unsent.flatMap((item) => item.parts || [{ text: item.text }]);
    send({
      userMessage: unsent.map((item) => String(item.text ?? '').trim()).filter(Boolean).join('\n\n'),
      uploadedFiles: filesOfParts(parts),
      quoteReference: parts.find((part) => part?.quoteReference)?.quoteReference || null,
      keepDraft: true
    });
  },
  /** "Send now" on the line of a queued message: the reply is stopped and the message goes (the one in the box, else the next of those written elsewhere). */
  sendQueuedNow() {
    if (!replySteering.isQueued() || !replyUnderWay(state.deps?.getAbortController())) return;
    if (!state.queued) {
      void stopReplyAndWait({ getAbortController: state.deps.getAbortController });
      return;
    }
    state.queued = false;
    state.deps.onChange?.();
    sendNow();
  },
  /** Takes the message out of the queue (it stays in the box; one that was written somewhere else is put there). */
  cancelQueue() {
    if (!replySteering.isQueued()) return;
    const waiting = state.waiting.splice(0).map(({ text }) => ({ text }));
    state.queued = false;
    putInBox(waiting);
  },
  /** Whether a reply is being made (the send button does something else then). */
  isReplying() {
    return Boolean(state.deps?.getAbortController());
  },
  /**
   * A message that does not come from the box, with `send()` to send it (which stops a reply that is running first). `message()`: { text, parts }, to be put into the reply; `text`: the same in words alone, to
   * be put back into the box.
   */
  async offer({ text, message, send }) {
    const deps = state.deps;
    if (!deps?.getAbortController()) return send();
    const mode = normalizeReplyInputMode(deps.getConfig()?.replyInputMode);
    if (mode === 'queue' || (mode === 'steer' && !deps.isSteerable())) {
      state.waiting.push({ text, send });
      deps.onChange?.();
      return undefined;
    }
    const made = mode === 'steer' && state.sink ? message?.() : null;
    if (made && await push(made, state.sink) === true) return undefined;
    return send();
  },
  /**
   * The person pressed Send (or Enter) while a reply is being made. True when this was taken (nothing more is to be done); false when there is no reply or nothing in the box, in which
   * case the caller stops the reply.
   */
  press() {
    const deps = state.deps;
    if (!deps || !deps.getAbortController()) return false;
    // The person stopped the reply and it is being written down: what is in the box goes right after, and there is nothing more to stop.
    if (!replyUnderWay(deps.getAbortController())) {
      if (state.draft) sendNow();
      return true;
    }
    if (!state.draft) return Date.now() - state.takenAt < DOUBLE_PRESS_MS;
    if (state.queued) return true;
    const mode = normalizeReplyInputMode(deps.getConfig()?.replyInputMode);
    if (mode === 'queue' || (mode === 'steer' && !deps.isSteerable())) {
      state.queued = true;
      deps.onChange?.();
      return true;
    }
    if (mode === 'steer' && state.sink && state.composer) {
      const message = state.composer.take();
      if (message) {
        state.takenAt = Date.now();
        deps.onChange?.();
        steerOrSendNow(message, state.sink);
      }
      return true;
    }
    sendNow();
    return true;
  },
  /**
   * Told as a reply ends: the messages put into it that it never reached a boundary for ([{ text, parts }]), and whether the person stopped it. They go with the end of the reply (`onReplyEnded`).
   * `elsewhere`: the ones that were written on another page that shows the same reply (another device) of `conversation`. Every page is told of what was left, so each of them sent it, and it was answered twice
   * (2026-12-26): the page it was written on sends it.
   */
  hold(messages, { stopped = false, elsewhere = [], conversation = null } = {}) {
    state.elsewhere = elsewhere.length && !stopped && conversation ? { messages: elsewhere, id: conversation.id, from: Math.max(0, (conversation.messages?.length || 0) - 1) } : null;
    state.left = (Array.isArray(messages) ? messages : []).filter((message) => !state.going.has(message?.id) && (String(message?.text ?? '').trim() || message?.parts?.length));
    state.leftStopped = Boolean(stopped);
  },
  /**
   * Told when a reply is over: a queued message goes now (the person stopping the reply took it out of the queue). The messages the reply did not take go as the next message when the box is
   * empty; with something in the box they are put in front of it, and with a reply the person stopped they are put back in the box, to be sent or not.
   */
  onReplyEnded() {
    const deps = state.deps;
    if (!deps) return;
    const left = state.left;
    const send = left.length > 0 && !state.draft && !state.leftStopped;
    state.left = [];
    state.leftStopped = false;
    const elsewhere = state.elsewhere;
    state.elsewhere = null;
    if (elsewhere) {
      setTimeout(() => {
        const chat = deps.getActiveConversation?.();
        if (state.deps !== deps || chat?.id !== elsewhere.id || deps.getAbortController()) return;
        const since = (chat.messages || []).slice(elsewhere.from).filter((entry) => entry.role === 'user').map((entry) => (entry.parts || []).map((part) => part?.text || '').join('').trim());
        const unsent = elsewhere.messages.filter((message) => !since.some((words) => words.includes(String(message.text ?? '').trim())));
        if (!unsent.length) return;
        const isEmpty = !state.draft;
        putInBox(unsent);
        if (isEmpty) deps.submitChatForm();
      }, deps.elsewhereMs ?? ELSEWHERE_MS)?.unref?.();
    }
    if (left.length) putInBox(left);
    if (send) {
      setTimeout(() => deps.submitChatForm(), 0);
      return;
    }
    if (state.queued) {
      state.queued = false;
      deps.onChange?.();
      if (state.draft) { setTimeout(() => deps.submitChatForm(), 0); return; }
    }
    // One at a time: the next one waits for the reply to this one.
    const next = state.waiting.shift();
    if (!next) return;
    deps.onChange?.();
    setTimeout(() => next.send(), 0);
  }
};
