import {
  createAxisTitles,
  createChartSvg,
  createGrid,
  createInteractionOverlay,
  createSmoothPathData,
  formatChartNumber,
  getLineValue,
  getNumberRange,
  getPlotBox,
  niceTicks,
  scaleLinear,
  appendSvgElement
} from './chart-utils.js';
import { createXAxisLabels } from './chart-x-labels.js';

let lineChartId = 0;

export function renderLineChart(document, chart, options = {}) {
  const svg = createChartSvg(document, {
    className: 'ac-chart-svg-line',
    labelledBy: options.labelledBy
  });
  const plotBox = getPlotBox();
  const rows = chart.data.map(getLineValue);
  const xRange = getNumberRange(rows.map((row) => row.x));
  const yRange = getNumberRange(rows.map((row) => row.y));
  const xScale = (value) => rows.length > 1
    ? scaleLinear(value, [xRange.min, xRange.max], [plotBox.x, plotBox.right])
    : plotBox.x + plotBox.width / 2;
  const yScale = (value) => scaleLinear(value, [yRange.min, yRange.max], [plotBox.bottom, plotBox.y]);
  const points = rows.map((row, index) => ({
    x: xScale(row.x),
    y: yScale(row.y),
    label: row.label,
    value: row.y,
    index
  }));

  createGrid(svg, { yTicks: niceTicks(yRange.min, yRange.max, 4), yScale, plotBox });
  createXAxisLabels(svg, rows.map((row) => row.label), { plotBox, maxLabels: 6, positions: points.map((point) => point.x), title: Boolean(chart.xLabel) });
  createAxisTitles(svg, chart, { plotBox });
  createInteractionOverlay(svg, { plotBox, className: 'ac-chart-line-hit-area' });

  lineChartId += 1;
  const pastClipId = `ac-chart-line-past-clip-${lineChartId}`;
  const futureClipId = `ac-chart-line-future-clip-${lineChartId}`;
  const defs = appendSvgElement(svg, 'defs');
  const pastClip = appendSvgElement(defs, 'clipPath', { id: pastClipId });
  const futureClip = appendSvgElement(defs, 'clipPath', { id: futureClipId });
  appendSvgElement(pastClip, 'rect', {
    class: 'ac-chart-line-past-clip',
    x: plotBox.x,
    y: plotBox.y,
    width: plotBox.width,
    height: plotBox.height
  });
  appendSvgElement(futureClip, 'rect', {
    class: 'ac-chart-line-future-clip',
    x: plotBox.right,
    y: plotBox.y,
    width: 0,
    height: plotBox.height
  });

  // Rows marked `forecast` are drawn as a dashed line that goes on from the last row that is not a forecast.
  const firstForecast = rows.findIndex((_row, index) => chart.data[index]?.forecast === true);
  const solidPoints = firstForecast < 0 ? points : points.slice(0, Math.max(1, firstForecast));
  const layer = appendSvgElement(svg, 'g', { class: 'ac-chart-series ac-chart-line-series' });
  if (firstForecast >= 0) {
    appendSvgElement(layer, 'path', {
      class: 'ac-chart-line ac-chart-line-forecast',
      d: createSmoothPathData(points.slice(Math.max(0, firstForecast - 1)), plotBox),
      fill: 'none'
    });
  }
  appendSvgElement(layer, 'path', {
    class: 'ac-chart-line ac-chart-line-past',
    d: createSmoothPathData(solidPoints, plotBox),
    fill: 'none',
    'clip-path': `url(#${pastClipId})`
  });
  appendSvgElement(layer, 'path', {
    class: 'ac-chart-line ac-chart-line-future is-faded',
    d: createSmoothPathData(solidPoints, plotBox),
    fill: 'none',
    'clip-path': `url(#${futureClipId})`
  });
  points.forEach((point) => {
    appendSvgElement(layer, 'circle', {
      class: `ac-chart-point ac-chart-line-point${chart.data[point.index]?.forecast === true ? ' is-forecast' : ''}`,
      cx: point.x,
      cy: point.y,
      r: 4.6,
      tabindex: 0,
      'data-chart-interactive': 'true',
      'aria-label': `${point.label}: ${formatChartNumber(point.value)}${chart.unit ? ` ${chart.unit}` : ''}`,
      'data-chart-index': point.index,
      'data-chart-label': point.label,
      'data-chart-value': point.value,
      'data-chart-x': rows[point.index]?.x ?? point.index
    });
  });

  return svg;
}
