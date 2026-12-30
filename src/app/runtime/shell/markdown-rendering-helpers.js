import { applyChartMarkdownPlaceholders } from '../../ui/charts/chart-markdown-placeholders.js';
import { applyFileCards, prepareFileBlocksForMarkdown, setFileMarkdownRenderer } from '../../ui/files/file-markdown-cards.js';
import { applyCitationPills } from '../../ui/citations/citation-pills.js';
import { liftSandboxRunBlock } from '../../../shared/run-record/sandbox-run-block.js';
import { createSandboxRunElement } from '../../ui/sandbox/sandbox-run-view.js';
import { describeSandboxFile, latestRunFiles, referencedAssetNames } from '../../../shared/sandbox/sandbox-files.js';
import { getRuntimeTexts } from '../i18n/runtime-texts.js';
import { markNumericColumns } from '../../ui/markdown/table-columns.js';
import { applyAppPlaceholders, loadApps } from '../../ui/apps/app-placeholder.js';
import { withAppMarks } from '../../../shared/apps/app-blocks.js';

// What a model (or a page it read) may not put in an answer even when it is not a script: a style would restyle the whole page (cover it with a
// fake sign-in, send addresses of the page to another site), and a form would post what the person types in it to another site. The page's own
// parts (cards, formulas, charts) are made after this and bring their own styles.
const MARKDOWN_SANITIZE_CONFIG = Object.freeze({ FORBID_TAGS: ['style', 'form'], FORBID_ATTR: ['style', 'formaction', 'form'] });

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export function createMarkdownRenderingHelpers({
  marked,
  sanitizer,
  DOMParser,
  katex: givenKatex,
  // KaTeX is loaded when the first formula has to be set: `getKatex()` has it once it is there, `loadKatex()` brings it.
  getKatex = () => null,
  loadKatex = null,
  // The drawing of charts (about 65 KB) is loaded when the first chart comes: the charts that waited are drawn then, and `onChartsLoaded(module)` lets the page watch for later ones.
  chartModule: preloadedCharts = null,
  onChartsLoaded = (module) => module.observeMessageCharts({ root: globalThis.document?.getElementById('message-list'), chartLabel: getText('chart', 'Chart') }),
  getUiLanguage,
  getText = (_key, fallback) => fallback,
  logger
}) {
  const mathCommandPattern = /\\(?:approx|cdot|div|frac|geq?|int|leq?|neq|pm|prod|sqrt|sum|text|times)\b/;

  function decodeFormula(formula) {
    return new DOMParser().parseFromString(String(formula || ''), 'text/html').documentElement.textContent;
  }

  function normalizeDoubleEscapedTex(text) {
    return String(text || '').replace(/\\\\(?=\[|\]|\(|\)|[A-Za-z])/g, '\\');
  }

  function getDisplayFormulaBreakpoints(formula) {
    const breakpoints = [];
    let braceDepth = 0;
    let delimiterDepth = 0;
    let scalableDelimiterDepth = 0;
    for (let index = 0; index < formula.length; index += 1) {
      const char = formula[index];
      if (char === '{') braceDepth += 1;
      if (char === '}') braceDepth = Math.max(0, braceDepth - 1);
      if (braceDepth > 0) continue;

      if (char === '\\') {
        const command = /^\\[A-Za-z]+/.exec(formula.slice(index))?.[0] || '';
        if (command === '\\left') scalableDelimiterDepth += 1;
        if (command === '\\right') scalableDelimiterDepth = Math.max(0, scalableDelimiterDepth - 1);
        if (
          delimiterDepth === 0
          && scalableDelimiterDepth === 0
          && /^\\(?:approx|geq?|leq?|neq|prod|sim|sum)$/.test(command)
          && index > 0
        ) {
          breakpoints.push(index);
        }
        index += Math.max(0, command.length - 1);
        continue;
      }

      if (char === '(' || char === '[') delimiterDepth += 1;
      if (char === ')' || char === ']') delimiterDepth = Math.max(0, delimiterDepth - 1);
      if (delimiterDepth > 0 || scalableDelimiterDepth > 0) continue;
      if (/[=+-]/.test(char) && index > 0) {
        breakpoints.push(index);
      }
    }
    return breakpoints;
  }

  function splitDisplayFormula(formula, targetLength = 56) {
    const source = String(formula || '').trim();
    if (source.length <= targetLength) return [source];
    const breakpoints = getDisplayFormulaBreakpoints(source);
    if (!breakpoints.length) return [source];

    const chunks = [];
    let start = 0;
    while (source.length - start > targetLength) {
      const minimum = start + Math.floor(targetLength * 0.48);
      const preferred = breakpoints.filter((point) => point >= minimum && point <= start + targetLength).at(-1);
      const fallback = breakpoints.find((point) => point > start + targetLength && point <= start + Math.floor(targetLength * 1.45));
      const early = breakpoints.filter((point) => point > start && point < minimum).at(-1);
      const end = preferred ?? fallback ?? early;
      if (!end || end <= start) break;
      chunks.push(source.slice(start, end).trim());
      start = end;
    }
    chunks.push(source.slice(start).trim());
    return chunks.filter(Boolean);
  }

  function protectCodeSpans(text) {
    const codeSpans = [];
    const protectedText = String(text || '').replace(
      /```[\s\S]*?```|~~~[\s\S]*?~~~|`+[^\n]*?`+/g,
      (code) => {
        const token = `NOURA_CODE_TOKEN_${codeSpans.length}_END`;
        codeSpans.push(code);
        return token;
      }
    );
    return {
      protectedText,
      // Put back by a function: in a text, "$'" and "$$" mean something to `replace`, and code is full of them ('$' + price).
      restore: (value) => codeSpans.reduce(
        (result, code, index) => result.replace(`NOURA_CODE_TOKEN_${index}_END`, () => code),
        value
      )
    };
  }

  function findBareFormulaEnd(line, startIndex) {
    let braceDepth = 0;
    for (let index = startIndex; index < line.length; index += 1) {
      const char = line[index];
      if (char === '{') braceDepth += 1;
      if (char === '}') braceDepth = Math.max(0, braceDepth - 1);
      if (braceDepth === 0 && /[，。；！？]/.test(char) && /[\u3400-\u9fff]/.test(line.slice(index + 1))) {
        return index;
      }
    }
    return line.length;
  }

  function normalizeBareTexLines(text) {
    return String(text || '').split('\n').map((line) => {
      if (
        !mathCommandPattern.test(line)
        || /NOURA_CODE_TOKEN_\d+_END/.test(line)
        || /(?<!\\)\$/.test(line)
        || /\$\$|\\\[|\\\]|\\\(|\\\)/.test(line)
      ) {
        return line;
      }

      const commandIndex = line.search(mathCommandPattern);
      const leadingText = line.slice(0, commandIndex);
      const leadingMath = /[A-Za-z0-9.,{}()[\]+\-*/=<>^_]\s*(?:[A-Za-z0-9.,{}()[\]+\-*/=<>^_]\s*)*$/.exec(leadingText);
      const formulaStart = leadingMath?.index ?? commandIndex;
      const formulaEnd = findBareFormulaEnd(line, formulaStart);
      const candidate = line.slice(formulaStart, formulaEnd).trim();
      if (!candidate || (!/[0-9]/.test(candidate) && !/\\(?:frac|int|prod|sqrt|sum)\b/.test(candidate))) {
        return line;
      }

      const candidateOffset = line.slice(formulaStart, formulaEnd).indexOf(candidate);
      const start = formulaStart + Math.max(0, candidateOffset);
      return `${line.slice(0, start)}\\(${candidate}\\)${line.slice(formulaEnd)}`;
    }).join('\n');
  }

  // Two dollar signs in a line of words are not always a formula ("改成「$」…例如「$529」": the words between them would be set as math). The text between
  // them is a formula when it does not start or end with a space and holds no Chinese, Japanese or Korean words (outside a \text{…}).
  const WORDS_OF_CJK = /[\u3000-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/;
  function looksLikeInlineMath(formula) {
    if (/^\s|\s$/.test(formula)) return false;
    return !WORDS_OF_CJK.test(formula) || /\\(?:text|mathrm|operatorname|mbox)\s*\{/.test(formula);
  }

  function extractFormulaTokens(text) {
    const formulas = [];
    const { protectedText, restore } = protectCodeSpans(text);
    let markdown = normalizeBareTexLines(normalizeDoubleEscapedTex(protectedText));
    const replaceFormula = (displayMode) => (_match, formula) => {
      const token = `NOURA_MATH_TOKEN_${formulas.length}_END`;
      formulas.push({ displayMode, formula });
      return token;
    };

    markdown = markdown
      .replace(/\$\$([\s\S]+?)\$\$/g, replaceFormula(true))
      .replace(/\\\[([\s\S]+?)\\\]/g, replaceFormula(true))
      .replace(/\\\(([^\n]+?)\\\)/g, replaceFormula(false))
      .replace(/(?<!\\)\$(?!\$)([^$\n]+?)(?<!\\)\$(?!\d)/g, (match, formula) => (looksLikeInlineMath(formula) ? replaceFormula(false)(match, formula) : match));

    return { formulas, markdown: restore(markdown) };
  }

  // A chart that comes before its drawing is there waits as a placeholder in the page, and is drawn when the module has loaded.
  let chartModule = preloadedCharts;
  let chartRequest = null;
  const requestCharts = () => {
    chartRequest ||= import('../../ui/charts/chart-renderer.js').then((module) => {
      chartModule = module;
      module.mountChartPlaceholders({ root: globalThis.document?.body, messageRole: 'assistant', chartLabel: getText('chart', 'Chart') });
      onChartsLoaded(module);
    }).catch((error) => {
      chartRequest = null;
      logger.error('The drawing of charts could not be loaded.', error);
    });
  };

  // A formula that comes before KaTeX is there is shown as its text, in a place that is filled when KaTeX has loaded.
  let katexRequest = null;
  const fillWaitingFormulas = () => {
    for (const element of globalThis.document?.querySelectorAll?.('.math-pending') || []) {
      element.outerHTML = renderFormula({ displayMode: element.dataset.display === '1', formula: element.dataset.formula || '' });
    }
  };
  const requestKatex = () => {
    katexRequest ||= Promise.resolve(loadKatex()).then(fillWaitingFormulas).catch((error) => {
      katexRequest = null;
      logger.error('KaTeX could not be loaded.', error);
    });
  };

  // An answer that is being written is set again at every new line: each formula is set once.
  const FORMULAS_KEPT = 400;
  const setFormulas = new Map();
  function renderFormula({ displayMode, formula }) {
    const katex = givenKatex || getKatex();
    if (!katex && loadKatex) {
      requestKatex();
      const element = displayMode ? 'div' : 'span';
      return `<${element} class="math-pending" data-display="${displayMode ? '1' : '0'}" data-formula="${escapeHtml(formula)}">${escapeHtml(formula)}</${element}>`;
    }
    const key = `${displayMode ? '1' : '0'}${formula}`;
    const kept = setFormulas.get(key);
    if (kept !== undefined) return kept;
    const keep = (html) => {
      if (setFormulas.size >= FORMULAS_KEPT) setFormulas.delete(setFormulas.keys().next().value);
      setFormulas.set(key, html);
      return html;
    };
    try {
      const normalizedFormula = normalizeDoubleEscapedTex(decodeFormula(formula));
      const displayChunks = displayMode ? splitDisplayFormula(normalizedFormula) : [normalizedFormula];
      if (displayMode && displayChunks.length > 1) {
        try {
          const lines = displayChunks.map((chunk) => (
            `<span class="katex-display-line">${katex.renderToString(chunk, {
              displayMode: false,
              throwOnError: true
            })}</span>`
          )).join('');
          return keep(`<div class="katex-display katex-display-responsive">${lines}</div>`);
        } catch {
          // Keep the original expression intact when a visually convenient split
          // would separate a TeX construct that must be parsed as one unit.
        }
      }
      return keep(katex.renderToString(normalizedFormula, {
        displayMode,
        throwOnError: false
      }));
    } catch (error) {
      logger.error(displayMode ? 'KaTeX block rendering error:' : 'KaTeX inline rendering error:', error);
      const label = displayMode ? getText('formulaBlockError', 'Math formula rendering error') : getText('formulaInlineError', 'Formula error');
      const element = displayMode ? 'p' : 'span';
      // The formula is the text the model wrote and it is put in after the sanitizing of the rest, so it is shown as text and never read as markup.
      return `<${element} style="color: red;">[${label}: ${escapeHtml(formula)}]</${element}>`;
    }
  }

  // File blocks are lifted out of the raw source before marked sees it; see
  // file-block-protocol.js for why this cannot be a post-parse step.
  function renderMarkdownDocument(text, fileBlocks, sandboxRun = null) {
    const runtimeTexts = getRuntimeTexts(getUiLanguage());
    const thinkingLabel = runtimeTexts.modelThinkingProcess;
    const normalizedText = String(text || '')
      .replace(/(\d)~(?=\d)/g, '$1–')
      .replace(/<think>([\s\S]*?)<\/think>/gi, (_, content) => {
      return `\n\n<details class="thinking-collapse"><summary>${thinkingLabel}</summary>\n\n${content.trim()}\n\n</details>\n\n`;
      });
    const dirty = marked.parse(normalizedText);
    const clean = sanitizer.sanitize(dirty, MARKDOWN_SANITIZE_CONFIG);
    const documentFragment = new DOMParser().parseFromString(`<body>${clean}</body>`, 'text/html');

    documentFragment.body.querySelectorAll('table').forEach((table) => {
      if (table.parentElement?.classList.contains('table-scroll-container')) return;
      const wrapper = documentFragment.createElement('div');
      wrapper.className = 'table-scroll-container';
      table.replaceWith(wrapper);
      wrapper.appendChild(table);
      markNumericColumns(table);
    });

    applyChartMarkdownPlaceholders({
      document: documentFragment,
      root: documentFragment.body,
      messageRole: 'assistant',
      chartLabel: getText('chart', runtimeTexts.chart)
    });

    if (documentFragment.body.querySelector('.ac-chart-placeholder')) {
      if (chartModule) {
        chartModule.mountChartPlaceholders({ root: documentFragment.body, messageRole: 'assistant', chartLabel: getText('chart', runtimeTexts.chart) });
      } else {
        requestCharts();
      }
    }

    // The small apps of the answer (a ```ui block): a place for each, filled by ui/apps/app-host.js.
    if (applyAppPlaceholders({ document: documentFragment, root: documentFragment.body, language: getUiLanguage() })) void loadApps({ getLanguage: getUiLanguage });

    // A skill a model wrote for the person (a ```skill-draft block): only a placeholder here; the card is made when the skill part of the page has loaded (skill-draft-watch.js).
    documentFragment.body.querySelectorAll('pre > code.language-skill-draft').forEach((code) => {
      const placeholder = documentFragment.createElement('div');
      placeholder.className = 'skill-draft-card';
      placeholder.dataset.draft = encodeURIComponent(code.textContent || '');
      code.parentElement.replaceWith(placeholder);
    });

    // Files the reply's Python runs made, newest version of each. Pictures a
    // document of the reply shows ("asset:name") are part of that document.
    const canRerun = Boolean(sandboxRun?.steps?.some((step) => step.code));
    const runFiles = latestRunFiles(sandboxRun);
    const inDocuments = referencedAssetNames(fileBlocks.map((block) => block.content));
    const sandboxFiles = runFiles.filter((file) => !inDocuments.has(file.name)).map((file) => describeSandboxFile(file, { canRerun }));
    const assets = runFiles.length ? Object.fromEntries(runFiles.map((file) => [file.name, file.id])) : null;
    applyFileCards({
      document: documentFragment,
      root: documentFragment.body,
      blocks: fileBlocks,
      language: getUiLanguage(),
      extraDescriptors: sandboxFiles,
      decorate: assets ? (descriptor) => ({ ...descriptor, sandboxAssets: assets }) : undefined
    });

    // The [n] an answer writes to cite the pages of the reply's search become small labels (site icon and name).
    applyCitationPills(documentFragment.body, sandboxRun?.sources, { document: documentFragment, language: getUiLanguage() });

    // Advanced mode's "Ran code N times" row goes above the answer.
    const runElement = createSandboxRunElement(documentFragment, sandboxRun, { language: getUiLanguage() });
    if (runElement) documentFragment.body.prepend(runElement);

    return documentFragment.body.innerHTML;
  }

  function renderMarkdown(text) {
    const { run, text: answer } = liftSandboxRunBlock(text);
    const { markdown, blocks } = prepareFileBlocksForMarkdown(withAppMarks(answer));
    return renderMarkdownDocument(markdown, blocks, run);
  }

  function renderMarkdownWithFormulas(text) {
    const { run, text: answer } = liftSandboxRunBlock(text);
    const { markdown: fileTokenizedText, blocks } = prepareFileBlocksForMarkdown(withAppMarks(answer));
    const { formulas, markdown } = extractFormulaTokens(fileTokenizedText);
    let html = renderMarkdownDocument(markdown, blocks, run);

    formulas.forEach((entry, index) => {
      const token = `NOURA_MATH_TOKEN_${index}_END`;
      const formulaHTML = renderFormula(entry);
      if (entry.displayMode) {
        html = html.replace(new RegExp(`<p>\\s*${token}\\s*</p>`, 'g'), () => formulaHTML);
      }
      html = html.replaceAll(token, () => formulaHTML);
    });

    return html;
  }

  setFileMarkdownRenderer(renderMarkdownWithFormulas);

  return { renderMarkdown, renderMarkdownWithFormulas };
}
