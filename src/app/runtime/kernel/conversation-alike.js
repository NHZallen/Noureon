// Whether two versions of a chat, or of a message, say the same though they are not written alike: the page leaves an empty field out, the cloud gives it as null or false; a message of the page has no status
// until it is one that failed. Taken for a change, each of them wrote the other's over, at every message (docs/superpowers/specs/2026-12-30-sync-plan.md §10, NOU-284). Pure.

import { sameJson } from './same-json.js';

const alike = (left, right) => sameJson(left || null, right || null);
const everyField = (left, right, leave, same) => [...new Set([...Object.keys(left), ...Object.keys(right)])].every(key => leave.includes(key) || same(left[key], right[key]));

export function messagesAlike(left, right) {
  if (left === right) return true;
  if (!left || !right) return false;
  return (left.status === 'error') === (right.status === 'error') && everyField(left, right, ['status'], alike);
}

// (When the state of a chat was last changed: the time of the chat itself where it is not written.)
const stateAt = conversation => conversation.stateUpdatedAt || conversation.lastUpdatedAt || null;

/** Two chats without a look at their messages. */
export const conversationFieldsAlike = (left, right) => alike(stateAt(left), stateAt(right)) && everyField(left, right, ['messages', 'stateUpdatedAt'], alike);

export function conversationsAlike(left, right) {
  if (left === right) return true;
  if (!left || !right) return false;
  const here = left.messages || [];
  const there = right.messages || [];
  return here.length === there.length && conversationFieldsAlike(left, right) && here.every((message, index) => messagesAlike(message, there[index]));
}
