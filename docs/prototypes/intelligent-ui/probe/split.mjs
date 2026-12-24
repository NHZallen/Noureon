// The interface in what a model wrote: its block, or, where the marks around it were forgotten, the lines that can only be one.
import { COMPONENTS, compile } from '../compile.mjs';
const TAG = new RegExp(`^\\s*</?(${COMPONENTS.join('|')})\\b`);
export function split(text) {
  const fence = /```(?:ui|jsx|tsx)[^\n]*\n([\s\S]*?)(?:\n```|$)/.exec(text); if (fence && (/^```ui/.test(fence[0]) || TAG.test(fence[1].split('\n').find((line) => TAG.test(line)) || ''))) return { before: text.slice(0, fence.index).trim(), code: fence[1], after: text.slice(fence.index + fence[0].length).trim(), how: /\n```$/.test(fence[0]) ? 'block' : 'open' };
  const lines = text.split('\n'); let inside = false; const free = lines.map((line) => { if (/^\s*```/.test(line)) { inside = !inside; return false; } return !inside; }); const is = (line, i) => free[i] && TAG.test(line); const from = lines.findIndex(is); if (from < 0) return { before: text.trim(), code: '', after: '', how: 'text' };
  const to = lines.findLastIndex(is); let start = from; while (start > 0 && (/^\s*(const|let|function|return|if|for|\}|\]|\)|\{)/.test(lines[start - 1]) || (/^\s{2,}\S/.test(lines[start - 1]) && free[start - 1]))) start -= 1; const code = lines.slice(start, to + 1).join('\n'); try { compile(code); } catch { return { before: text.trim(), code: '', after: '', how: 'leak' }; }
  return { before: lines.slice(0, start).join('\n').trim(), code, after: lines.slice(to + 1).join('\n').trim(), how: 'bare' };
}
