// The pictures of a page on the web, for the interactive panels (pictures.js): the one it names as its own (what a link to it shows in a chat), and those whose file is named after
// what is looked for. Reading the page here takes well under a second; a reading service takes several (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §24).

import { isPictureAddress, isUnlikely, namedAfter } from '../src/shared/apps/picture-choice.js';
import { attributes } from '../src/shared/net/public-fetch.js';

const OWN = new Set(['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src']);
const plain = (text) => String(text || '').replace(/&(?:amp|#38|#x26);/gi, '&').trim();

/** Their addresses, the likely ones first, four at most. `base`: where the page was found in the end. */
export function picturesInPage(html, base, words = '') {
  const text = String(html || '');
  const whole = (address) => { try { return new URL(plain(address), base).href; } catch { return ''; } };
  const own = [];
  for (const tag of text.match(/<(?:meta|link)\b[^>]*>/gi) || []) {
    const found = attributes(tag);
    if (OWN.has(String(found.property || found.name || '').toLowerCase())) own.push(whole(found.content));
    else if (String(found.rel || '').toLowerCase() === 'image_src') own.push(whole(found.href));
  }
  const drawn = [];
  for (const tag of text.match(/<img\b[^>]*>/gi) || []) {
    const { src = '', srcset = '' } = attributes(tag);
    const lazy = /\sdata-(?:lazy-)?src\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    for (const address of [srcset.split(',').at(-1)?.trim().split(/\s+/)[0], lazy, src]) if (address && !/^data:/i.test(address)) drawn.push(whole(address));
  }
  const all = [...new Set([own.find(Boolean), ...namedAfter(words, [...new Set(drawn)])])].filter(isPictureAddress);
  return [...all.filter((one) => !isUnlikely(one)), ...all.filter(isUnlikely)].slice(0, 4);
}
