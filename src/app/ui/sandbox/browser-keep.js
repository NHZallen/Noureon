// The browser stays with the person when the reply is over (NOU-290; docs/superpowers/specs/2026-11-16-browser-agent-design.md, §18.4): they asked for it to use it themselves, or they held it when the model
// was done. The card of the reply is not folded into its tag then: it goes, with its live screen, from the list of the steps into the saved message (`keepCard`, then `showKept`), and stays there however often
// the message is drawn again. A page that was loaded again finds the browser by the mark in the record of the message and joins its screen afresh. It is over when the person gives the browser back or closes it,
// when a later reply takes it back (`letGoOfKept`), or when the host closed it (asked once a minute).

import { getBrowserStatus, signedApi } from '../../runtime/browser-agent/browser-status-client.js';

const PARKED_MS = 15_000;
const LOOK_MS = 2_000;
const POLL_MS = 60_000;
const WARN_MIN = 15;
// A browser lives two hours at most: a mark older than that is of one that is long gone, and nothing is asked for it.
const OLDEST_MS = 3 * 3_600_000;
const CLOCKS_MS = 5 * 60_000;

// The one browser of the person: `parked` waits for its message to be drawn, `kept` is in a message.
let parked = null;
let kept = null;
// Given back or closed on this page: not joined again while the server is still being told.
const over = new Set();

const timeOf = (mark) => parseInt(String(mark).split('-')[0], 36) || 0;
const isFresh = (mark) => Math.abs(Date.now() - timeOf(mark)) < OLDEST_MS;
let asked = null;
// (A conversation may hold several such messages: they are drawn at once and ask once.)
const statusNow = () => {
  asked ||= getBrowserStatus().catch(() => null).finally(() => { asked = null; });
  return asked;
};
const playOn = (card) => card.element.querySelectorAll('video').forEach((video) => { try { video.play?.()?.catch?.(() => {}); } catch { /* the watchdog of the screen looks again */ } });
const letGo = (entry) => {
  clearInterval(entry.look);
  clearInterval(entry.poll);
  clearTimeout(entry.timer);
  entry.place?.remove();
  if (kept === entry) kept = null;
  if (parked === entry) parked = null;
};
const drop = (entry) => { letGo(entry); entry.card.dispose(); entry.card.remove(); };

/** The reply is over (its list of steps goes) and the person holds the browser: the card waits, playing, for the saved message to be drawn. */
export function keepCard({ card, connection, startedAt = Date.now() }) {
  if (parked) drop(parked);
  const document = card.element.ownerDocument;
  const place = document.createElement('div');
  place.hidden = true;
  place.append(card.element);
  document.body.append(place);
  playOn(card);
  card.complete();
  const entry = { card, connection, startedAt, place };
  entry.timer = setTimeout(() => drop(entry), PARKED_MS);
  parked = entry;
}

function keep(entry, mark, host) {
  if (kept && kept !== entry) drop(kept);
  clearTimeout(entry.timer);
  parked = null;
  kept = entry;
  entry.mark = mark;
  host.replaceChildren(entry.card.element);
  entry.place?.remove();
  playOn(entry.card);
  entry.card.onOwnCancel(() => {
    const { sessionId } = entry;
    letGo(entry);
    void Promise.resolve(entry.connection).then(async (connection) => {
      const id = sessionId || connection?.sessionId;
      await connection?.stop?.();
      if (id) await signedApi('POST', `/v1/browser/${encodeURIComponent(id)}/close`);
    }).catch(() => {});
  });
  entry.card.watch(({ phase }) => {
    if (phase === 'run' || phase === 'queued') return;
    if (phase !== 'disposed') over.add(mark);
    letGo(entry);
  });
  // The message was taken off the page (another conversation was opened): the screen is let go; the browser stays the person's, and the message joins it again when it is drawn.
  let away = 0;
  entry.look = setInterval(() => {
    away = entry.card.element.isConnected ? 0 : away + 1;
    if (away > 1) drop(entry);
  }, LOOK_MS);
  const poll = async () => {
    const status = await getBrowserStatus().catch(() => null);
    if (!status || kept !== entry) return;
    if (!status.open || status.lent !== mark) { finish(entry, status.closedReason); return; }
    entry.sessionId = status.sessionId || entry.sessionId;
    const minutes = Math.ceil(status.taskMsLeft / 60_000);
    if (minutes <= WARN_MIN) entry.card.handle({ event: 'timeleft', minutes: Math.max(1, minutes) });
  };
  entry.poll = setInterval(() => { void poll(); }, POLL_MS);
  void poll();
}

function finish(entry, closedReason = '') {
  letGo(entry);
  if (closedReason === 'task_max') entry.card.handle({ event: 'timeup' });
  else entry.card.liveState({ control: 'model' });
}

/** The model works the browser now: what the page still showed as the person's own is over. */
export function letGoOfKept() {
  if (parked) drop(parked);
  if (kept) finish(kept);
}

/** The card of a message whose browser stayed with the person, when it is on this page already: it is put into `host`. False when there is none. */
export function showKept(host, mark) {
  if (over.has(mark)) return false;
  if (kept?.mark === mark) {
    host.replaceChildren(kept.card.element);
    playOn(kept.card);
    return true;
  }
  if (!parked || timeOf(mark) < parked.startedAt - CLOCKS_MS) return false;
  keep(parked, mark, host);
  return true;
}

/** Is the browser of this mark still the person's (a page that was loaded again)? Then `makeCard()` makes the card anew in `host` and it is joined to the live screen. */
export async function joinKept(host, mark, makeCard) {
  if (!isFresh(mark) || over.has(mark)) return false;
  const status = await statusNow();
  if (!status?.open || status.lent !== mark || !status.sessionId || !host.isConnected) return false;
  if (showKept(host, mark)) return true;
  const card = makeCard();
  card.handle({ event: 'lend' });
  card.complete();
  const connection = import('../browser-live/live-connect.js').then(({ connectBrowserLive }) => connectBrowserLive({
    card, sessionId: status.sessionId, api: signedApi, document: host.ownerDocument,
    readClipboard: () => (globalThis.navigator?.clipboard?.readText ? globalThis.navigator.clipboard.readText() : Promise.resolve(''))
  })).catch(() => null);
  keep({ card, connection, sessionId: status.sessionId }, mark, host);
  return true;
}
