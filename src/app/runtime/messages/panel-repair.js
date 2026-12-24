// A panel whose program does not work goes back to the model that wrote it, once, with what went wrong (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §6). Without
// thinking, with the key of the person. The page tries the answer before anything is written into the message. Loaded when the first panel breaks.

import { findApps, withAppMarks } from '../../../shared/apps/app-blocks.js';
import { getVisualReplyGuidance } from '../../../shared/apps/app-guidance.js';
import { codeMark } from '../../../shared/apps/app-state.js';
import { NOURAS_REQUEST_PURPOSE } from '../nouras/nouras-policy.js';

const REPAIR_MS = 90_000;
const QUESTION_CHARS = 4000;
const genConfig = { temperature: 0.3, topP: null, maxTokens: 16384 };

const block = (code) => `\`\`\`ui\n${code.trim()}\n\`\`\``;

/** Asks for the program again. Resolves with the new one, or '' when there was none in the answer. */
export async function askForRepair({ streamApiCall, modelInfo, question = '', code, why }) {
  let text = '';
  const parts = [{ text: `This block stops with an error: ${why}. Write the whole block again with the mistake put right, nothing else.` }];
  await streamApiCall(parts, (chunk) => { text += chunk; }, AbortSignal.timeout(REPAIR_MS), false, {
    modelInfo,
    conversation: { messages: [], astrasId: null, isWebSearchEnabled: false, genConfig },
    historyForApi: [{ role: 'user', parts: [{ text: question.slice(0, QUESTION_CHARS) || 'Make a panel for this.' }] }, { role: 'model', parts: [{ text: block(code) }] }],
    currentMessageForApi: { role: 'user', parts },
    genConfig,
    disableReasoning: true,
    ignoreConversationWebSearch: true,
    skipMemoryContext: true,
    skipConversationSystemContext: true,
    systemInstructionText: getVisualReplyGuidance({ mode: 'default', pictures: /<(?:Photo|Media|Gallery)\b|\bfind\b/.test(code) }),
    requestPurpose: NOURAS_REQUEST_PURPOSE.BACKGROUND_PANEL
  });
  const next = (findApps(withAppMarks(text)).at(-1)?.code || /```[^\n]*\n([\s\S]*?)\n```/.exec(text)?.[1] || '').trim();
  return next ? `${next}\n` : '';
}

/**
 * The text of an answer with the program of one panel changed; null when it is not in there. A panel the model split over two blocks is known by both together: the new one then
 * stands where the later one was, and the earlier one goes.
 */
export function withNewProgram(text, code, next) {
  const source = withAppMarks(text);
  const apps = findApps(source);
  const mark = codeMark(code);
  const put = (from, to) => `${source.slice(0, from)}${block(next)}\n${source.slice(to)}`;
  const one = apps.find((app) => codeMark(app.code) === mark);
  if (one) return put(one.start, one.end);
  for (let last = 1; last < apps.length; last += 1) {
    for (let first = 0; first < last; first += 1) {
      if (codeMark(apps[first].code + apps[last].code) !== mark) continue;
      const without = source.slice(0, apps[first].start) + source.slice(apps[first].end, apps[last].start);
      return `${without}${block(next)}\n${source.slice(apps[last].end)}`;
    }
  }
  return null;
}
