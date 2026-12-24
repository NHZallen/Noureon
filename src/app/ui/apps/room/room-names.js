// The names a program in the room can use besides plain JavaScript. The room gives them (room-prelude.js), the compiler makes them known to the program, and the
// check before showing tells every other name that the program did not make itself: a stop waiting to happen.

export const ROOM_NAMES = Object.freeze([
  'useState', 'useReducer', 'useRef', 'useMemo', 'useCallback', 'useEffect', 'useLayoutEffect', 'useTick', 'sound', 'say', 'copy', 'ask', 'alert',
  'setTimeout', 'setInterval', 'requestAnimationFrame', 'clearTimeout', 'clearInterval', 'cancelAnimationFrame', 'performance', 'localStorage', 'sessionStorage',
  'navigator', 'console', 'zoneHours', 'React'
]);

const LANGUAGE_NAMES = [
  'Array', 'ArrayBuffer', 'BigInt', 'Boolean', 'Date', 'Error', 'Float32Array', 'Float64Array', 'Infinity', 'Int32Array', 'Intl', 'JSON', 'Map', 'Math', 'NaN', 'Number',
  'Object', 'Promise', 'RangeError', 'RegExp', 'Set', 'String', 'Symbol', 'TypeError', 'Uint8Array', 'Uint8ClampedArray', 'WeakMap', 'WeakSet', 'arguments',
  'decodeURIComponent', 'encodeURIComponent', 'isFinite', 'isNaN', 'parseFloat', 'parseInt', 'undefined'
];

const KNOWN = new Set([...ROOM_NAMES, ...LANGUAGE_NAMES, '$h', '$out', '$own']);

/** The nodes directly inside a node of a syntax tree, with the place each has in it. */
function* inside(node) {
  for (const [key, value] of Object.entries(node)) {
    for (const child of Array.isArray(value) ? value : [value]) if (child && typeof child.type === 'string') yield [child, key];
  }
}

function addNames(pattern, into) {
  if (!pattern) return;
  if (pattern.type === 'Identifier') into.add(pattern.name);
  else if (pattern.type === 'ObjectPattern') pattern.properties.forEach((one) => addNames(one.value || one.argument, into));
  else if (pattern.type === 'ArrayPattern') pattern.elements.forEach((one) => addNames(one, into));
  else if (pattern.type === 'AssignmentPattern') addNames(pattern.left, into);
  else if (pattern.type === 'RestElement') addNames(pattern.argument, into);
}

const isOnlyAWord = (parent, key) => (
  (parent.type === 'MemberExpression' && key === 'property' && !parent.computed)
  || (['Property', 'MethodDefinition', 'PropertyDefinition'].includes(parent.type) && key === 'key' && !parent.computed && !parent.shorthand)
  || key === 'label'
);

/** The names used in a program (its syntax tree) that neither it nor the room has. */
export function unknownNames(tree) {
  const made = new Set();
  const used = new Set();
  const walk = (node, parent, key) => {
    if (node.type === 'VariableDeclarator') addNames(node.id, made);
    if (/Function/.test(node.type)) { addNames(node.id, made); node.params.forEach((one) => addNames(one, made)); }
    if (/^Class/.test(node.type)) addNames(node.id, made);
    if (node.type === 'CatchClause') addNames(node.param, made);
    if (node.type === 'Identifier' && !isOnlyAWord(parent, key)) used.add(node.name);
    for (const [child, place] of inside(node)) walk(child, node, place);
  };
  walk(tree, {}, '');
  return [...used].filter((name) => !made.has(name) && !KNOWN.has(name));
}

/** The names a program makes at its outermost level: what a second block of the same answer may be counting on. */
export function outerNames(tree) {
  const made = new Set();
  for (const node of tree.body) {
    if (node.type === 'VariableDeclaration') node.declarations.forEach((one) => addNames(one.id, made));
    if (/^(?:Function|Class)Declaration$/.test(node.type)) addNames(node.id, made);
  }
  return made;
}

/** Every text written in a program: a word such as "undefined" that is really meant is found here. */
export function writtenTexts(tree) {
  const texts = [];
  const walk = (node) => {
    if (node.type === 'Literal' && typeof node.value === 'string') texts.push(node.value);
    if (node.type === 'TemplateElement') texts.push(node.value.cooked || '');
    for (const [child] of inside(node)) walk(child);
  };
  walk(tree);
  return texts.join('\n');
}
