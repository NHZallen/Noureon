import {
  appendSvgElement, createAxisTitles, createChartSvg, createGrid,
  createInteractionOverlay, createZeroLine, formatChartNumber, getNumberRange, getPlotBox,
  niceTicks, scaleLinear
} from './chart-utils.js';
import { createXAxisLabels } from './chart-x-labels.js';
import { seriesColor, withSeriesLegend } from './chart-legend.js';

export function renderStackedBarChart(document, chart, options = {}) {
  const svg = createChartSvg(document, { className: 'ac-chart-svg-stacked-bar', labelledBy: options.labelledBy });
  const plotBox = getPlotBox();
  // What is above zero is stacked upwards, what is below downwards.
  const sum = (row, below) => chart.series.reduce((total, series) => total + (row[series.key] < 0 === below ? row[series.key] : 0), 0);
  const range = getNumberRange(chart.data.flatMap((row) => [sum(row, false), sum(row, true)]), { includeZero: true });
  const headroom = (range.max - range.min || 1) * 0.12;
  const yMin = range.min < 0 && chart.data.some((row) => sum(row, true) < 0) ? range.min - headroom : 0;
  const yMax = range.max + headroom;
  const yScale = (value) => scaleLinear(value, [yMin, yMax], [plotBox.bottom, plotBox.y]);
  const slotWidth = plotBox.width / chart.data.length;
  const barWidth = Math.min(108, slotWidth * 0.62);
  createGrid(svg, { yTicks: niceTicks(yMin, yMax, 4), yScale, plotBox });
  createXAxisLabels(svg, chart.data.map((row) => row.label), { plotBox, maxLabels: 8, title: Boolean(chart.xLabel) });
  createAxisTitles(svg, chart, { plotBox });
  createInteractionOverlay(svg, { plotBox, className: 'ac-chart-stacked-bar-hit-area' });
  const layer = appendSvgElement(svg, 'g', { class: 'ac-chart-series ac-chart-stacked-bar-series' });

  chart.data.forEach((row, categoryIndex) => {
    const x = plotBox.x + slotWidth * categoryIndex + (slotWidth - barWidth) / 2;
    const reached = { up: 0, down: 0 };
    chart.series.forEach((series, seriesIndex) => {
      const value = row[series.key];
      const side = value < 0 ? 'down' : 'up';
      const from = yScale(reached[side]);
      reached[side] += value;
      const to = yScale(reached[side]);
      const segment = appendSvgElement(layer, 'rect', {
        class: 'ac-chart-bar ac-chart-stacked-segment', x, y: Math.min(from, to), width: barWidth,
        height: Math.max(1.5, Math.abs(from - to)), rx: seriesIndex === chart.series.length - 1 ? Math.min(8, barWidth / 2) : 0,
        fill: seriesColor(chart, seriesIndex), tabindex: 0,
        'data-chart-interactive': 'true', 'data-chart-index': categoryIndex * chart.series.length + seriesIndex,
        'data-chart-category-index': categoryIndex, 'data-chart-series-index': seriesIndex,
        'aria-label': `${row.label}, ${series.label}: ${formatChartNumber(value)}${chart.unit ? ` ${chart.unit}` : ''}`
      });
      // The shared .ac-chart-bar rule sets fill, which beats the fill attribute; inline style beats the rule.
      segment.style.fill = seriesColor(chart, seriesIndex);
    });
  });
  if (yMin < 0) createZeroLine(svg, { y: yScale(0), plotBox });

  return withSeriesLegend(document, chart, svg, { itemClass: 'ac-chart-stacked-legend-item', totals: true });
}
