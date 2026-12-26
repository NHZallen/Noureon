// The update notes in the other languages. src/data/update-logs/entries.js is the notes in Traditional Chinese (the source); en.js, fr.js, ru.js and es.js
// each hold `{ "<version>": [the same list of strings, translated] }` for every version that has notes. A note without a translation is shown in Traditional
// Chinese. Each file is loaded only when it is asked for (the new-version window in the language of the app, the public page /updates in all of them).
// The notes of versions before 18.0.0 are in older/ (one file was too big to load for one new version): loaded only when one of them is asked for.

export const UPDATE_LOG_LANGUAGES = Object.freeze(['en', 'fr', 'ru', 'es']);

// (Where the older notes are is said by each language's own file: the names of those files stay out of the chat page.)
const LOADERS = Object.freeze({
  en: () => import('./en.js'),
  fr: () => import('./fr.js'),
  ru: () => import('./ru.js'),
  es: () => import('./es.js')
});

const read = async (load) => {
  try {
    return await load();
  } catch {
    return {};
  }
};

/** The translated notes of one language: `{ version: [strings] }`, or `{}` for Traditional Chinese or a language that has none (or when a file cannot be loaded). With `versions`, the older file is left alone when the newer one has all of them. */
export async function loadUpdateTranslation(language, versions) {
  if (!LOADERS[language]) return {};
  const recent = await read(LOADERS[language]);
  const notes = recent.default || {};
  if (!recent.older || versions?.every((version) => notes[version])) return notes;
  return { ...notes, ...(await read(recent.older)).default };
}

/** All the translations: `{ en: {...}, fr: {...}, ru: {...}, es: {...} }`. */
export async function loadUpdateTranslations() {
  const entries = await Promise.all(UPDATE_LOG_LANGUAGES.map(async (language) => [language, await loadUpdateTranslation(language)]));
  return Object.fromEntries(entries);
}

/** The notes with the text of `language` in place of the Traditional Chinese one (versions without a translation stay as they are). */
export async function localizeUpdateLogs(logs, language) {
  const translation = await loadUpdateTranslation(language, logs.filter((log) => log.content.length).map((log) => log.version));
  return logs.map((log) => (translation[log.version] ? { ...log, content: translation[log.version] } : log));
}
