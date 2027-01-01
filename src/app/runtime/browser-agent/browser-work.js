// The work of the browser agent beside the talk, as the page follows it (NOU-291, docs/superpowers/specs/2026-12-31-browser-two-models-design.md): the card stands in the message of the reply that gave the work, and what it
// shows comes from the run of the work, not from the reply. The card's buttons speak to that run. When the work is over, the model that talks writes the result as a new message: the cloud sync brings it in.

import { followRun, serverRequest } from '../cli/cli-server-bridge.js';
import { expectArrival } from '../messages/arriving-messages.js';
import { SERVICES, getService } from '../services.js';
import { signedApi } from './browser-status-client.js';
import { browserWorkBegan, browserWorkEnded, browserWorkTelling } from './browser-running.js';

const pathOf = (runId) => `/v1/runs/${encodeURIComponent(runId)}/browser`;
const post = (runId, body) => serverRequest('POST', pathOf(runId), { body: JSON.stringify(body) });

const bringIn = async (messageId) => {
  expectArrival(messageId);
  try {
    const sync = getService(SERVICES.cloudSync);
    await (sync?.retry ? sync.retry() : sync?.flush?.());
  } catch {
    // The message comes with the next sync.
  }
};

/**
 * Follows the work `runId` in `card` (ui/sandbox/browser-card.js) until it is over. `screen` is the connection the card has already ({ sessionId, connection }), or null; `onOver(record)` is told how it ended.
 * Resolves false when there is no such work any more (it was over before, or cannot be asked for).
 */
export async function followBrowserWork({ card, runId, document, conversationId = '', screen = null, onScreen = () => {}, onOver = () => {} }) {
  let session = screen?.sessionId || '';
  let connection = screen?.connection || null;
  let record = null;
  let seen = false;
  let gone = false;
  // The browser is done and the result is being told: from here the work is followed with or without its card (the record reaches the message while the words are written, and the card goes with it).
  let telling = false;
  const stop = new AbortController();
  // The words of the result, drawn below the chat while they are written (the message takes their place when it comes).
  let draftId = '';
  const result = (name, detail) => document.defaultView?.dispatchEvent(new document.defaultView.CustomEvent(name, { detail }));
  const endWork = () => { void post(runId, { end: true }).catch(() => {}); };
  browserWorkBegan(runId, { element: card.element, stop: endWork, conversationId });
  card.workFor({
    onCancel: endWork,
    onAnswer: (askId, answer) => post(runId, { askId, answer }),
    onGone: () => { gone = true; if (!telling) stop.abort(); }
  });
  const show = (sessionId) => {
    if (!sessionId || (sessionId === session && connection)) return;
    const before = connection;
    session = sessionId;
    connection = Promise.resolve(before).catch(() => null).then(async (old) => {
      await old?.stop?.();
      if (gone) return null;
      const { connectBrowserLive } = await import('../../ui/browser-live/live-connect.js');
      return connectBrowserLive({ card, sessionId, api: signedApi, document, readClipboard: () => (globalThis.navigator?.clipboard?.readText ? globalThis.navigator.clipboard.readText() : Promise.resolve('')) });
    }).catch(() => null);
    onScreen({ sessionId, connection });
  };
  // What a page that joins late is told again: only the questions that are still open, and where the browser is.
  const replay = (events) => {
    const own = (events || []).filter((event) => event?.type === 'browser' && event.event !== 'point');
    const answered = new Set(own.filter((event) => event.event === 'answer').map((event) => event.id));
    const place = own.findLast((event) => event.event === 'live' || event.event === 'warm');
    if (!gone) card.startWork();
    own.forEach((event) => { if (event.event !== 'live' && event.event !== 'warm' && !(event.event === 'ask' && answered.has(event.id))) take(event); });
    if (place) show(place.sessionId);
  };
  const take = (event) => {
    if (event.event === 'reporting') {
      telling = true;
      browserWorkTelling(runId, event.conversationId);
    }
    if (event.event === 'live' || event.event === 'warm') { show(event.sessionId); return; }
    if (event.event === 'draft') {
      draftId = event.messageId;
      result('astra:result-draft', { conversationId: event.conversationId, id: event.messageId, text: event.text, plain: true });
      return;
    }
    if (event.event === 'over') {
      record = event.record || null;
      if (event.messageId) void bringIn(event.messageId);
      else if (draftId) result('astra:result-draft-discard', { id: draftId });
      return;
    }
    if (gone) return;
    // The card lets go of its picture when the browser fails: when it goes on, its screen is joined afresh.
    if (event.event === 'failed') {
      const before = connection;
      session = '';
      connection = null;
      void Promise.resolve(before).then((old) => old?.stop?.()).catch(() => {});
    }
    card.handle(event);
  };
  await followRun(runId, {
    signal: stop.signal,
    onEvent: (event) => {
      if (event.r) { seen = true; replay(event.r.events); }
      if (event.ev?.type === 'browser') take(event.ev);
      return event.done ? 'done' : null;
    }
  });
  browserWorkEnded(runId);
  if (gone) {
    if (telling) onOver(record);
    return true;
  }
  onOver(record);
  card.endWork(record);
  return seen;
}
