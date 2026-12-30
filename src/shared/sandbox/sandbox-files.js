// Files made in Advanced mode. Their bytes live in the reply message as
// parts, the way uploaded attachments do:
//
//   { sandboxFile: { id, name, mimeType, size, data } }     data: base64
//
// so they are saved with the conversation, exported, shared, and synced by
// the cloud asset transport (which uploads any `data` next to a `mimeType`).
// The run record in the reply's text lists them by id; the cards below the
// answer are built from that list and these parts. A part whose data is not
// here (for example a cloud copy that could not be downloaded) shows as
// "not on this device" with a way to run the code again.

import { forgetFileBlock, registerFileBlock, rememberGeneratedFileSize } from '../../app/ui/files/file-block-model.js';
import { scanFileBlocks } from '../../app/ui/files/file-block-protocol.js';
import { sanitizeFileName } from '../../app/ui/files/file-name-policy.js';
import { ARCHIVE_EXTENSIONS, resolveFileType } from '../../app/ui/files/file-type-registry.js';

// Binary types Python can produce that the text-file registry does not know.
const BINARY_TYPES = Object.freeze({
  png: { family: 'image', mime: 'image/png' },
  jpg: { family: 'image', mime: 'image/jpeg' },
  jpeg: { family: 'image', mime: 'image/jpeg' },
  gif: { family: 'image', mime: 'image/gif' },
  webp: { family: 'image', mime: 'image/webp' },
  bmp: { family: 'image', mime: 'image/bmp' },
  zip: { family: 'archive', mime: 'application/zip' },
  gz: { family: 'archive', mime: 'application/gzip' },
  tar: { family: 'archive', mime: 'application/x-tar' },
  xls: { family: 'excel', mime: 'application/vnd.ms-excel' },
  parquet: { family: 'data', mime: 'application/octet-stream' },
  npy: { family: 'data', mime: 'application/octet-stream' },
  pkl: { family: 'data', mime: 'application/octet-stream' },
  mp3: { family: 'data', mime: 'audio/mpeg' },
  wav: { family: 'data', mime: 'audio/wav' },
  m4a: { family: 'data', mime: 'audio/mp4' },
  aac: { family: 'data', mime: 'audio/aac' },
  flac: { family: 'data', mime: 'audio/flac' },
  ogg: { family: 'data', mime: 'audio/ogg' },
  opus: { family: 'data', mime: 'audio/opus' },
  weba: { family: 'data', mime: 'audio/webm' },
  mp4: { family: 'data', mime: 'video/mp4' },
  m4v: { family: 'data', mime: 'video/x-m4v' },
  webm: { family: 'data', mime: 'video/webm' },
  mkv: { family: 'data', mime: 'video/x-matroska' },
  mov: { family: 'data', mime: 'video/quicktime' },
  avi: { family: 'data', mime: 'video/x-msvideo' },
  mpg: { family: 'data', mime: 'video/mpeg' },
  mpeg: { family: 'data', mime: 'video/mpeg' },
  '3gp': { family: 'data', mime: 'video/3gpp' }
});
const TEXT_PREVIEW_BYTES = 1024 * 1024;

const PARTS = new Map();
const BLOBS = new Map();

export const hasFileData = (file) => typeof file?.data === 'string' && file.data.length > 0;

// The type a file made in the sandbox is shown and delivered as.
export function sandboxFileType(name) {
  const type = resolveFileType(name);
  const binary = BINARY_TYPES[type.extension];
  // Archives are blocked only as text a model streams; Python builds real ones.
  const archive = ARCHIVE_EXTENSIONS.includes(type.extension);
  if (binary && (type.policy !== 'block' || archive)) return { ...type, policy: 'allow', ...binary, binary: true };
  if (archive) return { ...type, family: 'archive', mime: 'application/octet-stream', policy: 'allow', binary: true };
  return { ...type, binary: type.family === 'word' || type.family === 'excel' || type.family === 'powerpoint' || type.family === 'pdf' };
}

export function registerSandboxFileParts(parts = []) {
  for (const part of Array.isArray(parts) ? parts : []) {
    const file = part?.sandboxFile;
    if (!file?.id) continue;
    if (PARTS.get(file.id) !== file) BLOBS.delete(file.id);
    PARTS.set(file.id, file);
  }
}

export const getSandboxFilePart = (id) => PARTS.get(id) || null;
export const forgetSandboxFileBlob = (id) => BLOBS.delete(id);

/** The files of messages that are let go of: what holds their bytes here would keep them in memory. They are registered again when the chat is drawn again. */
export function releaseSandboxFiles(messages = []) {
  for (const message of Array.isArray(messages) ? messages : []) {
    for (const part of Array.isArray(message?.parts) ? message.parts : []) {
      const id = part?.sandboxFile?.id;
      if (!id || PARTS.get(id) !== part.sandboxFile) continue;
      PARTS.delete(id);
      BLOBS.delete(id);
      forgetFileBlock(`sandbox-${id}`);
    }
  }
}

const decodeBase64 = (value) => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
};

export function encodeBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return btoa(binary);
}

export function sandboxFileBytes(id) {
  const file = PARTS.get(id);
  return hasFileData(file) ? decodeBase64(file.data) : null;
}

export async function loadSandboxFileBlob(id) {
  if (BLOBS.has(id)) return BLOBS.get(id);
  const file = PARTS.get(id);
  if (!hasFileData(file)) throw new Error('the file is not on this device');
  const blob = new Blob([decodeBase64(file.data)], { type: file.mimeType || sandboxFileType(file.name).mime || 'application/octet-stream' });
  BLOBS.set(id, blob);
  return blob;
}

// Names a document's content refers to as "asset:name.ext" (pictures it shows).
const ASSET_REFERENCE = /asset:((?:[\w.\-À-￿ ]|%[0-9A-F]{2}){1,160}?\.[A-Za-z0-9]{2,5})(?![\w.])/gi;
export function referencedAssetNames(contents = []) {
  const names = new Set();
  for (const content of contents) {
    for (const match of String(content || '').matchAll(ASSET_REFERENCE)) {
      let name = match[1].trim();
      try {
        name = decodeURIComponent(name);
      } catch {
        // Keep it as written.
      }
      names.add(name);
    }
  }
  return names;
}

// The newest version of each file the run created, in order of first
// appearance. A name written twice (a revised chart) keeps its last bytes.
export function latestRunFiles(run) {
  const byName = new Map();
  for (const step of run?.steps || []) {
    for (const file of step.files || []) {
      if (!file?.id) continue;
      byName.delete(file.name);
      byName.set(file.name, file);
    }
  }
  return [...byName.values()];
}

// The card descriptor for one file of the run (registered for the card's
// buttons). `canRerun`: the run's code is known, so it can be run again.
export function describeSandboxFile(entry, { canRerun = false } = {}) {
  const file = PARTS.get(entry.id);
  const name = sanitizeFileName(entry.name || file?.name || '', { defaultExtension: 'bin' });
  const type = sandboxFileType(name);
  const available = hasFileData(file);
  let content = '';
  // Text files keep their text for the source and table views.
  if (available && !type.binary && type.generator === 'text' && (file.size || 0) <= TEXT_PREVIEW_BYTES) {
    try {
      content = new TextDecoder().decode(decodeBase64(file.data)).replace(/^\uFEFF/, '');
    } catch {
      content = '';
    }
  }
  const size = Number(entry.size || file?.size) || 0;
  if (size) rememberGeneratedFileSize(`sandbox-${entry.id}`, size);
  return registerFileBlock({
    id: `sandbox-${entry.id}`,
    sandboxFileId: entry.id,
    name,
    extension: type.extension,
    family: type.family,
    generator: 'stored',
    mime: file?.mimeType || type.mime,
    policy: type.policy,
    language: type.language || '',
    content,
    binary: type.binary,
    complete: true,
    state: type.policy === 'block' ? 'blocked' : available ? 'ready' : 'missing',
    stats: null,
    size,
    canRerun
  });
}

// A model that saved a file with Python sometimes also writes it as a file
// block of the same name (a second, often empty card). The real file wins:
// blocks named like a saved file are taken out of the answer.
// A line "[File: name]" is how earlier conversations are summarized for the model (the history it is shown), and a model
// sometimes copies it into its answer where the file's card is: for a saved file that line is taken out too.
const FILE_MARKER = /^[ \t]*\[File:[ \t]*([^\]\n]+?)[ \t]*\][ \t]*$/gim;

export function withoutDuplicatedFileBlocks(text, names = []) {
  const taken = new Set(names);
  if (!taken.size || !text) return text;
  let result = text;
  const blocks = scanFileBlocks(text).filter((block) => taken.has(block.name));
  for (const block of blocks.reverse()) result = `${result.slice(0, block.start)}${result.slice(block.end)}`;
  const takenLower = new Set([...taken].map((name) => String(name).toLowerCase()));
  result = result.replace(FILE_MARKER, (line, name) => (takenLower.has(name.toLowerCase()) ? '' : line));
  return result === text ? text : result.replace(/\n{3,}/g, '\n\n').trim();
}

// A Word, PowerPoint, Excel or PDF block with nothing in it can only make a blank file: it is never wanted, whatever
// it is named (the model wrote its header and then went on to make the real file another way).
export function withoutEmptyDocumentBlocks(text) {
  if (!text) return text;
  let result = text;
  const empty = scanFileBlocks(text).filter((block) => block.complete && !String(block.content || '').trim() && /\.(?:docx|pptx|xlsx|pdf)$/i.test(block.name));
  for (const block of empty.reverse()) result = `${result.slice(0, block.start)}${result.slice(block.end)}`;
  return result === text ? text : result.replace(/\n{3,}/g, '\n\n').trim();
}

// Documents the code handed to the design system (noureon.save_document)
// land in /output/.noureon/; they become file blocks after the answer.
export const DOCUMENT_PREFIX = '.noureon/';
const DOCUMENT_KINDS = /\.(?:docx|pptx|xlsx|pdf)$/i;

// The newest version of each document the code handed to the design system, by name.
function newestDocuments(run) {
  const newest = new Map();
  for (const step of run?.steps || []) {
    for (const output of step.outputs || []) {
      if (!output.name.startsWith(DOCUMENT_PREFIX)) continue;
      const name = output.name.slice(DOCUMENT_PREFIX.length);
      if (!DOCUMENT_KINDS.test(name) || name.includes('/')) continue;
      newest.delete(name);
      newest.set(name, output.bytes);
    }
  }
  return newest;
}

/** The names of those documents: a file block the model also wrote under one of them is a second, empty card. */
export const sandboxDocumentNames = (run) => [...newestDocuments(run).keys()];

export function sandboxDocumentBlocks(run) {
  return [...newestDocuments(run)].map(([name, bytes]) => {
    const content = new TextDecoder().decode(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0)).replace(/\s+$/, '');
    // The fence is longer than any backtick run inside, so it cannot close early.
    const longest = Math.max(3, ...[...content.matchAll(/`+/g)].map((match) => match[0].length));
    const fence = '`'.repeat(Math.max(4, longest + 1));
    return `${fence}file ${name}\n${content}\n${fence}`;
  }).join('\n\n');
}

// After a reply: the files the run created become message parts, and the
// run record refers to them by id. Returns the parts to add to the message.
export function createSandboxFileParts(run, { createId = () => crypto.randomUUID() } = {}) {
  if (!run?.steps?.length) return [];
  const newest = new Map();
  run.steps.forEach((step, stepIndex) => {
    (step.outputs || []).forEach((output) => {
      if (output.name.startsWith(DOCUMENT_PREFIX)) return;
      newest.delete(output.name);
      newest.set(output.name, { output, stepIndex });
    });
  });
  const parts = [];
  for (const [name, { output, stepIndex }] of newest) {
    const bytes = output.bytes instanceof Uint8Array ? output.bytes : new Uint8Array(output.bytes || 0);
    const id = createId();
    const file = { id, name, mimeType: sandboxFileType(name).mime || 'application/octet-stream', size: bytes.byteLength, data: encodeBase64(bytes) };
    parts.push({ sandboxFile: file });
    const listed = run.steps[stepIndex].files.find((entry) => entry.name === name && !entry.id);
    if (listed) listed.id = id;
  }
  registerSandboxFileParts(parts);
  return parts;
}

// What goes into /input: the conversation's attachments and the files made
// earlier in it, newest last (a later file with the same name wins).
export function collectSandboxInputs(conversation, extraParts = []) {
  const byName = new Map();
  const add = (name, mimeType, data) => {
    if (typeof data !== 'string' || !data) return;
    const key = String(name || 'file');
    byName.delete(key);
    byName.set(key, { name: key, type: mimeType || '', data });
  };
  const seen = new Set();
  for (const part of [...(conversation?.messages || []).flatMap((message) => message.parts || []), ...extraParts]) {
    if (!part || seen.has(part)) continue;
    seen.add(part);
    if (part.inlineData) add(part.inlineData.name || `attachment.${String(part.inlineData.mimeType || '').split('/')[1] || 'bin'}`, part.inlineData.mimeType, part.inlineData.data);
    if (part.sandboxFile) add(part.sandboxFile.name, part.sandboxFile.mimeType, part.sandboxFile.data);
  }
  return [...byName.values()].map((file) => ({
    name: file.name,
    type: file.type,
    size: Math.floor((file.data.length * 3) / 4),
    bytes: () => decodeBase64(file.data)
  }));
}

// Hooks the app sets: where rerun inputs come from and how to save.
const hooks = { inputs: () => [], save: async () => {} };
export function setSandboxFileHooks({ inputs, save } = {}) {
  if (typeof inputs === 'function') hooks.inputs = inputs;
  if (typeof save === 'function') hooks.save = save;
}
export const getSandboxFileHooks = () => hooks;
