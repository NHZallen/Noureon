// Whisper of this browser in a worker (whisper-client.js): the model runs for many seconds without a break, and on the page's own thread the screen stood still meanwhile
// (nothing was drawn, no button answered). Asked { id, size, audio, language }, it answers { type: 'result', id, text } or { type: 'error', id, message }, and tells
// { type: 'progress', event } while the model is fetched.

import { createWhisperRunner } from './whisper-browser.js';

let run = null;
let loadedSize = '';

self.onmessage = async ({ data }) => {
  const { id, size, audio, language } = data;
  if (!run || loadedSize !== size) {
    loadedSize = size;
    run = createWhisperRunner({
      size,
      onProgress: (event) => self.postMessage({ type: 'progress', event: { status: event?.status, file: event?.file, progress: event?.progress, loaded: event?.loaded, total: event?.total } })
    });
  }
  try {
    self.postMessage({ type: 'result', id, text: await run(audio, { language }) });
  } catch (error) {
    self.postMessage({ type: 'error', id, message: String(error?.message || error) });
  }
};
