import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

import { i18n } from '../src/data/i18n/index.js';

// The style rules (docs/superpowers/specs/2026-10-31-ui-style-rules.md) for the style files of the pages that follow them: no weight above 500, no colour of its own (only the names of
// tokens.css), no heading elements (the page forces them to the bold weight). A new page is added to the list.
const FILES = ['src/app/ui/apps/answer-apps.css', 'src/app/ui/apps/answer-apps-figures.css', 'src/styles/waiting.css', 'src/styles/spaces.css', 'src/styles/space-share.css', 'src/styles/password-recovery.css', 'src/styles/reply-notice.css', 'src/styles/projects.css', 'src/styles/projects-wide.css', 'src/styles/schedule.css', 'src/styles/schedule-wide.css', 'src/styles/schedule-share.css', 'src/styles/projects-composer.css', 'src/styles/rail.css', 'src/styles/shortcuts.css', 'src/styles/browser-agent-settings.css', 'src/styles/project-sharing.css', 'src/styles/browser-card.css', 'src/styles/browser-focus.css', 'src/styles/dashboard.css', 'src/styles/charts-extended.css', 'src/app/ui/plus-sheet/plus-sheet.css', 'src/app/ui/voice/voice-input.css', 'src/app/ui/model-picker/model-picker-phone.css'];

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

for (const file of FILES) {
  const css = stripComments(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));

  test(`${file}: no weight above 500`, () => {
    const heavy = [...css.matchAll(/font-weight\s*:\s*([^;}]+)/g)].map((match) => match[1].trim()).filter((value) => /^(bold|bolder|[6-9]00)$/i.test(value));
    assert.deepEqual(heavy, []);
  });

  test(`${file}: no colour of its own`, () => {
    assert.deepEqual(css.match(/#[0-9a-fA-F]{3,8}\b/g) || [], [], 'a hex colour');
    assert.deepEqual(css.match(/\b(?:rgba?|hsla?)\(/g) || [], [], 'rgb() or hsl()');
  });

  test(`${file}: no h1 to h6, strong, b or label selector`, () => {
    const selectors = [...css.matchAll(/(^|})\s*([^{}@]+)\{/g)].map((match) => match[2]);
    const used = selectors.filter((selector) => /(^|[\s>+~,(])(h[1-6]|strong|b|label)(?![\w-])/.test(selector));
    assert.deepEqual(used, []);
  });
}

test('Google\'s file picker is above the pages and the sheets of the projects', () => {
  const css = stripComments(readFileSync(new URL('../src/styles/projects.css', import.meta.url), 'utf8'));
  const layer = (selector) => Number(new RegExp(`${selector.replace(/[.>]/g, '\\$&')}\\s*\\{[^}]*z-index:\\s*(\\d+)`).exec(css)?.[1]);
  const highest = Math.max(...[...css.matchAll(/z-index:\s*(\d+)/g)].map((match) => Number(match[1])).filter((value) => value < 1300));
  assert.ok(layer('body > .picker-dialog-bg') > highest, 'the dim layer of the picker');
  assert.ok(layer('body > .picker-dialog') > layer('body > .picker-dialog-bg'), 'the picker itself');
});

test('a notice is above every page and dialog: under one it was not seen, on a phone not at all', () => {
  const source = new URL('../src/', import.meta.url);
  const layers = readdirSync(source, { recursive: true }).filter((file) => file.endsWith('.css')).flatMap((file) => [...stripComments(readFileSync(new URL(file, source), 'utf8')).matchAll(/([^{}]+)\{[^{}]*z-index:\s*(\d+)/g)].map(([, selector, layer]) => [selector.trim(), Number(layer)]));
  const [[, notices]] = layers.filter(([selector]) => selector === '#notification-container');
  // (The small menu of the image editor closes at the next press.)
  assert.deepEqual(layers.filter(([selector, layer]) => layer >= notices && !['#notification-container', '.gif-speed-menu'].includes(selector)), []);
});

test('on a phone the pages laid over the app end where the seen area ends (the top of the keyboard), as the app does', () => {
  const layout = readFileSync(new URL('../src/styles/layout.css', import.meta.url), 'utf8');
  assert.match(layout, /#app-container[^}]*height: var\(--vv-bottom, 100%\)/);
  const composer = readFileSync(new URL('../src/styles/projects-composer.css', import.meta.url), 'utf8');
  assert.match(composer, /@media \(pointer: coarse\) \{\s*\.pj, \.pj-backdrop \{ top: var\(--vv-top, 0px\); bottom: auto; height: calc\(var\(--vv-bottom, 100%\) - var\(--vv-top, 0px\)\); \}/);
  const store = readFileSync(new URL('../src/app/ui/cli/cli-store.css', import.meta.url), 'utf8');
  assert.match(store, /@media \(pointer: coarse\) \{ \.cs \{ top: var\(--vv-top, 0px\); bottom: auto; height: calc\(var\(--vv-bottom, 100%\) - var\(--vv-top, 0px\)\); \} \}/);
});

// (An iPhone makes it 34 px larger while its keyboard is up; only by this name can a layer that is typed in keep what it had: runtime/features/typing-layers.js.)
test('what the phone keeps free at the end of the screen is asked for by --safe-bottom only', () => {
  const source = new URL('../src/', import.meta.url);
  const direct = readdirSync(source, { recursive: true }).filter((file) => /\.(css|js)$/.test(file) && readFileSync(new URL(file, source), 'utf8').includes('env(safe-area-inset-bottom'));
  assert.deepEqual(direct.map((file) => file.replaceAll('\\', '/')), ['styles/tokens.css']);
});

// Allen's screenshot, 2026-12-25: a field of a panel had two rings around it as soon as it was clicked into.
test('a field that is typed in inside a panel has no ring around it', () => {
  const css = stripComments(readFileSync(new URL('../src/app/ui/apps/answer-apps.css', import.meta.url), 'utf8'));
  assert.doesNotMatch(css, /:focus-within[^{]*\{[^}]*(outline|border|box-shadow)/);
  const rings = [...css.matchAll(/([^{}]*:focus-visible[^{}]*)\{([^}]*)\}/g)].filter(([, , body]) => /outline:(?!\s*none)/.test(body)).map(([, selector]) => selector);
  assert.equal(rings.length, 1);
  assert.match(rings[0], /:not\(input, textarea/);
});

test('on a wide screen a reply and all that is in it is as wide as the message box', () => {
  const read = (file) => stripComments(readFileSync(new URL(`../src/styles/${file}`, import.meta.url), 'utf8'));
  const wide = read('chat-reply-layout.css').split('@media (min-width: 641px)')[1];
  const column = /#message-list \{ max-width: ([^;]+);/.exec(wide)[1];
  assert.match(read('desktop-composer-layout.css'), new RegExp(`#input-bar-container > \\.max-w-4xl \\{\\s*max-width: ${column};`));
  assert.match(wide, /\.message-bubble:not\(\.research-bubble\) \{ padding-left: 0; padding-right: 0; \}/);
  for (const file of ['charts.css', 'waiting.css', 'charts-extended.css']) assert.doesNotMatch(read(file), /\.(ac-chart|waiting-chart|acx|acx-table-scroll) \{[^}]*max-width: (?!100%|none)/, file);
});

test('a line of explanation is one short sentence: the rest is in the help center', () => {
  const told = Object.entries(i18n['zh-TW']).filter(([key, value]) => typeof value === 'string' && /(Desc|Hint|Note|Intro|Help|Subtitle)$/.test(key));
  assert.ok(told.length > 20);
  assert.deepEqual(told.filter(([, value]) => value.length > 32).map(([key, value]) => `${key}: ${value}`), []);
});

test('a style asks only for names that are there: one that is not leaves the part without a colour, and nothing says so', () => {
  const source = new URL('../src/', import.meta.url);
  const sheets = readdirSync(source, { recursive: true }).filter((file) => file.endsWith('.css')).map((file) => readFileSync(new URL(file, source), 'utf8')).join('\n');
  const given = new Set([...stripComments(sheets).matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]));
  const files = FILES.filter((file) => file.includes('schedule'));
  for (const file of files) {
    const asked = [...stripComments(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')).matchAll(/var\((--[\w-]+)\s*\)/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(asked)].filter((name) => !given.has(name)), [], file);
  }
});

// (Allen, 2026-12-27: a box of its own showed its tick although nothing was ticked.)
test('there is one checkbox: only checkbox.css draws one, and it is a real <input type="checkbox">', () => {
  const source = new URL('../src/', import.meta.url);
  const files = readdirSync(source, { recursive: true }).map(String);
  const own = files.filter((file) => file.endsWith('.css') && !file.endsWith('checkbox.css')).filter((file) => [...stripComments(readFileSync(new URL(file, source), 'utf8')).matchAll(/([^{}]*)\{([^{}]*)\}/g)]
    .some(([, selector, rules]) => /type=['"]?(?:checkbox|radio)/.test(selector) && !/:not\(/.test(selector) && /background|border(?!-radius)|appearance|content/.test(rules)));
  assert.deepEqual(own, []);
  const played = files.filter((file) => file.endsWith('.js') && /['"]role['"], ['"]checkbox['"]/.test(readFileSync(new URL(file, source), 'utf8')));
  assert.deepEqual(played.map((file) => file.replaceAll('\\', '/')), ['app/ui/apps/blocks/control-blocks.js'], 'only the block of the interactive panels, which has the same square');
});
