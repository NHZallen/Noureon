import {
  NARROW_PICTURE, appendSvgElement, createAxisTitles, createChartSvg, formatChartNumber, getPlotBox,
  scaleLinear
} from './chart-utils.js';
import { createXAxisLabels } from './chart-x-labels.js';

export function renderHeatmapChart(document, chart, options = {}) {
  const svg = createChartSvg(document, { className: 'ac-chart-svg-heatmap', labelledBy: options.labelledBy });
  const left = NARROW_PICTURE ? 78 : 112;
  const plotBox = { ...getPlotBox(), x: left, width: getPlotBox().right - left };
  const xValues = [...new Set(chart.data.map((row) => row.x))];
  const yValues = [...new Set(chart.data.map((row) => row.y))];
  const values = chart.data.map((row) => row.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const gap = Math.min(6, Math.max(2, 18 / Math.max(xValues.length, yValues.length)));
  const cellWidth = plotBox.width / xValues.length;
  const cellHeight = plotBox.height / yValues.length;
  const series = appendSvgElement(svg, 'g', { class: 'ac-chart-series ac-chart-heatmap-series' });

  chart.data.forEach((row, index) => {
    const xIndex = xValues.indexOf(row.x);
    const yIndex = yValues.indexOf(row.y);
    // Steps of grey, and the accent as it is for the largest values: mixed with a dark page a yellow turns brown.
    const share = min === max ? 0.4 : scaleLinear(row.value, [min, max], [0, 1]);
    const top = share >= 0.9;
    const cell = appendSvgElement(series, 'rect', {
      class: 'ac-chart-heatmap-cell',
      x: plotBox.x + xIndex * cellWidth + gap / 2,
      y: plotBox.y + yIndex * cellHeight + gap / 2,
      width: Math.max(1, cellWidth - gap),
      height: Math.max(1, cellHeight - gap),
      rx: Math.min(6, cellWidth / 8, cellHeight / 8),
      tabindex: 0,
      'data-chart-interactive': 'true',
      'data-chart-index': index,
      'data-chart-x-index': xIndex,
      'data-chart-y-index': yIndex,
      'data-chart-share': Number(share.toFixed(3)),
      'aria-label': `${row.y}, ${row.x}: ${formatChartNumber(row.value)}${chart.unit ? ` ${chart.unit}` : ''}`
    });
    cell.style.fill = top ? 'var(--ac-chart-primary)' : `color-mix(in srgb, var(--acx-step) ${Math.round(share * 100)}%, var(--acx-soft))`;
  });

  createXAxisLabels(svg, xValues, { plotBox, maxLabels: 8, title: Boolean(chart.xLabel), className: 'ac-chart-heatmap-x-label' });
  yValues.forEach((label, index) => appendSvgElement(svg, 'text', {
    class: 'ac-chart-axis-label ac-chart-heatmap-y-label',
    x: plotBox.x - 12,
    y: plotBox.y + (index + 0.5) * cellHeight + 4,
    'text-anchor': 'end'
  }, label));
  createAxisTitles(svg, chart, { plotBox });
  return svg;
}
