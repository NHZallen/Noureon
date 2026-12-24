const CHART_TYPE_PATTERNS = [
  ['dumbbell', /\bdumbbell\b|啞鈴圖/i],
  ['slope', /\bslope(?:graph|\s*chart)\b|斜率圖|坡度圖/i],
  ['bump', /\bbump\s*chart\b|排名(?:變化)?圖|名次圖/i],
  ['forecast', /\bfan\s*chart\b|預測(?:範圍|區間)?圖/i],
  ['bullet', /\bbullet\s*(?:chart|graph)\b|子彈圖|目標圖/i],
  ['tilemap', /\btile\s*(?:grid\s*)?map\b|格子地圖|縣市地圖/i],
  ['clock', /\b(?:clock|radial\s*bar)\s*chart\b|時鐘圖/i],
  ['calendar', /\bcalendar\s*(?:chart|heat\s*map)\b|日曆圖|日曆熱力圖/i],
  ['beeswarm', /\bbee\s*swarm\b|蜂群圖|蜂巢散點圖/i],
  ['likert', /\blikert\b|\bdiverging\s*(?:stacked\s*)?bar\b|李克特|左右對比圖/i],
  ['timeline', /\btimeline\s*chart\b|時間軸|時間線圖/i],
  ['smallMultiples', /\bsmall\s*multiples\b|小圖並排|多小圖/i],
  ['proportional', /\bproportional\s*(?:area|circles?)\b|等比例圖/i],
  ['stackedBar', /\b(?:stacked\s*bar|stackedBar)\b|堆疊(?:長條|柱狀)圖/i],
  ['boxplot', /\b(?:box\s*plot|boxplot|box-and-whisker)\b|箱型圖|盒鬚圖/i],
  ['histogram', /\bhistogram\b|直方圖/i],
  ['waterfall', /\bwaterfall\b|瀑布圖/i],
  ['heatmap', /\bheat\s*map|heatmap\b|熱力圖/i],
  ['treemap', /\btreemap\b|樹狀圖/i],
  ['scatter', /\bscatter(?:\s*plot)?\b|散點圖|散佈圖/i],
  ['bubble', /\bbubble(?:\s*chart)?\b|氣泡圖/i],
  ['donut', /\b(?:donut|doughnut|pie)(?:\s*chart)?\b|環圈圖|甜甜圈圖|圓餅圖|餅圖/i],
  ['radar', /\bradar(?:\s*chart)?\b|雷達圖/i],
  ['funnel', /\bfunnel\b|漏斗圖/i],
  ['sankey', /\bsankey\b|桑基圖/i],
  ['gantt', /\bgantt\b|甘特圖/i],
  ['gauge', /\bgauge\b|儀表圖/i],
  ['area', /\barea(?:\s*chart)?\b|面積圖/i],
  ['line', /\bline(?:\s*chart)?\b|折線圖|線圖/i],
  ['bar', /\bbar(?:\s*chart)?\b|長條圖|柱狀圖/i],
  ['kpi', /\bkpi\b|KPI\s*卡片/i]
];

const COMPACT_CHART_GUIDANCE = `# Chart output rules

Use charts only when they improve clarity. If data is insufficient, explain missing fields instead of inventing values.

Output charts only as fenced JSON:
\`\`\`chart
{ "type": "...", "...": "..." }
\`\`\`
Do not use Mermaid, ASCII charts, raw HTML/SVG, or ordinary \`json\` fences for chart payloads. Use numeric JSON values for numeric fields.
Use this app's native schema at the chart root. Never use Chart.js-style \`data.labels\`, \`data.datasets\`, \`data.tasks\`, or nested \`data.nodes/links\`. Most charts use root \`data: [{ "label": "...", "value": 0 }]\`; scatter/bubble use root x/y/size rows. Sankey uses root nodes+links, gauge uses root value/min/max, and histogram uses root bins.
Two or more sets of values in one line, area or bar chart: add root \`series: [{ "key": "a", "label": "A" }]\` and put one number per key in each row: \`{ "label": "Jan", "a": 1, "b": 2 }\`. Values may be negative.

More types (their data rows in brackets; "highlight": ["name"] makes one stand out):
dumbbell=gap or change between two moments [label, from, to] + "fromLabel", "toLabel"; slope=the same for a few items that rise, fall or cross; bump=rank over time, series as above with places (1=first); forecast=past values, then a range [label, value, and low, high on the future rows]; bullet=actual against target [label, value, target]; tilemap=one value per region [label, value] + "map": "taiwan"|"us"|"france"|"spain"|"russia", elsewhere [label, value, col, row]; clock=hours, weekdays or months that go round [label, value]; calendar=one value per day, "start": "YYYY-MM-DD", "values": [1, null, 3]; beeswarm=every single value of a few groups [label, values: [...]]; likert=survey answers from bad to good, series with "side": "negative"|"neutral"|"positive"; timeline=events and the time between them [label, date]; smallMultiples=more than three lines, series as above; proportional=how many times larger [label, value]; breakdown=parts seen as sizes, shares or a stack [label, value]; story=a long line told in 2-6 steps [label, value] + "steps": [{ "from", "to", "text" }]; readout=a value over many days to run a finger along [label, value]; linked=a sentence whose words light up bars [label, value] + "text": "... [[weekend|Sat,Sun]] ..."; miniTable=several facts per item, "columns": [{ "key", "label", "kind": "text"|"bar"|"spark"|"change"|"number" }], a spark cell is a list of numbers.
Inside a sentence a tiny line is the inline code \`spark:6.2,6.5,7.1\`.
"title": what the data clearly show, in a few words, never more than the numbers prove; "description": what is measured, with its unit. Do not repeat the numbers in a table below.

Pick the form that answers the question; not everything is a bar chart. Selection policy: line=time trend; area=trend with volume emphasis; bar=category comparison; stackedBar=category comparison split by series; donut=simple part-to-whole with few categories; treemap=part-to-whole with many categories; scatter=x/y relationship; bubble=x/y plus size; histogram=numeric distribution; boxplot=distribution comparison with quartiles/outliers; heatmap=two categorical dimensions; radar=multi-dimensional scores; funnel=stage conversion/drop-off; waterfall=start plus positive/negative contributions plus end; sankey=flow between nodes only; gantt=tasks with start/end dates or milestones only; kpi=few headline metrics; gauge=one bounded progress/score.

Special types require their structure: sankey needs nodes+links; gantt needs start/end/date; boxplot needs quartiles or enough raw values.`;

const MINIMAL_SCHEMA_HINTS = {
  bar: `Chart type: bar
Use for category comparisons. For two or more sets of values use "series": [{ "key": "a", "label": "A" }, { "key": "b", "label": "B" }] with "data": [{ "label": "...", "a": 0, "b": 0 }].
Required minimal schema:
\`\`\`chart
{ "type": "bar", "title": "...", "data": [{ "label": "...", "value": 0 }] }
\`\`\``,
  line: `Chart type: line
Use for time or ordered trends. For two or more sets of values use "series": [{ "key": "a", "label": "A" }, { "key": "b", "label": "B" }] with "data": [{ "label": "...", "a": 0, "b": 0 }].
Required minimal schema:
\`\`\`chart
{ "type": "line", "title": "...", "data": [{ "label": "...", "value": 0 }] }
\`\`\``,
  scatter: `Chart type: scatter
Use for x/y numeric relationships.
Required minimal schema:
\`\`\`chart
{ "type": "scatter", "title": "...", "xLabel": "...", "yLabel": "...", "data": [{ "label": "...", "x": 0, "y": 0 }] }
\`\`\``,
  donut: `Chart type: donut
Use for simple part-to-whole with a few categories; map pie/圓餅圖 to donut.
Required minimal schema:
\`\`\`chart
{ "type": "donut", "title": "...", "data": [{ "label": "...", "value": 0 }] }
\`\`\``,
  stackedBar: `Chart type: stackedBar
Use for category comparison split by series.
Required minimal schema:
\`\`\`chart
{ "type": "stackedBar", "title": "...", "series": [{ "key": "a", "label": "A" }], "data": [{ "label": "...", "a": 0 }] }
\`\`\``,
  area: `Chart type: area
Use for trends where volume or accumulated magnitude matters. For two or more sets of values use "series": [{ "key": "a", "label": "A" }, { "key": "b", "label": "B" }] with "data": [{ "label": "...", "a": 0, "b": 0 }].
Required minimal schema:
\`\`\`chart
{ "type": "area", "title": "...", "data": [{ "label": "...", "value": 0 }] }
\`\`\``,
  bubble: `Chart type: bubble
Use for x/y relationships with a third size value.
Required minimal schema:
\`\`\`chart
{ "type": "bubble", "title": "...", "data": [{ "label": "...", "x": 0, "y": 0, "size": 0 }] }
\`\`\``,
  histogram: `Chart type: histogram
Use for numeric distributions.
Required minimal schema:
\`\`\`chart
{ "type": "histogram", "title": "...", "bins": [{ "label": "0-10", "min": 0, "max": 10, "count": 0 }] }
\`\`\``,
  kpi: `Chart type: kpi
Use for one to four headline metrics.
Required minimal schema:
\`\`\`chart
{ "type": "kpi", "title": "...", "data": [{ "label": "...", "value": 0, "unit": "", "delta": 0, "trend": "up" }] }
\`\`\``,
  gauge: `Chart type: gauge
Use only for one bounded progress, utilization, or score.
Required minimal schema:
\`\`\`chart
{ "type": "gauge", "title": "...", "label": "...", "value": 0, "min": 0, "max": 100, "unit": "%" }
\`\`\``,
  heatmap: `Chart type: heatmap
Use for two categorical dimensions such as weekday by time.
Required minimal schema:
\`\`\`chart
{ "type": "heatmap", "title": "...", "data": [{ "x": "...", "y": "...", "value": 0 }] }
\`\`\``,
  treemap: `Chart type: treemap
Use for part-to-whole or size composition with many categories. Do not use for flowcharts.
Required minimal schema:
\`\`\`chart
{ "type": "treemap", "title": "...", "data": [{ "label": "...", "value": 0, "group": "..." }] }
\`\`\``,
  radar: `Chart type: radar
Use for multi-dimensional scores or capability comparisons.
Required minimal schema:
\`\`\`chart
{ "type": "radar", "title": "...", "min": 0, "max": 100, "data": [{ "label": "...", "value": 0 }] }
\`\`\``,
  funnel: `Chart type: funnel
Use for ordered stage conversion and drop-off.
Required minimal schema:
\`\`\`chart
{ "type": "funnel", "title": "...", "data": [{ "label": "Visit", "value": 0 }, { "label": "Signup", "value": 0 }] }
\`\`\``,
  waterfall: `Chart type: waterfall
Use for start value plus positive/negative contributions ending at a final value.
Required minimal schema:
\`\`\`chart
{ "type": "waterfall", "title": "...", "data": [{ "label": "Start", "value": 0, "kind": "start" }, { "label": "End", "value": 0, "kind": "end" }] }
\`\`\``,
  sankey: `Chart type: sankey
Use only for flow between nodes, such as source to target paths.
Required minimal schema:
\`\`\`chart
{ "type": "sankey", "title": "...", "nodes": [{ "id": "a", "label": "A" }], "links": [{ "source": "a", "target": "b", "value": 0 }] }
\`\`\``,
  boxplot: `Chart type: boxplot
Use for comparing distributions with quartiles/outliers.
Required minimal schema:
\`\`\`chart
{ "type": "boxplot", "title": "...", "data": [{ "label": "...", "min": 0, "q1": 0, "median": 0, "q3": 0, "max": 0, "outliers": [] }] }
\`\`\``,
  gantt: `Chart type: gantt
Use only when data has tasks with start/end dates or milestones.
Required minimal schema:
\`\`\`chart
{ "type": "gantt", "title": "...", "data": [{ "label": "...", "start": "YYYY-MM-DD", "end": "YYYY-MM-DD", "progress": 0 }] }
\`\`\``,
  dumbbell: `Chart type: dumbbell
Use for the gap or the change of several items between two moments.
Required minimal schema:
\`\`\`chart
{ "type": "dumbbell", "title": "...", "description": "...", "fromLabel": "2025", "toLabel": "2026", "data": [{ "label": "...", "from": 0, "to": 0 }] }
\`\`\``,
  slope: `Chart type: slope
Use for a few items at two moments when it matters which rose, fell or crossed.
Required minimal schema:
\`\`\`chart
{ "type": "slope", "title": "...", "description": "...", "fromLabel": "2025", "toLabel": "2026", "data": [{ "label": "...", "from": 0, "to": 0 }] }
\`\`\``,
  bump: `Chart type: bump
Use for how a ranking changes over time; the numbers are places, 1 is first.
Required minimal schema:
\`\`\`chart
{ "type": "bump", "title": "...", "series": [{ "key": "a", "label": "A" }, { "key": "b", "label": "B" }], "data": [{ "label": "Jan", "a": 1, "b": 2 }, { "label": "Feb", "a": 2, "b": 1 }] }
\`\`\``,
  forecast: `Chart type: forecast
Use for past values followed by an estimate with a range; every row after the last real one has low and high.
Required minimal schema:
\`\`\`chart
{ "type": "forecast", "title": "...", "unit": "...", "data": [{ "label": "Aug", "value": 0 }, { "label": "Sep", "value": 0 }, { "label": "Oct", "value": 0, "low": 0, "high": 0 }] }
\`\`\``,
  bullet: `Chart type: bullet
Use for actual values against their targets.
Required minimal schema:
\`\`\`chart
{ "type": "bullet", "title": "...", "unit": "...", "data": [{ "label": "...", "value": 0, "target": 100 }] }
\`\`\``,
  tilemap: `Chart type: tilemap
Use for one value for each region. "map" is "taiwan", "us", "france", "spain" or "russia" (federal districts); for any other place leave it out and give each row "col" and "row" (0 = left, top).
Required minimal schema:
\`\`\`chart
{ "type": "tilemap", "title": "...", "map": "taiwan", "data": [{ "label": "台北", "value": 0 }] }
\`\`\``,
  clock: `Chart type: clock
Use for values that go round: hours of a day, days of a week, months of a year, in order.
Required minimal schema:
\`\`\`chart
{ "type": "clock", "title": "...", "data": [{ "label": "0", "value": 0 }, { "label": "1", "value": 0 }] }
\`\`\``,
  calendar: `Chart type: calendar
Use for one value for each day over weeks or months, up to 400 days; null is a day without a value.
Required minimal schema:
\`\`\`chart
{ "type": "calendar", "title": "...", "start": "YYYY-MM-DD", "values": [0, 1, null, 2] }
\`\`\``,
  beeswarm: `Chart type: beeswarm
Use to show every single value of a few groups, not only their averages.
Required minimal schema:
\`\`\`chart
{ "type": "beeswarm", "title": "...", "unit": "...", "data": [{ "label": "...", "values": [0, 0, 0] }] }
\`\`\``,
  likert: `Chart type: likert
Use for survey answers that go from bad to good.
Required minimal schema:
\`\`\`chart
{ "type": "likert", "title": "...", "series": [{ "key": "a", "label": "Bad", "side": "negative" }, { "key": "b", "label": "Good", "side": "positive" }], "data": [{ "label": "...", "a": 40, "b": 60 }] }
\`\`\``,
  timeline: `Chart type: timeline
Use for events in order when the time between them matters. A date is YYYY-MM-DD, YYYY-MM or YYYY.
Required minimal schema:
\`\`\`chart
{ "type": "timeline", "title": "...", "data": [{ "label": "...", "date": "YYYY-MM-DD" }, { "label": "...", "date": "YYYY-MM-DD" }] }
\`\`\``,
  smallMultiples: `Chart type: smallMultiples
Use for more than three lines that would cross and hide each other: each has a small picture, all on one scale.
Required minimal schema:
\`\`\`chart
{ "type": "smallMultiples", "title": "...", "series": [{ "key": "a", "label": "A" }, { "key": "b", "label": "B" }], "data": [{ "label": "Jan", "a": 0, "b": 0 }] }
\`\`\``,
  proportional: `Chart type: proportional
Use for how many times larger one thing is than another. "measure": "diameter" only when the values are widths.
Required minimal schema:
\`\`\`chart
{ "type": "proportional", "title": "...", "unit": "...", "data": [{ "label": "...", "value": 0 }, { "label": "...", "value": 0 }] }
\`\`\``
};

const hasMarkdownTable = (text) => (
  /\|[^\n]*\|[^\n]*\n\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?/m.test(text)
);

const hasNumericMultilineData = (text) => {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  let matches = 0;
  for (const line of lines) {
    if (/^[-*]?\s*[\p{L}\p{N}\s./年月日-]{1,40}[:：,\t ]+[-+]?\d[\d,]*(?:\.\d+)?\s*%?$/u.test(line)) matches += 1;
  }
  return matches >= 2;
};

const hasDatedNumericData = (text) => (
  /(?:\d{4}[-/]\d{1,2}(?:[-/]\d{1,2})?|(?:\d{1,2}|[一二三四五六七八九十]+)月)[^\n\d-]{0,16}[-+]?\d[\d,]*(?:\.\d+)?/u.test(text)
);

const hasCompactTrigger = (text) => (
  /圖表|統計圖|視覺化|趨勢|比較|分布|占比|比例|漏斗|排程|時程|儀表|用圖呈現|畫成圖|幫我分析這組數據|\b(?:chart|visuali[sz]e|trend|compare|comparison|distribution|percentage|share|schedule|timeline|funnel|KPI|gauge)\b/i.test(text)
);

export function getExplicitChartType(inputText = '') {
  const text = String(inputText);
  if (/流程圖/.test(text)) return null;
  for (const [type, pattern] of CHART_TYPE_PATTERNS) {
    if (pattern.test(text)) return type;
  }
  return null;
}

export function getChartGuidanceMode(inputText = '') {
  const text = String(inputText || '');
  const type = getExplicitChartType(text);
  if (type) return { mode: 'type-specific', type };
  if (
    hasCompactTrigger(text) ||
    hasMarkdownTable(text) ||
    hasNumericMultilineData(text) ||
    hasDatedNumericData(text)
  ) {
    return { mode: 'compact', type: null };
  }
  return { mode: 'none', type: null };
}

export function getCompactChartGuidance() {
  return COMPACT_CHART_GUIDANCE;
}

export function getChartTypeSpecificGuidance(type) {
  return MINIMAL_SCHEMA_HINTS[type] || '';
}

export function getChartAuthoringGuidance(inputText = '') {
  const { mode, type } = getChartGuidanceMode(inputText);
  if (mode === 'type-specific') return getChartTypeSpecificGuidance(type);
  if (mode === 'compact') return getCompactChartGuidance();
  return '';
}

export const SUPPORTED_GUIDANCE_TYPES = Object.freeze(Object.keys(MINIMAL_SCHEMA_HINTS));
