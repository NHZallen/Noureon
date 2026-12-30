// Writes into the page of a build which files the application starts with (`data-app-files` of the cover), run by `npm run build` before the pages of the languages and the mark of the service worker are made.
// Without it the browser finds them out one step after the other (the entry, then who is signed in, then the chat page, then some fifty small pieces of it), and each step waits for the one before: after a new
// version that was most of the time the cover stayed. public/startup-language.js starts fetching them at once for a person who comes back to a workspace; the service worker keeps them ahead of the next visit.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ROOTS = [
  'src/app/auth/supabase-client.js', 'src/app/auth/supabase-auth-bridge.js', 'src/data/i18n.js', 'src/data/astras-data.js', 'src/data/version.js', 'virtual:language-packs',
  'src/app/chat-app.js', 'src/app/runtime/shell/shell.js',
  // (Small pieces that are asked for as the page opens; one that is missing here is only fetched a little later.)
  'src/styles/rail.css', 'src/styles/shortcuts.css', 'src/app/ui/user-avatar/user-avatar.js', 'src/app/ui/browser-agent/browser-agent-menu.js', 'local-key-notice.js', 'keys-arrived.js', 'cloud-delete-lifecycle.js',
  'kernel/folder-ui-state.js', 'messages/ask-about-picture.js', 'memory-notes/memory-reply-line.js', 'src/styles/project-crumb.css', 'src/styles/browser-agent-settings.css'
];
// (Shared by two pieces, so the build knows it by the name of its file only.)
const ROOT_NAMES = new Set(['supabase-auth-bridge']);
// The features the shell starts by themselves once it is there. What they need is fetched ahead; the small files that start them are not: the screen does not wait for them, and on a slow
// connection and a phone's processor they pushed back what it does wait for (measured 2026-12-30: shown about 0.45 s sooner; scripts/perf/startup/startup.mjs).
const STARTED = /(?:^|\/)start-[a-z-]+\.js$/;

/** The scripts and styles (with their leading slash) the application loads until it can be used, without the ones the page names already. */
export function appFilesOf(manifest) {
  const closure = (key, seen) => {
    const entry = manifest[key];
    if (!entry || seen.has(key)) return seen;
    seen.add(key);
    (entry.imports || []).forEach((imported) => closure(imported, seen));
    return seen;
  };
  const entry = new Set();
  Object.keys(manifest).filter((key) => manifest[key].isEntry).forEach((key) => closure(key, entry));
  const wanted = new Set();
  const sourceOf = (key) => manifest[key].src || key;
  for (const key of Object.keys(manifest)) if (ROOTS.some((root) => sourceOf(key).endsWith(root)) || ROOT_NAMES.has(manifest[key].name) || STARTED.test(sourceOf(key))) closure(key, wanted);
  const files = new Set();
  for (const key of wanted) {
    if (entry.has(key) || STARTED.test(sourceOf(key))) continue;
    for (const file of [manifest[key].file, ...(manifest[key].css || [])]) if (/\.(?:js|css)$/.test(file || '')) files.add(`/${file}`);
  }
  return [...files];
}

/** The file of the words of each language, `zh-TW=/assets/texts-zh-TW-….js …`: the page fetches the one it starts in (scripts/language-split.mjs cuts them). */
export function textFilesOf(manifest) {
  const files = Object.values(manifest).map((entry) => /^assets\/texts-(zh-TW|en|fr|ru|es)-[\w-]{8}\.js$/.exec(entry.file || '')).filter(Boolean);
  return [...new Map(files.map((match) => [match[1], `/${match[0]}`]))].map(([language, file]) => `${language}=${file}`);
}

const HEAD_FILES = /(\s(?:src|href)=")(\/(?:navigation-mark|theme-init|startup-language)\.js|\/home\.css)(")/g;

/** The small files the page waits for before it shows anything have no mark of their own in their name: they get one as `?v=`, so that they are kept (vercel.json, public/service-worker.js) and not asked for at every visit. */
export const withFileMarks = (html, read) => html.replace(HEAD_FILES, (_all, before, file, after) => `${before}${file}?v=${createHash('sha256').update(read(file)).digest('hex').slice(0, 10)}${after}`);

/** The page with the list in it. */
export function withAppFiles(html, files, texts = []) {
  if ((html.match(/<main data-startup-skeleton /g) || []).length !== 1) throw new Error('The page has no place for the list of the files of the application.');
  if (files.some((file) => !/^\/assets\/[\w.-]+$/.test(file))) throw new Error('A file of the application has a name that cannot be written into the page.');
  if (texts.some((text) => !/^[\w-]+=\/assets\/[\w.-]+$/.test(text))) throw new Error('A file of the words of a language has a name that cannot be written into the page.');
  return html.replace('<main data-startup-skeleton ', `<main data-startup-skeleton data-app-files="${files.join(' ')}"${texts.length ? ` data-app-texts="${texts.join(' ')}"` : ''} `);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = process.argv[2] || 'dist';
  const manifest = JSON.parse(readFileSync(`${dist}/build-manifest.json`, 'utf8'));
  const files = appFilesOf(manifest);
  const texts = textFilesOf(manifest);
  if (files.length < 10) throw new Error(`Only ${files.length} files of the application were found in the build.`);
  if (texts.length !== 5) throw new Error(`The words of ${texts.length} languages were found in the build, not of five.`);
  const page = withFileMarks(withAppFiles(readFileSync(`${dist}/index.html`, 'utf8'), files, texts), (file) => readFileSync(`${dist}${file}`));
  if ((page.match(/\.(?:js|css)\?v=[0-9a-f]{10}"/g) || []).length !== 4) throw new Error('The files the page starts with did not get their marks.');
  writeFileSync(`${dist}/index.html`, page);
  console.log(`The page names the ${files.length} files the application starts with`);
}
