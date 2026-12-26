// The addresses of the scheduled tasks: noureon.com/schedules (the page) and /schedules/<code> (a task someone shared).
// Kept apart from the page so that an address can be read without loading it.

export const SCHEDULES_PATH = '/schedules';

/** A shared task somebody wants to add (or their own, to be opened): it waits here until the app is up with a signed-in cloud account (runtime/schedule/start-schedules.js). { at, task, code, name } or, for one they have, { at, task, taskId } */
export const PENDING_TASK_KEY = 'noureon:pending-schedule';

/** The link of a task that is shared. */
export const sharedTaskUrl = (code, origin = globalThis.location?.origin || 'https://noureon.com') => `${String(origin).replace(/\/$/, '')}${SCHEDULES_PATH}/${code}`;

/** The code of the shared task an address opens (its own page, share-page/schedule-share-page.js), or ''. @param {string} [pathname] */
export const sharedTaskCodeOf = (pathname) => scheduleRouteFromPath(pathname)?.shared || '';

/** What an address opens: { list: true }, { shared } or null when it is not one of the tasks'. @param {string} [pathname] */
export function scheduleRouteFromPath(pathname = '') {
  const path = String(pathname).replace(/\/+$/, '');
  if (path === SCHEDULES_PATH) return { list: true };
  const shared = /^\/schedules\/([A-Za-z0-9_-]{16,40})$/.exec(path);
  return shared ? { shared: shared[1] } : null;
}
