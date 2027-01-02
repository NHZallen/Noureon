// What the page says about each connector (its description, the one thing to know, the requests to try), in the language shown. One file for each
// language (data/connector-words/), fetched the first time the connectors are drawn in it and kept.

const LOADERS = Object.freeze({
  'zh-TW': () => import('../../../data/connector-words/zh-TW.js'),
  en: () => import('../../../data/connector-words/en.js'),
  fr: () => import('../../../data/connector-words/fr.js'),
  ru: () => import('../../../data/connector-words/ru.js'),
  es: () => import('../../../data/connector-words/es.js')
});

const languageOf = (language) => (LOADERS[language] ? language : 'en');
const loaded = new Map();
const loading = new Map();

/** The words of a language when they are here, else null. */
export const connectorWords = (language) => loaded.get(languageOf(language)) || null;

/** Fetches the words of a language: resolves the table ({ id: { description, note?, examples } }), or null when they could not be fetched (asked again next time). */
export function loadConnectorWords(language) {
  const key = languageOf(language);
  if (loaded.has(key)) return Promise.resolve(loaded.get(key));
  if (!loading.has(key)) {
    loading.set(key, LOADERS[key]()
      .then((module) => {
        loaded.set(key, module.default);
        return module.default;
      })
      .catch(() => null)
      .finally(() => loading.delete(key)));
  }
  return loading.get(key);
}

export const connectorDescription = (words, connector) => String(words?.[connector?.id]?.description || '');
/** What the open row says: the description, and the one thing to know before connecting (`note`), when there is one. */
export const connectorDetails = (words, connector, language) => [words?.[connector?.id]?.description, words?.[connector?.id]?.note].filter(Boolean).join(language === 'zh-TW' ? '' : ' ');
export const connectorExamples = (words, connector) => [...(words?.[connector?.id]?.examples || [])];
