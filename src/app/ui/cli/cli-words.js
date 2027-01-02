// What the store says about each command tool (its description and the one thing to know before using it), in the language shown. One file for each language
// (data/cli-words/), fetched the first time the tools are drawn in it and kept.

const LOADERS = Object.freeze({
  'zh-TW': () => import('../../../data/cli-words/zh-TW.js'),
  en: () => import('../../../data/cli-words/en.js'),
  fr: () => import('../../../data/cli-words/fr.js'),
  ru: () => import('../../../data/cli-words/ru.js'),
  es: () => import('../../../data/cli-words/es.js')
});

const languageOf = (language) => (LOADERS[language] ? language : 'en');
const loaded = new Map();
const loading = new Map();

/** The words of a language when they are here, else null. */
export const cliWords = (language) => loaded.get(languageOf(language)) || null;

/** Fetches the words of a language: resolves the table ({ id: { description, note? } }), or null when they could not be fetched (asked again next time). */
export function loadCliWords(language) {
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

export const cliDescription = (words, tool) => String(words?.[tool?.id]?.description || '');
/** What the open row says: the description, and the one thing to know before using it (`note`), when there is one. */
export const cliDetails = (words, tool, language) => [words?.[tool?.id]?.description, words?.[tool?.id]?.note].filter(Boolean).join(language === 'zh-TW' ? '' : ' ');
