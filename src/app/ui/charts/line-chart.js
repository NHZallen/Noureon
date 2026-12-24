import {
  createAxisTitles,
  createChartSvg,
  createGrid,
  createInteractionOverlay,
  createSmoothPathData,
  createZeroLine,
  getPlotBox,
  niceTicks,
  appendSvgElement
} from './chart-utils.js';
import { createXAxisLabels } from './chart-x-labels.js';
import { appendSetPath, appendSetPoints, createPointerClips, layoutContinuous } from './chart-continuous.js';
import { withSeriesLegend } from './chart-legend.js';

let lineChartId = 0;

export function renderLineChart(document, chart, options = {}) {
  const svg = createChartSvg(document, {
    className: 'ac-chart-svg-line',
    labelledBy: options.labelledBy
  });
  const plotBox = getPlotBox();
  const { sets, yRange, yScale, positions, labels } = layoutContinuous(chart, { plotBox });
  const isForecast = (point) => chart.data[point.index]?.forecast === true;

  createGrid(svg, { yTicks: niceTicks(yRange.min, yRange.max, 4), yScale, plotBox });
  createXAxisLabels(svg, labels, { plotBox, maxLabels: 6, positions, title: Boolean(chart.xLabel) });
  createAxisTitles(svg, chart, { plotBox });
  createInteractionOverlay(svg, { plotBox, className: 'ac-chart-line-hit-area' });
  if (yRange.min < 0 && yRange.max > 0) createZeroLine(svg, { y: yScale(0), plotBox });

  lineChartId += 1;
  const [pastClip, futureClip] = createPointerClips(svg, 'line', lineChartId, plotBox);
  const layer = appendSvgElement(svg, 'g', { class: 'ac-chart-series ac-chart-line-series' });
  sets.forEach((set) => {
    // Rows marked `forecast` are drawn as a dashed line that goes on from the last row that is not a forecast.
    const firstForecast = set.points.findIndex(isForecast);
    const solid = createSmoothPathData(firstForecast < 0 ? set.points : set.points.slice(0, Math.max(1, firstForecast)), plotBox);
    if (firstForecast >= 0) appendSetPath(layer, set, { class: 'ac-chart-line ac-chart-line-forecast', d: createSmoothPathData(set.points.slice(Math.max(0, firstForecast - 1)), plotBox), fill: 'none' });
    appendSetPath(layer, set, { class: 'ac-chart-line ac-chart-line-past', d: solid, fill: 'none', 'clip-path': pastClip });
    appendSetPath(layer, set, { class: 'ac-chart-line ac-chart-line-future is-faded', d: solid, fill: 'none', 'clip-path': futureClip });
  });
  sets.forEach((set) => appendSetPoints(layer, chart, set, 'ac-chart-line-point', (point) => ({
    class: isForecast(point) ? ' is-forecast' : '',
    'data-chart-label': point.label,
    'data-chart-value': point.value,
    'data-chart-x': chart.data[point.index].x ?? point.index
  })));

  return withSeriesLegend(document, chart, svg, { itemClass: 'ac-chart-series-legend-item' });
}
