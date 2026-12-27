// What a step about a space shows when it is opened (the live list, sandbox-ledger.js, and the saved reply, sandbox-run-view.js): what was written (the page, a change, the lines that looked at something) and what
// came of it. Kept with the reply (shared/run-record/sandbox-run-block.js), never in a chat that is shared by a link (server/shares.js).

import { sandboxText } from '../../runtime/sandbox/sandbox-texts.js';
import { createCodeCard } from './run-code-card.js';

/** @param {any} document @param {{ code?: string, lang?: string, out?: string }} detail @returns {any[]} */
export function spaceStepBody(document, { code = '', lang = 'html', out = '' }, language) {
  const body = [];
  const make = (tag, className, text) => { const node = document.createElement(tag); node.className = className; node.textContent = text; return node; };
  if (code) body.push(createCodeCard(document, code, language, { lang: lang || 'html' }));
  if (out) body.push(make('div', 'sandbox-run-label', sandboxText(language, 'sandboxOutput')), make('pre', 'ledger-output sandbox-run-output', out));
  return body;
}
