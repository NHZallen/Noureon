// What the model is shown of a video, a picture or a scanned PDF when it asks to look (view_project_file; what it may ask for and how it is drawn: src/data/media-look.js), on the page: frames taken with
// ffmpeg.wasm, a page of a scan drawn with pdf.js, the sheets and enlarged parts drawn on the canvas of the browser. A recording is not looked at. Page only.

import { createLookPainter, createLooker } from '../../../data/media-look.js';
import { lookAtGif } from '../../../shared/pictures/gif-look.js';
import { bytesToBase64, defaultOpenPdf, defaultToolbox, fromBase64 } from './project-media-source.js';
import { getProjectFileStore } from './project-source-files.js';

/** The canvas of the browser for createLookPainter. */
export const pageLookKit = () => ({
  createCanvas(width, height) {
    const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
    const toBlob = (quality) => (canvas.convertToBlob ? canvas.convertToBlob({ type: 'image/jpeg', quality }) : new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality)));
    return { context: canvas.getContext('2d'), toJpeg: async (quality) => new Uint8Array(await (await toBlob(quality)).arrayBuffer()) };
  },
  loadImage: (bytes, mimeType) => createImageBitmap(new Blob([bytes], { type: mimeType }))
});

/** `view(source, entry, look)` resolves the pictures ([{ mimeType, data (base64), times? }]) or null. */
export function createMediaViewer({ getStore = getProjectFileStore, getToolbox = defaultToolbox, openPdf = defaultOpenPdf, getKit = pageLookKit } = {}) {
  return async function view(source, entry, look = {}) {
    // A file of a message (not a source of a project) gives its own bytes.
    const loaded = typeof entry.bytes === 'function' ? await entry.bytes() : source?.file ? await getStore()?.load(source.file) : null;
    if (!loaded || entry.kind === 'audio') return null;
    const looker = createLooker({
      painter: createLookPainter({ kit: getKit(), toBase64: bytesToBase64 }), openPdf, toBase64: bytesToBase64, lookAtMoving: lookAtGif,
      openMedia: async (file) => (await getToolbox()).open(file)
    });
    return looker(entry, { bytes: fromBase64(loaded.data), mimeType: loaded.mimeType || source?.file?.mimeType || '', name: source?.file?.name || entry.name || '' }, look);
  };
}
