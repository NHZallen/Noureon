// A picture of the viewer as a file: to save it, and to ask a model about it. It is made ready while the picture is looked at, because a phone only opens its sheet for saving inside the press
// itself, before anything has been waited for.

import { saveWithShareSheet } from '../../runtime/images/picture-blob.js';

const QUALITY = 0.92;

/** The bytes. (A picture that was put away by the browser before our server let pages read it is fetched once more.) */
const fetchBytes = async (address) => {
  for (const cache of ['default', 'reload']) {
    try { const answer = await fetch(address, { cache }); if (answer.ok) return await answer.blob(); } catch { /* the other way */ }
  }
  throw new Error('The picture could not be read.');
};

/** The picture as JPEG, which every program opens; as PNG when it has clear places. */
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

/** One picture: `ready()` starts to make the file (once), `file` is there when it is made. */
export function createPictureFile(one) {
  let making = null;
  const mine = {
    file: null,
    ready() {
      making ||= fetchBytes(one.src).then(asFile).then((blob) => { mine.file = { blob, name: nameOf(one, blob.type) }; return mine.file; });
      making.catch(() => { making = null; });
      return making;
    },
    async save() {
      if (mine.file && saveWithShareSheet(mine.file)) return;
      try {
        const { blob, name } = await mine.ready();
        const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      } catch { globalThis.open?.(one.src, '_blank', 'noopener'); }
    }
  };
  return mine;
}
