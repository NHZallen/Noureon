// What is looked at before a space is kept, and the changes a model makes to its page (docs/superpowers/specs/2026-12-27-spaces-design.md, §3). Nothing is run here: whether the page works is seen where it
// is shown (tool.js asks the page that is watching), and a background program is tried in its room (job-room.js).

import { Script } from 'node:vm';

import { cleanHost } from '../../src/shared/net/public-fetch.js';
import { USES } from './abilities.js';

export const MAX_SOURCE = 400_000;
export const MAX_JOB = 60_000;
const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;

const lineOf = (source, at) => source.slice(0, at).split('\n').length;

/**
 * What is wrong with the text of a page, as sentences for the model: { blocking } (it is no page, or it is cut off: it is not kept) and { faults } (it can be put right with a change).
 */
export function pageProblems(source) {
  const blocking = [];
  const faults = [];
  if (source.length > MAX_SOURCE) blocking.push(`The page has ${source.length} characters; at most ${MAX_SOURCE} are kept.`);
  if (!/<body[\s>]/i.test(source) && !/<\/?(?:div|main|section|canvas|svg)\b/i.test(source)) blocking.push('This is not a page: there is no <body> and nothing to show.');
  if (/<script\b/i.test(source) && (source.match(/<script\b/gi) || []).length > (source.match(/<\/script\s*>/gi) || []).length) blocking.push('A <script> is not closed: the page seems to be cut off.');
  for (const match of source.matchAll(SCRIPT)) {
    const [, attributes, code] = match;
    if (/\bsrc\s*=/i.test(attributes)) {
      const address = /\bsrc\s*=\s*["']?([^"'\s>]+)/i.exec(attributes)?.[1] || '';
      if (/^(?:https?:)?\/\//i.test(address) && !/^https:\/\/cdnjs\.cloudflare\.com\//i.test(address)) faults.push(`The library ${address.slice(0, 160)} cannot be loaded: only https://cdnjs.cloudflare.com can.`);
      continue;
    }
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attributes)?.[1] || '';
    if (type && !/^(?:text\/javascript|application\/javascript|module)$/i.test(type)) continue;
    try {
      // (Only read, never run. A module may wait at its top and begins with its imports, which this reading does not know.)
      if (/module/i.test(type)) void new Script(`(async () => {${code.replace(/^\s*import\b[^;\n]*[;\n]/gm, '\n')}\n})`);
      else void new Script(code);
    } catch (error) {
      const inside = Number(/evalmachine\.<anonymous>:(\d+)/.exec(String(error?.stack || ''))?.[1]) || 1;
      faults.push(`The script does not parse: ${error.message} (line ${lineOf(source, match.index) + inside - 1} of the page).`);
    }
  }
  return { blocking, faults: faults.slice(0, 6) };
}

const spaced = (words) => words.trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');

/** The page with the changes made: { source }, or { problem } for the first that does not fit. `edits`: [{ find, replace }]; what is to be found occurs once (spaces and line ends may differ). */
export function applyEdits(source, edits) {
  let text = source;
  for (const [index, edit] of (Array.isArray(edits) ? edits : []).entries()) {
    const find = String(edit?.find ?? '');
    const put = String(edit?.replace ?? '');
    if (!find.trim()) return { problem: `Change ${index + 1} has no text to find.` };
    const first = text.indexOf(find);
    if (first >= 0) {
      if (text.indexOf(find, first + 1) >= 0) return { problem: `The text of change ${index + 1} occurs more than once: "${find.trim().slice(0, 80)}". Give more of what is around it.` };
      text = text.slice(0, first) + put + text.slice(first + find.length);
      continue;
    }
    const near = find.length < 20_000 ? [...text.matchAll(new RegExp(spaced(find), 'g'))].slice(0, 2) : [];
    if (near.length !== 1) return { problem: `The text of change ${index + 1} is ${near.length ? 'there more than once' : 'not in the page'}: "${find.trim().slice(0, 80)}". Read the page again with space_read.` };
    text = text.slice(0, near[0].index) + put + text.slice(near[0].index + near[0][0].length);
  }
  return { source: text };
}

/** The sites a space named, cleaned: hosts without an address around them, '*' for every public one. */
export const sitesOf = (value) => [...new Set((Array.isArray(value) ? value : []).map((site) => (String(site).trim() === '*' ? '*' : cleanHost(String(site).trim().replace(/^https?:\/\//i, '').replace(/^\*\./, '').replace(/[/?#].*$/, '')))).filter(Boolean))].slice(0, 60);
/** The sites whose addresses stand in the page or its program (a model forgets to name one it plainly uses). */
export const sitesIn = (...texts) => sitesOf([...texts.join('\n').matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})(?=[/:?#"'`\s$]|$)/gi)].map((match) => match[1]).filter((host) => !/(?:^|\.)(?:w3\.org|cdnjs\.cloudflare\.com|fonts\.(?:googleapis|gstatic)\.com|example\.com)$/i.test(host)));
export const usesOf = (value) => USES.filter((name) => (Array.isArray(value) ? value : []).includes(name));
/** What a page or a program plainly uses, by its calls (the same reason). */
export function usesIn(...texts) {
  const code = texts.join('\n');
  // (What a page asks of getUserMedia stands in it, or in a variable of its own: with neither word it may be both.)
  const opens = /getUserMedia\b/.test(code);
  const wants = (kind) => new RegExp(`[{,]\\s*['"]?${kind}['"]?\\s*(?::\\s*(?!false\\b|!1)|[,}])`).test(code);
  const [seen, heard] = [wants('video'), wants('audio')];
  const signs = { files: /space\.files\.(?:list|find)\b/, storage: /space\.storage\b/, usage: /space\.usage\b/, chats: /space\.chats\b/, account: /space\.(?:account|settings|nouras|skills|shares|answers|spaces)\b/, projects: /space\.projects\b/, memory: /space\.memory\b/, tasks: /space\.tasks\b/, connectors: /space\.connectors\b/, model: /space\.(?:ask|files\.find)\b/, search: /space\.search\b/,
    camera: /html5-?qrcode|qr-?scanner|zxing|quagga/i, microphone: /space\.transcribe\b|Tone\.UserMedia\b/, location: /navigator\.geolocation\b|geolocation\.(?:getCurrent|watch)Position\b/
  };
  return USES.filter((name) => signs[name].test(code) || (opens && ((name === 'camera' && (seen || !heard)) || (name === 'microphone' && (heard || !seen)))));
}
