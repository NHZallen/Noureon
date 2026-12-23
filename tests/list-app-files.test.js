import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

import { appFilesOf, withAppFiles } from '../scripts/list-app-files.mjs';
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

const runStart = (values) => {
  const links = [];
  const style = new Map();
  const cover = { className: '', getAttribute: (name) => (name === 'data-app-files' ? '/assets/a.js /assets/b.css' : null), style: { setProperty: (key, value) => style.set(key, value), getPropertyValue: (key) => style.get(key) || '' } };
  const entries = Object.entries(values);
  const context = {
    localStorage: { length: entries.length, key: (index) => entries[index][0], getItem: (key) => values[key] ?? null },
    navigator: { languages: ['en'] }, location: { pathname: '/' },
    document: { querySelector: (query) => (query === '[data-startup-skeleton]' ? cover : null), getElementById: () => null, createElement: () => ({}), head: { appendChild: (link) => links.push(link) } }
  };
  vm.runInNewContext(readFileSync(new URL('../public/startup-language.js', import.meta.url), 'utf8'), context);
  return { links, cover, progress: () => Number(style.get('--startup-progress') || 0) };
};

test('someone who comes back to a workspace: the files are fetched at once, and the bar counts them as they come, also one that fails', () => {
  const { links, progress } = runStart({ noureon_workspace_hint: '1' });
  assert.deepEqual(links.map((link) => [link.rel, link.as, link.href, link.crossOrigin]), [['modulepreload', undefined, '/assets/a.js', ''], ['preload', 'style', '/assets/b.css', '']]);
  links[0].onload();
  const first = progress();
  assert.ok(first > 0.2 && first < 0.5);
  links[1].onerror();
  assert.ok(progress() > first && progress() <= 0.55);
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
