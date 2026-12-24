// The small apps in an answer, as text: a fenced block with the language `ui` (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §3). What they do is found out in the
// closed room (src/app/ui/apps/); here they are only found, and mended when the model forgot the marks around one.

export const APP_LANGUAGE = 'ui';

const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)/;
// Lines that can only be an app: they begin with one of the blocks no other text begins with.
const APP_LINE = /^\s*<(?:Card|Columns|Stepper|Slider|Tile|Stack|Fold|Heading|Big|Timeline)\b/;
const CODE_LINE = /^\s*(?:const|let|function|return|if|for|\}|\]|\)|\{)/;

/** The apps of an answer: [{ start, end, code, whole }], `whole` false for one that is still being written. */
export function findApps(text = '') {
  const source = String(text || '');
  const found = [];
  let open = null;
  let at = 0;
  for (const line of source.split('\n')) {
    const end = Math.min(source.length, at + line.length + 1);
    const marks = FENCE.exec(line);
    if (open) {
      if (marks && !marks[2] && marks[1][0] === open.marks[0] && marks[1].length >= open.marks.length) {
        if (open.app) found.push({ start: open.start, end, code: source.slice(open.inside, at), whole: true });
        open = null;
      }
    } else if (marks) open = { marks: marks[1], app: marks[2].toLowerCase() === APP_LANGUAGE, start: at, inside: end };
    at = end;
  }
  if (open?.app) found.push({ start: open.start, end: source.length, code: source.slice(open.inside), whole: false });
  return found;
}

/** The text with the marks put around an app that was written without them. Any other text comes back as it is. */
export function withAppMarks(text = '') {
  const source = String(text || '');
  if (!/^\s*<(?:Card|Columns|Stack)\b/m.test(source) || findApps(source).length) return source;
  const lines = source.split('\n');
  let marks = '';
  const free = lines.map((line) => {
    const fence = FENCE.exec(line);
    if (fence && !marks) { marks = fence[1]; return false; }
    if (fence && fence[1][0] === marks[0] && !fence[2]) { marks = ''; return false; }
    return !marks;
  });
  const isApp = (line, i) => free[i] && (APP_LINE.test(line) || /^\s*<\/(?:Card|Columns|Stack)>/.test(line));
  const first = lines.findIndex(isApp);
  if (first < 0) return source;
  let start = first;
  while (start > 0 && free[start - 1] && (CODE_LINE.test(lines[start - 1]) || /^\s{2,}\S/.test(lines[start - 1]))) start -= 1;
  const last = lines.findLastIndex(isApp);
  return [...lines.slice(0, start), `\`\`\`${APP_LANGUAGE}`, ...lines.slice(start, last + 1), '```', ...lines.slice(last + 1)].join('\n');
}

/**
 * The answer without its apps: each is replaced by what `wordsFor(code)` gives (nothing: it is left out).
 * @param {string} [text]
 * @param {(code: string) => string} [wordsFor]
 */
export function withoutApps(text = '', wordsFor = (_code) => '') {
  const source = withAppMarks(text);
  let out = '';
  let at = 0;
  for (const app of findApps(source)) {
    const words = wordsFor(app.code);
    out += source.slice(at, app.start) + (words ? `${words}\n` : '');
    at = app.end;
  }
  return at ? (out + source.slice(at)).replace(/\n{3,}/g, '\n\n').trim() : source;
}
