// What the viewer shows as a file: to save it, to share it, and to ask a model about it. It is made ready while it is looked at (or when the button is pressed down), because a phone only opens
// its sheet inside the press itself, before anything has been waited for.

import { dataUrlToBlob, saveWithShareSheet } from '../../runtime/images/picture-blob.js';

const QUALITY = 0.92;

/** The bytes. (A picture that was put away by the browser before our server let pages read it is fetched once more.) */
const fetchBytes = async (address) => {
  for (const cache of ['default', 'reload']) {
    try { const answer = await fetch(address, { cache }); if (answer.ok) return await answer.blob(); } catch { /* the other way */ }
  }
  throw new Error('The picture could not be read.');
};

/** A picture from the web as JPEG, which every program opens; as PNG when it has clear places. */
async function asFile(bytes) {
  const picture = await createImageBitmap(bytes);
  const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.drawImage(picture, 0, 0);
  picture.close?.();
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
  let clear = false;
  for (let at = 3; at < data.length && !clear; at += 4 * 7) clear = data[at] < 250;
  const type = clear ? 'image/png' : 'image/jpeg';
  return new Promise((resolve, reject) => { canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be written.'))), type, QUALITY); });
}

const nameOf = (one, type) => `${String(one.words || one.title || 'noureon').replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'noureon'}.${type === 'image/png' ? 'png' : 'jpg'}`;

/** One of them: `ready()` starts to make the file (once), `file` ({ blob, name }) is there when it is made. One of the person's own (`one.name`) is given as it is, never written anew. */
export function createPictureFile(one, { navigator: nav = globalThis.navigator, FileCtor = globalThis.File } = {}) {
  let making = null;
  const mine = {
    file: null,
    ready() {
      if (!making && one.name) {
        const blob = dataUrlToBlob(one.src);
        if (blob) { mine.file = { blob, name: one.name }; making = Promise.resolve(mine.file); }
      }
      making ||= fetchBytes(one.src).then((bytes) => (one.name ? bytes : asFile(bytes))).then((blob) => { mine.file = { blob, name: one.name || nameOf(one, blob.type) }; return mine.file; });
      making.catch(() => { making = null; });
      return making;
    },
    /** Another file in its place from now on (a GIF at another speed); null: its own again. */
    instead(blob) {
      making = null;
      mine.file = null;
      if (blob) { mine.file = { blob, name: one.name }; making = Promise.resolve(mine.file); }
    },
    async save() {
      if (mine.file && saveWithShareSheet({ ...mine.file, navigator: nav, FileCtor })) return;
      try {
        const { blob, name } = await mine.ready();
        const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      } catch { globalThis.open?.(one.src, '_blank', 'noopener'); }
    },
    async share() {
      const { blob, name } = mine.file || await mine.ready();
      const file = new FileCtor([blob], name, { type: blob.type });
      // Only the file: a title or a text beside it is put into the message as words by the apps that take it.
      if (nav.canShare?.({ files: [file] })) await nav.share({ files: [file] });
    }
  };
  return mine;
}
