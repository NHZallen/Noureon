// The person pressed Stop: the reply ends with the last word they had on the screen, not with what the model still wrote while the press was on its way (the page says how many letters of the
// answer it had shown). A reply with files or pictures is left whole.

import { liftSandboxRunBlock } from '../src/shared/run-record/sandbox-run-block.js';

/** `parts` of the finished message, `written`: the answer as the pages were sent it (the count is only good for that text), `shown`: the letters the page had (none: the reply stays as it is, an empty message would help nobody). */
export function cutToShown(parts, written, shown) {
  if (!Number.isInteger(shown) || shown < 1 || !Array.isArray(parts) || parts.length !== 1 || typeof parts[0]?.text !== 'string') return parts;
  const whole = parts[0].text;
  const answer = liftSandboxRunBlock(whole).text;
  if (shown >= answer.length || !whole.endsWith(answer) || answer.slice(0, shown) !== String(written || '').slice(0, shown)) return parts;
  return [{ ...parts[0], text: whole.slice(0, whole.length - answer.length + shown) }];
}
