// How a model sees a GIF. The services take a GIF as a still (its first frame) or not at all, so a GIF is shown the way a video is to a model that sees pictures (data/media-look.js): its frames side by side
// on sheets, in order, with the second of each in words. Unlike a video it is short, so the sheets go with the message: every frame, on as many sheets as they need (LOOK_FRAMES_MAX is only what a request can
// carry). The tool view_project_file enlarges a part of them. One module for the page and the server: no window, no document, no browser storage; the canvas is given.

import { gifFramesOf, gifTimes } from '../../app/runtime/images/gif-frames.js';
import { LOOK_FRAMES_MAX, SHEET_FRAMES_MAX, createLookPainter, timesOnSheet } from '../../data/media-look.js';

export const isGif = (mimeType) => /^image\/gif\b/i.test(String(mimeType || ''));

/** The numbers of the frames a look asks for (`look`: data/media-look.js), in order: those at its seconds, else those of its part, or `count` of them spread evenly when there are more. */
export function gifFrameNumbers({ starts, duration }, look = {}) {
  const at = (second) => { let found = 0; while (found + 1 < starts.length && starts[found + 1] <= second + 1e-6) found += 1; return found; };
  if (look.times?.length) return [...new Set(look.times.map(at))].sort((left, right) => left - right);
  let from = Math.min(look.from ?? 0, duration);
  let to = Math.min(look.to ?? duration, duration);
  if (to < from) [from, to] = [to, from];
  const first = at(from);
  const last = Math.max(first, look.to === null || look.to === undefined ? starts.length - 1 : at(to));
  const there = last - first + 1;
  const count = Math.min(there, look.frames ?? LOOK_FRAMES_MAX);
  return count <= 1 ? [first] : Array.from({ length: count }, (_, index) => first + Math.round((index * (there - 1)) / (count - 1)));
}

// A part of a frame ({ x, y, w, h } as fractions).
function cut({ rgba, width, height }, area) {
  if (!area) return { rgba, width, height };
  const left = Math.min(width - 1, Math.floor(area.x * width));
  const top = Math.min(height - 1, Math.floor(area.y * height));
  const wide = Math.max(1, Math.min(width - left, Math.round(area.w * width)));
  const high = Math.max(1, Math.min(height - top, Math.round(area.h * height)));
  const out = new Uint8ClampedArray(wide * high * 4);
  for (let row = 0; row < high; row += 1) out.set(rgba.subarray(((top + row) * width + left) * 4, ((top + row) * width + left + wide) * 4), row * wide * 4);
  return { rgba: out, width: wide, height: high };
}

/**
 * The pictures a look at a GIF gives: [{ mimeType, data (base64), times (the second each of its frames begins at), columns }], one sheet or more; one frame alone is a picture of its own. null when it cannot be
 * read. `times` may be given when it is known already (gifTimes).
 * @param {{ bytes: Uint8Array, painter: any, look?: any, times?: any, [option: string]: any }} what
 */
export async function lookAtGif({ bytes, painter, look = {}, times = gifTimes(bytes), ...options }) {
  if (!times) return null;
  const numbers = gifFrameNumbers(times, look);
  const size = Math.ceil(numbers.length / Math.ceil(numbers.length / SHEET_FRAMES_MAX));
  const made = [];
  let sheet = null;
  let seconds = [];
  const close = async () => {
    const picture = sheet && await sheet.finish();
    if (picture) made.push({ ...picture, times: seconds });
    sheet = null;
    seconds = [];
  };
  let count = 0;
  // One frame at a time: a long GIF is hundreds of megabytes of pixels.
  for await (const { number, rgba } of gifFramesOf(bytes, numbers, options)) {
    const frame = cut({ rgba, width: times.width, height: times.height }, look.area);
    if (numbers.length === 1) {
      const alone = await painter.still(frame, { enlarge: Boolean(look.area) });
      return alone ? [{ ...alone, times: [times.starts[number]] }] : null;
    }
    sheet ||= painter.beginSheet(Math.min(size, numbers.length - count), frame.width, frame.height);
    await sheet.put(frame);
    seconds.push(times.starts[number]);
    count += 1;
    if (seconds.length === size) await close();
  }
  await close();
  return made.length ? made : null;
}

/** The words that go with the sheets of a GIF in a message. */
export function gifNote(gif, sheets) {
  const seconds = gif.duration.toFixed(gif.duration < 10 ? 1 : 0);
  const times = sheets.flatMap((sheet) => sheet.times);
  const all = times.length === gif.starts.length;
  // (What was too much to draw is not on the sheets.)
  const cutShort = !all && times.at(-1) < gif.starts.at(-1);
  const many = sheets.length > 1;
  const where = many ? `on the ${sheets.length} pictures that follow, one after the other` : 'on the picture that follows';
  const seen = sheets.map((sheet, index) => `${many ? `picture ${index + 1}: ` : ''}${timesOnSheet(sheet.times, sheet.columns)}`).join('. ');
  return `A moving picture (GIF) of ${gif.starts.length} frames that lasts ${seconds} seconds and then begins again. ${all ? 'All its frames are' : `${times.length} of its frames, ${cutShort ? `from its first ${times.at(-1).toFixed(1)} seconds` : 'spread over the whole of it'}, are`} ${where}, side by side, to be read like a page: each row from left to right, then the next row (nothing is written on them). The second each one begins at: ${seen}. The user sees one picture that moves: speak of it as that, not of sheets or of frames.`;
}

const digest = async (text) => [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const fromBase64 = (data) => Uint8Array.from(atob(data), (character) => character.charCodeAt(0));
const toBase64 = (bytes) => {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
};

/**
 * Puts the sheets of its frames in the place of each GIF of a request (the messages themselves keep the GIF). `getKit()` resolves the canvas for createLookPainter, or null when there is none (the GIF then goes as
 * it is). What was made is kept by the content of the file, the newest up to `keepChars`: every round of a reply sends the conversation again.
 */
export function createGifReader({ getKit, keepChars = 40_000_000 }) {
  const made = new Map();
  const sizes = new Map();
  const read = async (data) => {
    const bytes = fromBase64(data);
    const gif = gifTimes(bytes);
    const kit = gif && await getKit();
    if (!kit) return null;
    const sheets = await lookAtGif({ bytes, times: gif, painter: createLookPainter({ kit, toBase64 }) });
    return sheets ? { gif, sheets } : null;
  };
  const contentOf = async (data) => {
    const key = await digest(data);
    const found = made.get(key) || read(data).catch(() => null);
    made.delete(key);
    made.set(key, found);
    sizes.set(key, ((await found)?.sheets || []).reduce((sum, sheet) => sum + sheet.data.length, 0));
    for (const old of [...made.keys()]) {
      if (old === key || [...made.keys()].reduce((sum, name) => sum + (sizes.get(name) || 0), 0) <= keepChars) break;
      made.delete(old);
      sizes.delete(old);
    }
    return found;
  };
  const expandParts = async (parts) => {
    const out = [];
    for (const part of parts) {
      const inline = part?.inlineData;
      const content = isGif(inline?.mimeType) && typeof inline.data === 'string' && inline.data ? await contentOf(inline.data) : null;
      if (!content) { out.push(part); continue; }
      const { gif, sheets } = content;
      // (A GIF of one frame is a picture like any other.)
      const moves = gif.starts.length > 1;
      if (moves) out.push({ text: [inline.attachmentLabel ? `[${inline.attachmentLabel}]` : '', gifNote(gif, sheets)].filter(Boolean).join(' ') });
      const { attachmentLabel, ...rest } = inline;
      for (const sheet of sheets) out.push({ inlineData: { ...rest, mimeType: sheet.mimeType, data: sheet.data, ...(attachmentLabel && !moves ? { attachmentLabel } : {}) } });
    }
    return out;
  };
  return {
    expandParts,
    /** The same for messages ({ role, parts }): copied, never changed. */
    expandMessages: (messages) => Promise.all(messages.map(async (message) => (message?.parts?.some((part) => isGif(part?.inlineData?.mimeType)) ? { ...message, parts: await expandParts(message.parts) } : message)))
  };
}
