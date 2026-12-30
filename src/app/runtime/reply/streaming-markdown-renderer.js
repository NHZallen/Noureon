import { createStreamingMarkdownRenderState } from './streaming-markdown-render-state.js';
import { createStreamingTextFrameQueue } from './streaming-text-frame-queue.js';
import {
  findTrailingStreamingApp,
  findTrailingStreamingChart,
  findTrailingStreamingTable
} from './streaming-structured-blocks.js';
import {
  getOpenCouncilDetailKeys,
  hasUnclosedCouncilDetails,
  normalizeCouncilComparisonDetails,
  restoreOpenCouncilDetails
} from '../council/streaming-council-details.js';
import { findTrailingStreamingFileBlock } from '../../ui/files/file-block-protocol.js';
import { createPendingFileCardElement } from '../../ui/files/file-card-renderer.js';
import { sanitizeFileName } from '../../ui/files/file-name-policy.js';
import { resolveFileType } from '../../ui/files/file-type-registry.js';
import { createGrowingApp, fillApps, growApp, loadApps } from '../../ui/apps/app-placeholder.js';
import { createWaitingChart, tellChart } from '../../ui/waiting/waiting-chart.js';
import { createWaitingTable, tellTable, wholeRows } from '../../ui/waiting/waiting-table.js';

export function createStreamingMarkdownFeature({
  document,
  renderMarkdown,
  renderMarkdownWithFormulas,
  isChatNearBottom,
  getChatScrollTop,
  keepChatPositionAfterRender,
  scheduleFrame,
  waitForFrame,
  getStreamingText = (_key, fallback) => fallback,
  getStreamErrorText = (error) => `抱歉，發生錯誤：${error.message}`,
  getUiLanguage = () => 'zh-TW',
  logError = (...args) => console.error(...args)
}) {
  const hasRenderableFormula = (text = '') => (
    /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([^\n]+?\\\]|(?<!\\)\$(?!\$)[^$\n]+?(?<!\\)\$/.test(text)
    || /\\(?:approx|cdot|div|frac|geq?|int|leq?|neq|pm|prod|sqrt|sum|text|times)\b/.test(text)
  );

  const createStreamingMarkdownRenderer = (targetElement, options = {}) => {
    const renderState = createStreamingMarkdownRenderState();
    const preserveCouncilDetails = Boolean(options.preserveCouncilDetails);
    const root = document.createElement('div');
    const finalizedNode = document.createElement('div');
    const currentLineNode = document.createElement('div');

    root.className = 'streaming-markdown-root';
    finalizedNode.className = 'streaming-markdown-finalized';
    currentLineNode.className = 'streaming-current-line';
    root.append(finalizedNode, currentLineNode);
    targetElement.innerHTML = '';
    targetElement.classList.remove('typing-cursor');
    targetElement.classList.add('is-streaming-response');
    delete targetElement.dataset.streamRendered;
    targetElement.appendChild(root);
    let currentLineUsesFormulaRenderer = false;
    let currentPresentationMode = 'fade';
    let lastFinalizedRenderKey = null;
    let lastCurrentRenderKey = null;

    // What is the same after the answer is drawn again keeps its node: a chart does not draw itself again, and a finished block of code keeps its colours (they would
    // go and come back at every new line).
    const STABLE_BLOCK_SELECTOR = '.ac-chart[data-chart-payload], .table-scroll-container, .ac-file-card[data-file-id], .answer-app[data-code], pre > code';

    const getStableBlockSignature = (node) => {
      if (node.matches?.('.ac-chart[data-chart-payload]')) {
        return `chart:${node.dataset.chartPayload || ''}`;
      }
      if (node.matches?.('.table-scroll-container')) {
        return `table:${node.innerHTML}`;
      }
      if (node.matches?.('.ac-file-card[data-file-id]')) {
        return `file:${node.dataset.fileId}:${node.dataset.fileState || ''}`;
      }
      if (node.matches?.('.answer-app[data-code]')) {
        return `app:${node.dataset.code}`;
      }
      if (node.matches?.('pre > code')) {
        // (The words and the language named; colouring changes neither.)
        return `code:${node.className.match(/language-\S+/)?.[0] || ''}:${node.textContent}`;
      }
      return '';
    };

    const transplantStableRichBlocks = (nextRoot) => {
      const stableBlocks = new Map();
      [finalizedNode, currentLineNode].forEach((renderRoot) => {
        renderRoot.querySelectorAll(STABLE_BLOCK_SELECTOR).forEach((node) => {
          const signature = getStableBlockSignature(node);
          const entries = stableBlocks.get(signature) || [];
          entries.push(node);
          stableBlocks.set(signature, entries);
        });
      });
      const used = new Set();
      const written = [];
      nextRoot.querySelectorAll(STABLE_BLOCK_SELECTOR).forEach((node) => {
        const entries = stableBlocks.get(getStableBlockSignature(node));
        const existing = entries?.shift();
        if (existing) { node.replaceWith(existing); used.add(existing); } else if (node.matches('pre > code')) written.push(node);
      });
      if (written.length) keepColours(written, [...stableBlocks.values()].flat().filter((node) => !used.has(node) && node.matches('pre > code') && node.firstElementChild));
    };

    // The block of code still being written has more in it than the last time: the lines that had their colours keep them, and only what is new waits to be coloured.
    const keepColours = (written, coloured) => {
      for (const code of written) {
        const text = code.textContent;
        const before = coloured.find((node) => text.startsWith(node.textContent) && node.className.includes(code.className));
        if (!before) continue;
        const rest = text.slice(before.textContent.length);
        code.replaceChildren(...[...before.childNodes].map((child) => child.cloneNode(true)), document.createTextNode(rest));
        code.classList.add('hljs');
      }
    };

    const setFinalizedHTML = (html, renderKey) => {
      if (lastFinalizedRenderKey === renderKey) return;
      const nextRoot = document.createElement('div');
      nextRoot.innerHTML = html;
      transplantStableRichBlocks(nextRoot);
      finalizedNode.replaceChildren(...nextRoot.childNodes);
      lastFinalizedRenderKey = renderKey;
    };

    const setCurrentHTML = (html, renderKey, mode = 'structured') => {
      if (lastCurrentRenderKey === renderKey && currentPresentationMode === mode) return;
      currentLineNode.innerHTML = html;
      lastCurrentRenderKey = renderKey;
      currentPresentationMode = mode;
      currentLineUsesFormulaRenderer = false;
    };

    /** The one node that shows what is being written, made once and told how far it is from then on. */
    const growingNode = (renderKey, make) => {
      if (lastCurrentRenderKey !== renderKey || currentPresentationMode !== 'structured') {
        currentLineNode.replaceChildren(make());
        lastCurrentRenderKey = renderKey;
        currentPresentationMode = 'structured';
        currentLineUsesFormulaRenderer = false;
      }
      return currentLineNode.firstElementChild;
    };

    const prepareRenderText = (text = '') => {
      let renderText = preserveCouncilDetails
        ? normalizeCouncilComparisonDetails(text)
        : text;
      if (preserveCouncilDetails && hasUnclosedCouncilDetails(renderText)) {
        renderText += '\n\n</details>';
      }
      return renderText;
    };

    const renderTextToHTML = (text, renderFormulas = true) => {
      const renderText = prepareRenderText(text);
      return {
        html: renderFormulas ? renderMarkdownWithFormulas(renderText) : renderMarkdown(renderText),
        renderText
      };
    };

    const renderFinalized = (renderFormulas = false) => {
      const openKeys = preserveCouncilDetails ? getOpenCouncilDetailKeys(finalizedNode) : null;
      const finalizedText = renderState.getFinalizedText();
      const { html, renderText } = renderTextToHTML(finalizedText, renderFormulas);
      setFinalizedHTML(html, `${renderFormulas ? 'formula' : 'markdown'}:${renderText}`);
      restoreOpenCouncilDetails(finalizedNode, openKeys);
    };

    const renderStablePrefix = (prefix = '') => {
      // While a table, a chart, a file or a panel is written, what stands before it stays as it is: it is not worked out again at every frame.
      if (lastFinalizedRenderKey === `formula:${prepareRenderText(prefix)}`) return;
      const openKeys = preserveCouncilDetails ? getOpenCouncilDetailKeys(finalizedNode) : null;
      const { html, renderText } = renderTextToHTML(prefix, true);
      setFinalizedHTML(html, `formula:${renderText}`);
      restoreOpenCouncilDetails(finalizedNode, openKeys);
    };

    const getRenderedChartPresentation = (chartBlock) => {
      const closingFence = chartBlock.fence[0].repeat(Math.max(3, chartBlock.fence.length));
      const needsNewline = chartBlock.source && !chartBlock.source.endsWith('\n');
      const candidate = `${chartBlock.fence}${chartBlock.language}\n${chartBlock.source}${needsNewline ? '\n' : ''}${closingFence}`;
      const html = renderMarkdownWithFormulas(candidate);
      const probe = document.createElement('div');
      probe.innerHTML = html;
      const chart = probe.querySelector('.ac-chart[data-chart-payload]');
      if (!chart) return null;
      return {
        html,
        key: `chart:${chart.dataset.chartPayload || chartBlock.source}`
      };
    };

    const getPendingFilePresentation = (fileBlock) => {
      const block = fileBlock.block;
      const name = block?.name ? sanitizeFileName(block.name) : '';
      const type = resolveFileType(name || (block?.extensionHint ? `file.${block.extensionHint}` : ''));
      const receivedCharacters = block?.content?.length || 0;
      const card = createPendingFileCardElement(document, {
        name,
        extension: type.extension || block?.extensionHint || '',
        family: type.family,
        receivedCharacters,
        language: getUiLanguage()
      });
      return {
        html: card.outerHTML,
        // The counter moves in coarse steps so a long file does not rebuild
        // the card on every animation frame.
        key: `file:pending:${name}:${Math.floor(receivedCharacters / 40)}`
      };
    };

    const renderStructuredSnapshot = () => {
      const fullText = renderState.getText();
      // File blocks are checked first: a document body may itself contain a
      // chart fence or a Markdown table that must not render mid-stream.
      const fileBlock = findTrailingStreamingFileBlock(fullText);
      if (fileBlock) {
        renderStablePrefix(fileBlock.prefix);
        const pending = getPendingFilePresentation(fileBlock);
        setCurrentHTML(pending.html, pending.key);
        return true;
      }

      // A small app: its program is never shown while it is being written, the app itself grows. What it needs is loaded meanwhile.
      const appBlock = findTrailingStreamingApp(fullText);
      if (appBlock) {
        renderStablePrefix(appBlock.prefix);
        void loadApps({ getLanguage: getUiLanguage });
        growApp(growingNode(`app:${appBlock.start}`, () => createGrowingApp(document, getUiLanguage())), appBlock.code, { isChatNearBottom, getChatScrollTop, keepChatPositionAfterRender });
        return true;
      }

      const chartBlock = findTrailingStreamingChart(fullText);
      if (chartBlock) {
        renderStablePrefix(chartBlock.prefix);
        const renderedChart = getRenderedChartPresentation(chartBlock);
        if (renderedChart) {
          const waited = currentLineNode.querySelector('.waiting-chart');
          setCurrentHTML(renderedChart.html, renderedChart.key);
          if (waited) currentLineNode.querySelector('.ac-chart-body')?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
        } else {
          tellChart(growingNode(`chart:${chartBlock.start}`, () => createWaitingChart(document, getStreamingText('chartGenerating', '圖表生成中'))), chartBlock.source);
        }
        return true;
      }

      const tableBlock = findTrailingStreamingTable(fullText);
      if (tableBlock) {
        renderStablePrefix(tableBlock.prefix);
        const table = growingNode(`table:${tableBlock.start}`, () => createWaitingTable(document, getStreamingText('tableGenerating', '表格生成中')));
        const rows = wholeRows(tableBlock.source);
        if (table.rowsShown !== rows) { table.rowsShown = rows; tellTable(table, renderMarkdownWithFormulas(rows)); }
        return true;
      }
      return false;
    };

    const appendFadedText = (text = '') => {
      if (!text) return;
      const fragment = document.createDocumentFragment();
      Array.from(text).forEach((char, index) => {
        const span = document.createElement('span');
        span.className = 'streaming-fade-char';
        span.style.animationDelay = `${Math.min(index * 8, 96)}ms`;
        span.textContent = char;
        fragment.appendChild(span);
      });
      currentLineNode.appendChild(fragment);
    };

    const updateCurrentLine = () => {
      const patch = renderState.syncCurrentLine();
      const replaceStructuredPresentation = currentPresentationMode !== 'fade';
      if (patch.reset || replaceStructuredPresentation) {
        currentLineUsesFormulaRenderer = false;
        currentLineNode.innerHTML = '';
        lastCurrentRenderKey = null;
        currentPresentationMode = 'fade';
      }
      if (currentLineUsesFormulaRenderer || hasRenderableFormula(patch.currentLineText)) {
        setCurrentHTML(
          renderMarkdownWithFormulas(patch.currentLineText),
          `formula:${patch.currentLineText}`,
          'formula'
        );
        currentLineUsesFormulaRenderer = true;
        return;
      }
      if (patch.reset) {
        currentLineNode.innerHTML = '';
      }
      appendFadedText(replaceStructuredPresentation ? patch.currentLineText : patch.appendText);
      currentPresentationMode = 'fade';
    };

    const flushPendingLines = (force = false, renderFormulas = false) => {
      if (renderState.isFinalized()) return;
      const shouldStick = isChatNearBottom();
      const previousTop = getChatScrollTop();
      const flushResult = renderState.flushPending({ force });
      if (renderStructuredSnapshot()) {
        fillApps(finalizedNode);
        keepChatPositionAfterRender(shouldStick, previousTop);
        return;
      }
      if (flushResult.didFlush) {
        renderFinalized(renderFormulas);
      }
      updateCurrentLine();
      fillApps(finalizedNode);
      keepChatPositionAfterRender(shouldStick, previousTop);
    };

    return {
      appendText(chunk = '') {
        const appendResult = renderState.appendText(chunk);
        if (appendResult.ignored) return;
        flushPendingLines(false, true);
      },
      /** The last `chars` characters were not the answer (narration.js): taken out, and what is left is drawn again. */
      cut(chars) {
        if (!renderState.cut(chars)) return;
        lastFinalizedRenderKey = null;
        lastCurrentRenderKey = null;
        currentLineNode.replaceChildren();
        renderFinalized(true);
        flushPendingLines(false, true);
      },
      finish({ renderFormulas = true } = {}) {
        if (renderState.isFinalized()) return renderState.getText();
        flushPendingLines(true, renderFormulas);
        if (renderFormulas && renderState.getFinalizedText()) {
          const unfinishedFile = findTrailingStreamingFileBlock(renderState.getText());
          const unfinishedChart = unfinishedFile ? null : findTrailingStreamingChart(renderState.getText());
          if (unfinishedFile) {
            // An interrupted file renders as an "incomplete" card through the
            // normal Markdown path rather than as a half-parsed chart.
            renderFinalized(true);
            // A bare fence at the very end of a finished reply is not a chart
            // that failed; it renders as ordinary Markdown below.
          } else if (unfinishedChart && !unfinishedChart.complete && !unfinishedChart.partialOpening) {
            const prefix = renderTextToHTML(unfinishedChart.prefix, true).html;
            const renderedChart = getRenderedChartPresentation(unfinishedChart);
            const failed = document.createElement('div');
            failed.className = 'chart-failed';
            failed.textContent = getStreamingText('unableToRenderChart', '無法呈現圖表。');
            setFinalizedHTML(
              `${prefix}${renderedChart?.html || failed.outerHTML}`,
              `finished:${renderState.getText()}`
            );
          } else {
            renderFinalized(true);
          }
        }
        renderState.finalize();
        currentLineNode.remove();
        targetElement.classList.remove('is-streaming-response');
        targetElement.dataset.streamRendered = 'true';
        return renderState.getText();
      },
      getText() {
        return renderState.getText();
      }
    };
  };

  const streamMarkdownResponse = async (
    targetElement,
    streamApiCallFn,
    signal,
    options = {}
  ) => {
    let streamError = null;
    let renderer = null;
    if (options.placeholderHTML) {
      targetElement.innerHTML = options.placeholderHTML;
      targetElement.classList.remove('typing-cursor');
      targetElement.classList.add('is-streaming-response');
    }
    const ensureRenderer = () => {
      if (!renderer) {
        renderer = createStreamingMarkdownRenderer(targetElement, options);
      }
      return renderer;
    };

    const frameQueue = createStreamingTextFrameQueue({
      drainText: (chunkToRender) => ensureRenderer().appendText(chunkToRender),
      onFirstChunk: () => options.onFirstChunk?.(),
      scheduleFrame,
      waitForFrame
    });

    const feed = (chunk) => { frameQueue.enqueue(chunk); };
    feed.cut = (chars) => {
      const drawn = frameQueue.cut(chars);
      if (drawn) renderer?.cut(drawn);
    };

    try {
      await streamApiCallFn(feed);
    } catch (error) {
      logError('Stream API call failed:', error);
      streamError = error;
      if (error.name !== 'AbortError' && !signal?.aborted) {
        targetElement.classList.remove('is-streaming-response');
        targetElement.innerHTML = renderMarkdown(getStreamErrorText(error));
        throw error;
      }
    } finally {
      await frameQueue.flushUntilIdle();
      if (renderer) {
        renderer.finish({ renderFormulas: true });
      } else {
        targetElement.classList.remove('is-streaming-response');
        targetElement.dataset.streamRendered = 'true';
        if (!streamError || streamError.name === 'AbortError' || signal?.aborted) {
          targetElement.innerHTML = '';
        }
      }
    }

    return renderer?.getText() || '';
  };

  return {
    createStreamingMarkdownRenderer,
    streamMarkdownResponse
  };
}
