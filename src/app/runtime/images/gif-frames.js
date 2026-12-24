// The frames of a GIF (docs/superpowers/specs/2026-11-06-gpt-image-2-6-design.md §9): each one drawn as the person sees it (the frames that only change a part of the picture are put on the ones before them,
// the transparent parts and the disposal methods are followed), with the time it stays. The editor of a picture shows them one by one, so a frame can be marked on its own. Plain arrays only (no window, no
// document, no canvas), so it can be tested and could run on the server. The browsers do not all have an ImageDecoder, so the file is read here.

const MAX_FRAMES = 64;
const MAX_PIXELS = 16_000_000;

// The LZW of a GIF: `minCodeSize` is the first byte of the data, `bytes` the data of all its blocks joined; the result is the indices of the colours, `size` of them.
function lzwDecode(minCodeSize, bytes, size) {
  const out = new Uint8Array(size);
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  const prefix = new Uint16Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4097);
  let codeSize = minCodeSize + 1;
  let available = clear + 2;
  let previous = -1;
  let first = 0;
  let buffer = 0;
  let bits = 0;
  let position = 0;
  let written = 0;
  for (let index = 0; index < clear; index += 1) suffix[index] = index;
  for (let offset = 0; offset < bytes.length && written < size;) {
    buffer |= bytes[offset] << bits;
    offset += 1;
    bits += 8;
    while (bits >= codeSize && written < size) {
      let code = buffer & ((1 << codeSize) - 1);
      buffer >>= codeSize;
      bits -= codeSize;
      if (code === clear) {
        codeSize = minCodeSize + 1;
        available = clear + 2;
        previous = -1;
        continue;
      }
      if (code === end) return out;
      if (previous === -1) {
        out[written] = suffix[code];
        written += 1;
        previous = code;
        first = code;
        continue;
      }
      // A code that is not in the table yet (and is not the very next one) is damage: what was read so far is what there is.
      if (code > available) return out;
      const incoming = code;
      let top = 0;
      if (code >= available) {
        stack[top] = first;
        top += 1;
        code = previous;
      }
      while (code >= clear && top < 4096) {
        stack[top] = suffix[code];
        top += 1;
        code = prefix[code];
      }
      first = suffix[code];
      stack[top] = first;
      top += 1;
      if (available < 4096) {
        prefix[available] = previous;
        suffix[available] = first;
        available += 1;
        if ((available & (available - 1)) === 0 && available < 4096) codeSize += 1;
      }
      previous = incoming;
      while (top > 0 && written < size) {
        top -= 1;
        out[written] = stack[top];
        written += 1;
      }
    }
    position = offset;
  }
  void position;
  return out;
}

const readColors = (bytes, offset, count) => bytes.subarray(offset, offset + count * 3);

const DAMAGED = 'This GIF cannot be read.';
const damaged = () => new Error(DAMAGED);

// The start of the file: { width, height, colors (those of the whole file, or null), offset (where the rest begins) }.
function readHead(bytes) {
  const tag = String.fromCharCode(...bytes.subarray(0, 6));
  if (tag !== 'GIF87a' && tag !== 'GIF89a') throw damaged();
  const width = bytes[6] | (bytes[7] << 8);
  const height = bytes[8] | (bytes[9] << 8);
  if (!width || !height || width * height > MAX_PIXELS) throw damaged();
  if (!(bytes[10] & 0x80)) return { width, height, colors: null, offset: 13 };
  const count = 2 << (bytes[10] & 7);
  return { width, height, colors: readColors(bytes, 13, count), offset: 13 + count * 3 };
}

// The frames, one after another, without reading a pixel: { delayMs, disposal, transparent, left, top, width, height, interlaced, colors, minCodeSize, chunks (the pieces of its data), size (of them all) }. A file
// that is damaged (or cut short) ends in an error.
function* framesOf(bytes, { width, height, colors: globalColors, offset }) {
  const plain = { delayMs: 100, disposal: 0, transparent: -1 };
  let control = plain;
  while (offset < bytes.length) {
    const block = bytes[offset];
    offset += 1;
    if (block === 0x3b) return;
    if (block === 0x21) {
      const label = bytes[offset];
      offset += 1;
      if (label === 0xf9) {
        const flags = bytes[offset + 1];
        control = { delayMs: (bytes[offset + 2] | (bytes[offset + 3] << 8)) * 10, disposal: (flags >> 2) & 7, transparent: flags & 1 ? bytes[offset + 4] : -1 };
      }
      while (offset < bytes.length && bytes[offset] !== 0) offset += bytes[offset] + 1;
      if (offset >= bytes.length) throw damaged();
      offset += 1;
    } else if (block === 0x2c) {
      const frame = {
        ...control,
        left: bytes[offset] | (bytes[offset + 1] << 8),
        top: bytes[offset + 2] | (bytes[offset + 3] << 8),
        width: bytes[offset + 4] | (bytes[offset + 5] << 8),
        height: bytes[offset + 6] | (bytes[offset + 7] << 8),
        interlaced: Boolean(bytes[offset + 8] & 0x40)
      };
      const flags = bytes[offset + 8];
      offset += 9;
      // A frame lies inside the picture (a file that says otherwise is damaged: reading it would only take time).
      if (!frame.width || !frame.height || frame.left + frame.width > width || frame.top + frame.height > height) throw damaged();
      let colors = globalColors;
      if (flags & 0x80) {
        const count = 2 << (flags & 7);
        colors = readColors(bytes, offset, count);
        offset += count * 3;
      }
      const minCodeSize = bytes[offset];
      offset += 1;
      const chunks = [];
      let size = 0;
      while (offset < bytes.length && bytes[offset] !== 0) {
        const length = bytes[offset];
        chunks.push(bytes.subarray(offset + 1, offset + 1 + length));
        size += length;
        offset += length + 1;
      }
      if (offset >= bytes.length) throw damaged();
      offset += 1;
      if (!colors || minCodeSize < 1 || minCodeSize > 8) throw damaged();
      yield { ...frame, colors, minCodeSize, chunks, size };
      control = plain;
    } else {
      throw damaged();
    }
  }
}

// Interlaced rows come in four passes.
function rowOf(row, { height, interlaced }) {
  if (!interlaced) return row;
  const pass1 = Math.ceil(height / 8);
  const pass2 = Math.ceil((height - 4) / 8);
  const pass3 = Math.ceil((height - 2) / 4);
  if (row < pass1) return row * 8;
  if (row < pass1 + pass2) return (row - pass1) * 8 + 4;
  if (row < pass1 + pass2 + pass3) return (row - pass1 - pass2) * 4 + 2;
  return (row - pass1 - pass2 - pass3) * 2 + 1;
}

/** Puts one frame after another on the picture: `next(frame)` gives the whole picture at that moment (its RGBA, the same array every time: copy it to keep it). */
function createGifPainter(width, height) {
  const canvas = new Uint8ClampedArray(width * height * 4);
  let finish = null;
  return function next(frame) {
    finish?.();
    const data = new Uint8Array(frame.size);
    let at = 0;
    for (const chunk of frame.chunks) { data.set(chunk, at); at += chunk.length; }
    const indices = lzwDecode(frame.minCodeSize, data, frame.width * frame.height);
    const before = frame.disposal === 3 ? canvas.slice() : null;
    for (let row = 0; row < frame.height; row += 1) {
      const y = frame.top + rowOf(row, frame);
      if (y >= height) continue;
      for (let column = 0; column < frame.width; column += 1) {
        const x = frame.left + column;
        const index = indices[row * frame.width + column];
        if (x >= width || index === frame.transparent) continue;
        const target = (y * width + x) * 4;
        canvas[target] = frame.colors[index * 3];
        canvas[target + 1] = frame.colors[index * 3 + 1];
        canvas[target + 2] = frame.colors[index * 3 + 2];
        canvas[target + 3] = 255;
      }
    }
    // What is left of this frame when the next one is drawn.
    finish = () => {
      if (frame.disposal === 2) {
        for (let y = frame.top; y < Math.min(height, frame.top + frame.height); y += 1) {
          for (let x = frame.left; x < Math.min(width, frame.left + frame.width); x += 1) canvas.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 4);
        }
      } else if (before) {
        canvas.set(before);
      }
    };
    return canvas;
  };
}

/**
 * { width, height, frames: [{ rgba, delayMs }], loops } for the bytes of a GIF, or null when they are not one that can be read (not a GIF, cut short, more than 64 frames, too big).
 * `rgba` is a Uint8ClampedArray of width * height * 4 for the whole picture at that moment.
 */
export function decodeGif(input) {
  try {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const head = readHead(bytes);
    const { width, height } = head;
    const paint = createGifPainter(width, height);
    const frames = [];
    for (const frame of framesOf(bytes, head)) {
      if (frames.length >= MAX_FRAMES) return null;
      frames.push({ rgba: paint(frame).slice(), delayMs: frame.delayMs });
    }
    return frames.length ? { width, height, frames, loops: true } : null;
  } catch {
    return null;
  }
}

// A frame with next to no time of its own stays 100 ms, as every browser shows it.
const shownFor = (delayMs) => (delayMs > 10 ? delayMs : 100);

/**
 * How a GIF goes on, without drawing it (however long it is): { width, height, starts (the second each frame begins at), duration (seconds) }, or null for what is not a GIF that can be read. One that is damaged
 * later on is what comes before the damage.
 */
export function gifTimes(input) {
  const starts = [];
  let size = null;
  let total = 0;
  try {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const head = readHead(bytes);
    size = { width: head.width, height: head.height };
    for (const frame of framesOf(bytes, head)) {
      starts.push(total / 1000);
      total += shownFor(frame.delayMs);
    }
  } catch {
    // What was read so far is what there is.
  }
  return size && starts.length ? { ...size, starts, duration: total / 1000 } : null;
}

/** Pixels that are drawn in one go before anything else may run. */
const PIXELS_AT_A_TIME = 6_000_000;

/**
 * Some of the frames of a GIF, one after another, as the person sees them: { number, rgba (on white: a hole becomes white) }. Every frame before one that is asked for has to be drawn, so other work is let in
 * between (`pause()`), and no more than `maxPixels` are drawn (the frames after that do not come). `numbers` are in order.
 */
export async function* gifFramesOf(input, numbers, { maxPixels = 600_000_000, pause = () => new Promise((resolve) => { setTimeout(resolve, 0); }) } = {}) {
  const wanted = new Set(numbers);
  const last = Math.max(...wanted);
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let number = 0;
  let drawn = 0;
  let since = 0;
  try {
    const head = readHead(bytes);
    const paint = createGifPainter(head.width, head.height);
    for (const frame of framesOf(bytes, head)) {
      drawn += frame.width * frame.height;
      since += frame.width * frame.height;
      if (number > last || drawn > maxPixels) return;
      const picture = paint(frame);
      if (wanted.has(number)) {
        const rgba = picture.slice();
        for (let at = 3; at < rgba.length; at += 4) if (rgba[at] === 0) rgba.fill(255, at - 3, at + 1);
        yield { number, rgba };
      }
      number += 1;
      if (since >= PIXELS_AT_A_TIME) { since = 0; await pause(); }
    }
  } catch (error) {
    // (A file that is damaged: what was drawn so far is what there is.)
    if (error?.message !== DAMAGED) throw error;
  }
}
