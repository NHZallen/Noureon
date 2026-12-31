// The marks of the scheduled tasks in a chat (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md): above the reply of a run when it ran and the name of its task, a link to the task as it is now; at the
// end of a reply that made or changed a task, a card that opens it. What they are drawn from is in the metadata of the message (`scheduledTask`, `scheduleUpdates`: ids and names, never the words of the task).

import { make } from '../projects/project-parts.js';
import { MARKS, taskMark } from './schedule-parts.js';
import { timeHTML } from '../time-mark/time-mark.js';
import { scheduleText } from './schedule-texts.js';

const WORDS = { create: 'cardCreate', update: 'cardUpdate', pause: 'cardPause', resume: 'cardResume', delete: 'cardDelete' };

/** Draws (again) the marks of one message. `openTask(id, { title, emoji })` shows the task. */
export function markMessage({ document, element, message, language, openTask }) {
  const stack = element?.querySelector?.('.message-stack');
  if (!stack) return;
  element.querySelectorAll('.sch-run, .sch-updates').forEach((node) => node.remove());
  const run = message?.metadata?.scheduledTask;
  if (run?.id) {
    const head = make(document, 'div', 'sch-run');
    const link = make(document, 'button', 'sch-run-link');
    link.type = 'button';
    link.append(make(document, 'span', 'sch-run-name', run.title || scheduleText(language, 'title')));
    link.insertAdjacentHTML('beforeend', MARKS.right);
    link.addEventListener('click', () => openTask(run.id, { title: run.title }));
    head.append(link);
    head.insertAdjacentHTML('afterbegin', timeHTML(run.at, language, 'sch-run-time'));
    stack.prepend(head);
  }
  const updates = (Array.isArray(message?.metadata?.scheduleUpdates) ? message.metadata.scheduleUpdates : []).filter((entry) => entry?.id && WORDS[entry.action]);
  const content = [...element.querySelectorAll('.message-content')].at(-1);
  if (!updates.length || !content) return;
  const box = make(document, 'div', 'sch-updates');
  // (Not the words of the answer: they are not copied with it.)
  box.setAttribute('contenteditable', 'false');
  for (const entry of updates) {
    const gone = entry.action === 'delete';
    const card = make(document, gone ? 'div' : 'button', 'sch-update');
    if (!gone) { card.type = 'button'; card.addEventListener('click', () => openTask(entry.id, { title: entry.title, emoji: entry.emoji })); }
    const words = make(document, 'span', 'sch-card-text');
    words.append(make(document, 'span', 'sch-card-title', entry.title || ''), make(document, 'span', 'sch-card-line', scheduleText(language, WORDS[entry.action])));
    card.append(taskMark(document, entry.emoji), words);
    if (!gone) card.append(make(document, 'span', 'sch-update-open', scheduleText(language, 'open')));
    box.append(card);
  }
  content.append(box);
}
