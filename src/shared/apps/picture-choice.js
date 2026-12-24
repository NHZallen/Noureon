// Which of the pictures found on the web is likely to be the one that was asked for (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §23 and §24). For the page
// (runtime/messages/panel-pictures.js) and the server (server/pictures.js).

/** Sites that show a stranger a wall or a picture of themselves, or that turn readers away: nothing comes of asking them. (Pictures with a name written across them are welcome: what counts is that there is one and that it fits.) */
const WALLED = /(?:^|\.)(?:instagram|facebook|threads|tiktok|pinterest|x|twitter|linkedin|reddit|quora|amazon|ebay|aliexpress|etsy|walmart|homedepot)\.[a-z.]+$/i;
/** What is seldom the picture itself: a logo, a card with the title of the page on it. */
const SIGN = /(?:^|[/_.-])(?:logo|icon|favicon|sprite|avatar|banner|default|placeholder|ogp?|og-?image|opengraph|social|share|badge|button)s?(?:[/_.-]|\d|$)/i;
/** An address that is only good for a while: the picture would be gone tomorrow. */
const FOR_A_WHILE = /[?&](?:x-amz-[a-z-]+|signature|expires|oe|token)=/i;

const hostOf = (address) => { try { return new URL(address).hostname; } catch { return ''; } };
export const isWalled = (address) => WALLED.test(hostOf(address));
export const isPictureAddress = (address) => /^https?:\/\//i.test(address || '') && !/\.svgz?(?:$|[?#])/i.test(address);
/** Tried when there is nothing better. */
export const isUnlikely = (address) => FOR_A_WHILE.test(address) || SIGN.test(String(address).replace(/^https?:\/\/[^/]+/i, ''));

/** Pictures of a page whose file name holds a good part of what is looked for (of "Zamioculcas zamiifolia potted plant", not `plant` alone). */
export function namedAfter(words, links) {
  const wanted = String(words || '').toLowerCase().match(/[a-z]{4,}/g) || [];
  const nameOf = (link) => { try { return decodeURIComponent(new URL(link).pathname.split('/').pop()).toLowerCase(); } catch { return ''; } };
  const lettersOf = (list) => list.join('').length;
  const hits = (Array.isArray(links) ? links : []).filter((link) => typeof link === 'string' && !/\.gif(?:$|\?)/i.test(link)).map((link) => [link, lettersOf(wanted.filter((word) => nameOf(link).includes(word)))]);
  return hits.filter(([, letters]) => letters && letters >= lettersOf(wanted) * 0.3).sort((one, other) => other[1] - one[1]).slice(0, 2).map(([link]) => link);
}
