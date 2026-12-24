// What a line and an area chart share: the places of their points and the two clips (what is before the pointer, what comes after it).
import { appendSvgElement, formatChartNumber, getNumberRange, scaleLinear } from './chart-utils.js';
import { seriesColor } from './chart-legend.js';
import { seriesOf } from '../../../shared/charts/chart-series.js';

/** `sets`: for each set of values its points, with a gap left out: [{ label, color, points: [{ x, y, value, index }] }]. */
export function layoutContinuous(chart, { plotBox, includeZero = false }) {
  const { data: rows } = chart;
  const places = rows.map((row, index) => row.x ?? index);
  const sets = seriesOf(chart);
  const xRange = getNumberRange(places);
  const yRange = getNumberRange(sets.flatMap((set) => set.values), { includeZero });
  const xScale = (value) => (rows.length > 1 ? scaleLinear(value, [xRange.min, xRange.max], [plotBox.x, plotBox.right]) : plotBox.x + plotBox.width / 2);
  const yScale = (value) => scaleLinear(value, [yRange.min, yRange.max], [plotBox.bottom, plotBox.y]);
  return {
    yRange,
    yScale,
    positions: places.map(xScale),
    labels: rows.map((row) => row.label),
    sets: sets.map((set, setIndex) => ({
      label: set.label,
      color: chart.series ? seriesColor(chart, setIndex) : null,
      setIndex,
      points: set.values.map((value, index) => ({ x: xScale(places[index]), y: yScale(value), value, index, label: rows[index].label })).filter((point) => point.value !== null)
    }))
  };
}

export function createPointerClips(svg, name, id, plotBox) {
  const defs = appendSvgElement(svg, 'defs');
  return ['past', 'future'].map((part) => {
    const clip = appendSvgElement(defs, 'clipPath', { id: `ac-chart-${name}-${part}-clip-${id}` });
    appendSvgElement(clip, 'rect', {
      class: `ac-chart-${name}-${part}-clip`,
      x: part === 'past' ? plotBox.x : plotBox.right,
      y: plotBox.y,
      width: part === 'past' ? plotBox.width : 0,
      height: plotBox.height
    });
    return `url(#${clip.id})`;
  });
}

/** One of the paths of a set. The colour of a series is an inline style: the rules of the stylesheet would beat an attribute. */
export function appendSetPath(layer, set, attributes) {
  const path = appendSvgElement(layer, 'path', set.color ? { ...attributes, 'data-chart-series-index': set.setIndex } : attributes);
  if (set.color) path.style[attributes.fill === 'none' ? 'stroke' : 'fill'] = set.color;
  return path;
}

export function appendSetPoints(layer, chart, set, className, extra = () => ({})) {
  set.points.forEach((point) => {
    const { class: more = '', ...attributes } = extra(point);
    const circle = appendSvgElement(layer, 'circle', {
      class: `ac-chart-point ${className}${more}`,
      cx: point.x,
      cy: point.y,
      r: 4.6,
      tabindex: 0,
      'data-chart-interactive': 'true',
      'aria-label': `${point.label}${set.color ? `, ${set.label}` : ''}: ${formatChartNumber(point.value)}${chart.unit ? ` ${chart.unit}` : ''}`,
      'data-chart-index': point.index,
      ...(set.color ? { 'data-chart-series-index': set.setIndex } : {}),
      ...attributes
    });
    if (set.color) circle.style.fill = set.color;
  });
}
