// Finding a picture on the web for an interactive panel (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §8 and §23). The search is made with the person's own key at the
// source chosen in Settings, and at the other one when that has none. Then our server looks which of the pictures are really there, and gives a link to it: the sites the pictures are
// on never see the person. Loaded with the first picture.
//
// Tavily searches for pictures itself. TinyFish does not: there the pages are searched, and our server takes the picture each page names as its own, or one on it whose file is named
// after what is looked for (server/page-pictures.js). Pages that let no server in are read by TinyFish, which takes several seconds: only when nothing else was found.

import { isPictureAddress, isUnlikely, isWalled, namedAfter } from '../../../shared/apps/picture-choice.js';
import { getSearchProvider } from '../kernel/search-provider.js';
import { DEFAULT_SERVER_API_URL } from '../server-reply/server-url.js';

const FIND_MS = 25_000;
const MAX_CANDIDATES = 12;
const PAGES = 9;
/** So many are read by TinyFish when our server came home with nothing. */
const READ = 6;

/** One list out of several, without doubles, the unlikely ones last. */
export function inOrder(candidates) {
  const seen = new Set();
  const good = candidates.filter(({ url }) => isPictureAddress(url) && !isWalled(url) && !seen.has(url) && seen.add(url));
  return [...good.filter((one) => !isUnlikely(one.url)), ...good.filter((one) => isUnlikely(one.url))].slice(0, MAX_CANDIDATES);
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
  /** What our server finds of these: pictures, or pages it looks for a picture in. */
  const choose = async (words, candidates, signal) => (candidates.length ? (await post(`${serverUrl}/v1/pictures`, { words, candidates }, signal)).picture || null : null);
  const pagesOf = (found, most) => (Array.isArray(found?.results) ? found.results : []).filter((one) => /^https?:\/\//i.test(one?.url || '') && !isWalled(one.url) && !/\.pdf(?:$|[?#/])/i.test(one.url)).slice(0, most).map((one) => ({ page: one.url, title: one.title || '' }));
  const searches = {
    tavily: async (words, key, signal) => {
      const found = await post('/api/tavily-search', { query: words, topic: 'general', search_depth: 'basic', max_results: 5, include_images: true, include_image_descriptions: true, include_answer: false, include_raw_content: false, safe_search: true }, signal, key);
      return choose(words, [...inOrder(picturesOfTavily(found)).slice(0, MAX_CANDIDATES - 3), ...pagesOf(found, 3)], signal);
    },
    tinyfish: async (words, key, signal) => {
      const pages = pagesOf(await post('/api/tinyfish-search', { query: words, domain_type: 'web' }, signal, key), PAGES);
      const picture = await choose(words, pages, signal);
      if (picture || !pages.length) return picture;
      const read = await post('/api/tinyfish-fetch', { urls: pages.slice(0, READ).map((one) => one.page), page_metadata: true }, signal, key);
      return choose(words, inOrder(picturesOfPages(read, pages.map((one) => ({ url: one.page })), words)), signal);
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
        const picture = await searches[source](words, key, signal);
        if (picture) return picture;
        looked = true;
      } catch (error) { failure = error; }
    }
    if (failure && !looked) throw failure;
    return null;
  };
}
