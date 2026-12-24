// A chart that is still being written: the shape where the picture will be, and its title as soon as it is known; until then the words that it is being
// made stand in the place of the title.

import { createWaitingLine } from './waiting-line.js';
import { createWaitingShape } from './waiting-shape.js';

/** A text that stands at the first level of an object that may stop anywhere: '' until it begins, then as much of it as there is. */
export function textAt(source, name) {
  let depth = 0;
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i];
    if ('{['.includes(c)) depth += 1;
    else if ('}]'.includes(c)) depth -= 1;
    else if (c === '"') {
      const [, key] = /^"((?:\\.|[^"\\])*)/.exec(source.slice(i));
      i += key.length + 1;
      const value = depth === 1 && key === name ? /^\s*:\s*"((?:\\.|[^"\\])*)/.exec(source.slice(i + 1)) : null;
      if (value) return value[1].replace(/\\u[\da-f]{4}|\\(.)/gi, (sign, letter) => { try { return JSON.parse(`"${sign}"`); } catch { return letter; } });
    }
  }
  return '';
}

// What draws the chart is loaded while its numbers are written: or there would be a moment with nothing between the shape and the first chart of a page.
const prepare = () => { void Promise.all([import('../charts/chart-renderer.js'), import('../../../styles/charts.css')]).catch(() => {}); };

export function createWaitingChart(document, label) {
  prepare();
  const chart = document.createElement('div');
  const [title, note, place] = ['waiting-chart-title', 'waiting-chart-note', 'waiting-chart-place'].map((name) => {
    const part = document.createElement('div');
    part.className = name;
    return part;
  });
  chart.className = 'waiting-chart';
  place.append(createWaitingShape(document));
  chart.append(createWaitingLine(document, label), title, note, place);
  return chart;
}

/** Shows what is known of the chart by now. */
export function tellChart(chart, source) {
  for (const [part, name] of [['.waiting-chart-title', 'title'], ['.waiting-chart-note', 'description']]) {
    const node = chart.querySelector(part);
    const text = textAt(source, name);
    if (node.textContent !== text) node.textContent = text;
  }
  chart.dataset.type = textAt(source, 'type');
  chart.querySelector('.waiting-chart-title').hidden = !textAt(source, 'title');
  if (textAt(source, 'title')) chart.querySelector('.waiting-line')?.remove();
}
