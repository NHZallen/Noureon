// What a model wrote, in pieces: words, and the apps between them. Apps without their marks are found too.
import { compile } from '../compile.mjs'; import { split } from './split.mjs'; import { strange, makes } from './names.mjs';
export function pieces(text) {
  const out = []; let at = 0; const say = (words) => { if (words.trim()) out.push({ text: words.trim() }); };
  for (const found of text.matchAll(/^```(ui|jsx|tsx)[^\n]*\n([\s\S]*?)(?:\n```[ \t]*$|(?![\s\S]))/gm)) { if (found[1] !== 'ui' && !/^\s*<[A-Z]/m.test(found[2])) continue; say(text.slice(at, found.index)); out.push({ code: found[2] }); at = found.index + found[0].length; }
  if (out.some((one) => one.code)) { say(text.slice(at)); return join(out); }
  const { before, code, after, how } = split(text); if (!code) return [{ text: text.trim(), leak: how === 'leak' }]; return [before && { text: before }, { code, bare: true }, after && { text: after }].filter(Boolean);
}

// One app written in several blocks: a later one that needs what an earlier one made belongs to it. The words between them stay between them.
function join(list) {
  const out = []; for (const one of list) { const last = out.findLastIndex((item) => item.code); if (one.code && last >= 0) { let needs = []; let has = new Set(); try { needs = strange(compile(one.code)); has = makes(compile(out[last].code)); } catch { needs = []; } if (needs.length && needs.some((name) => has.has(name))) { const between = out.splice(last + 1).map((item) => item.text.split('\n').filter((line) => line.trim()).map((line) => (/^#+ /.test(line) ? `<Heading>{${JSON.stringify(line.replace(/^#+ /, ''))}}</Heading>` : `<Text>{${JSON.stringify(line.replace(/\*\*/g, ''))}}</Text>`)).join('\n')).join('\n'); out[last] = { ...out[last], code: `${out[last].code}\n${between}\n${one.code}`, joined: true }; continue; } } out.push(one); }
  // A first try that draws nothing was left lying about.
  const draws = (one) => { try { return compile(one.code).includes('$out('); } catch { return true; } }; const some = out.filter((one) => one.code && draws(one)).length; return some ? out.filter((one) => !one.code || draws(one)) : out;
}
