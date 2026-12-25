import assert from 'node:assert/strict';
import test from 'node:test';
import { readUiSource } from '../helpers/source-guards.js';

test('the play mark of a video stays white over dark media', () => {
  const css = readUiSource('src/styles/main.css');
  assert.match(css, /\.message-media-play\s+svg\s+path\s*\{[^}]*fill:\s*var\(--on-color\);/s);
  assert.match(css, /\.message-media-thumb\.message-media-video\s*\{[^}]*background:\s*var\(--media-bg\);/s);
});

test('the model picker is one panel with a bounded, quietly scrolling list and a stepped thinking slider', () => {
  const css = readUiSource('src/styles/model-picker.css');
  const lifecycle = readUiSource('src/app/runtime/council/council-controls-lifecycle.js');
  const markup = readUiSource('src/app/ui/model-picker/model-picker-markup.js');

  // One panel: the way to answer, the model list or the council, and the thinking slider.
  assert.match(markup, /data-mp-tab="single"[\s\S]*data-mp-tab="council"/);
  assert.match(markup, /class="mp-scroll" data-mp-scroll/);
  assert.match(markup, /type="range" class="mp-slider" data-mp-depth-input/);
  assert.match(markup, /data-mp-remove=[\s\S]*data-mp-open="members"/);
  assert.match(markup, /data-mp-open="combiner"/);
  assert.match(markup, /data-mp-mode=/);
  assert.match(lifecycle, /const\s+applySearch\s*=\s*\(container\)\s*=>\s*applyModelSearch\(/);
  assert.match(readUiSource('src/app/ui/model-picker/model-search.js'), /group\.hidden\s*=\s*!any/);
  assert.doesNotMatch(lifecycle, /council-filter-panel|data-council-filter|applyCouncilSearchFilter/);

  // Bounded: the list scrolls inside the panel, and the panel never outgrows the screen.
  assert.match(css, /\.mp-panel\s*\{[^}]*max-height:\s*min\(40rem,\s*calc\(100dvh - 8rem\)\);[^}]*overflow:\s*hidden;/s);
  assert.match(css, /\.mp-scroll\s*\{[^}]*overflow-y:\s*auto;[^}]*overscroll-behavior:\s*contain;/s);
  // Quiet: a thin thumb that only shows while the pointer is over the list.
  assert.match(css, /\.mp-scroll\s*\{\s*scrollbar-color:\s*transparent transparent;/);
  assert.match(css, /\.mp-scroll:hover\s*\{\s*scrollbar-color:\s*color-mix/);
  // Flat and black and white: the tints follow the text colour.
  assert.doesNotMatch(css, /!important/);
  assert.match(css, /\.mp-mode\.is-active\s*\{[^}]*border-color:\s*var\(--text-primary\)/s);
  assert.match(css, /\.mp-slider::-webkit-slider-thumb/);
  assert.match(css, /\.mp-slider::-moz-range-thumb/);
  // The thumb fills the track's height inside a frame, ringed with the accent, and the fill is hidden at the first dot.
  assert.match(css, /--mp-thumb:\s*2\.15rem;/);
  assert.match(css, /\.mp-slider-track\s*\{[^}]*inset:\s*var\(--mp-inset\);/s);
  assert.match(css, /\.mp-slider-fill\s*\{[^}]*opacity:\s*clamp\(0,/s);
  // A phone draws no panel in the composer: the list is a sheet from the bottom (model-picker-phone.css), over the same rows.
  const phone = readUiSource('src/app/ui/model-picker/model-picker-phone.css');
  assert.match(phone, /@media\s*\(max-width:\s*768px\)\s*\{[\s\S]*\.mp-root #model-picker-popover,[^{]*\{\s*display:\s*none;\s*\}/);
  assert.match(phone, /\.mp-sheet-body \.mp-scroll\s*\{[^}]*overflow:\s*visible;/);
  // The thinking control is small: its own button and a narrow panel, not part of the model list.
  assert.match(css, /\.mp-panel\.mp-depth-panel\s*\{[^}]*width:\s*min\(14\.5rem,/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});

test('closing popovers from outside also collapses the model and thinking buttons', () => {
  const source = readUiSource('src/app/runtime/shell/workspace-features.js');
  const triggers = readUiSource('src/app/runtime/features/popover-escape.js');

  assert.match(source, /function closeAllPopovers\(\)\s*\{[\s\S]*collapseTriggers\(document\)/);
  assert.match(triggers, /#model-council-control \.mp-trigger\[aria-expanded="true"\][\s\S]*setAttribute\('aria-expanded',\s*'false'\)/);
});

test('on a phone the "+" menu, the design panel and the thinking slider all end just above the composer box', async () => {
  const { readFileSync } = await import('node:fs');
  const layout = readFileSync(new URL('../../src/styles/mobile-composer-layout.css', import.meta.url), 'utf8');
  // The two controls that hold the first two have no position of their own, so the box (.input-wrapper, positioned) is what they hang from.
  assert.match(layout, /@media \(max-width: 768px\) \{[\s\S]*#file-input-container,\s*#deck-design-control \{\s*position: static;\s*\}/);
  assert.match(layout, /#file-options-popover:not\(\.message-edit-shared-popover\) \{[^}]*left: 0\.2rem;[^}]*margin-bottom: 0\.75rem;/);
  // The slider of how much the model thinks lies over the message box, at the foot of the page; the list of models is a sheet from the bottom there.
  const picker = readFileSync(new URL('../../src/app/ui/model-picker/model-picker-phone.css', import.meta.url), 'utf8');
  assert.match(picker, /\.mp-panel\.mp-depth-panel \{[^}]*bottom: -0\.5rem;/);
  assert.match(picker, /\.mp-root #model-picker-popover,[^{]*\{ display: none; \}/);
});
