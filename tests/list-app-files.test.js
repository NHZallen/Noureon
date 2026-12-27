import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import { appFilesOf, textFilesOf, withAppFiles, withFileMarks } from '../scripts/list-app-files.mjs';
import { STARTUP_STEPS, setStartupProgress } from '../src/app/bootstrap/startup-progress.js';

const MANIFEST = {
  'index.html': { file: 'assets/index-a.js', isEntry: true, css: ['assets/index-a.css'], imports: ['_shared.js'], dynamicImports: ['src/app/chat-app.js'] },
  '_shared.js': { file: 'assets/shared-a.js' },
  'src/app/chat-app.js': { file: 'assets/chat-app-a.js', css: ['assets/chat-app-a.css'], imports: ['_shared.js'] },
  'src/app/runtime/shell/shell.js': { file: 'assets/shell-a.js', imports: ['_shared.js', '_message-list.js'] },
  '_message-list.js': { file: 'assets/message-list-a.js' },
  'src/app/runtime/projects/start-projects.js': { file: 'assets/start-projects-a.js', imports: ['_projects.js'] },
  '_projects.js': { file: 'assets/projects-a.js' },
  '_bridge.js': { file: 'assets/supabase-auth-bridge-a.js', name: 'supabase-auth-bridge' },
  'src/app/ui/pdf/preview.js': { file: 'assets/preview-a.js' }
};

test('the page names what the application starts with: the chat page, the shell, what they need and what starts by itself; not the entry, and not what is opened later', () => {
  assert.deepEqual(appFilesOf(MANIFEST).sort(), ['/assets/chat-app-a.css', '/assets/chat-app-a.js', '/assets/message-list-a.js', '/assets/projects-a.js', '/assets/shell-a.js', '/assets/start-projects-a.js', '/assets/supabase-auth-bridge-a.js']);
});

test('the list is written into the page once; a page without its place, or a strange name, stops the build', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(withAppFiles(page, ['/assets/a-1.js', '/assets/a-1.css']), /<main data-startup-skeleton data-app-files="\/assets\/a-1\.js \/assets\/a-1\.css" aria-/);
  assert.throws(() => withAppFiles('<main>', ['/assets/a.js']), /no place/);
  assert.throws(() => withAppFiles(page, ['/assets/"><script>.js']), /name that cannot/);
});

test('the words of the five languages are named with their language, and the small files the page waits for get a mark that follows what is in them', () => {
  const manifest = Object.fromEntries(['zh-TW', 'en', 'fr', 'ru', 'es'].map((language) => [`_${language}`, { file: `assets/texts-${language}-Ab_1-2cd.js` }]));
  assert.deepEqual(textFilesOf({ ...manifest, other: { file: 'assets/shell-Ab12cd34.js' } }), ['zh-TW=/assets/texts-zh-TW-Ab_1-2cd.js', 'en=/assets/texts-en-Ab_1-2cd.js', 'fr=/assets/texts-fr-Ab_1-2cd.js', 'ru=/assets/texts-ru-Ab_1-2cd.js', 'es=/assets/texts-es-Ab_1-2cd.js']);
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(withAppFiles(page, ['/assets/a-1.js'], ['en=/assets/texts-en-1.js']), /data-app-files="\/assets\/a-1\.js" data-app-texts="en=\/assets\/texts-en-1\.js" /);
  assert.throws(() => withAppFiles(page, ['/assets/a-1.js'], ['en="><script>']), /name that cannot/);
  const marked = (body) => withFileMarks(page, () => body).match(/\/(?:navigation-mark|theme-init|startup-language|home)\.(?:js|css)\?v=[0-9a-f]{10}"/g);
  assert.equal(marked('one').length, 4);
  assert.notDeepEqual(marked('one'), marked('two'));
  // The site keeps an address with a mark for good (and asks for the plain one every time, as before).
  const rule = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).headers.find((entry) => entry.has?.some((has) => has.type === 'query' && has.key === 'v'));
  assert.match(rule.headers[0].value, /immutable/);
  for (const [file] of marked('one').map((address) => /[\w.-]+(?=\?)/.exec(address))) assert.ok(rule.source.includes(file), file);
});

const runStart = (values, languages = ['en']) => {
  const links = [];
  const style = new Map();
  const cover = { className: '', getAttribute: (name) => ({ 'data-app-files': '/assets/a.js /assets/b.css', 'data-app-texts': 'en=/assets/texts-en-1.js zh-TW=/assets/texts-zh-TW-1.js' })[name] || null, style: { setProperty: (key, value) => style.set(key, value), getPropertyValue: (key) => style.get(key) || '' } };
  const entries = Object.entries(values);
  const context = {
    localStorage: { length: entries.length, key: (index) => entries[index][0], getItem: (key) => values[key] ?? null },
    navigator: { languages }, location: { pathname: '/' },
    document: { querySelector: (query) => (query === '[data-startup-skeleton]' ? cover : null), getElementById: () => null, createElement: () => ({}), head: { appendChild: (link) => links.push(link) } }
  };
  vm.runInNewContext(readFileSync(new URL('../public/startup-language.js', import.meta.url), 'utf8'), context);
  return { links, cover, progress: () => Number(style.get('--startup-progress') || 0) };
};

test('someone who comes back to a workspace: the files are fetched at once, and the bar counts them as they come, also one that fails', () => {
  const { links, progress } = runStart({ noureon_workspace_hint: '1' });
  assert.deepEqual(links.map((link) => [link.rel, link.as, link.href, link.crossOrigin]), [['modulepreload', undefined, '/assets/a.js', ''], ['preload', 'style', '/assets/b.css', ''], ['modulepreload', undefined, '/assets/texts-en-1.js', '']]);
  links[0].onload();
  const first = progress();
  assert.ok(first > 0.2 && first < 0.5);
  links[1].onerror();
  links[2].onload();
  assert.ok(progress() > first && progress() <= 0.55);
});

test('the words that are fetched ahead are those of the language the app will start in (the same rule as main.js)', async () => {
  const { detectSystemLanguage, readLastUiLanguage, readLoginLanguage } = await import('../src/app/runtime/features/login-language.js');
  const cases = [[{}, ['en-GB']], [{}, ['zh-CN', 'en']], [{}, ['ja']], [{ noureon_ui_language: 'zh-TW' }, ['en']], [{ noureon_ui_language: 'zh-TW', noureon_login_language: 'en' }, ['zh-TW']], [{ noureon_ui_language: 'xx' }, ['en']]];
  for (const [kept, languages] of cases) {
    const storage = { getItem: (key) => kept[key] ?? null };
    const language = readLoginLanguage(storage) || readLastUiLanguage(storage) || detectSystemLanguage({ languages }) || 'zh-TW';
    assert.equal(runStart({ noureon_workspace_hint: '1', ...kept }, languages).links.at(-1).href, `/assets/texts-${language}-1.js`, JSON.stringify([kept, languages]));
  }
});

test('a first visit fetches nothing ahead', () => {
  const { links, cover } = runStart({});
  assert.equal(links.length, 0);
  assert.match(cover.className, /quiet/);
});

test('the bar only goes forward, and is at its end before the cover goes', () => {
  const style = new Map();
  const document = { querySelector: () => ({ style: { setProperty: (key, value) => style.set(key, value), getPropertyValue: (key) => style.get(key) || '' } }) };
  assert.equal(setStartupProgress(STARTUP_STEPS.data, document), true);
  assert.equal(setStartupProgress(STARTUP_STEPS.script, document), false);
  assert.equal(style.get('--startup-progress'), String(STARTUP_STEPS.data));
  assert.equal(setStartupProgress(7, document), true);
  assert.equal(style.get('--startup-progress'), '1');
  assert.equal(setStartupProgress(0.5, { querySelector: () => null }), false, 'no cover, nothing to do');
  const order = Object.values(STARTUP_STEPS);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});
