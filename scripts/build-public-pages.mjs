// The public pages (docs/superpowers/specs/2026-10-08-public-pages-design.md): noureon.com/help, /terms, /privacy and /updates, made at build time
// as plain HTML files in dist/. They need no login and do not load the app. The words of the help center, the terms and the privacy policy are
// src/data/legal (sections with headings, in the five languages; the settings only link to these pages), the update notes are
// src/data/update-logs/entries.js, so nothing is kept twice.
// The look and the small scripts are two files outside the page (public/pages.css, public/pages.js): the content security policy
// allows no script written in the page.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

import i18n from '../src/data/i18n/index.js';
import { LEGAL } from '../src/data/legal/index.js';
import updateLogEntries from '../src/data/update-logs/entries.js';
import { loadUpdateTranslations } from '../src/data/update-logs/translations.js';
import { PRODUCT_VERSION } from '../src/data/version.js';
import { parseLogBlocks } from '../src/app/ui/updates/update-log-view.js';
import { HREFLANG, LANGUAGE_SLUGS } from '../src/data/language-addresses.js';

export const SITE = 'https://noureon.com';
export const LANGUAGES = Object.freeze(['zh-TW', 'en', 'fr', 'ru', 'es']);
const LANGUAGE_NAMES = Object.freeze({ 'zh-TW': '繁體中文', en: 'English', fr: 'Français', ru: 'Русский', es: 'Español' });
const WORDS = Object.freeze({
  'zh-TW': { goToApp: '前往 Noureon', index: '索引', currentVersion: '目前版本', toTop: '移至最上方' },
  en: { goToApp: 'Go to Noureon', index: 'Index', currentVersion: 'Current version', toTop: 'Back to top' },
  fr: { goToApp: 'Aller sur Noureon', index: 'Sommaire', currentVersion: 'Version actuelle', toTop: 'Haut de page' },
  ru: { goToApp: 'Перейти в Noureon', index: 'Содержание', currentVersion: 'Текущая версия', toTop: 'Наверх' },
  es: { goToApp: 'Ir a Noureon', index: 'Índice', currentVersion: 'Versión actual', toTop: 'Ir arriba' }
});
const UPDATES_TITLE = Object.freeze({
  'zh-TW': '更新紀錄',
  en: 'Update History',
  fr: 'Historique des mises à jour',
  ru: 'История обновлений',
  es: 'Historial de actualizaciones'
});
const GLOBE = '<svg class="pg-globe" viewBox="0 0 256 256" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M128,24A104,104,0,1,0,232,128,104.12,104.12,0,0,0,128,24Zm88,104a87.61,87.61,0,0,1-3.33,24H174.16a157.44,157.44,0,0,0,0-48h38.51A87.61,87.61,0,0,1,216,128ZM102,168H154a115.11,115.11,0,0,1-26,45A115.27,115.27,0,0,1,102,168Zm-3.9-16a140.84,140.84,0,0,1,0-48h59.88a140.84,140.84,0,0,1,0,48ZM40,128a87.61,87.61,0,0,1,3.33-24H81.84a157.44,157.44,0,0,0,0,48H43.33A87.61,87.61,0,0,1,40,128ZM154,88H102a115.11,115.11,0,0,1,26-45A115.27,115.27,0,0,1,154,88Zm52.33,0H170.71a135.28,135.28,0,0,0-22.3-45.6A88.29,88.29,0,0,1,206.37,88ZM107.59,42.4A135.28,135.28,0,0,0,85.29,88H49.63A88.29,88.29,0,0,1,107.59,42.4ZM49.63,168H85.29a135.28,135.28,0,0,0,22.3,45.6A88.29,88.29,0,0,1,49.63,168Zm98.78,45.6a135.28,135.28,0,0,0,22.3-45.6h35.66A88.29,88.29,0,0,1,148.41,213.6Z"/></svg>';

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const trimColon = (text) => text.replace(/[：:]\s*$/, '').trim();
// The languages of a page are written one after the other, the first is shown, the others are hidden: `render` gets the language and the attributes that say so.
// The page of one language (noureon.com/fr/help) holds that language alone.
const forLanguages = (languages) => (render) => languages.map((lang, index) => render(lang, `${index ? ' hidden' : ''} data-lang="${lang}" lang="${lang}"`)).join('');

/** The address of a page in a language ('' is the home page; no language: the address that follows the browser). */
export const addressOf = (path, lang) => (lang ? `/${LANGUAGE_SLUGS[lang]}${path}` : path || '/');

/** The links that tell a search engine the other addresses of a page: one for each language and the one for everyone else. */
export const alternateLinks = (path) => [
  ...LANGUAGES.map((lang) => `<link rel="alternate" hreflang="${HREFLANG[lang]}" href="${SITE}${addressOf(path, lang)}">`),
  `<link rel="alternate" hreflang="x-default" href="${SITE}${addressOf(path)}">`
].join('\n');

// The pages that are a document of sections (src/data/legal), and the update notes.
const documentPage = (key, path) => ({
  path,
  kind: 'doc',
  doc: key,
  title: (lang) => LEGAL[lang][key].title,
  body: (lang) => LEGAL[lang][key].intro[0]
});

export const PUBLIC_PAGES = Object.freeze({
  help: documentPage('help', '/help'),
  terms: documentPage('terms', '/terms'),
  privacy: documentPage('privacy', '/privacy'),
  updates: {
    path: '/updates',
    kind: 'updates',
    title: (lang) => UPDATES_TITLE[lang]
  }
});

/** A text split into its sentences, one paragraph each (the settings keep it as one run of words; the words are not changed). */
export const sentences = (text) => String(text).split(/(?<=。)|(?<=[.!?])\s+(?=[\p{Lu}¿¡])/u).map((part) => part.trim()).filter(Boolean);

// A style written in an old note is dropped: the pages carry their look in pages.css only.
const withoutInlineStyle = (html) => html.replace(/\sstyle=(?:'[^']*'|"[^"]*")/gi, '');

// The notes of every language: Traditional Chinese is the entry itself, the others are src/data/update-logs/{en,fr,ru,es}.js.
const translations = await loadUpdateTranslations();
const contentOf = (log, lang) => (lang === 'zh-TW' ? log.content : translations[lang]?.[log.version] || log.content);

// The notes of one version in one language, as HTML. The notes are trusted HTML kept in the repository (the app shows them the same way).
const renderNotes = (log, lang) => {
  let blocks = parseLogBlocks(contentOf(log, lang).map(withoutInlineStyle));
  // A first line that only says which release this is ("Noureon 17.7.0 release notes") repeats the version above it.
  if (blocks[0]?.type === 'heading' && blocks[0].html.includes(log.version)) blocks = blocks.slice(1);
  return blocks.map((block) => {
    if (block.type === 'heading') return `<h4 class="pg-sec">${trimColon(block.html)}</h4>`;
    if (block.type === 'paragraph') return `<p>${block.html}</p>`;
    return `<ul>${block.items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
  }).join('');
};

// One version: its number, its date and its link are the same in every language; the notes are written once for each language.
const renderVersion = (log, perLanguage) => {
  const id = `v${escapeHtml(log.version)}`;
  return `<article class="pg-ver" id="${id}"><h3><a class="pg-v" href="#${id}">${escapeHtml(log.version)}</a><time class="pg-d">${escapeHtml(log.date)}</time></h3>`
    + perLanguage((lang, attrs) => `<div class="pg-body"${attrs}>${renderNotes(log, lang)}</div>`)
    + '</article>';
};

// The versions grouped by the month of their date, newest first (the notes are in that order already). A date is "2025-10-8" in the oldest notes.
const monthOf = (log) => {
  const [year, month] = String(log.date).split('-');
  return `${year}-${String(month).padStart(2, '0')}`;
};
export const groupByMonth = (logs) => {
  const months = [];
  for (const log of logs) {
    const key = monthOf(log);
    const last = months[months.length - 1];
    if (last && last.key === key) last.logs.push(log);
    else months.push({ key, logs: [log] });
  }
  return months;
};

const description = (page, lang) => {
  if (page.kind !== 'doc') return `${page.title(lang)} · Noureon`;
  const first = page.body(lang) || page.title(lang);
  return first.length > 160 ? `${first.slice(0, 157)}...` : first;
};

// A document: the date, the introduction, a list of its sections, then each section with its heading, its paragraphs and its lists. The ids of the
// sections carry the language, because every language is in the page.
const renderDocumentBody = (page, perLanguage) => `<div class="pg-col">${perLanguage((lang, attrs) => {
  const doc = LEGAL[lang][page.doc];
  const anchor = (section) => `${lang}-${page.doc}-${section.id}`;
  const blocks = (list) => list.map((block) => (Array.isArray(block)
    ? `<ul>${block.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
    : `<p>${escapeHtml(block)}</p>`)).join('');
  return `<div class="pg-text pg-doc"${attrs}>`
    + `<p class="pg-updated">${escapeHtml(doc.updated)}</p>`
    + doc.intro.map((part) => `<p>${escapeHtml(part)}</p>`).join('')
    + `<nav class="pg-doc-toc" aria-label="${escapeHtml(WORDS[lang].index)}"><p class="pg-doc-toc-title">${escapeHtml(WORDS[lang].index)}</p><ol>${doc.sections.map((section) => `<li><a href="#${anchor(section)}">${escapeHtml(section.h)}</a></li>`).join('')}</ol></nav>`
    + doc.sections.map((section) => `<section class="pg-doc-sec" id="${anchor(section)}"><h2>${escapeHtml(section.h)}</h2>${blocks(section.blocks)}</section>`).join('')
    + '</div>';
})}</div>`;

// The index of the update notes: years, the months of a year, and the versions of a month, each level folding open and shut (pages.js does the folding and keeps
// the month in view open). It is meant to stay usable as the notes grow: only one year and one month are open at a time. At the side of the page on a wide window;
// on a narrow one the same index opens as a sheet from the bar that sticks to the top of the window (pages.js copies it into the sheet).
// The first year and the first month are written open; a reader without script gets every fold open (see pages.css).
const monthIndex = (month, open) => `<div class="pg-im${open ? ' is-open' : ''}"><div class="pg-im-row"><a class="pg-im-a" href="#m${month.key}">${month.key}</a>`
  + `<span class="pg-im-n">${month.logs.length}</span>`
  + `<button type="button" class="pg-im-t" aria-expanded="${open}" aria-label="${month.key}"><i class="pg-chev" aria-hidden="true"></i></button></div>`
  + `<div class="pg-fold"><div class="pg-fold-in"><p class="pg-iv">${month.logs.map((log) => `<a href="#v${escapeHtml(log.version)}" data-month="m${month.key}">${escapeHtml(log.version)}</a>`).join('')}</p></div></div></div>`;

const renderIndex = (months) => {
  const years = [];
  for (const month of months) {
    const year = month.key.slice(0, 4);
    const last = years[years.length - 1];
    if (last && last.key === year) last.months.push(month);
    else years.push({ key: year, months: [month] });
  }
  return '<div class="pg-idx">' + years.map((year, yearIndex) => `<section class="pg-iy${yearIndex ? '' : ' is-open'}">`
    + `<button type="button" class="pg-iy-h" aria-expanded="${!yearIndex}"><span>${year.key}</span><i class="pg-chev" aria-hidden="true"></i></button>`
    + `<div class="pg-fold"><div class="pg-fold-in">${year.months.map((month, monthIndexInYear) => monthIndex(month, !yearIndex && !monthIndexInYear)).join('')}</div></div></section>`).join('') + '</div>';
};

const renderUpdatesBody = (perLanguage) => {
  const months = groupByMonth(updateLogEntries);
  const index = renderIndex(months);
  const list = months.map((month) => `<section class="pg-month" id="m${month.key}"><h2>${month.key}</h2>${month.logs.map((log) => renderVersion(log, perLanguage)).join('')}</section>`).join('');
  // The bar of the index sticks to the top of the window when the page is scrolled (on a narrow window); the sheet of the index opens under it.
  const bar = `<div class="pg-stick"><span class="pg-cur" id="pg-cur">${months[0].key}</span>`
    + `<button type="button" class="pg-ix-btn" aria-expanded="false" aria-controls="pg-sheet">${perLanguage((lang, attrs) => `<span${attrs}>${escapeHtml(WORDS[lang].index)}</span>`)}</button>`
    + '<div class="pg-sheet" id="pg-sheet"></div></div>';
  const side = `<nav class="pg-toc" aria-label="Index">${perLanguage((lang, attrs) => `<p class="pg-toc-title"${attrs}>${escapeHtml(WORDS[lang].index)}</p>`)}${index}</nav>`;
  return `${bar}<div class="pg-split"><div class="pg-logs">${list}</div>${side}</div>`;
};

/** The HTML of one page. Every language is in the page (the first is shown, the others hidden) so that a reader without script and a search engine still get the words. */
export function renderPublicPage(name, only = '') {
  const page = PUBLIC_PAGES[name];
  if (!page) throw new Error(`Unknown public page: ${name}`);
  if (only && !LANGUAGES.includes(only)) throw new Error(`Unknown language: ${only}`);
  const first = only || LANGUAGES[0];
  const perLanguage = forLanguages(only ? [only] : LANGUAGES);
  const options = LANGUAGES.map((lang) => `<option value="${lang}"${lang === only ? ' selected' : ''}>${LANGUAGE_NAMES[lang]}</option>`).join('');
  const header = '<header class="pg-header"><a class="pg-brand" href="/"><img class="pg-mark" src="/icon-192.png" width="26" height="26" alt=""><span class="pg-name">Noureon</span></a><div class="pg-tools">'
    + `<label class="pg-lang">${GLOBE}<select id="pg-lang" aria-label="Language">${options}</select></label>`
    + perLanguage((lang, attrs) => `<a class="pg-go" href="/"${attrs} data-title="${escapeHtml(page.title(lang))} · Noureon" data-description="${escapeHtml(description(page, lang))}">${escapeHtml(WORDS[lang].goToApp)}</a>`)
    + '</div></header>';
  const hero = `<div class="pg-hero">${perLanguage((lang, attrs) => `<h1${attrs}>${escapeHtml(page.title(lang))}</h1>`)}`
    + (page.kind === 'updates'
      ? `<p class="pg-meta">${perLanguage((lang, attrs) => `<span${attrs}>${escapeHtml(WORDS[lang].currentVersion)} <b>${escapeHtml(PRODUCT_VERSION)}</b></span>`)}</p>`
      : '')
    + '</div>';
  const footLinks = Object.entries(PUBLIC_PAGES).map(([key, other]) => perLanguage((lang, attrs) => `<a href="${addressOf(other.path, only)}"${attrs}${key === name ? ' aria-current="page"' : ''}>${escapeHtml(other.title(lang))}</a>`)).join('');
  const footer = `<footer class="pg-footer"><nav class="pg-links">${footLinks}</nav>`
    + perLanguage((lang, attrs) => `<p class="pg-support"${attrs}>${escapeHtml(i18n[lang].supportEmail)}: <a href="mailto:support@noureon.com">support@noureon.com</a></p>`)
    + '</footer>';
  return `<!doctype html>
<html lang="${first}"${only ? ` data-page-lang="${only}" data-page-path="${page.path}"` : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title(first))} · Noureon</title>
<meta name="description" content="${escapeHtml(description(page, first))}">
<link rel="canonical" href="${SITE}${addressOf(page.path, only)}">
${alternateLinks(page.path)}
<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
<link rel="stylesheet" href="/pages.css">
<script src="/theme-init.js"></script>
</head>
<body class="pg-${page.kind}">
${header}
<main class="pg-main">${hero}${page.kind === 'updates' ? renderUpdatesBody(perLanguage) : renderDocumentBody(page, perLanguage)}</main>
${footer}
<button type="button" class="pg-up">${perLanguage((lang, attrs) => `<span class="pg-sr"${attrs}>${escapeHtml(WORDS[lang].toTop)}</span>`)}<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="m6 14.5 6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
<script src="/pages.js" defer></script>
</body>
</html>
`;
}

// What a search engine shows under the home page in each language, and the two lines of the page while the app loads (the same words as public/startup-language.js).
const HOME_HEAD = Object.freeze({
  'zh-TW': { description: '讓多個頂尖模型一起辯論你的問題；關掉分頁也會繼續進行的深度研究；做好就能下載的檔案。使用你自己的 API 金鑰，開放原始碼。', loading: ['正在準備工作空間', '請稍候'] },
  en: { description: 'A council of top models that debate your question, deep research that keeps running after you close the tab, and files ready to download. Bring your own API key. Open source.', loading: ['Getting your workspace ready', 'One moment'] },
  fr: { description: 'Un conseil des meilleurs modèles qui débattent de votre question, une recherche approfondie qui continue après la fermeture de l’onglet, et des fichiers prêts à télécharger. Avec votre propre clé API. Open source.', loading: ['Préparation de votre espace de travail', 'Un instant'] },
  ru: { description: 'Совет лучших моделей, которые обсуждают ваш вопрос, глубокое исследование, которое продолжается после закрытия вкладки, и готовые к скачиванию файлы. Со своим API-ключом. Открытый исходный код.', loading: ['Подготовка рабочего пространства', 'Минутку'] },
  es: { description: 'Un consejo de los mejores modelos que debaten tu pregunta, una investigación a fondo que sigue aunque cierres la pestaña y archivos listos para descargar. Con tu propia clave de API. Código abierto.', loading: ['Preparando tu espacio de trabajo', 'Un momento'] }
});

/** The home page of one language: the built index.html with the words of its head (and of the loading page) in that language, and its own address. */
export function renderHomePage(indexHtml, lang) {
  const { description: text, loading } = HOME_HEAD[lang];
  const address = `${SITE}${addressOf('', lang)}`;
  const replace = (html, pattern, value) => {
    if (!pattern.test(html)) throw new Error(`index.html has no ${pattern} for the home page of a language`);
    return html.replace(pattern, (found, before, after) => `${before}${value}${after}`);
  };
  let html = indexHtml;
  html = replace(html, /(<html lang=")[^"]*(")/, lang);
  for (const name of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
    html = replace(html, new RegExp(`(<meta ${name} content=")[^"]*(")`), escapeHtml(text));
  }
  html = replace(html, /(<link rel="canonical" href=")[^"]*(")/, address);
  html = replace(html, /(<meta property="og:url" content=")[^"]*(")/, address);
  html = replace(html, /(<h1 id="startup-skeleton-title"[^>]*>)[^<]*(<)/, escapeHtml(loading[0]));
  html = replace(html, /(<span class="startup-skeleton__message-label">)[^<]*(<)/, escapeHtml(loading[1]));
  return html;
}

export async function buildPublicPages(outDir = new URL('../dist/', import.meta.url)) {
  await mkdir(outDir, { recursive: true });
  const names = Object.keys(PUBLIC_PAGES);
  for (const name of names) await writeFile(new URL(`${name}.html`, outDir), renderPublicPage(name));
  for (const lang of LANGUAGES) {
    const folder = new URL(`${LANGUAGE_SLUGS[lang]}/`, outDir);
    await mkdir(folder, { recursive: true });
    for (const name of names) await writeFile(new URL(`${name}.html`, folder), renderPublicPage(name, lang));
  }
  return names;
}

/** The home page of every language, made of the index.html the application was built into. */
export async function buildHomePages(outDir = new URL('../dist/', import.meta.url)) {
  const indexHtml = await readFile(new URL('index.html', outDir), 'utf8');
  for (const lang of LANGUAGES) await writeFile(new URL(`${LANGUAGE_SLUGS[lang]}.html`, outDir), renderHomePage(indexHtml, lang));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const names = await buildPublicPages();
  await buildHomePages();
  console.log(`Public pages written: ${names.map((name) => `${name}.html`).join(', ')}`);
}
