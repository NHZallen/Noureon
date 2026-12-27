// The messages a person adds while a reply is being made (docs/superpowers/specs/2026-10-26-reply-steering-design.md): kept in order until the reply reaches its next boundary (the answers
// of its tools going back to the model), where they are taken and put into the request after those answers. A message that no boundary took by the end of the reply is `left`.
// A message may come with files (NOU-258): `parts` is the message as the conversation keeps it (its files are named, they are in the person's cloud), `given` what the model is given of it (the files with their
// bytes, a video it cannot watch as a note, a document it cannot read as its words) and `media` the files it may look at more closely with view_project_file.
// Shared by the page and the server: it uses no browser API.

import { noop } from '../utils/noop.js';
export const MAX_STEERS = 20;
/** The longest message: a longer one is not taken (never cut), and goes as a message of its own. */
export const MAX_STEER_CHARS = 200_000;

/**
 * `onTaken({ text, at, id })` is told for each message when it is taken. `setBatchHandler(fn)`: `fn(items, context)` is told once for the messages one boundary took (the server cuts the
 * reply there and starts the next message), with what the loop that took them gave (the steps it has run so far).
 */
export function createSteerQueue({ onTaken = noop, now = Date.now } = {}) {
  const pending = [];
  const taken = [];
  let supported = false;
  let batchHandler = null;
  return {
    setBatchHandler(handler) {
      batchHandler = typeof handler === 'function' ? handler : null;
    },
    /** A loop with boundaries (it takes the messages) is running: until it says so, a message has nowhere to go. */
    support() {
      supported = true;
    },
    supported: () => supported,
    /** True when the message was kept (false for an empty or a too long one, or when this reply has had its share of them). `message`: { parts, given, media } of one that is more than words. */
    push(text, id = '', message = null) {
      const value = String(text ?? '').trim();
      if ((!value && !message?.given?.length) || value.length > MAX_STEER_CHARS || pending.length + taken.length >= MAX_STEERS) return false;
      pending.push({ text: value, at: now(), ...(id ? { id: String(id) } : {}), ...(message?.given?.length ? { parts: message.parts, given: message.given, media: message.media || [] } : {}) });
      return true;
    },
    has: () => pending.length > 0,
    /** The messages nothing has taken yet, whole (with their files), to be kept while the server restarts. */
    waiting: () => pending.map((item) => ({ ...item })),
    /** The messages waiting, in the order they came (the words, or { text, parts } for one with files: what the model is given of it); they are no longer waiting. */
    take(context = {}) {
      const items = pending.splice(0);
      for (const item of items) {
        taken.push(item);
        onTaken(item);
      }
      if (items.length && batchHandler) batchHandler(items.map((item) => ({ ...item })), context);
      return items.map((item) => (item.given ? { text: item.text, parts: item.given } : item.text));
    },
    /** What was taken: [{ text, at, id, parts }]. */
    taken: () => taken.map(asKept),
    /** What no boundary took: [{ text, at, id, parts }]. */
    left: () => pending.map(asKept)
  };
}

const asKept = ({ given: _given, media: _media, ...item }) => ({ ...item });

/** The field of a round of tool answers that carries what the person added (nothing when nothing was added). */
export const steerTurnFields = (steer, context = {}) => {
  const messages = steer?.take?.(context) ?? [];
  return messages.length ? { steer: messages } : {};
};

/** What the model is told in the request after the answers of its tools. */
export const steerNote = (texts) => `The user added ${texts.length > 1 ? 'these messages' : 'this message'} while you were working. Take ${texts.length > 1 ? 'them' : 'it'} into account from now on, and change what you do next if ${texts.length > 1 ? 'they ask' : 'it asks'} for that:\n${texts.map((text) => `- ${text}`).join('\n')}`;

/**
 * The same with files: the messages as parts for the model, `{ role: 'user', parts }` each, the first one with what the model is told about them all. The words go in the list of the note; a message with files
 * comes after it, with its files in their places.
 */
export function steerMessages(messages) {
  const words = messages.filter((message) => typeof message === 'string');
  const whole = messages.filter((message) => typeof message !== 'string');
  if (!whole.length) return [{ role: 'user', parts: [{ text: steerNote(words) }] }];
  const many = messages.length > 1;
  return [
    { role: 'user', parts: [{ text: `The user added ${many ? 'these messages' : 'this message'} while you were working${whole.length ? ', with what is attached' : ''}. Take ${many ? 'them' : 'it'} into account from now on, and change what you do next if ${many ? 'they ask' : 'it asks'} for that:` }] },
    ...messages.map((message) => ({ role: 'user', parts: typeof message === 'string' ? [{ text: `- ${message}` }] : [...(many ? [{ text: '- (a message with attachments)' }] : []), ...message.parts] }))
  ];
}

/** A round of tool answers as it is kept for a restart: the files of the messages are left out (they are in the cloud, and what is kept is written again after every round). */
export const steerWithoutFiles = (turn) => (turn.steer?.some((message) => typeof message !== 'string')
  ? { ...turn, steer: turn.steer.map((message) => (typeof message === 'string' ? message : [message.text, ...message.parts.filter((part) => part?.inlineData).map((part) => `[Attachment: ${part.inlineData.name || part.inlineData.mimeType || 'file'}]`)].filter(Boolean).join('\n'))) }
  : turn);
