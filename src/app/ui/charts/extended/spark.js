// A line as small as a word: in the cell of a table and inside a sentence (`spark:1,2,3` in a reply). It carries its own looks: in a sentence there is no chart around it, and the
// stylesheet of the charts may not be there yet. The words of a reply load this module at the start, so it takes nothing from the drawing of charts.
const SVG_NS = 'http://www.w3.org/2000/svg';
const MOST = 60;

export function createSpark(document, values, { width = 66, height = 20, on = true, label = '' } = {}) {
  const make = (tag, attributes) => { const node = document.createElementNS(SVG_NS, tag); Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, String(value))); return node; };
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const x = (index) => (3 + (index / (values.length - 1)) * (width - 8)).toFixed(1);
  const y = (value) => (high === low ? height / 2 : height - 4 - ((value - low) / (high - low)) * (height - 8)).toFixed(1);
  const colour = on ? 'var(--button-primary-bg)' : 'var(--text-secondary)';
  const svg = make('svg', { class: 'acx-spark', viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': label || values.join(', '), style: 'display:inline-block;vertical-align:-0.25em;max-width:none' });
  svg.append(
    make('path', { d: values.map((value, index) => `${index ? 'L' : 'M'}${x(index)} ${y(value)}`).join(''), style: `fill:none;stroke:${colour};stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round` }),
    make('circle', { cx: x(values.length - 1), cy: y(values.at(-1)), r: 2.8, style: `fill:${on ? colour : 'var(--text-primary)'}` })
  );
  return svg;
}

/** The numbers of the inline code `spark:6.2,6.5,7.1`, or null when it is something else. */
export function sparkValues(source) {
  const match = /^\s*spark\s*[:：]\s*([-\d.,，\s]+)$/i.exec(String(source));
  if (!match) return null;
  const values = match[1].split(/[,，\s]+/).filter(Boolean).map(Number);
  return values.length >= 2 && values.length <= MOST && values.every(Number.isFinite) ? values : null;
}
