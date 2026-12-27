import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';

import { leaving } from '../src/app/ui/motion/leave-ghost.js';

const open = ({ computer = true } = {}) => {
  const window = new Window();
  const { document } = window;
  window.matchMedia = (query) => ({ matches: computer && /min-width/.test(query) });
  const played = [];
  const cancelled = [];
  window.HTMLElement.prototype.animate = function animate(keyframes, options) { played.push([this.className, keyframes, options]); return {}; };
  // (What a browser does: the copy, a new element, begins the animations it comes in with.)
  window.HTMLElement.prototype.getAnimations = function getAnimations({ subtree }) { return subtree ? [{ cancel: () => cancelled.push(this.className) }] : []; };
  document.body.innerHTML = '<div class="pj-backdrop"><div class="pj-sheet"><div class="words">long</div></div></div>';
  const backdrop = document.querySelector('.pj-backdrop');
  return { document, backdrop, played, cancelled };
};

test('what leaves is not seen coming in again, begins as it was, and stays where it was scrolled to', () => {
  const { document, backdrop, played, cancelled } = open();
  backdrop.querySelector('.words').scrollTop = 120;
  assert.equal(leaving.page(backdrop), true);
  const copy = document.querySelector('[data-ghost]');
  assert.deepEqual(cancelled, ['pj-backdrop'], 'the animations the copy came in with are ended, those inside it too');
  assert.equal(copy.querySelector('.words').scrollTop, 120);
  assert.ok(played.length && played.every(([, keyframes, options]) => options.fill === 'both' && keyframes[0].opacity === 1 && keyframes.at(-1).opacity === 0));
});

test('a sheet over the page goes out as a dialog on a computer (its box shrinks), and down a little on a phone', () => {
  const wide = open();
  leaving.page(wide.backdrop);
  assert.deepEqual(wide.played.map(([name]) => name), ['pj-backdrop', 'pj-sheet']);
  assert.equal(wide.played[1][1].at(-1).scale, '0.97');
  const phone = open({ computer: false });
  leaving.page(phone.backdrop);
  assert.deepEqual(phone.played.map(([name, keyframes]) => [name, keyframes.at(-1).translate]), [['pj-backdrop', '0 0.75rem']]);
});
