// A reply the server cuts where the person's messages are taken (docs/superpowers/specs/2026-10-26-reply-steering-design.md §11): the message so far is finished and is a message of the
// conversation, the messages the person added come after it (the server wrote them too), and the reply goes on in a new message. This is the page's part: the person's messages are made
// into messages of the conversation, and the new message is followed like a reply the page comes back to (server-reply/reattach.js). One object for the page, set up once with `configure`.

import { createPendingSteers } from '../../ui/sandbox/steer-bubbles.js';
import { replySteering } from '../features/reply-steering.js';
import { replySteeringText } from '../features/reply-steering-texts.js';

const state = { document: null, addMessageToUI: null, hydrateParts: null, words: null, sendNow: null, now: () => new Date().toISOString() };
const pendingSteers = createPendingSteers({
  document: { createElement: (...args) => state.document.createElement(...args) },
  // One with files is drawn as the chat draws it; it is not a message of the conversation yet, so it has no place among them.
  draw: ({ id, parts }) => {
    const element = state.addMessageToUI?.({ id, role: 'user', parts, createdAt: state.now() }, 0, false, false, {}) || null;
    if (element) delete element.dataset.messageIndex;
    return element;
  },
  words: () => (state.sendNow ? state.words?.() : null),
  onSendNow: (items) => state.sendNow?.(items)
});
// The message as the conversation keeps it: with the files as they were written on this page, else as the server names them (they are brought here from the cloud).
const partsFor = async ({ id, text, parts }) => {
  const own = pendingSteers.partsOf(id);
  if (own) return own;
  if (!parts) return [{ text }];
  try {
    return state.hydrateParts ? await state.hydrateParts(parts) : parts;
  } catch {
    return parts;
  }
};

export const replyCut = {
  /** The reply took these messages and was not cut: their bubbles stay under it for now. */
  settle: (ids) => pendingSteers.settle(ids),
  /** The reply is over: the messages it took without a cut become messages of the conversation, after its own. */
  keepSettled({ conversation }) {
    for (const user of pendingSteers.takeSettled()) {
      if (conversation.messages.some((message) => message.id === user.id)) continue;
      state.addMessageToUI({ id: user.id, role: 'user', parts: user.parts || [{ text: user.text }], createdAt: state.now(), metadata: { steer: true } }, conversation.messages.length, true, true, { conversation });
    }
  },
  /** The message with this id, with its files: [{ id, text, parts, isMine }] of what the reply never took (`left`: what the server says of them; `isMine`: written on this page), before the bubbles go. */
  leftWithFiles: (left) => Promise.all(left.map(async (item) => ({ id: item.id, text: item.text, parts: await partsFor(item), isMine: pendingSteers.has(item.id) }))),
  /**
   * `document`; `addMessageToUI(message, index, shouldSave, shouldScroll, { conversation })` draws a message (and keeps it in the conversation when `shouldSave`). `words()`: { sendNow } of the button
   * under a message that waits, and `sendNow(items)` what its button does.
   */
  configure({ document, addMessageToUI, now, words = null, sendNow = null }) {
    state.document = document;
    state.addMessageToUI = addMessageToUI;
    state.words = words;
    state.sendNow = sendNow;
    if (now) state.now = now;
    pendingSteers.remove();
  },
  /** The page's own: with the button under a message that waits, and what it does. */
  setUp({ document, addMessageToUI, getUiLanguage }) {
    replyCut.configure({
      document,
      addMessageToUI,
      words: () => ({ sendNow: replySteeringText(getUiLanguage(), 'sendThisNow') }),
      // (The way a message is sent that is not written in the box: it leaves what is being written there.)
      sendNow: (items) => void replySteering.sendWaitingNow(items, (detail) => document.dispatchEvent(new document.defaultView.CustomEvent('noureon:send-message', { detail })))
    });
  },
  /** `hydrateParts(parts)` brings the files a message names from the person's cloud (a message that was written on another page). */
  bringFilesWith(hydrateParts) {
    state.hydrateParts = hydrateParts || null;
  },
  /** The bubbles of the messages the reply that is being made has not taken yet. */
  pending: pendingSteers,
  /**
   * The reply was cut: the person's messages become messages (those the cloud already gave this page are not made twice), and the reply is followed in its new message.
   * `continueReply(conversation, run, abortController)` follows it (server-reply/reattach.js). Resolves what that resolves.
   */
  async continueAfterCut({ conversation, cut, serverRun, abortController, continueReply }) {
    const known = new Map(cut.users.map((user) => [user.id, pendingSteers.partsOf(user.id)]));
    // (Those of another page are brought here first: the bubbles stay meanwhile.)
    const missing = cut.users.filter((user) => user.parts && !known.get(user.id) && !conversation.messages.some((message) => message.id === user.id));
    for (const user of missing) known.set(user.id, await partsFor(user));
    pendingSteers.remove(cut.users.map((user) => user.id));
    // What the reply has not taken yet waits under the message it goes on in, not between the messages that are made now.
    const waiting = pendingSteers.detach();
    for (const user of cut.users) {
      if (conversation.messages.some((message) => message.id === user.id)) continue;
      state.addMessageToUI({ id: user.id, role: 'user', parts: known.get(user.id) || [{ text: user.text }], createdAt: state.now(), metadata: { steer: true } }, conversation.messages.length, true, true, { conversation });
    }
    // (The follower draws the message the reply goes on in before it first waits, and says where it is.)
    const following = continueReply(conversation, serverRun.inMessage(cut.next), abortController, { scroll: false });
    pendingSteers.setPlace(() => conversation.__astraPendingResponse?.loadingMessageDiv || null);
    for (const item of waiting) pendingSteers.add(item);
    return following;
  }
};
