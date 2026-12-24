import { findApps } from '../../../shared/apps/app-blocks.js';

const CHART_FENCE_LANGUAGE_PATTERN = /^(chart|json|javascript|js)$/i;
const PARTIAL_CHART_FENCE_PATTERN = /^ {0,3}(`{3,}|~{3,})[ \t]*(?:c(?:h(?:a(?:r(?:t)?)?)?)?)?[ \t]*$/i;
const CHART_SOURCE_HINT_PATTERN = /"type"\s*:|\bseries\s*:|\boption\s*=/i;

function getSourceLines(text = '') {
  const source = String(text || '');
  const lines = [];
  let start = 0;
  while (start < source.length) {
    const newline = source.indexOf('\n', start);
    const end = newline < 0 ? source.length : newline + 1;
    const raw = source.slice(start, end);
    lines.push({
      start,
      end,
      text: raw.replace(/\n$/, '').replace(/\r$/, '')
    });
    start = end;
  }
  return lines;
}

function isClosingFence(line, openingFence) {
  const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
  return Boolean(
    match
    && match[1][0] === openingFence[0]
    && match[1].length >= openingFence.length
  );
}

function hasChartIntent(language, source) {
  return language === 'chart' || CHART_SOURCE_HINT_PATTERN.test(source);
}

export function findTrailingStreamingChart(text = '') {
  const source = String(text || '');
  const lines = getSourceLines(source);
  let active = null;
  let lastClosed = null;
  // Any other fenced block (a file, code): chart fences inside it are its
  // content, and its closing fence is not a chart being typed.
  let otherFence = null;
  let lastLineClosedFence = false;

  for (const line of lines) {
    lastLineClosedFence = false;
    if (otherFence) {
      if (isClosingFence(line.text, otherFence)) {
        otherFence = null;
        lastLineClosedFence = true;
      }
      continue;
    }
    if (active) {
      if (isClosingFence(line.text, active.fence)) {
        lastClosed = {
          ...active,
          complete: true,
          end: line.end,
          source: source.slice(active.sourceStart, line.start)
        };
        active = null;
        lastLineClosedFence = true;
      }
      continue;
    }

    const opening = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)[ \t]*$/.exec(line.text);
    const language = opening?.[2]?.toLowerCase() || '';
    if (opening && CHART_FENCE_LANGUAGE_PATTERN.test(language)) {
      active = {
        start: line.start,
        sourceStart: line.end,
        fence: opening[1],
        language
      };
      continue;
    }
    // A bare fence may be a chart fence still being typed; it only becomes
    // another block once more lines follow it.
    const anyOpening = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line.text);
    if (anyOpening && line !== lines.at(-1) && !(anyOpening[1][0] === '`' && anyOpening[2].includes('`'))) {
      otherFence = anyOpening[1];
    }
  }

  if (active) {
    const chartSource = source.slice(active.sourceStart);
    if (hasChartIntent(active.language, chartSource)) {
      return {
        ...active,
        complete: false,
        end: source.length,
        source: chartSource,
        prefix: source.slice(0, active.start)
      };
    }
    return null;
  }

  if (lastClosed && !source.slice(lastClosed.end).trim() && hasChartIntent(lastClosed.language, lastClosed.source)) {
    return {
      ...lastClosed,
      prefix: source.slice(0, lastClosed.start)
    };
  }

  const lastLine = lines.at(-1);
  if (lastLine && !otherFence && !lastLineClosedFence && PARTIAL_CHART_FENCE_PATTERN.test(lastLine.text)) {
    return {
      start: lastLine.start,
      sourceStart: lastLine.end,
      end: source.length,
      fence: /^ {0,3}(`{3,}|~{3,})/.exec(lastLine.text)?.[1] || '```',
      language: 'chart',
      source: '',
      prefix: source.slice(0, lastLine.start),
      complete: false,
      partialOpening: true
    };
  }

  return null;
}

/** The app (a ```ui block) an answer that is still being written ends in: `{ start, prefix, code }`, where it begins, the answer before it and what there is of its program. Null when it does not. */
export function findTrailingStreamingApp(text = '') {
  const source = String(text || '');
  const last = findApps(source).at(-1);
  // Until its last line has ended an app is not whole: the closing marks may still turn out to be something else.
  if (last && (!last.whole || (last.end === source.length && !source.endsWith('\n')))) return { start: last.start, prefix: source.slice(0, last.start), code: last.code };
  const opening = /(?:^|\n)( {0,3}`{3,}[ \t]*u)$/i.exec(source);
  return opening ? { start: source.length - opening[1].length, prefix: source.slice(0, source.length - opening[1].length), code: '' } : null;
}

const getPipeCount = (line) => (String(line || '').match(/\|/g) || []).length;
const isGeneratedTableRow = (line) => /^\s*\|/.test(line) || getPipeCount(line) >= 2;

function isTableDelimiter(line) {
  const trimmed = String(line || '').trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = trimmed.split('|').map((cell) => cell.trim());
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

/** Whether a text ends inside of fenced code: what looks like a table there is not one. */
function endsInFence(source) {
  let fence = '';
  for (const line of source.split('\n')) {
    if (fence) { if (isClosingFence(line, fence)) fence = ''; } else fence = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/.exec(line)?.[1] || '';
  }
  return Boolean(fence);
}

const TABLE_HEAD = /^ {0,3}\|/;
const UNDER_HEAD = /^ {0,3}[|:-][ \t|:-]*$/;
/** The head of a table that is just being written, and the line under it: from its first `|` on, or the bare signs would be seen for a moment. */
function findBeginningOfTable(source, lines, offsets) {
  const last = lines.length - 1;
  const isHead = (index) => index >= 0 && TABLE_HEAD.test(lines[index]) && !TABLE_HEAD.test(lines[index - 1] || '');
  const index = isHead(last) ? last : UNDER_HEAD.test(lines[last]) && isHead(last - 1) ? last - 1 : -1;
  return index < 0 ? null : { start: offsets[index], end: source.length, prefix: source.slice(0, offsets[index]), source: source.slice(offsets[index]) };
}

export function findTrailingStreamingTable(text = '') {
  const source = String(text || '');
  const analysisSource = source.endsWith('\n') ? source.slice(0, -1) : source;
  const lines = analysisSource.split('\n');
  const offsets = [];
  let offset = 0;
  lines.forEach((line) => {
    offsets.push(offset);
    offset += line.length + 1;
  });

  let match = null;
  for (let index = 0; index < lines.length - 1; index += 1) {
    if (!isGeneratedTableRow(lines[index]) || !isTableDelimiter(lines[index + 1])) continue;
    const trailingLines = lines.slice(index + 2);
    if (trailingLines.every((line) => line.length > 0 && isGeneratedTableRow(line))) {
      match = {
        start: offsets[index],
        end: source.length,
        prefix: source.slice(0, offsets[index]),
        source: source.slice(offsets[index])
      };
    }
  }
  match ||= findBeginningOfTable(source, lines, offsets);
  return match && !endsInFence(source) ? match : null;
}
