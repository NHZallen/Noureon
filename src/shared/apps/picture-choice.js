// Which of the pictures found on the web is likely to be the one that was asked for (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §23, §24 and §27). For the page
// (runtime/messages/panel-pictures.js) and the server (server/pictures.js).

/** Sites that show a stranger a wall or a picture of themselves, or that turn readers away: nothing comes of asking them. (Pictures with a name written across them are welcome: what counts is that there is one and that it fits.) */
const WALLED = /(?:^|\.)(?:instagram|facebook|threads|tiktok|pinterest|x|twitter|linkedin|reddit|quora|amazon|ebay|aliexpress|etsy|walmart|homedepot)\.[a-z.]+$/i;
/** An address that is only good for a while: the picture would be gone tomorrow. */
const FOR_A_WHILE = /[?&](?:x-amz-[a-z-]+|signature|expires|oe|token)=/i;
/** What a picture is called that stands for a site and not for what the page is about. A name counts when it is made of nothing else: `ogimg`, `SocialShare`, `FBsharelogo`, not `catalogo` or `photograph`. */
const SIGNS = 'logo|icon|favicon|sprite|avatar|banner|default|placeholder|ogp|og|opengraph|social|share|badge|button|fb|sns|noimage|noimg|nophoto|nopic';
const SIGN_WORD = new RegExp(`^(?:(?:site|web|head|header|foot|footer|facebook|twitter|image|img|pic|card|thumb|media)*(?:${SIGNS}))(?:${SIGNS}|image|img|pic|card|thumb|media|large)*s?$`);
/** Whoever looks for one of these wants just that. */
const WANTS_SIGN = /\b(?:logos?|icons?|emblems?|flags?|coats? of arms|symbols?|diagrams?|logotipos?|banderas?|escudos?|drapeaux?|blasons?|logotypes?)\b|логотип|флаг|герб|標誌|標志|标志|商標|商标|圖示|图标|國旗|国旗|旗幟|旗帜|校徽|隊徽|徽章/i;

const hostOf = (address) => { try { return new URL(address).hostname; } catch { return ''; } };
const decoded = (text) => { try { return decodeURIComponent(text); } catch { return text; } };
export const isWalled = (address) => WALLED.test(hostOf(address));
export const isPictureAddress = (address) => /^https?:\/\//i.test(address || '') && !/\.svgz?(?:$|[?#])/i.test(address);
export const isSign = (address) => (decoded(String(address).replace(/^https?:\/\/[^/]+/i, '')).match(/[a-z]+/gi) || []).some((word) => SIGN_WORD.test(word.toLowerCase()));
/** Tried when there is nothing better. */
export const isUnlikely = (address) => FOR_A_WHILE.test(address) || isSign(address);
export const wantsSign = (words) => WANTS_SIGN.test(String(words || ''));

const HAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu;
const plain = (text) => String(text || '').normalize('NFKC').toLowerCase().replace(/臺/g, '台');
/** What is looked for in pieces: words of four letters and more, and of a writing without spaces every two signs that stand together. The first word says what it is, so it counts twice. */
function piecesOf(words) {
  return plain(words).split(/[\s,，、・·/|()（）]+/).filter(Boolean).flatMap((word, i) => [
    ...(word.replace(HAN, ' ').match(/\p{L}{4,}/gu) || []).map((piece) => [piece, piece.length * (i ? 1 : 2)]),
    ...(word.match(HAN) || []).flatMap((run) => Array.from({ length: Math.max(0, run.length - 1) }, (_one, at) => [run.slice(at, at + 2), i ? 3 : 6]))
  ]);
}
/** How much of what is looked for a text speaks of, 0 to 1 (of "Zamioculcas zamiifolia potted plant", `plant` alone is little). */
export function fits(words, text) {
  const pieces = piecesOf(words);
  const there = plain(text);
  const sum = (list) => list.reduce((all, [, weight]) => all + weight, 0);
  return sum(pieces.filter(([piece]) => there.includes(piece))) / (sum(pieces) || 1);
}
const FITS = 0.4;

const nameOf = (address) => { try { return decoded(new URL(address).pathname.split('/').pop()); } catch { return ''; } };
/** Those of the pictures of a page (`{ url, alt }`) that are named after what is looked for, in their file or in the words that stand for them, the best two first. */
export function namedAfter(words, pictures) {
  return (Array.isArray(pictures) ? pictures : []).filter((one) => typeof one?.url === 'string' && !/\.gif(?:$|\?)/i.test(one.url) && !isUnlikely(one.url))
    .map((one) => [one.url, Math.max(fits(words, nameOf(one.url)), fits(words, one.alt))])
    .filter(([, much]) => much >= FITS).sort((one, other) => other[1] - one[1]).slice(0, 2).map(([url]) => url);
}
