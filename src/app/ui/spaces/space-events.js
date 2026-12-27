// What the pieces of the page tell each other about spaces (docs/superpowers/specs/2026-12-27-spaces-design.md), kept small because every reply loads it. The spaces themselves are loaded when there is one
// (runtime/spaces/start-spaces.js).

export const SPACE_EVENT = 'noureon:space';
export const SPACES_PATH = '/spaces';
/** A shared space that waits until the app is up with a signed-in account (share-page/space-share-page.js): { at, code } or { at, spaceId }. */
export const PENDING_SPACE_KEY = 'noureon:pending-space';

/** The code of the address of a shared space (noureon.com/spaces/<code>), or ''. */
export const sharedSpaceCodeOf = (pathname) => /^\/spaces\/([A-Za-z0-9_-]{16,40})\/?$/.exec(String(pathname || ''))?.[1] || '';
export const sharedSpaceUrl = (code, origin) => `${origin}${SPACES_PATH}/${code}`;

// What is being made right now, by the run of the reply that makes it: { runId, conversationId, spaceId, name, icon, stage, written (characters so far), since, checkedAt, edit, live }. `live`: this page follows
// that reply; the others are those the server told of (a page that was loaded anew follows only the reply of the chat it shows).
const making = new Map();
export const spacesBeingMade = () => [...making.values()];
/** Takes an event into that; `changed`: what a row of the menu shows is another now (not at every word of how much is written). */
function noteMaking(detail) {
  const { runId } = detail;
  if (!runId) return;
  let one = making.get(runId);
  if (detail.event === 'over') { if (one) { making.delete(runId); detail.was = one; detail.changed = true; } return; }
  if (detail.event !== 'stage') return;
  if (!one) { one = { runId, conversationId: detail.conversationId || '', spaceId: '', name: '', icon: '', stage: 'thinking', written: 0, since: detail.startedAt || Date.now(), checkedAt: 0, edit: false, live: false }; making.set(runId, one); detail.changed = true; }
  const before = `${one.stage} ${one.spaceId} ${one.name} ${one.icon}`;
  if (!detail.polled) one.live = true;
  one.stage = detail.stage;
  if (detail.stage === 'writing') { one.spaceId = detail.id || ''; one.edit = Boolean(detail.id); } else if (detail.id) one.spaceId = detail.id;
  if (detail.stage === 'checking') one.checkedAt ||= Date.now();
  if (detail.written) one.written = detail.written;
  if (detail.name) one.name = detail.name;
  if (detail.icon) one.icon = detail.icon;
  if (`${one.stage} ${one.spaceId} ${one.name} ${one.icon}` !== before) detail.changed = true;
}

/** What the server says is being made (GET /v1/spaces/making), for the replies this page does not follow. One that was told before and is not told any more is over. */
export function takeServerMaking(list, document) {
  const element = document.documentElement;
  for (const one of list) {
    if (making.get(one.runId)?.live) continue;
    announceSpaceEvent(element, { event: 'stage', polled: true, runId: one.runId, conversationId: one.conversationId, startedAt: one.startedAt, stage: one.stage, id: one.id, name: one.name, icon: one.icon, written: one.written });
  }
  for (const kept of spacesBeingMade()) if (!kept.live && !list.some((one) => one.runId === kept.runId)) announceSpaceEvent(element, { event: 'over', runId: kept.runId });
}

/** A reply that is being made says something of a space it makes: { event: 'stage', stage, id, name, icon, written }, { event: 'check', id, space }, or { event: 'over' } when the reply has ended,
 * with the run it is of. `element` is in the message. */
export function announceSpaceEvent(element, detail) {
  noteMaking(detail);
  const document = element?.ownerDocument || globalThis.document;
  const Event = document?.defaultView?.CustomEvent || globalThis.CustomEvent;
  if (typeof document?.dispatchEvent === 'function' && typeof Event === 'function') document.dispatchEvent(new Event(SPACE_EVENT, { detail: { ...detail, element } }));
}

let openSpace = () => null;
/** `find()` resolves to the space that is open beside or over the chat: { id, here } (`here`: it has no chat of its own any more), or null. */
export const setOpenSpace = (find) => { openSpace = typeof find === 'function' ? find : () => null; };
/** What a reply is told, so that it may make and change spaces (`tools.spaces` of the request). `make`: the message asks for one, and the reply begins with it (server/spaces/space-first.js). */
export function spaceRequest({ make = false, inProject = false } = {}) {
  const shown = openSpace();
  return { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(shown?.id ? { open: shown.id, ...(shown.here ? { here: true } : {}) } : {}), ...(make ? { make: true } : {}), ...(inProject ? { inProject: true } : {}) };
}
