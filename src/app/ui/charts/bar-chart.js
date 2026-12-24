import {
  createAxisTitles,
  createBarPath,
  createChartSvg,
  createGrid,
  createInteractionOverlay,
  createZeroLine,
  formatChartNumber,
  fittingFormat,
  getNumberRange,
  getPlotBox,
  niceTicks,
  scaleLinear,
  appendSvgElement
} from './chart-utils.js';
import { createXAxisLabels } from './chart-x-labels.js';
import { seriesColor, withSeriesLegend } from './chart-legend.js';
import { seriesOf } from '../../../shared/charts/chart-series.js';

const HEADROOM = 0.12;
const numberWidth = (text) => Math.max(8, text.length * 8);

export function renderBarChart(document, chart, options = {}) {
  const svg = createChartSvg(document, {
    className: 'ac-chart-svg-bar',
    labelledBy: options.labelledBy
  });
  const plotBox = getPlotBox();
  const sets = seriesOf(chart);
  const valueRange = getNumberRange(sets.flatMap((set) => set.values), { includeZero: true });
  const rangeSpan = valueRange.max - valueRange.min || 1;
  // Room for the numbers: above the bars that go up, below the ones that go down.
  const yRange = {
    min: valueRange.min < 0 ? valueRange.min - rangeSpan * HEADROOM : valueRange.min,
    max: valueRange.max > 0 || valueRange.min === 0 ? valueRange.max + rangeSpan * HEADROOM : valueRange.max
  };
  const yScale = (value) => scaleLinear(value, [yRange.min, yRange.max], [plotBox.bottom, plotBox.y]);
  const slotWidth = plotBox.width / chart.data.length;
  // Several sets stand side by side in the place of one label.
  const placeWidth = Math.min(112 * sets.length, slotWidth * (sets.length > 1 ? 0.76 : 0.62)) / sets.length;
  const barWidth = sets.length > 1 ? Math.max(1.5, placeWidth - Math.min(3, placeWidth * 0.12)) : placeWidth;
  const groupWidth = placeWidth * sets.length;
  const baseY = yScale(0);
  // Side by side the numbers are there when all of them fit over their bars; otherwise they are in the tooltip.
  const maxTextWidth = Math.max(12, Math.min(slotWidth - 8, 72));
  const shownFormat = chart.series ? formatChartNumber : fittingFormat(sets[0].values.filter((value) => value !== null), maxTextWidth);
  const showNumbers = !chart.series || sets.every((set) => set.values.every((value) => value === null || numberWidth(formatChartNumber(value)) <= placeWidth));

  createGrid(svg, { yTicks: niceTicks(yRange.min, yRange.max, 4), yScale, plotBox });
  createXAxisLabels(svg, chart.data.map((row) => row.label), { plotBox, maxLabels: 8, title: Boolean(chart.xLabel) });
  createAxisTitles(svg, chart, { plotBox });
  createInteractionOverlay(svg, { plotBox, className: 'ac-chart-bar-hit-area' });

  const layer = appendSvgElement(svg, 'g', { class: 'ac-chart-series ac-chart-bar-series' });
  chart.data.forEach((row, rowIndex) => sets.forEach((set, setIndex) => {
    const value = set.values[rowIndex];
    if (value === null) return;
    const down = value < 0;
    const x = plotBox.x + slotWidth * rowIndex + (slotWidth - groupWidth) / 2 + placeWidth * setIndex + (placeWidth - barWidth) / 2;
    const end = yScale(value);
    const height = Math.max(2, Math.abs(baseY - end));
    const y = down ? baseY : baseY - height;
    const radius = Math.min(12, barWidth / 2, height);
    const valueText = formatChartNumber(value);
    const bar = appendSvgElement(layer, 'path', {
      class: `ac-chart-bar${chart.series ? ' ac-chart-grouped-bar' : ''}${row.forecast === true ? ' is-forecast' : ''}`,
      d: createBarPath({ x, y, width: barWidth, height, radius, down }),
      tabindex: 0,
      'data-chart-interactive': 'true',
      'aria-label': `${row.label}${chart.series ? `, ${set.label}` : ''}: ${valueText}${chart.unit ? ` ${chart.unit}` : ''}`,
      'data-chart-index': rowIndex * sets.length + setIndex,
      ...(chart.series ? { 'data-chart-category-index': rowIndex, 'data-chart-series-index': setIndex } : {}),
      'data-chart-label': row.label,
      'data-chart-value': value,
      'data-chart-bar-x': x,
      'data-chart-bar-y': y,
      'data-chart-bar-width': barWidth,
      'data-chart-bar-height': height,
      'data-chart-bar-radius': radius,
      'data-chart-shape': down ? 'bottom-rounded' : 'top-rounded'
    });
    // The shared .ac-chart-bar rule sets fill, which beats the fill attribute; inline style beats the rule.
    if (chart.series) bar.style.fill = seriesColor(chart, setIndex);

    if (!showNumbers) return;
    const shownText = shownFormat(value);
    const estimatedTextWidth = numberWidth(shownText);
    const labelHalfWidth = Math.min(estimatedTextWidth, maxTextWidth) / 2;
    const label = appendSvgElement(layer, 'text', {
      class: 'ac-chart-value-label ac-chart-bar-value',
      x: Math.min(Math.max(x + barWidth / 2, plotBox.x + labelHalfWidth), plotBox.right - labelHalfWidth),
      y: down ? Math.min(plotBox.bottom - 4, y + height + 18) : Math.min(plotBox.bottom - 8, Math.max(plotBox.y + 14, y - 10)),
      'text-anchor': 'middle',
      'data-chart-label-placement': 'outside',
      'data-chart-safe-min-x': plotBox.x,
      'data-chart-safe-max-x': plotBox.right,
      'data-chart-bar-top': y
    }, shownText);
    if (estimatedTextWidth > maxTextWidth) {
      label.setAttribute('textLength', String(maxTextWidth));
      label.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
  }));
  if (valueRange.min < 0) createZeroLine(svg, { y: baseY, plotBox });

  return withSeriesLegend(document, chart, svg, { itemClass: 'ac-chart-grouped-legend-item' });
}
