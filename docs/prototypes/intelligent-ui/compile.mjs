// A trial of the compiler: the body of a component as a model writes it (statements and JSX side by side) becomes a program that hands over its elements one by one.
// Works on a text that is still being written: what is not finished is cut off and the open tags are closed.
import { Parser } from 'acorn';
import jsx from 'acorn-jsx';
const JSX = Parser.extend(jsx());
export const COMPONENTS = ['Stack', 'Row', 'Columns', 'Card', 'Scene', 'Divider', 'Title', 'Heading', 'Text', 'Big', 'Stepper', 'Slider', 'Choice', 'Select', 'Field', 'List', 'Check', 'Item', 'Button', 'Tile', 'Steps', 'Bar', 'Chart', 'Share', 'Points', 'Media', 'Photo', 'Gallery', 'Compare', 'Timeline', 'Fold', 'Draw', 'Group', 'Circle', 'Path', 'Line', 'Label', 'Box', 'Grid', 'Cell', 'Icon', 'Badge', 'Ring', 'Table', 'Calendar', 'Order', 'Rect', 'Poly'];
// Other names for the same things.
const ALIAS = { Progress: 'Bar', ProgressBar: 'Bar', Rectangle: 'Rect', Polygon: 'Poly', Image: 'Photo', Img: 'Photo', Input: 'Field', TextField: 'Field', Textarea: 'Field', Tabs: 'Choice', Segmented: 'Choice', Tag: 'Badge', Chip: 'Badge', Section: 'Stack', Column: 'Stack', Flex: 'Box', Container: 'Box', Panel: 'Box', View: 'Box', Paragraph: 'Text', Label2: 'Label', Checkbox: 'Check', Dropdown: 'Select', Accordion: 'Fold', Separator: 'Divider', g: 'Group', rect: 'Rect', circle: 'Circle', path: 'Path', line: 'Line', polygon: 'Poly', button: 'Button' };
const isJsx = (node) => node?.type === 'JSXElement' || node?.type === 'JSXFragment';
const childrenOf = (node) => Object.entries(node).filter(([key]) => key !== 'type').flatMap(([, value]) => (Array.isArray(value) ? value : [value])).filter((value) => value && typeof value.type === 'string');

// Two elements one after the other are two statements here; JavaScript wants a semicolon between them. The parser says where.
function parse(text) {
  let source = text.replace(/^(?=<[A-Z>]|\{)/gm, ';');
  for (let turn = 0; ; turn += 1) {
    try { return { source, tree: JSX.parse(source, { ecmaVersion: 2023, sourceType: 'script', allowReturnOutsideFunction: true }) }; } catch (error) {
      if (turn > 80 || !/Adjacent JSX/.test(error.message)) throw error;
      source = `${source.slice(0, error.pos)};${source.slice(error.pos)}`;
    }
  }
}

export function compile(input) {
  const { source, tree } = parse(input);
  const own = new Set();
  tree.body.forEach((node) => { if (node.type === 'FunctionDeclaration') own.add(node.id.name); if (node.type === 'VariableDeclaration') node.declarations.forEach((item) => { if (item.id.name) own.add(item.id.name); (item.id.elements || []).forEach((one) => one?.name && own.add(one.name)); }); });
  const holds = (node) => isJsx(node) || childrenOf(node).some(holds);
  const outer = (node) => (isJsx(node) ? [node] : childrenOf(node).flatMap(outer)).sort((a, b) => a.start - b.start);
  const text = (node) => { let at = node.start; let out = ''; for (const part of outer(node)) { out += source.slice(at, part.start) + element(part); at = part.end; } return out + source.slice(at, node.end); };
  const words = (value) => value.split('\n').map((line, index, all) => (index ? line.trimStart() : line)).map((line, index, all) => (index < all.length - 1 ? line.trimEnd() : line)).filter(Boolean).join(' ');
  // "{total} 次" between quotation marks: the braces were meant.
  const filled = (value) => { if (!/\{[^{}]+\}/.test(value)) return JSON.stringify(value); const bits = value.split(/(\{[^{}]+\})/); let known = true; const code = bits.map((bit) => { const inner = /^\{([^{}]+)\}$/.exec(bit)?.[1]; if (!inner) return JSON.stringify(bit); try { const tree = JSX.parseExpressionAt(inner, 0, { ecmaVersion: 2023 }); if (tree.end < inner.trimEnd().length) throw new Error('more'); const names = []; const see = (node) => { if (node.type === 'Identifier') names.push(node.name); childrenOf(node).forEach(see); }; see(tree); if (!names.length || !names.some((name) => own.has(name))) known = false; return `(${inner})`; } catch { known = false; return ''; } }); return known ? `''+${code.join('+')}` : JSON.stringify(value); };
  const element = (node) => {
    const opening = node.openingElement;
    const name = opening ? ALIAS[opening.name.name] || opening.name.name : 'Stack';
    // Written twice on a shape, the second width means the line around it.
    const wide = (opening?.attributes || []).filter((item) => item.name?.name === 'width'); if (wide.length > 1) wide[1].name.name = 'strokeWidth';
    const props = (opening?.attributes || []).map((item) => (item.type === 'JSXSpreadAttribute' ? `...${text(item.argument)}` : `${JSON.stringify(item.name.name)}:${item.value === null ? 'true' : item.value.type === 'JSXExpressionContainer' ? text(item.value.expression) : filled(item.value.value)}`));
    const inner = node.children.map((child) => {
      if (child.type === 'JSXText') { const value = words(child.value); return value.trim() ? JSON.stringify(value) : null; }
      if (child.type === 'JSXExpressionContainer') return child.expression.type === 'JSXEmptyExpression' ? null : text(child.expression);
      return element(child);
    }).filter(Boolean);
    return `$h(${own.has(opening?.name.name) ? opening.name.name : JSON.stringify(name)},{${props.join(',')}}${inner.length ? `,${inner.join(',')}` : ''})`;
  };
  return tree.body.map((node) => {
    if (node.type === 'ExpressionStatement' && holds(node.expression)) return `$out(${text(node.expression)});`;
    if (node.type === 'BlockStatement' && node.body.length === 1 && node.body[0].type === 'ExpressionStatement' && holds(node.body[0])) return `$out(${text(node.body[0].expression)});`;
    return text(node);
  }).join('\n');
}

// The tags still open and whether we stand inside a string, a tag or braces. Enough of a scanner to know where a cut is safe.
function openTags(source) {
  const stack = [];
  for (const match of source.matchAll(/<(\/?)([A-Z][A-Za-z]*)((?:"[^"]*"|'[^']*'|=>|\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|[^>"'{}])*?)(\/?)>/g)) {
    if (match[1]) stack.pop(); else if (!match[4]) stack.push(match[2]);
  }
  return stack;
}
export function compilePartial(source, tries = 40) {
  // Never up to the last letter written: half a name is a name too.
  let cut = Math.max(source.lastIndexOf('>'), source.lastIndexOf(';'), source.lastIndexOf('\n')) + 1;
  for (let turn = 0; turn < tries && cut > 0; turn += 1) {
    const head = source.slice(0, cut);
    const closed = head + openTags(head).reverse().map((name) => `</${name}>`).join('');
    try { return { code: compile(closed), at: cut }; } catch { /* not a whole piece yet */ }
    cut = Math.max(head.slice(0, -1).lastIndexOf('>'), head.slice(0, -1).lastIndexOf(';'), head.slice(0, -1).lastIndexOf('\n')) + 1;
  }
  return null;
}

// Our two names cannot be the model's own (it likes to call a height `h`), and the inner braces let it name anything else as it wants.
export const wrap = (code) => `function ($h, $out, useState, useMemo, useRef, useTick, sound, say, $own) { const { setTimeout, setInterval, requestAnimationFrame, clearTimeout, clearInterval, cancelAnimationFrame, performance, localStorage, sessionStorage, navigator, alert, ask, copy, useCallback, useEffect, useLayoutEffect, React, console, window, document, fetch } = $own; {\n${code}\n}}`;
