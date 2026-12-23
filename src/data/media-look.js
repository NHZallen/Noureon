// How the model of a reply looks at a video, a picture or a page of a scan (view_project_file; docs/superpowers/specs/2026-12-23-bug-fix-and-relay-plan.md, §2.1): it says where and how closely, and is
// shown pictures. Many frames of a video are put together on one sheet, each with its second written on it, so that a long look costs one picture and not twenty; and a part of a picture can be asked for
// again, cut from the original (not from the small copy) so that small print can be read. One module for the page and the server, so both show the same: what differs is given to it (an ffmpeg, a canvas,
// a PDF reader). Pure: no window, no document, no browser storage.

import { MAX_RESULT_IMAGE_CHARS } from './tool-result.js';

/** The most frames one look may ask for, and how many are shown when the model does not say. */
export const LOOK_FRAMES_MAX = 48;
export const LOOK_FRAMES_DEFAULT = 9;
/** The seconds a look covers when only its start is named. */
export const LOOK_SPAN = 30;
/** The frames on one sheet at most: more would be too small to see anything in. */
export const SHEET_FRAMES_MAX = 16;
/** The longest side of a sheet and of a single picture (the models make a larger one small again). */
export const SHEET_SIDE = 1536;
export const PICTURE_SIDE = 1280;
const FRAME_SIDE = 768;
const GAP = 4;
const QUALITIES = Object.freeze([0.82, 0.7, 0.55, 0.4]);

const isGiven = (value) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && !value.length);
const numberOf = (value) => (isGiven(value) && Number.isFinite(Number(value)) ? Number(value) : null);
const tenth = (value) => Math.round(value * 10) / 10;

/** "1:05", "1:05.5" or "1:02:03": a second as it is written on a frame (a tenth when it is not whole). */
export function clockOf(seconds) {
  const tenths = Math.max(0, Math.round((Number(seconds) || 0) * 10));
  const whole = Math.floor(tenths / 10);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = `${String(whole % 60).padStart(2, '0')}${tenths % 10 ? `.${tenths % 10}` : ''}`;
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** A part of a picture as fractions { x, y, w, h }, from [left, top, right, bottom] in percent; null when it is the whole or not one. A part is at least 2% of a side. */
export function areaOf(value) {
  if (!Array.isArray(value) || value.length !== 4) return null;
  const [left, top, right, bottom] = value.map((entry) => Math.min(100, Math.max(0, Number(entry))));
  if (![left, top, right, bottom].every(Number.isFinite) || right - left < 2 || bottom - top < 2) return null;
  if (left <= 0 && top <= 0 && right >= 100 && bottom >= 100) return null;
  return { x: left / 100, y: top / 100, w: (right - left) / 100, h: (bottom - top) / 100 };
}

/**
 * What the arguments of a call ask for: { times: number[] | null, from, to, frames, page, area }. For a video: `times` (the very seconds), or a range (`start`/`at` and `end`) and how many (`frames`).
 */
export function lookOf(args = {}) {
  const times = Array.isArray(args.times) ? args.times.map(numberOf).filter((value) => value !== null && value >= 0).slice(0, LOOK_FRAMES_MAX) : [];
  const start = numberOf(args.start) ?? numberOf(args.at);
  const end = numberOf(args.end);
  const page = numberOf(args.page);
  const frames = numberOf(args.frames);
  return {
    times: times.length ? times : null,
    from: start === null ? null : Math.max(0, start),
    to: end === null ? null : Math.max(0, end),
    frames: frames === null ? null : Math.min(LOOK_FRAMES_MAX, Math.max(1, Math.round(frames))),
    page: Number.isInteger(page) && page >= 1 ? page : null,
    area: areaOf(args.area)
  };
}
/** Two looks with the same key show the same. */
export const lookKey = (look) => JSON.stringify([look.times, look.from, look.to, look.frames, look.page, look.area]);

/** The seconds at which frames of a video that lasts `duration` are taken: in order, each once, none past the end. */
export function framesAt(duration, look = {}) {
  const total = Math.max(0, Number(duration) || 0);
  // The very end of a file has no frame to give.
  const last = Math.max(0, total - 0.1);
  if (look.times?.length) return [...new Set(look.times.map((time) => tenth(Math.min(total ? last : time, time))))].sort((left, right) => left - right);
  let from = Math.min(look.from ?? 0, last);
  let to = look.to ?? (look.from === null || look.from === undefined ? total : from + LOOK_SPAN);
  if (total) to = Math.min(to, total);
  if (to < from) [from, to] = [to, from];
  const span = to - from;
  if (span <= 0) return [tenth(from)];
  // Not more than ten a second: they would be the same picture.
  const count = Math.min(look.frames ?? LOOK_FRAMES_DEFAULT, Math.max(1, Math.floor(span * 10)));
  return [...new Set(Array.from({ length: count }, (_, index) => tenth(Math.min(last || from, from + (span * (index + 0.5)) / count))))];
}

/** How `count` pictures of `width` by `height` are laid out on one sheet: large, and with few empty places. { columns, rows, cellWidth, cellHeight } */
export function sheetLayout(count, width, height, side = SHEET_SIDE) {
  let best = null;
  for (let columns = 1; columns <= count; columns += 1) {
    const rows = Math.ceil(count / columns);
    const scale = Math.min((side - GAP * (columns - 1)) / columns / width, (side - GAP * (rows - 1)) / rows / height, 1);
    const worth = scale * (count / (columns * rows)) ** 1.5;
    if (!best || worth > best.worth + 1e-9) best = { columns, rows, scale, worth };
  }
  return { columns: best.columns, rows: best.rows, cellWidth: Math.max(1, Math.floor(width * best.scale)), cellHeight: Math.max(1, Math.floor(height * best.scale)) };
}

// The digits drawn as dots (3 by 5): the server may have no font, and both places write the same.
const GLYPHS = Object.freeze({
  0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'], 3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'],
  5: ['111', '100', '111', '001', '111'], 6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'], 8: ['111', '101', '111', '101', '111'], 9: ['111', '101', '111', '001', '111'],
  ':': ['0', '1', '0', '1', '0'], '.': ['0', '0', '0', '0', '1']
});
function drawClock(context, text, x, bottom, dot) {
  const glyphs = [...text].map((character) => GLYPHS[character]).filter(Boolean);
  const width = glyphs.reduce((sum, glyph) => sum + glyph[0].length + 1, 1) * dot;
  context.fillStyle = 'black';
  context.fillRect(x, bottom - 7 * dot, width, 7 * dot);
  context.fillStyle = 'white';
  let left = x + dot;
  for (const glyph of glyphs) {
    glyph.forEach((row, line) => [...row].forEach((on, column) => { if (on === '1') context.fillRect(left + column * dot, bottom - (6 - line) * dot, dot, dot); }));
    left += (glyph[0].length + 1) * dot;
  }
}

/**
 * The hand that draws. `kit`: { createCanvas(width, height) -> { context, toJpeg(quality 0..1) -> Uint8Array | Promise }, loadImage(bytes, mimeType) -> Promise<a drawable with width and height> },
 * `toBase64(bytes)`. Every picture it gives is { mimeType: 'image/jpeg', data } that fits an answer of a tool, or null.
 */
export function createLookPainter({ kit, toBase64, maxChars = MAX_RESULT_IMAGE_CHARS }) {
  const finish = async (surface) => {
    for (const quality of QUALITIES) {
      const data = toBase64(await surface.toJpeg(quality));
      if (data.length <= maxChars) return { mimeType: 'image/jpeg', data };
    }
    return null;
  };
  const blank = (width, height, colour) => {
    const surface = kit.createCanvas(width, height);
    surface.context.fillStyle = colour;
    surface.context.fillRect(0, 0, width, height);
    return surface;
  };
  return {
    /** A picture, or a part of it, at most PICTURE_SIDE on its longest side; a small part is drawn up to twice as large. */
    async picture(bytes, mimeType, area = null) {
      const source = await kit.loadImage(bytes, mimeType);
      const part = area || { x: 0, y: 0, w: 1, h: 1 };
      const width = Math.max(1, source.width * part.w);
      const height = Math.max(1, source.height * part.h);
      const longest = Math.max(width, height);
      for (const side of [PICTURE_SIDE, 900, 600]) {
        const scale = Math.min(side / longest, area ? 2 : 1);
        const surface = blank(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), 'white');
        surface.context.drawImage(source, source.width * part.x, source.height * part.y, width, height, 0, 0, Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
        const made = await finish(surface);
        if (made) return made;
      }
      return null;
    },
    /** Frames ([{ at, data (bytes), mimeType }], SHEET_FRAMES_MAX at most) on one sheet, read from left to right and down, each with its second at its lower left. */
    async sheet(frames) {
      const pictures = await Promise.all(frames.map((frame) => kit.loadImage(frame.data, frame.mimeType)));
      const { columns, rows, cellWidth, cellHeight } = sheetLayout(pictures.length, pictures[0].width, pictures[0].height);
      const surface = blank(columns * cellWidth + (columns - 1) * GAP, rows * cellHeight + (rows - 1) * GAP, 'black');
      const dot = Math.max(3, Math.round(Math.min(cellWidth, cellHeight) / 90));
      pictures.forEach((picture, index) => {
        const x = (index % columns) * (cellWidth + GAP);
        const y = Math.floor(index / columns) * (cellHeight + GAP);
        surface.context.drawImage(picture, 0, 0, picture.width, picture.height, x, y, cellWidth, cellHeight);
        drawClock(surface.context, clockOf(frames[index].at), x, y + cellHeight, dot);
      });
      return finish(surface);
    }
  };
}

/**
 * `look(entry, { bytes (Uint8Array), mimeType, name }, look)` resolves the pictures the model is shown: [{ mimeType, data (base64), times? (the seconds on it), page? }], or null for a file that cannot be
 * looked at. `openMedia({ data, name, mime })` opens a video (createMediaToolbox), `openPdf(bytes)` a scan (openPdfPages). `parallel`: frames taken at the same time (one on a page).
 */
export function createLooker({ painter, openMedia, openPdf, toBase64, parallel = 1 }) {
  return async function look(entry, { bytes, mimeType = '', name = '' }, asked) {
    if (entry.kind === 'scan') {
      const pdf = await openPdf(bytes);
      try {
        // The page is drawn larger when only a part of it is wanted, so that the part is as clear as a whole page.
        const part = asked.area ? Math.max(asked.area.w, asked.area.h) : 1;
        const drawn = await pdf.render(asked.page, asked.area ? { side: Math.min(4096, Math.round(PICTURE_SIDE / part)) } : { side: PICTURE_SIDE });
        const made = asked.area ? await painter.picture(drawn.bytes, drawn.mimeType, asked.area) : { mimeType: drawn.mimeType, data: toBase64(drawn.bytes) };
        const fits = made && made.data.length <= MAX_RESULT_IMAGE_CHARS ? made : await painter.picture(drawn.bytes, drawn.mimeType);
        return fits ? [{ ...fits, page: asked.page }] : null;
      } finally {
        await pdf.close?.();
      }
    }
    if (entry.kind === 'video') {
      const media = await openMedia({ data: bytes, name, mime: mimeType });
      if (!media) return null;
      try {
        const times = framesAt(entry.duration || (await media.probe()).duration, asked);
        const alone = times.length === 1;
        const frames = new Array(times.length).fill(null);
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(parallel, times.length) }, async () => {
          while (next < times.length) {
            const index = next;
            next += 1;
            const frame = await media.frame(times[index], { side: alone || times.length <= 4 ? PICTURE_SIDE : FRAME_SIDE, area: asked.area });
            if (frame) frames[index] = { ...frame, at: times[index] };
          }
        }));
        const taken = frames.filter(Boolean);
        if (!taken.length) return null;
        if (taken.length === 1) {
          const made = await painter.picture(taken[0].data, taken[0].mimeType);
          return made ? [{ ...made, times: [taken[0].at] }] : null;
        }
        const sheets = [];
        const count = Math.ceil(taken.length / SHEET_FRAMES_MAX);
        const size = Math.ceil(taken.length / count);
        for (let index = 0; index < taken.length; index += size) {
          const group = taken.slice(index, index + size);
          const made = await painter.sheet(group);
          if (made) sheets.push({ ...made, times: group.map((frame) => frame.at) });
        }
        return sheets.length ? sheets : null;
      } finally {
        await media.close();
      }
    }
    if (entry.kind === 'audio') return null;
    const made = await painter.picture(bytes, mimeType || 'image/png', asked.area);
    return made ? [made] : null;
  };
}
