// What the model is shown of the videos, pictures and scanned PDFs it asks to look at (view_project_file; what it may ask for and how it is drawn: src/data/media-look.js), on the server: the file is read
// from the person's cloud storage like the text of a file; frames of a video are taken with ffmpeg, a page of a scan is drawn with pdf.js, and the sheets and enlarged parts are drawn on the canvas of
// @napi-rs/canvas. That library is not in every image of the server: without it a video is shown as single frames and a picture as it is when it is small. Nothing is kept. A recording is not looked at.

import { createLookPainter, createLooker, framesAt } from '../src/data/media-look.js';
import { createGifReader, isGif, lookAtGif } from '../src/shared/pictures/gif-look.js';
import { createServerMediaToolbox } from './ffmpeg-runner.js';
import { openServerPdfPages } from './pdf-page-image.js';
import { makeThumbnail } from './picture-thumb.js';

const toBase64 = (bytes) => Buffer.from(bytes).toString('base64');
const SINGLE_FRAMES = 6;

/** The canvas of the server for createLookPainter, or null when the library is not here. */
export async function serverLookKit() {
  try {
    const { createCanvas, loadImage } = await import('@napi-rs/canvas');
    return {
      createCanvas(width, height) {
        const canvas = createCanvas(width, height);
        return { context: canvas.getContext('2d'), toJpeg: (quality) => canvas.toBuffer('image/jpeg', Math.round(quality * 100)) };
      },
      loadImage: (bytes) => loadImage(Buffer.from(bytes))
    };
  } catch {
    return null;
  }
}

/** Shows a GIF of a request as the sheet of its frames (one for each reply: what it made is kept for the rounds of that reply). */
export const createServerGifReader = () => createGifReader({ getKit: serverLookKit });

/** `view(entry, look)` resolves the pictures ([{ mimeType, data (base64), times? }], one, or null). `userId`: whose folder of the cloud storage the file is in. */
export function createServerMediaViewer({ files, userId, signal, toolbox = createServerMediaToolbox({ signal }), openPdf = openServerPdfPages, getKit = serverLookKit }) {
  const openMedia = (file) => toolbox.open(file);
  return async function view(entry, look = {}) {
    const bytes = await files.load({ userId, marker: { __astraCloudAsset: { path: `${userId}/${entry.fileHash}`, mimeType: entry.mimeType || '', encoding: 'base64' } } });
    if (!bytes || entry.kind === 'audio') return null;
    // A whole picture: the small copy the other places of the server make too (one the canvas cannot read goes as it is when it is small).
    if ((entry.kind || 'image') === 'image' && !look.area && !isGif(entry.mimeType)) return makeThumbnail(bytes, entry.mimeType || 'image/png');
    const kit = await getKit();
    const file = { bytes: new Uint8Array(bytes), mimeType: entry.mimeType || '', name: entry.name };
    if (kit) return createLooker({ painter: createLookPainter({ kit, toBase64 }), openMedia, openPdf, toBase64, parallel: 2, lookAtMoving: lookAtGif })(entry, file, look);
    if (entry.kind !== 'video') return entry.kind === 'scan' ? null : makeThumbnail(bytes, entry.mimeType || 'image/png');
    const media = await openMedia({ data: file.bytes, name: file.name, mime: file.mimeType });
    if (!media) return null;
    try {
      const frames = [];
      for (const time of framesAt(entry.duration || (await media.probe()).duration, look.times ? look : { ...look, frames: Math.min(look.frames || SINGLE_FRAMES, SINGLE_FRAMES) }).slice(0, SINGLE_FRAMES)) {
        const frame = await media.frame(time, { area: look.area });
        if (frame) frames.push({ mimeType: frame.mimeType, data: toBase64(frame.data), times: [time] });
      }
      return frames;
    } finally {
      await media.close();
    }
  };
}
