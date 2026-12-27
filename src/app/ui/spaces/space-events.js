// What the pieces of the page tell each other about spaces (docs/superpowers/specs/2026-12-27-spaces-design.md), kept small because every reply loads it. The spaces themselves are loaded when there is one
// (runtime/spaces/start-spaces.js).

export const SPACE_EVENT = 'noureon:space';
export const SPACES_PATH = '/spaces';
/** A shared space that waits until the app is up with a signed-in account (share-page/space-share-page.js): { at, code } or { at, spaceId }. */
export const PENDING_SPACE_KEY = 'noureon:pending-space';

/** The code of the address of a shared space (noureon.com/spaces/<code>), or ''. */
export const sharedSpaceCodeOf = (pathname) => /^\/spaces\/([A-Za-z0-9_-]{16,40})\/?$/.exec(String(pathname || ''))?.[1] || '';
export const sharedSpaceUrl = (code, origin) => `${origin}${SPACES_PATH}/${code}`;

/** A reply that is being made says something of a space it makes: { event: 'draft', id, from, add, name, icon } or { event: 'check', id, draft, space }, with the run it is of. `element` is in the message. */
export function announceSpaceEvent(element, detail) {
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
