import assert from 'node:assert/strict';
import test from 'node:test';

import { createSpaceCards } from '../../src/app/ui/spaces/space-card.js';
import { announceSpaceEvent } from '../../src/app/ui/spaces/space-events.js';
import { createSpacePage } from '../../src/app/ui/spaces/space-page.js';
import { createDom } from '../behaviours/helpers/create-dom.js';

// While a reply makes or changes a space only the bar is seen, in its card and on its open page: never the page as it was or half done (Allen, 2026-12-28).

const SPACE = { id: 's1', name: 'Chart', icon: '', updatedAt: 'a', uses: [], granted: true };
const client = () => ({
  known: [SPACE],
  open: async () => ({ ok: true, opened: { space: SPACE, source: '<p>the page</p>', data: {} } }),
  refresh: async () => ({ ok: true, space: SPACE }),
  report: async () => {}
});
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test('a card of a space that is being changed shows the bar; when the reply is over, the page', async () => {
  const { window, cleanup } = createDom('<div class="message-item"><div class="message-stack"><div class="message-content">Here</div></div></div>');
  const { document } = window;
  // (Nothing is ever told to be in view here: without the observer everything is.)
  window.IntersectionObserver = undefined;
  const cards = createSpaceCards({ document, language: () => 'en', client: client(), serve: async () => null, open() {}, menu() {} });
  const element = document.querySelector('.message-item');
  try {
    cards.mark(element, { metadata: { spaceUpdates: [{ id: 's1', name: 'Chart', action: 'update' }] } });
    await settle();
    assert.ok(element.querySelector('.sp-shot iframe'), 'its page runs in it');
    assert.equal(element.querySelector('iframe').getAttribute('scrolling'), 'no');

    announceSpaceEvent(element, { event: 'stage', stage: 'writing', id: 's1', runId: 'r1' });
    cards.refresh();
    await settle();
    assert.equal(element.querySelector('.sp-shot iframe'), null, 'the page as it was is not seen');
    assert.ok(element.querySelector('.sp-shot .sp-progress'), 'its place, with the bar');
    // (The light is a layer of its own: the app gives no button a picture as its ground, so on the button itself it was not drawn.)
    assert.equal(element.querySelector('.sp-shot > .glint:not([hidden])')?.tagName, 'SPAN', 'and the light going over it');

    announceSpaceEvent(element, { event: 'over', runId: 'r1' });
    cards.refresh();
    await settle();
    assert.ok(element.querySelector('.sp-shot iframe'), 'seen again');
    assert.equal(element.querySelector('.sp-progress'), null);
  } finally {
    for (const card of [...element.querySelectorAll('.sp-card')]) card.__spaceCard.dispose();
    cleanup();
  }
});

test('the open page of a space that is being changed is covered by its name and the bar, and uncovered after', async () => {
  const { window, cleanup } = createDom('<div id="app-container"></div>');
  const { document } = window;
  const page = createSpacePage({ document, language: () => 'en', client: client(), serve: async () => null, menu() {}, toChat() {} });
  try {
    page.open(SPACE, { still: true });
    await settle();
    page.progress({ runId: 'r1', spaceId: 's1', stage: 'writing', name: 'Chart', icon: '', written: 10, since: Date.now() });
    const cover = document.querySelector('.sp-stage .sp-making.is-over');
    assert.ok(cover, 'covered');
    assert.equal(cover.querySelector('.sp-making-name').textContent, 'Chart');
    assert.ok(cover.querySelector('.sp-progress'));
    page.progress(null);
    assert.equal(document.querySelector('.sp-making'), null, 'seen again');
  } finally {
    page.close({ restore: false });
    cleanup();
  }
});
