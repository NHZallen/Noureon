// The address of each language (docs/superpowers/specs/2026-10-08-public-pages-design.md, the section of 2026-12-23): noureon.com/fr, noureon.com/fr/help...
// A search engine keeps one language for one address, so each language has its own and says which the others are (hreflang). The address without a language
// (noureon.com/, /help) is the one that follows the browser. No imports, no browser globals: the build and the app both load it.
export const LANGUAGE_SLUGS = Object.freeze({ 'zh-TW': 'zh-tw', en: 'en', fr: 'fr', ru: 'ru', es: 'es' });
// What a search engine is told each address is for. `zh`: the only Chinese there is is for every reader of Chinese.
export const HREFLANG = Object.freeze({ 'zh-TW': 'zh', en: 'en', fr: 'fr', ru: 'ru', es: 'es' });

/** The language of an address (`/fr`, `/fr/help`), or '' when the address names none. */
export function languageOfPath(pathname) {
  const first = String(pathname || '').split('/')[1] || '';
  return Object.keys(LANGUAGE_SLUGS).find((language) => LANGUAGE_SLUGS[language] === first.toLowerCase()) || '';
}
