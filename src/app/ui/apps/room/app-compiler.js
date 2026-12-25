// What a model writes in a `ui` block (statements and elements side by side, like the body of a React component) as a program for the closed room: every element that
// stands by itself is handed out (`$out`), every other one becomes a call (`$h`). Small slips that have only one meaning are put right here instead of being an error.

import { Parser } from 'acorn';
import jsx from 'acorn-jsx';
import { ROOM_NAMES, unknownNames, writtenTexts } from './room-names.js';

const JsxParser = Parser.extend(jsx());
const OPTIONS = { ecmaVersion: 2023, sourceType: 'script', allowReturnOutsideFunction: true };

/** The blocks there are. A name that is none of them is drawn as what is in it. */
export const BLOCK_NAMES = Object.freeze([
  'Stack', 'Row', 'Columns', 'Card', 'Box', 'Grid', 'Cell', 'Divider', 'Fold',
  'Title', 'Heading', 'Text', 'Big', 'Badge', 'Icon', 'Item', 'List', 'Table', 'Timeline', 'Points',
  'Button', 'Tile', 'Choice', 'Select', 'Slider', 'Stepper', 'Field', 'Check', 'Calendar', 'Order',
  'Chart', 'Bar', 'Ring', 'Share', 'Steps',
  'Draw', 'Group', 'Circle', 'Ellipse', 'Rect', 'Line', 'Path', 'Poly', 'Polyline', 'Label',
  'Photo', 'Media', 'Gallery', 'Compare', 'Inline'
]);

// Other names models have for the same things, HTML ones too.
const OTHER_NAMES = Object.freeze({
  Progress: 'Bar', ProgressBar: 'Bar', Rectangle: 'Rect', Polygon: 'Poly', Image: 'Photo', Img: 'Photo', Input: 'Field', TextField: 'Field', Textarea: 'Field', Tabs: 'Choice',
  Segmented: 'Choice', Tag: 'Badge', Chip: 'Badge', Section: 'Stack', Column: 'Stack', Scene: 'Card', Flex: 'Box', Container: 'Box', Panel: 'Box', View: 'Box', Paragraph: 'Text',
  Checkbox: 'Check', Toggle: 'Check', Switch: 'Check', Dropdown: 'Select', Accordion: 'Fold', Separator: 'Divider', Svg: 'Draw',
  svg: 'Draw', g: 'Group', rect: 'Rect', circle: 'Circle', path: 'Path', line: 'Line', polygon: 'Poly', polyline: 'Polyline', ellipse: 'Ellipse', text: 'Label', button: 'Button', div: 'Stack', section: 'Stack', p: 'Text', h1: 'Title',
  h2: 'Heading', h3: 'Heading', hr: 'Divider', img: 'Photo', input: 'Field', textarea: 'Field', select: 'Select', ul: 'List', ol: 'List', li: 'Text'
});

const isElement = (node) => node.type === 'JSXElement' || node.type === 'JSXFragment';
const isFunction = (node) => /Function/.test(node.type);
const childrenOf = (node) => Object.entries(node)
  .filter(([key]) => key !== 'type')
  .flatMap(([, value]) => (Array.isArray(value) ? value : [value]))
  .filter((value) => value && typeof value.type === 'string')
  .sort((one, other) => one.start - other.start);
const holdsElement = (node) => isElement(node) || childrenOf(node).some(holdsElement);

/** A whole module as models write one (`import …`, `export default function App()`) without the words that mean nothing in here. */
const withoutModuleWords = (text) => text
  .replace(/^[ \t]*import\s[^\n]*(?:\n|$)/gm, '\n')
  .replace(/^[ \t]*export\s+default\s+(?=(?:async\s+)?function|class)/gm, '')
  .replace(/^[ \t]*export\s+default\s+\w+\s*;?[ \t]*$/gm, '')
  .replace(/^[ \t]*export\s+(?=const|let|function|class)/gm, '');

// An element at the start of a line, after a statement without its semicolon, would be read as "smaller than". Not after something that is still waiting for a value.
// (With a mark: between the children of an element it is no semicolon but a word, and is taken out again.)
const PUT = ';/**/';
const withSemicolons = (text) => text.replace(/^(?=<[A-Za-z>])/gm, (_none, at) => {
  const before = text.slice(0, at).trimEnd();
  return !before || /(?:[=(,?:&|>{[+]|\breturn)$/.test(before) ? '' : PUT;
});
function withoutPutWords(source, tree) {
  const words = [];
  const walk = (node) => { if (node.type === 'JSXText') { if (node.value.includes(PUT)) words.push(node); } else childrenOf(node).forEach(walk); };
  walk(tree);
  return words.reverse().reduce((text, { start, end }) => text.slice(0, start) + text.slice(start, end).replaceAll(PUT, '') + text.slice(end), source);
}

// Two elements one after the other are two statements here; JavaScript wants a semicolon between them. The parser says where.
function parse(text) {
  let source = withSemicolons(withoutModuleWords(text));
  for (let turn = 0; ; turn += 1) {
    try {
      const tree = JsxParser.parse(source, OPTIONS);
      const clean = withoutPutWords(source, tree);
      return clean === source ? { source, tree } : { source: clean, tree: JsxParser.parse(clean, OPTIONS) };
    } catch (error) {
      if (turn > 80 || !/Adjacent JSX/.test(error.message)) throw error;
      source = `${source.slice(0, error.pos)};${source.slice(error.pos)}`;
    }
  }
}

/** The text between two tags as JSX reads it: line breaks and the spaces around them do not count. */
const wordsOf = (value) => value.split('\n')
  .map((line, index, all) => {
    const start = index ? line.trimStart() : line;
    return index < all.length - 1 ? start.trimEnd() : start;
  })
  .filter(Boolean)
  .join(' ');

function namesIn(tree) {
  const names = [];
  const see = (node) => { if (node.type === 'Identifier') names.push(node.name); childrenOf(node).forEach(see); };
  see(tree);
  return names;
}

// `label="{total} 次"`: the braces were meant. Only when each holds something made of the program's own names.
function filledText(value, made) {
  if (!/\{[^{}]+\}/.test(value)) return JSON.stringify(value);
  const parts = [];
  for (const piece of value.split(/(\{[^{}]+\})/)) {
    const code = /^\{([^{}]+)\}$/.exec(piece)?.[1];
    if (code === undefined) { parts.push(JSON.stringify(piece)); continue; }
    try {
      const tree = JsxParser.parseExpressionAt(code, 0, OPTIONS);
      if (tree.end < code.trimEnd().length || !namesIn(tree).some((name) => made.has(name))) return JSON.stringify(value);
    } catch { return JSON.stringify(value); }
    parts.push(`(${code})`);
  }
  return `''+${parts.join('+')}`;
}

/** The names declared anywhere in the program (enough to know which braces and which tags are the program's own). */
function declaredNames(tree) {
  const made = new Set();
  const add = (pattern) => {
    if (!pattern) return;
    if (pattern.type === 'Identifier') made.add(pattern.name);
    (pattern.elements || []).forEach(add);
    (pattern.properties || []).forEach((one) => add(one.value || one.argument));
    if (pattern.left) add(pattern.left);
  };
  const walk = (node) => {
    if (node.type === 'VariableDeclarator') add(node.id);
    if (isFunction(node)) { add(node.id); node.params.forEach(add); }
    if (node.type === 'ClassDeclaration') add(node.id);
    childrenOf(node).forEach(walk);
  };
  walk(tree);
  return made;
}

/**
 * The program of a block: `{ program, tree, keepWords, unknown }` — the text that runs in the room, its syntax tree, whether it writes about NaN or Infinity itself, and the
 * names it uses that nobody made. Throws the parser's error when it cannot be read.
 */
export function compileApp(text) {
  const { source, tree } = parse(String(text || ''));
  const made = declaredNames(tree);

  const tagName = (node) => (node.type === 'JSXMemberExpression' ? node.property.name : node.type === 'JSXNamespacedName' ? node.name.name : node.name);
  const attribute = (item) => {
    if (item.type === 'JSXSpreadAttribute') return `...${write(item.argument)}`;
    const name = JSON.stringify(tagName(item.name));
    if (item.value === null) return `${name}:true`;
    if (item.value.type === 'JSXExpressionContainer') return `${name}:${write(item.value.expression)}`;
    if (isElement(item.value)) return `${name}:${element(item.value)}`;
    return `${name}:${filledText(item.value.value, made)}`;
  };
  // `between`: the element has words in it, so a lone space (`{name} {count}`) is one of them.
  const child = (node, between) => {
    if (node.type === 'JSXText') { const words = wordsOf(node.value); return words.trim() || (between && words) ? JSON.stringify(words) : null; }
    if (node.type === 'JSXExpressionContainer') return node.expression.type === 'JSXEmptyExpression' ? null : write(node.expression);
    if (node.type === 'JSXSpreadChild') return write(node.expression);
    return element(node);
  };
  function element(node) {
    const opening = node.openingElement;
    const given = opening ? tagName(opening.name) : 'Fragment'; // room-prelude.js: only what is in it, no block of its own
    // Written twice on a shape, the second width means the line around it.
    const widths = (opening?.attributes || []).filter((item) => item.name?.name === 'width');
    if (widths.length > 1) widths[1].name.name = 'strokeWidth';
    const props = (opening?.attributes || []).map(attribute);
    const between = node.children.some((one) => one.type === 'JSXExpressionContainer' || (one.type === 'JSXText' && one.value.trim()));
    const inner = node.children.map((one) => child(one, between)).filter(Boolean);
    const type = made.has(given) ? given : JSON.stringify(OTHER_NAMES[given] || given);
    return `$h(${[type, `{${props.join(',')}}`, ...inner].join(',')})`;
  }
  // The text of a node with every element in it written as a call. Outside of the program's own functions an element that stands by itself is one to show.
  function write(node, outer = false) {
    if (isElement(node)) return element(node);
    if (outer && node.type === 'ExpressionStatement' && holdsElement(node.expression)) return `$out(${write(node.expression)});`;
    if (outer && node.type === 'ReturnStatement' && node.argument) return `{$out(${write(node.argument)});return;}`;
    const inFunction = isFunction(node);
    let out = '';
    let at = node.start;
    for (const part of childrenOf(node)) {
      if (part.start < at) continue; // `{ name }` is a key and a value in one place
      out += source.slice(at, part.start) + write(part, outer && !inFunction);
      at = part.end;
    }
    return out + source.slice(at, node.end);
  }

  let program = write(tree, true);
  // A model that wrote a component around it all and nothing that shows it: the last one it made is the app.
  if (!program.includes('$out(')) {
    const components = tree.body.flatMap((node) => (node.type === 'FunctionDeclaration' ? [node.id.name]
      : node.type === 'VariableDeclaration' ? node.declarations.filter((one) => one.init && isFunction(one.init)).map((one) => one.id.name) : []))
      .filter((name) => /^[A-Z]/.test(name || ''));
    const app = components.includes('App') ? 'App' : components.at(-1);
    if (app) program += `\n$out($h(${app},{}));`;
  }
  const compiled = Parser.parse(program, OPTIONS);
  return { program, tree: compiled, draws: program.includes('$out('), keepWords: /\bNaN\b|\bInfinity\b/.test(writtenTexts(compiled)), unknown: unknownNames(compiled) };
}

/** The program as the function the room is made with. The inner braces let a model name anything as it likes, `h` or `setTimeout` too. */
export const roomFunction = (program) => `function ($h, $out, $own) { const { ${ROOM_NAMES.join(', ')} } = $own; {\n${program}\n} }`;
