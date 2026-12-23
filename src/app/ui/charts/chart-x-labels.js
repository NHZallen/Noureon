// The words under a chart. Each stands under what it names: a bar chart has its bars in the middle of equal places, a line chart has its first point at the left edge of the plot, so the caller says
// where (`positions`). A label that is wider than its place goes on in a second or third line, and never into the place of the next one or out of the picture.
import { appendSvgElement, CHART_VIEWBOX, getPlotBox } from './chart-utils.js';

// The largest size the stylesheet gives an axis label (charts.css; smaller on small screens): the widths are worked out with it, before the chart is on the page.
const FONT_SIZE = 14;
const LINE_HEIGHT = 15;
const EDGE = 4; // from the edge of the picture
const GAP = 2.5; // on each side, so that two labels are 5 apart (the widths are worked out a little too large)
// Less than this around its point is too little for the label of a point (the last one of a line stands near the edge): it may then move away from it. The label of a bar never does.
const NARROW = 60;

const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|[\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u;
const OPENING = /[([{\u3008\u300a\u300c\u300e\u3010\u3014\uff08\uff3b\uff5b\u201c\u2018]/;
const CLOSING = /[)\]},.;:!?%\u3001\u3002\u3009\u300b\u300d\u300f\u3011\u3015\uff01\uff05\uff09\uff0c\uff0e\uff1a\uff1b\uff1f\uff3d\uff5d\u201d\u2019]/;

function characterWidth(character) {
  if (WIDE.test(character)) return 1;
  if (/[iIjl1.,:;'|!()[\]{} ]/.test(character)) return 0.34;
  if (/[mwMW@%\u0416\u0428\u0429\u042e\u0448\u0449\u044e\u0436]/.test(character)) return 0.88;
  return /\p{Lu}/u.test(character) ? 0.69 : 0.57;
}

/** About how wide a line is, in the units of the chart. A full-width bracket or comma at an end is half empty, so it counts half there. */
export function estimateTextWidth(text) {
  const characters = [...String(text)];
  let width = characters.reduce((sum, character) => sum + characterWidth(character), 0);
  if (characters.length > 1) {
    if (WIDE.test(characters[0]) && OPENING.test(characters[0])) width -= 0.5;
    if (WIDE.test(characters.at(-1)) && CLOSING.test(characters.at(-1))) width -= 0.5;
  }
  return width * FONT_SIZE;
}

// The pieces a line may end after: a word, a part of one up to a slash or a hyphen between letters, or the Chinese or Japanese between two of those (such a word is only cut when it does not fit in a
// line of its own). An opening bracket stays with what follows it, a comma or a closing bracket with what stands before it.
function piecesOf(text) {
  const pieces = [];
  let before = '';
  for (const character of text) {
    const sameKind = before !== ' ' && WIDE.test(before) === WIDE.test(character) && !OPENING.test(character) && !(WIDE.test(before) && CLOSING.test(before))
      && !(/[-/]/.test(before) && /\p{L}/u.test(character));
    if (before && (sameKind || character === ' ' || OPENING.test(before) || CLOSING.test(character))) pieces[pieces.length - 1] += character;
    else pieces.push(character);
    before = character;
  }
  return pieces;
}

// Cuts a piece that is wider than a line: Chinese and Japanese into parts of about the same length (not a last line of one character), a word where the line ends, with a hyphen.
function cut(piece, width) {
  const characters = [...piece];
  if (characters.length < 2) return [piece];
  if (characters.some((character) => WIDE.test(character))) {
    let count = Math.ceil(characters.length / Math.max(2, Math.ceil(estimateTextWidth(piece) / width)));
    while (count > 1 && estimateTextWidth(characters.slice(0, count).join('')) > width) count -= 1;
    if (CLOSING.test(characters[count] || '') && count > 1) count -= 1;
    return [characters.slice(0, count).join(''), characters.slice(count).join('')];
  }
  let count = characters.length - 1;
  while (count > 1 && estimateTextWidth(`${characters.slice(0, count).join('')}-`) > width) count -= 1;
  const [head, tail] = [characters.slice(0, count).join(''), characters.slice(count).join('')];
  return [/\p{L}$/u.test(head) && /^\p{L}/u.test(tail) ? `${head}-` : head, tail];
}

/** The lines of a label in a place this wide: { lines, whole } (`whole`: nothing was left out and no word was cut; Chinese and Japanese may be cut anywhere). */
export function wrapChartLabel(label, width, maxLines = 3) {
  const lines = [];
  let whole = true;
  let line = '';
  const queue = piecesOf(String(label ?? '').replace(/\s+/g, ' ').trim());
  while (queue.length) {
    const piece = queue.shift();
    if (estimateTextWidth((line + piece).trimEnd()) <= width) { line += piece; continue; }
    if (line) { lines.push(line.trimEnd()); line = ''; queue.unshift(piece); continue; }
    const [head, tail] = cut(piece.trimEnd(), width);
    if (!WIDE.test(head)) whole = false;
    lines.push(head);
    if (tail) queue.unshift(tail);
  }
  if (line) lines.push(line.trimEnd());
  if (lines.length <= maxLines) return { lines, whole };
  const kept = lines.slice(0, maxLines);
  let last = [...kept[maxLines - 1].replace(/-$/, '')];
  while (last.length && estimateTextWidth(`${last.join('')}…`) > width) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.join('').trimEnd()}…`;
  return { lines: kept, whole: false };
}

// The places of the labels that are shown: from half way to the one before to half way to the next, `width` being what a label may take with its point in the middle.
function placesOf(shown, movable) {
  return shown.map((entry, order) => {
    const before = shown[order - 1];
    const after = shown[order + 1];
    const left = Math.max(EDGE, before ? (before.x + entry.x) / 2 + GAP : EDGE);
    const right = Math.min(CHART_VIEWBOX.width - EDGE, after ? (after.x + entry.x) / 2 - GAP : CHART_VIEWBOX.width - EDGE);
    const around = 2 * Math.min(entry.x - left, right - entry.x);
    return { ...entry, left, right, width: Math.max(1, movable && around < NARROW ? right - left : around) };
  });
}

// Not more than there is room for: from the left, each at least `minGap` from the one before; the last one is always there.
function thin(entries, minGap) {
  const shown = [];
  for (const entry of entries) if (!shown.length || entry.x - shown.at(-1).x >= minGap - 0.5) shown.push(entry);
  const last = entries.at(-1);
  if (shown.at(-1) !== last) {
    while (shown.length > 1 && last.x - shown.at(-1).x < minGap - 0.5) shown.pop();
    shown.push(last);
  }
  return shown;
}

/**
 * `positions`: where each label belongs on the x axis (the middle of its bar, its point); without it the labels are the names of equal places, one for each (a bar chart).
 * `maxLabels`: how many at most, when they do not all fit. `everyLabel`: the labels are names, not steps of a scale: all of them are shown when they fit. `title`: the axis has a title below.
 */
export function createXAxisLabels(svg, labels, { plotBox = getPlotBox(), maxLabels = 6, positions = null, everyLabel = !positions, title = false, className = 'ac-chart-x-tick' } = {}) {
  if (!labels.length) return;
  const slot = plotBox.width / labels.length;
  const entries = labels
    .map((label, index) => ({ label, x: positions ? positions[index] : plotBox.x + slot * (index + 0.5) }))
    .filter((entry) => Number.isFinite(entry.x))
    .sort((a, b) => a.x - b.x);
  if (!entries.length) return;
  const maxLines = title ? 2 : 3;
  const wrapAll = (shown) => placesOf(shown, Boolean(positions)).map((place) => ({ ...place, ...wrapChartLabel(place.label, place.width, maxLines) }));

  let laid = everyLabel || entries.length <= maxLabels ? wrapAll(entries) : null;
  if (!laid || (entries.length > maxLabels && !laid.every((place) => place.whole))) laid = wrapAll(thin(entries, plotBox.width / maxLabels));

  const several = laid.some((place) => place.lines.length > 1);
  const y = plotBox.bottom + (several ? 20 : 25);
  laid.forEach(({ label, lines, x, left, right }) => {
    if (!lines.length) return;
    const half = Math.max(...lines.map(estimateTextWidth)) / 2;
    const middle = Math.max(left + half, Math.min(right - half, x));
    const text = appendSvgElement(svg, 'text', {
      class: `ac-chart-axis-label ${className}`,
      x: middle,
      y,
      'text-anchor': 'middle',
      'data-chart-axis-text': label
    }, lines.length === 1 ? lines[0] : undefined);
    if (lines.length > 1) lines.forEach((line, index) => appendSvgElement(text, 'tspan', { x: middle, dy: index ? LINE_HEIGHT : 0 }, line));
  });
}
