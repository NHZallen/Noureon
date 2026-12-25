// The pictures of a page on the web, for the interactive panels (pictures.js): the one it names as its own (what a link to it shows in a chat), and those that are named after what is
// looked for, in their file or in the words that stand for them. Many sites name the same card for every page, their logo on it, while the photograph stands further down with its name:
// so a sign comes last. Reading the page here takes well under a second; a reading service takes several (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §24 and §27).

import { fits, isPictureAddress, isSign, isUnlikely, namedAfter } from '../src/shared/apps/picture-choice.js';
import { attributes, isWikimedia } from '../src/shared/net/public-fetch.js';

const OWN = new Set(['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src']);
const MOST = 4;
const plain = (text) => String(text || '').replace(/&(?:amp|#38|#x26);/gi, '&').trim();
const fileOf = (address) => address.replace(/[?#].*$/, '').split('/').pop();

/** The large ones of an article of Wikipedia, in its order: the first are what it is about, also when they have no words of their own. A little larger than they stand there. */
const ofArticle = (drawn) => [...new Set(drawn.filter(({ url }) => !/\.(?:svg|gif|tiff?)(?:\.|$)/i.test(url) && Number(/\/(\d+)px-/.exec(url)?.[1]) >= 200).map(({ url }) => url))].slice(0, 2)
  .flatMap((url) => [url.replace(/\/\d+px-/, '/960px-'), url]);

/** `[{ address, alone }]`, the likely ones first, four at most. `alone`: the page names it as its own and shows it nowhere. `base`: where the page was found in the end. */
export function picturesInPage(html, base, words = '') {
  const text = String(html || '');
  const whole = (address) => {
    try {
      const url = new URL(plain(address), base);
      // The same picture under one address, whichever page it was found on.
      for (const name of [...url.searchParams.keys()]) if (name.startsWith('utm_')) url.searchParams.delete(name);
      return url.href;
    } catch { return ''; }
  };
  const named = [];
  for (const tag of text.match(/<(?:meta|link)\b[^>]*>/gi) || []) {
    const found = attributes(tag);
    if (OWN.has(String(found.property || found.name || '').toLowerCase())) named.push(whole(found.content));
    else if (String(found.rel || '').toLowerCase() === 'image_src') named.push(whole(found.href));
  }
  const title = plain(/<title[^>]*>([^<]*)/i.exec(text)?.[1]).split(/\s[|–—>-]\s|[|｜]|\s*>\s*/)[0];
  const drawn = [];
  for (const tag of text.match(/<img\b[^>]*>/gi) || []) {
    const { src = '', srcset = '', alt = '' } = attributes(tag);
    const lazy = /\sdata-(?:lazy-)?src\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    // Where one is fetched later, `src` is only what stands there until then.
    for (const address of [srcset.split(',').at(-1)?.trim().split(/\s+/)[0], lazy || src]) if (address && !/^data:/i.test(address)) drawn.push({ url: whole(address), alt: plain(alt) });
  }
  const own = named.find(Boolean) || '';
  // What the page is about by its own title counts like what is looked for: it may be written in another way there (龙山寺, 龍山寺).
  const about = drawn.filter(({ url, alt }) => alt.length > 1 && !isUnlikely(url) && !/\.gif(?:$|\?)/i.test(url) && fits(title, alt) >= 0.6).map(({ url }) => url).slice(0, 2);
  const better = own && isUnlikely(own) ? '' : own;
  const all = [...new Set([better, ...namedAfter(words, drawn), ...(better ? [] : [...about, ...(isWikimedia(base) ? ofArticle(drawn) : [])])])].filter(isPictureAddress).slice(0, own && !better ? MOST - 1 : MOST);
  if (own && !better && isPictureAddress(own)) all.push(own);
  const shown = new Set(drawn.map(({ url }) => fileOf(url)));
  return all.map((address) => ({ address, alone: address === own && !shown.has(fileOf(own)) }));
}

/** A picture that was looked at: 'good', 'spare' (when there is nothing else) or '' (never: the sign of a site). `wanted`: a sign is what is looked for. */
export function judge({ address, plain: isPlain, alone = false, wanted = false }) {
  if (wanted) return 'good';
  if (isPlain && (alone || isSign(address))) return '';
  return isPlain || isUnlikely(address) ? 'spare' : 'good';
}
