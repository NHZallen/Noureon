// Which tasks the page of a computer lists and in which order (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §13). No browser globals.

export const STATUSES = Object.freeze(['all', 'active', 'paused', 'done']);
export const SORTS = Object.freeze(['default', 'next', 'updated', 'name']);

/** `sort`: 'default' (the active ones, then the paused, then the finished, each as the server gives them: the newest first), 'next' (the one that runs next first), 'updated' or 'name'. */
export function orderTasks(tasks, { status = 'all', sort = 'default', language = 'en' } = {}) {
  const shown = (tasks || []).filter((task) => status === 'all' || task.status === status);
  const time = (value, none) => Date.parse(value || '') || none;
  const compare = {
    default: (a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status),
    next: (a, b) => time(a.nextRunAt, Infinity) - time(b.nextRunAt, Infinity) || 0,
    updated: (a, b) => time(b.updatedAt, Infinity) - time(a.updatedAt, Infinity) || 0,
    name: (a, b) => a.title.localeCompare(b.title, language, { numeric: true })
  }[sort];
  // (Infinity - Infinity is no number: the two stay as they were.)
  return shown.sort(compare);
}
