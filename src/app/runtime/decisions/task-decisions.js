// The question put to the decision model about a scheduled task that is made or reworded on the page (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md, §9; Allen, 2026-12-26): whether it has to look
// at the web each time it runs, or, for a model whose own search cannot stand beside a tool (Gemini), whether it is about the person's own things, which only the tools reach. The word lists missed most ways of
// saying it ("整理美股收盤重點"). A task made in a chat needs none of this: the model of the chat says it (server/schedules/tool.js).

import { DECISION_MODEL } from './decision-client.js';

export const TASK_QUESTIONS = Object.freeze({
  search: 'To do this task the assistant has to look something up on the web each time: news, weather, prices, markets, exchange rates, scores, new releases, events, opening hours, what is new about a topic, a website, or anything else that changes from one time to the next and is not in the words of the task. It does not for a reminder, a text to write from general knowledge, an exercise, a question to the person, or something that only looks at the person\'s own mail, calendar or files.',
  own: 'The task needs the person\'s own data at a service they use: their mail, calendar, meetings, contacts, documents, notes, tasks, projects or files (for example Gmail, Google Calendar, Drive, Notion, Linear or GitHub). It does not when everything it needs is public, or is written in the task.'
});

const TASK_CHARS = 1500;

/** `question`: 'search' or 'own'. */
export function buildTaskDecisionRequest({ prompt, question = 'search', model = DECISION_MODEL } = {}) {
  const task = String(prompt ?? '').replace(/\s+/g, ' ').trim();
  if (!task || !TASK_QUESTIONS[question]) return null;
  return {
    model,
    state: [`A person sets up a task that an assistant will do for them by itself at set times. The task: ${task.length > TASK_CHARS ? `${task.slice(0, TASK_CHARS)}…` : task}`],
    questions: { [question]: { type: 'noul', instructions: TASK_QUESTIONS[question] } }
  };
}

/** The answer as { search } or { own } (from 0 to 1), or null when there is none in it. */
export function parseTaskDecisionResponse(body) {
  const found = Object.keys(TASK_QUESTIONS).map((question) => [question, body?.answers?.[question]?.noul]).filter(([, value]) => typeof value === 'number' && value >= 0 && value <= 1);
  return found.length ? Object.fromEntries(found) : null;
}
