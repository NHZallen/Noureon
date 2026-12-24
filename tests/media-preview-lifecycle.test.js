// The pictures and videos of a message open in the viewer of the app (src/app/ui/viewer/): what the entrance hands to it. (The viewer itself: picture-viewer.test.js.)
import assert from 'node:assert/strict';
import test from 'node:test';

import { createDom } from './behaviours/helpers/create-dom.js';
import { createMediaPreviewLifecycle } from '../src/app/runtime/messages/media-preview-lifecycle.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** An entrance with a viewer that only writes down what it was given. */
function entrance(window, more = {}) {
  const opened = [];
  const lifecycle = createMediaPreviewLifecycle({
    document: window.document, navigator: window.navigator, File: window.File,
    getInlineMediaSrc: (media) => `data:${media.mimeType};base64,${media.data}`, getUiLanguage: () => 'en',
    load: async () => ({ openPictures: async (options) => { opened.push(options); } }), ...more
  });
  return { opened, ...lifecycle };
}

test('a picture of a message opens with the others of the message beside it, at the one that was pressed; a file is not one of them', async () => {
  const { window, document, cleanup } = createDom('<div id="root"><button class="message-media-thumb" data-media-index="0"></button><button class="message-media-thumb message-media-video" data-media-index="2"></button></div>');
  try {
    const { opened, bindMediaPreviewButtons } = entrance(window);
    bindMediaPreviewButtons(document.getElementById('root'), [{ name: 'a.gif', mimeType: 'image/gif', data: 'aa' }, { name: 'notes.pdf', mimeType: 'application/pdf', data: 'bb' }, { name: 'b.mp4', mimeType: 'video/mp4', data: 'cc' }]);
    const thumbs = [...document.querySelectorAll('.message-media-thumb')];
    thumbs[1].click();
    await tick();
    const [{ pictures, at, language, gifSpeed }] = opened;
    assert.deepEqual(pictures.map(({ src, type, name, share }) => [src, type, name, share]), [['data:image/gif;base64,aa', 'image/gif', 'a.gif', true], ['data:video/mp4;base64,cc', 'video/mp4', 'b.mp4', true]]);
    assert.deepEqual([at, language, pictures[1].place === thumbs[1], Boolean(gifSpeed)], [1, 'en', true, true]);
  } finally { cleanup(); }
});

test('nothing opens for a thumb whose picture is not there, and a viewer that cannot be loaded is told, not thrown', async () => {
  const { window, document, cleanup } = createDom('<div id="root"><button class="message-media-thumb" data-media-index="9"></button></div>');
  try {
    const { opened, bindMediaPreviewButtons, openMediaPreview } = entrance(window);
    await openMediaPreview(null);
    bindMediaPreviewButtons(document.getElementById('root'), []);
    document.querySelector('.message-media-thumb').click();
    await tick();
    assert.equal(opened.length, 0);
    const told = [];
    await entrance(window, { load: async () => { throw new Error('offline'); }, logWarn: (...words) => told.push(words) }).openMediaPreview({ name: 'a.png', mimeType: 'image/png', data: 'aa' });
    assert.equal(told.length, 1);
  } finally { cleanup(); }
});
