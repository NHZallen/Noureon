// The pictures from the web of the answers on this page: which words are looked for, which picture each gets, and keeping it with the message (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md,
// §23 and §27). In one answer no two things get the same picture.

import { MAX_PICTURES, findMark, pictureOf, picturesKept, picturesLookedFor, withPicture } from '../../../shared/apps/app-state.js';
import { SEARCH_PROVIDERS, getSearchProvider } from '../kernel/search-provider.js';

/** A search with Tavily takes one of the person's credits, so an answer makes fewer of them; TinyFish's are free. */
const MAX_PAID_PICTURES = 6;
const load = () => Promise.all([import('./panel-pictures.js'), import('./picture-chooser.js')]).then(([finder, chooser]) => ({ ...finder, ...chooser }));

/** `find(element)`: the message an element of the chat shows; `askedIn(element)`: { modelInfo, question } of its answer. */
export function createAnswerPictures({ find, askedIn, saveSoon, getConfig, getApiKeyForProvider, streamApiCall, loadFinder = load, now, logger }) {
  /** What is being looked for, by the element of the answer: while it is still being written there is no message yet to keep it with. */
  const looking = new WeakMap();
  /** The same by the message, once it is one: an answer that is drawn anew has another element. */
  const lookingFor = new Map();
  const searchesOf = (element) => {
    const id = element.__astraRenderedMessage?.id;
    const searches = looking.get(element) || lookingFor.get(id) || new Map();
    looking.set(element, searches);
    if (id) lookingFor.set(id, searches);
    return searches;
  };

  /** The same words are looked for once on this page, whichever answer they stand in: a promise of the pictures that show it, the best first. */
  const everywhere = new Map();
  let tools = null;
  const search = async (words, element) => {
    tools ||= loadFinder().then(({ createPictureFinder, createPictureChooser }) => ({ findPictures: createPictureFinder({ getConfig, getApiKeyForProvider }), chooser: createPictureChooser({ getConfig, getApiKeyForProvider, streamApiCall, now, logger }) }));
    const { findPictures, chooser } = await tools;
    const { modelInfo, question } = askedIn(element);
    const rounds = findPictures(words, { look: chooser.canLook(modelInfo) });
    for (;;) {
      const { value: found, done } = await chooser.bringing(() => rounds.next());
      if (done) return [];
      const fit = await chooser.choose({ find: words, found, modelInfo, question });
      if (fit.length) { void rounds.return(); return fit; }
    }
  };

  const keepPictures = (element) => {
    const found = find(element);
    if (!found || !looking.has(element)) return;
    const searches = searchesOf(element);
    let state = found.message.metadata?.uiState;
    for (const [words, one] of searches) if (one.over && !pictureOf(state, words)) state = withPicture(state, words, one.picture, now());
    if (state === found.message.metadata?.uiState) return;
    found.message.metadata = { ...(found.message.metadata || {}), uiState: state };
    if (element.__astraRenderedMessage !== found.message) element.__astraRenderedMessage.metadata = found.message.metadata;
    saveSoon();
  };

  // `detail`: { element, find, look }. `detail.found` is then a promise of what there is ({ link, … }), or of null; `detail.none` says that there can be none (no search key, or enough
  // has been looked for). With `look: false` only what is looked for already is told.
  const picture = ({ detail }) => {
    const { element } = detail;
    const words = findMark(detail.find);
    const source = [getSearchProvider(getConfig()), ...SEARCH_PROVIDERS].find((name) => getApiKeyForProvider(name));
    const searches = searchesOf(element);
    if (!searches.has(words)) {
      const looked = new Set([...searches.keys(), ...picturesLookedFor(element.__astraRenderedMessage?.metadata?.uiState)]);
      detail.none = !source || looked.size >= (source === 'tavily' ? MAX_PAID_PICTURES : MAX_PICTURES);
      if (!words || detail.none || detail.look === false) return;
      if (!everywhere.has(words)) everywhere.set(words, search(String(detail.find).replace(/\s+/g, ' ').trim().slice(0, 160), element));
      const one = { over: false, picture: null, found: null };
      searches.set(words, one);
      one.found = everywhere.get(words).then((fit) => {
        const taken = new Set([...searches].filter(([other]) => other !== words).map(([, { picture: theirs }]) => theirs?.link));
        for (const kept of picturesKept(element.__astraRenderedMessage?.metadata?.uiState)) if (kept.find !== words) taken.add(kept.link);
        one.over = true;
        one.picture = fit.find(({ link }) => !taken.has(link)) || null;
        keepPictures(element);
        return one.picture;
      }).catch((error) => {
        // It could not be looked for: that is no answer, and it may be looked for again another time.
        everywhere.delete(words);
        searches.delete(words);
        logger.warn?.('A picture for a panel could not be looked for.', error);
        return null;
      });
    }
    detail.found = searches.get(words).found;
  };

  return { picture, settled: ({ target }) => keepPictures(target) };
}
