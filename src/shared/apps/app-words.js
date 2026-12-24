// The picture of an app as plain words, with the numbers the person has set: to copy, and later to search and for the model to read back
// (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §7).

const list = (value) => (Array.isArray(value) ? value : []);
const there = (value) => value !== undefined && value !== null && value !== '' && typeof value !== 'object' && typeof value !== 'boolean';
const pair = (name, value) => [name, value].filter(there).join(': ');
const inside = (node) => (typeof node === 'string' ? node : list(node?.c).map(inside).join(''));
const nameOf = (item) => (item && typeof item === 'object' ? item.label ?? item.name ?? item.title ?? item.value : item);

/** What one block says by itself; undefined: whatever is in it says it. */
function wordsOf({ t, p = {}, c }) {
  switch (t) {
    case 'Button': case 'Icon': case 'Steps': case 'Draw': case 'Divider': return [];
    case 'Big': case 'Item': case 'Ring': return [pair(p.label, [p.value, p.note].filter(there).join(' '))];
    case 'Slider': case 'Stepper': case 'Choice': case 'Select': case 'Field': return [pair(p.label ?? p.placeholder, p.shown ?? p.value)];
    case 'Check': return [`${p.checked ?? (p.value === true) ? '✓ ' : ''}${pair(p.label, p.value)}`];
    case 'Bar': return [pair(p.label, p.note ?? p.value)];
    case 'Text': case 'Title': case 'Heading': case 'Tile': case 'Badge': case 'Cell': return [inside({ c }) || p.label];
    case 'Media': return [pair(p.title ?? p.label, [inside({ c }), p.note].filter(there).join(' '))];
    case 'Points': return list(p.items).map((item) => (Array.isArray(item) ? pair(item[0], item[1]) : String(nameOf(item) ?? '')));
    case 'Timeline': return list(p.items).map((item) => [item?.time, item?.title, item?.note].filter(there).join(' '));
    case 'Order': return list(p.items).map((item, i) => `${i + 1}. ${nameOf(item) ?? ''}`);
    case 'Table': return [p.head, ...list(p.rows), p.total].filter(Array.isArray).map((row) => row.map((cell) => (cell && typeof cell === 'object' ? inside(cell) : cell)).filter(there).join(' | '));
    case 'Compare': return [list(p.items).map(nameOf).join(' | '), ...list(p.rows).filter(Array.isArray).map(([name, ...values]) => pair(name, values.join(' | ')))];
    case 'Calendar': return [String(p.value ?? '')];
    default: return undefined;
  }
}

/** The words of a picture (the tree app-engine.js gives), one line for each thing it says. */
export function appWords(tree) {
  const lines = [];
  const add = (line) => { const text = String(line ?? '').replace(/\s+/g, ' ').trim(); if (text) lines.push(text); };
  const walk = (node) => {
    if (typeof node === 'string') { add(node); return; }
    const own = wordsOf(node);
    if (own) { own.forEach(add); return; }
    if (there(node.p?.label)) add(pair(node.p.label, node.p.value));
    list(node.c).forEach(walk);
  };
  list(tree).forEach(walk);
  return lines.join('\n');
}
