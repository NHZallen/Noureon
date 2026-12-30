// The page side of scripts/perf/reply/stream-render.mjs: a long answer (code, formulas, tables, a chart) streamed through the real renderer, with the page's watchers on.
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
import hljs from 'highlight.js/lib/common';
import { createMarkdownRenderingHelpers } from '../../../src/app/runtime/shell/markdown-rendering-helpers.js';
import { createStreamingMarkdownFeature } from '../../../src/app/runtime/reply/streaming-markdown-renderer.js';
import * as charts from '../../../src/app/ui/charts/chart-renderer.js';

const paragraph = '這是一段說明文字，講解程式的作法與原因，讓長度接近真實回答。公式 $a^2+b^2=c^2$ 與 $$\\int_0^1 x^2 dx = \\frac{1}{3}$$ 也會出現。\n\n';
const code = '```javascript\nfunction add(a, b) {\n  return a + b;\n}\nconst list = [1, 2, 3].map((n) => add(n, 2));\n```\n\n';
const table = '| 項目 | 值 |\n|---|---|\n| a | 1 |\n| b | 2 |\n\n';
const chart = '```chart\n{"type":"bar","title":"比較","data":[{"label":"甲","value":3},{"label":"乙","value":5},{"label":"丙","value":2}]}\n```\n\n';
const answerOf = (sections) => chart + Array.from({ length: sections }, (_, index) => `## 第 ${index} 節\n\n${paragraph}${code}${index % 3 === 0 ? table : ''}`).join('');

window.run = async () => {
  const helpers = createMarkdownRenderingHelpers({ marked, sanitizer: DOMPurify, DOMParser, katex, chartModule: charts, getUiLanguage: () => 'zh-TW', logger: console });
  let renders = 0;
  const counted = (render) => (text) => { renders += 1; return render(text); };
  const feature = createStreamingMarkdownFeature({
    document, renderMarkdown: counted(helpers.renderMarkdown), renderMarkdownWithFormulas: counted(helpers.renderMarkdownWithFormulas),
    isChatNearBottom: () => true, getChatScrollTop: () => 0, keepChatPositionAfterRender: () => {},
    scheduleFrame: (callback) => requestAnimationFrame(callback), waitForFrame: () => new Promise((resolve) => requestAnimationFrame(resolve))
  });
  const list = document.createElement('div');
  document.body.replaceChildren(list);
  charts.observeMessageCharts({ root: list, chartLabel: '圖表' });
  let parses = 0;
  const parse = JSON.parse;
  JSON.parse = (...args) => { parses += 1; return parse(...args); };
  const out = {};
  // (The last one: a long paragraph with no new line after a chart, so its words arrive as letters.)
  const answers = [...[5, 20].map((sections) => answerOf(sections)), chart + '這是一段很長的話，一個字一個字地寫出來，中間沒有換行。'.repeat(40)];
  for (const answer of answers) {
    const message = document.createElement('div');
    message.className = 'model-message';
    const target = document.createElement('div');
    target.className = 'prose';
    message.append(target);
    list.replaceChildren(message);
    const renderer = feature.createStreamingMarkdownRenderer(target);
    renders = 0;
    parses = 0;
    let busy = 0;
    let lost = 0;
    let chunks = 0;
    for (let at = 0; at < answer.length; at += 24) {
      // (What is on the screen in colour: a piece that goes and comes back is a flash.)
      const coloured = () => target.querySelectorAll('pre code [class^="hljs-"]').length;
      const before = coloured();
      const started = performance.now();
      renderer.appendText(answer.slice(at, at + 24));
      document.body.offsetHeight;
      await Promise.resolve();
      busy += performance.now() - started;
      chunks += 1;
      lost += Math.max(0, before - coloured());
      target.querySelectorAll('pre code:not([data-highlighted])').forEach((element) => { if (!element.closest('.streaming-current-line')) hljs.highlightElement(element); });
    }
    out[`${answer.length} chars`] = { chunks, fullRenders: renders, mainThreadMs: Math.round(busy), colouredPiecesLost: lost, jsonParses: parses };
  }
  JSON.parse = parse;
  return out;
};
