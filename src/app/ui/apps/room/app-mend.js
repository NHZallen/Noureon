// A `ui` block that is still being written, made into a program that can run: it is cut behind the last thing that is whole, and what is open there is closed. So a panel is seen
// growing with what the model really wrote, never with a guess (app-host.js asks for it a few times a second, room-service.js runs it).

/** The blocks that show nothing of use before they are whole: a place is kept for them. */
const DRAWINGS = new Set(['Draw', 'Svg', 'svg']);
/** The blocks whose rows are written inside their own head: these grow row by row. */
const ROWS = new Set(['Compare', 'Timeline', 'Table', 'Points']);
// After one of these a `<` begins an element; after a name or a number it means "smaller than".
const WAITING = '(=,?:&|>{[;}!';
const REGEX_AFTER = '(=,?:&|>{[;}!+-*%<~^';
const APP = /(?:^|\s)(?:function\s+App\b|(?:const|let|var)\s+App\b|export\s+default\b)/;

/**
 * `{ text, view, name, drawing }`: the program up to where it can run, whether something of the app itself (not only of its parts) is in it, the name of the element that was begun
 * last ('' before the first), and whether a drawing is still open.
 */
export function mendApp(given) {
  const source = String(given || '');
  // What is open: code in brackets ({ close }), a text in backquotes ({ quote }), the head of an element ({ head }), or what stands between its marks ({ tag }).
  const stack = [{ close: '', asks: 0 }];
  let i = 0;
  let before = ''; // the last sign of the code that counts
  let word = '';
  let statement = 0; // where the statement at the outermost level began
  let view = false;
  let name = '';
  let safe = null;

  const keep = (heads = 0) => {
    if (stack.filter((one) => one.head !== undefined).length !== heads) return;
    const closing = stack.map((one) => (one.head !== undefined ? ' />' : one.tag !== undefined ? `</${one.tag}>` : `${' : null'.repeat(one.asks)}${one.close}`)).reverse().join('');
    safe = { at: i, closing, drawing: stack.some((one) => DRAWINGS.has(one.tag)) };
  };
  /** Moves behind the first `end` from here; to the end of the text when there is none. */
  const pass = (end) => { const at = source.indexOf(end, i); i = at < 0 ? source.length : at + end.length; return at >= 0; };
  const passQuoted = (quote) => {
    for (i += 1; i < source.length; i += 1) {
      if (source[i] === '\\') i += 1;
      else if (source[i] === quote || source[i] === '\n') { i += 1; return; }
    }
  };
  const passRegex = () => {
    let set = false;
    for (i += 1; i < source.length; i += 1) {
      const c = source[i];
      if (c === '\\') i += 1;
      else if (c === '\n') return;
      else if (c === '[') set = true;
      else if (c === ']') set = false;
      else if (c === '/' && !set) { i += 1; return; }
    }
  };
  const firstOfLine = () => /(?:^|\n)[ \t]*$/.test(source.slice(Math.max(0, i - 80), i));

  const beginElement = () => {
    const [mark, tag] = /^<([\w$.]*)/.exec(source.slice(i, i + 80));
    if (!stack.some((one) => one.tag !== undefined || one.head !== undefined)) {
      const alone = stack.length === 1 && (word === 'return' || !before || ';})'.includes(before) || !WAITING.includes(before));
      const handedOut = stack.length === 2 && stack[1].returned && stack[1].close === ')';
      if (alone || handedOut || APP.test(source.slice(statement, i))) view = true;
    }
    i += mark.length;
    if (i < source.length) name = tag;
    stack.push({ head: tag });
  };
  const endElement = () => { before = ')'; word = ''; keep(); };

  while (i < source.length) {
    const one = stack.at(-1);
    const c = source[i];

    if (one.quote) {
      if (c === '\\') i += 2;
      else if (c === '`') { stack.pop(); i += 1; before = ')'; word = ''; }
      else if (c === '$' && source[i + 1] === '{') { stack.push({ close: '}', asks: 0 }); i += 2; before = '{'; }
      else i += 1;
      continue;
    }

    if (one.head !== undefined) {
      if (c === '>') { stack.pop(); stack.push({ tag: one.head }); i += 1; keep(); }
      else if (c === '/' && source[i + 1] === '>') { stack.pop(); i += 2; endElement(); }
      else if (c === '"' || c === "'") { i += 1; pass(c); }
      else if (c === '{') { stack.push({ close: '}', asks: 0 }); i += 1; before = '{'; word = ''; }
      else i += 1;
      continue;
    }

    if (one.tag !== undefined) {
      if (c === '<' && source[i + 1] === '/') { if (!pass('>')) break; stack.pop(); endElement(); }
      else if (c === '<' && /[A-Za-z>]/.test(source[i + 1] || '')) beginElement();
      else if (c === '<' && i + 1 >= source.length) break;
      else if (c === '{') { stack.push({ close: '}', asks: 0, slot: true }); i += 1; before = '{'; word = ''; }
      else {
        const next = source.slice(i + 1).search(/[<{]/);
        i = next < 0 ? source.length : i + 1 + next;
        keep();
      }
      continue;
    }

    // ---- code ----
    if (/\s/.test(c)) { i += 1; continue; }
    if (c === '/' && source[i + 1] === '/') { pass('\n'); continue; }
    if (c === '/' && source[i + 1] === '*') { i += 2; pass('*/'); continue; }
    if (/[\w$]/.test(c)) {
      const [found] = /^[\w$]+/.exec(source.slice(i, i + 200));
      if (stack.length === 1 && /^(?:const|let|var|function|class|export|return)$/.test(found) && firstOfLine()) statement = i;
      i += found.length;
      word = found;
      before = 'a';
      continue;
    }
    if (c === '<' && /[A-Za-z>]/.test(source[i + 1] || '') && (!before || WAITING.includes(before) || word === 'return' || firstOfLine())) { beginElement(); continue; }
    const wasReturn = word === 'return';
    if (c === '"' || c === "'") { passQuoted(c); before = ')'; word = ''; continue; }
    if (c === '`') { stack.push({ quote: true }); i += 1; continue; }
    if (c === '/' && (!before || REGEX_AFTER.includes(before) || wasReturn)) { passRegex(); before = ')'; word = ''; continue; }
    if ('([{'.includes(c)) stack.push({ close: { '(': ')', '[': ']', '{': '}' }[c], asks: 0, returned: c === '(' && wasReturn && stack.length === 1 });
    else if (c === one.close) {
      stack.pop();
      if (one.slot) { i += 1; keep(); continue; }
      if (ROWS.has(stack.at(-3)?.head) && stack.at(-1).close === ']') { i += 1; before = c; word = ''; keep(1); continue; }
    } else if (c === '?' && source[i + 1] === '?') i += 1;
    else if (c === '?' && source[i + 1] !== '.') one.asks += 1;
    else if (c === ':' && one.asks) one.asks -= 1;
    before = c;
    word = '';
    i += 1;
  }

  return safe ? { text: source.slice(0, safe.at) + safe.closing, view, name, drawing: safe.drawing } : { text: '', view: false, name, drawing: false };
}
