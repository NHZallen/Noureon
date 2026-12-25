import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { Window } from 'happy-dom';

import { watchPageStill } from '../src/app/ui/page-still.js';

const settle = (window) => window.happyDOM.waitUntilComplete();

test('the page is still while the cover, the app or the store is on the screen, and scrolls for a visitor', async () => {
  const window = new Window({ url: 'https://noureon.com/' });
  const { document } = window;
  const root = document.documentElement;
  document.body.innerHTML = '<div id="app"><main data-startup-skeleton>Loading</main></div>';
  const still = () => root.hasAttribute('data-page-still');
  const stop = watchPageStill(document, window.MutationObserver);
  assert.equal(still(), true, 'the cover');

  // The app is put into the page under the cover, then the cover goes (bootstrap/mount-shell.js).
  const app = document.getElementById('app');
  const cover = app.firstElementChild;
  app.innerHTML = '<div id="auth-container"></div><div id="app-container" class="hidden"><div id="file-options-popover"></div><button id="scroll-to-bottom-btn"></button></div><div id="store-container" class="hidden"></div>';
  app.append(cover);
  await settle(window);
  assert.equal(still(), true);
  cover.remove();
  await settle(window);
  assert.equal(still(), false, 'the page of a visitor scrolls');

  const byId = (id) => document.getElementById(id);
  byId('auth-container').classList.add('fade-out');
  await settle(window);
  assert.equal(still(), true, 'fading out');
  byId('app-container').classList.remove('hidden');
  byId('auth-container').classList.remove('fade-out');
  await settle(window);
  assert.equal(still(), true, 'the app');
  byId('app-container').classList.add('hidden');
  byId('store-container').classList.remove('hidden');
  await settle(window);
  assert.equal(still(), true, 'the store');
  byId('store-container').classList.add('hidden');
  await settle(window);
  assert.equal(still(), false, 'signed out again');

  const covered = () => byId('scroll-to-bottom-btn').hasAttribute('data-under-menu');
  byId('file-options-popover').classList.add('visible');
  await settle(window);
  assert.equal(covered(), true);
  byId('file-options-popover').classList.add('message-edit-shared-popover');
  await settle(window);
  assert.equal(covered(), false, 'the menu stands at the message that is edited');
  stop();
});

test('without an observer nothing breaks', () => {
  assert.equal(typeof watchPageStill(null, undefined), 'function');
  assert.equal(typeof watchPageStill({}, class {}), 'function');
});

test('no style looks through the whole page: a rule that asks what is inside the page, the app or the chat is run again at every word of an answer', () => {
  const styles = new URL('../src/styles/', import.meta.url);
  const inside = /(?:^|[\s,}])(?:html|body|:root|#app|#app-container|#chat-workspace|#chat-container|#message-list)(?:\[[^\]]*\])*:has\((?!\s*>)/m;
  for (const file of readdirSync(styles).filter((name) => name.endsWith('.css'))) assert.doesNotMatch(readFileSync(new URL(file, styles), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), inside, file);
  const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(index, /html:has\(/);
  assert.match(index, /<html lang="zh-TW" data-page-still>/);
});
