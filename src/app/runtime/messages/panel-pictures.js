// Finding a picture on the web for an interactive panel (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §8 and §23). The search is made with the person's own key at the
// source chosen in Settings, and at the other one when that has none. Then our server looks which of the pictures are really there, and gives a link to it: the sites the pictures are
// on never see the person. Loaded with the first picture.
//
// Tavily searches for pictures itself. TinyFish does not: there the pages are searched, and the picture each page names as its own (og:image) is taken, or one on the page whose file
// is named after what is looked for (Zamioculcas_zamiifolia_2.jpg).

import { getSearchProvider } from '../kernel/search-provider.js';
import { DEFAULT_SERVER_API_URL } from '../server-reply/server-url.js';

const FIND_MS = 25_000;
const MAX_CANDIDATES = 12;
const PAGES = 6;
/** Sites that show a stranger a wall or a picture of themselves, or that turn readers away: nothing comes of asking them. (Pictures with a name written across them are welcome: what counts is that there is one and that it fits.) */
const WALLED = /(?:^|\.)(?:instagram|facebook|threads|tiktok|pinterest|x|twitter|linkedin|reddit|quora|amazon|ebay|aliexpress|etsy|walmart|homedepot)\.[a-z.]+$/i;
/** What is seldom the picture itself (a logo, a card with the title of the page on it): it is tried last. */
const SIGN = /(?:^|[/_.-])(?:logo|icon|favicon|sprite|avatar|banner|default|placeholder|ogp?|og-?image|opengraph|social|share|badge|button)s?(?:[/_.-]|\d|$)/i;

const hostOf = (address) => { try { return new URL(address).hostname; } catch { return ''; } };
const isPicture = (address) => /^https?:\/\//i.test(address || '') && !/\.svgz?(?:$|[?#])/i.test(address);

/** An address that is only good for a while: the picture would be gone tomorrow. */
const FOR_A_WHILE = /[?&](?:x-amz-[a-z-]+|signature|expires|oe|token)=/i;

/** One list out of several, without doubles, the unlikely ones last. */
export function inOrder(candidates) {
  const seen = new Set();
  const good = candidates.filter(({ url }) => isPicture(url) && !WALLED.test(hostOf(url)) && !seen.has(url) && seen.add(url));
  const sign = (one) => FOR_A_WHILE.test(one.url) || SIGN.test(one.url.replace(/^https?:\/\/[^/]+/i, ''));
  return [...good.filter((one) => !sign(one)), ...good.filter(sign)].slice(0, MAX_CANDIDATES);
}

const addressOf = (image) => (typeof image === 'string' ? image : image?.url || '');

/** The pictures in an answer of Tavily: first what its search for pictures found, then what stands on the pages it found. */
export function picturesOfTavily(data) {
  const results = Array.isArray(data?.results) ? data.results : [];
  const pages = new Map(results.flatMap((result) => (result?.images || []).map((image) => [addressOf(image), result])));
  const entry = (image, result) => ({ url: addressOf(image), page: result?.url || '', title: result?.title || image?.description || '' });
  return [
    ...(Array.isArray(data?.images) ? data.images : []).map((image) => entry(image, pages.get(addressOf(image)))),
    ...results.flatMap((result) => (result?.images || []).slice(0, 2).map((image) => entry(image, result)))
  ];
}

/** Pictures of a page whose file name holds a good part of what is looked for (of "Zamioculcas zamiifolia potted plant", not `plant` alone). */
function namedAfter(words, links) {
  const wanted = words.toLowerCase().match(/[a-z]{4,}/g) || [];
  const nameOf = (link) => { try { return decodeURIComponent(new URL(link).pathname.split('/').pop()).toLowerCase(); } catch { return ''; } };
  const lettersOf = (list) => list.join('').length;
  const hits = (Array.isArray(links) ? links : []).filter((link) => typeof link === 'string' && !/\.gif(?:$|\?)/i.test(link)).map((link) => [link, lettersOf(wanted.filter((word) => nameOf(link).includes(word)))]);
  return hits.filter(([, letters]) => letters && letters >= lettersOf(wanted) * 0.3).sort((one, other) => other[1] - one[1]).slice(0, 2).map(([link]) => link);
}

/** What the pages in an answer of TinyFish's reader show: the picture each names as its own, then what is named after the words. */
export function picturesOfPages(data, searched = [], words = '') {
  const placeOf = new Map(searched.map((result, i) => [result.url, i]));
  return (Array.isArray(data?.results) ? data.results : [])
    .map((page) => [placeOf.get(page?.url) ?? 99, page])
    .sort(([one], [other]) => one - other)
    .flatMap(([, page]) => [[page?.page_metadata?.og?.image, page?.page_metadata?.twitter?.image].flat().find(Boolean) || '', ...namedAfter(words, page?.image_links)]
      .map((url) => ({ url, page: page?.final_url || page?.url || '', title: page?.title || '' })));
}

export function createPictureFinder({ getConfig, getApiKeyForProvider, fetchImpl = (...args) => fetch(...args), serverUrl = DEFAULT_SERVER_API_URL }) {
  const post = async (address, body, signal, key = '') => {
    const response = await fetchImpl(address, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body), signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  };
  const searches = {
    tavily: async (words, key, signal) => picturesOfTavily(await post('/api/tavily-search', { query: words, topic: 'general', search_depth: 'basic', max_results: 5, include_images: true, include_image_descriptions: true, include_answer: false, include_raw_content: false, safe_search: true }, signal, key)),
    tinyfish: async (words, key, signal) => {
      const found = await post('/api/tinyfish-search', { query: words, domain_type: 'web' }, signal, key);
      const pages = (Array.isArray(found?.results) ? found.results : []).filter((one) => isPicture(one?.url) && !WALLED.test(hostOf(one.url))).slice(0, PAGES);
      if (!pages.length) return [];
      return picturesOfPages(await post('/api/tinyfish-fetch', { urls: pages.map((one) => one.url), page_metadata: true }, signal, key), pages, words);
    }
  };

  /** `{ link, width, height, page, title }`, or null when there is no such picture. Throws when it could not be looked for (no connection): that is no answer. */
  return async function findPicture(words) {
    const signal = AbortSignal.timeout(FIND_MS);
    const chosen = getSearchProvider(getConfig());
    let failure = null;
    let looked = false;
    for (const source of [chosen, chosen === 'tinyfish' ? 'tavily' : 'tinyfish']) {
      const key = getApiKeyForProvider(source);
      if (!key) continue;
      try {
        const candidates = inOrder(await searches[source](words, key, signal));
        const { picture = null } = candidates.length ? await post(`${serverUrl}/v1/pictures`, { candidates }, signal) : {};
        if (picture) return picture;
        looked = true;
      } catch (error) { failure = error; }
    }
    if (failure && !looked) throw failure;
    return null;
  };
}
