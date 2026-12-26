// The addresses of the scheduled tasks: noureon.com/schedules (the page), /schedules/chat/<id> (the chat of a task, from the mail that says it ran) and /schedules/<code> (a task someone shared).
// Kept apart from the page so that an address can be read without loading it.

export const SCHEDULES_PATH = '/schedules';

/** The link of a task that is shared. */
export const sharedTaskUrl = (code, origin = globalThis.location?.origin || 'https://noureon.com') => `${String(origin).replace(/\/$/, '')}${SCHEDULES_PATH}/${code}`;

/** What an address opens: { list: true }, { chat }, { shared } or null when it is not one of the tasks'. @param {string} [pathname] */
export function scheduleRouteFromPath(pathname = '') {
  const path = String(pathname).replace(/\/+$/, '');
  if (path === SCHEDULES_PATH) return { list: true };
  const chat = /^\/schedules\/chat\/([0-9a-f]{8}-[0-9a-f-]{27})$/i.exec(path);
  if (chat) return { chat: chat[1].toLowerCase() };
  const shared = /^\/schedules\/([A-Za-z0-9_-]{16,40})$/.exec(path);
  return shared ? { shared: shared[1] } : null;
}
