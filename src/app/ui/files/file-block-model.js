import { hashFileBlock } from './file-block-protocol.js';
import { sanitizeFileName } from './file-name-policy.js';
import { isGeneratorAvailable, resolveFileType } from './file-type-registry.js';

// Rendered blocks are remembered by content hash so a click can find the exact
// source that produced the card without serializing it into the DOM. Message
// HTML is re-rendered on every streaming frame, and keeping large payloads out
// of attributes keeps those re-renders cheap.
const FILE_BLOCK_STORE = new Map();
const GENERATED_SIZES = new Map();

const CJK_CHARACTER = /[぀-ヿ㐀-䶿一-鿿가-힯豈-﫿]/gu;

function countLines(content) {
  if (!content) return 0;
  return content.split('\n').length;
}

function countWords(content) {
  const text = String(content || '')
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`~|[\]()!-]/g, ' ');
  const cjk = text.match(CJK_CHARACTER)?.length || 0;
  const latinWords = text.replace(CJK_CHARACTER, ' ').split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  return cjk + latinWords;
}

function countCsvRows(content) {
  const rows = String(content || '').split('\n').filter((line) => line.trim() !== '').length;
  return Math.max(0, rows - 1);
}

// Sheets and data rows of a spreadsheet block, counted cheaply (this runs
// for every card): JSON specs are parsed, Markdown tables and CSV counted by
// line. A spec the generator cannot read shows no count.
function countSpreadsheet(content) {
  const source = String(content || '').trim();
  if (/^[[{]/.test(source)) {
    try {
      const value = JSON.parse(source);
      const sheets = Array.isArray(value?.sheets) ? value.sheets : [value];
      const rows = sheets.reduce((sum, sheet) => sum + (Array.isArray(sheet?.rows) ? sheet.rows.length : Array.isArray(sheet) ? sheet.length : 0), 0);
      return { sheets: sheets.length, rows };
    } catch {
      return null;
    }
  }
  const lines = source.split('\n');
  const separators = lines.filter((line) => /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(line) && line.includes('-') && line.includes('|')).length;
  if (separators) return { sheets: separators, rows: lines.filter((line) => /^\s*\|.*\|\s*$/.test(line)).length - separators * 2 };
  return { sheets: 1, rows: countCsvRows(source) };
}

function resolveStats(type, content) {
  switch (type.family) {
    case 'word':
    case 'pdf':
      return { key: 'statWords', count: countWords(content) };
    case 'csv':
      return { key: 'statRows', count: countCsvRows(content) };
    case 'excel': {
      const counted = countSpreadsheet(content);
      if (!counted) return null;
      const rows = { key: 'statRows', count: Math.max(0, counted.rows) };
      return counted.sheets > 1 ? { key: 'statSheets', count: counted.sheets, also: rows } : rows;
    }
    case 'powerpoint':
    case 'blocked':
      return null;
    default:
      return { key: 'statLines', count: countLines(content) };
  }
}

function resolveState(type, block) {
  if (type.policy === 'block') return 'blocked';
  if (block.oversized) return 'too-large';
  if (!isGeneratorAvailable(type.generator)) return 'unavailable';
  if (block.complete !== true) return 'incomplete';
  return 'ready';
}

export function describeFileBlock(block) {
  const rawName = block.name || '';
  const fallbackExtension = block.extensionHint || (rawName ? '' : 'txt');
  const name = sanitizeFileName(rawName, { defaultExtension: fallbackExtension });
  const type = resolveFileType(name);
  const id = hashFileBlock(name, block.content);
  const descriptor = {
    id,
    name,
    extension: type.extension,
    family: type.family,
    generator: type.generator,
    mime: type.mime,
    policy: type.policy,
    language: type.language || '',
    bom: Boolean(type.bom),
    crlf: Boolean(type.crlf),
    content: block.content,
    complete: Boolean(block.complete),
    state: resolveState(type, block),
    stats: resolveStats(type, block.content)
  };
  return descriptor;
}

export function registerFileBlock(descriptor) {
  if (descriptor?.id) FILE_BLOCK_STORE.set(descriptor.id, descriptor);
  return descriptor;
}

// Every card in the DOM was produced by renderMarkdown in this session, which
// registered its descriptor first, so a lookup by id cannot miss.
/** Lets one card's block go (its chat was let go of; drawing the chat again registers it again). */
export function forgetFileBlock(id) {
  FILE_BLOCK_STORE.delete(id);
  GENERATED_SIZES.delete(id);
}

export function getFileBlock(id) {
  return FILE_BLOCK_STORE.get(id) || null;
}

// Sizes are only known after a file has been generated once; remembering them
// lets a card that is re-rendered later (chat switch, re-open) keep showing it.
export function rememberGeneratedFileSize(id, bytes) {
  if (id && Number.isFinite(bytes)) GENERATED_SIZES.set(id, bytes);
}

export function getGeneratedFileSize(id) {
  return GENERATED_SIZES.get(id) ?? null;
}

export function clearFileBlockStore() {
  FILE_BLOCK_STORE.clear();
  GENERATED_SIZES.clear();
}
