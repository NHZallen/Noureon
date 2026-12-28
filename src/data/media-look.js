// How the model of a reply looks at a video, a picture or a page of a scan (view_project_file; docs/superpowers/specs/2026-12-23-bug-fix-and-relay-plan.md, §2.1): it says where and how closely, and is
// shown pictures. Many frames of a video are put together on one sheet, side by side with nothing written on them (it would cover the picture; the model is told the second of each in words), so that a long look costs one picture and not twenty; and a part of a picture can be asked for
// again, cut from the original (not from the small copy) so that small print can be read. One module for the page and the server, so both show the same: what differs is given to it (an ffmpeg, a canvas,
// a PDF reader). Pure: no window, no document, no browser storage.

import { MAX_RESULT_IMAGE_CHARS } from './tool-result.js';

/**
 * Not a choice, only what a request can carry (fifty sheets are about fifteen of its twenty megabytes): the model says how many frames it wants of a video, and every frame of a GIF goes with its message, on as many
 * sheets as they need (Allen, 2026-12-24: as many as there may be pictures).
 */
export const LOOK_FRAMES_MAX = 1200;
/** When the model does not say how many: about one a second, in these limits. */
export const LOOK_FRAMES_DEFAULT = Object.freeze({ least: 9, most: 24 });
/** The seconds a look covers when only its start is named. */
export const LOOK_SPAN = 30;
/** The frames on one sheet at most: more would be too small to see anything in. */
export const SHEET_FRAMES_MAX = 24;
/** The longest side of a sheet and of a single picture (the models make a larger one small again). */
export const SHEET_SIDE = 1536;
export const PICTURE_SIDE = 1280;
const FRAME_SIDE = 768;
const GAP = 2;
const QUALITIES = Object.freeze([0.82, 0.7, 0.55, 0.4]);

const isGiven = (value) => value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && !value.length);
const numberOf = (value) => (isGiven(value) && Number.isFinite(Number(value)) ? Number(value) : null);
const tenth = (value) => Math.round(value * 10) / 10;

/** "1:05", "1:05.5" or "1:02:03": a second as the model is told it (a tenth when it is not whole; `digits`: 2 for hundredths). */
export function clockOf(seconds, digits = 1) {
  const unit = 10 ** digits;
  const parts = Math.max(0, Math.round((Number(seconds) || 0) * unit));
  const whole = Math.floor(parts / unit);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = `${String(whole % 60).padStart(2, '0')}${parts % unit ? `.${String(parts % unit).padStart(digits, '0')}` : ''}`;
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** The seconds of the frames of a sheet, as they stand on it: "row 1: 0:00, 0:01; row 2: 0:02, 0:03". Frames that follow each other faster than a tenth of a second (a GIF) are told in hundredths. */
export function timesOnSheet(times, columns = times.length) {
  const fast = times.some((time, index) => index > 0 && clockOf(time) === clockOf(times[index - 1]));
  return Array.from({ length: Math.ceil(times.length / columns) }, (_, row) => `row ${row + 1}: ${times.slice(row * columns, (row + 1) * columns).map((time) => clockOf(time, fast ? 2 : 1)).join(', ')}`).join('; ');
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
 * What the arguments of a call ask for: { times: number[] | null, from, to, frames, perSheet, page, area }. For a video: `times` (the very seconds), or a range (`start`/`at` and `end`) and how many (`frames`),
 * and how many of them go on one sheet (`per_sheet`: fewer are each larger; null: as many as a sheet holds).
 */
export function lookOf(args = {}) {
  const times = Array.isArray(args.times) ? args.times.map(numberOf).filter((value) => value !== null && value >= 0).slice(0, LOOK_FRAMES_MAX) : [];
  const start = numberOf(args.start) ?? numberOf(args.at);
  const end = numberOf(args.end);
  const page = numberOf(args.page);
  const frames = numberOf(args.frames);
  const perSheet = numberOf(args.per_sheet);
  return {
    times: times.length ? times : null,
    from: start === null ? null : Math.max(0, start),
    to: end === null ? null : Math.max(0, end),
    frames: frames === null ? null : Math.min(LOOK_FRAMES_MAX, Math.max(1, Math.round(frames))),
    perSheet: perSheet === null ? null : Math.min(SHEET_FRAMES_MAX, Math.max(1, Math.round(perSheet))),
    page: Number.isInteger(page) && page >= 1 ? page : null,
    area: areaOf(args.area)
  };
}
/** Two looks with the same key show the same. */
export const lookKey = (look) => JSON.stringify([look.times, look.from, look.to, look.frames, look.perSheet, look.page, look.area]);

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
  const usual = Math.min(LOOK_FRAMES_DEFAULT.most, Math.max(LOOK_FRAMES_DEFAULT.least, Math.round(span)));
  const count = Math.min(look.frames ?? usual, Math.max(1, Math.floor(span * 10)));
  return [...new Set(Array.from({ length: count }, (_, index) => tenth(Math.min(last || from, from + (span * (index + 0.5)) / count))))];
}

/** How many of `count` frames go on each sheet: as alike as can be, none with more than was asked for (`most`) or than a sheet holds. */
export const framesPerSheet = (count, most = null) => Math.ceil(count / Math.ceil(count / (most || SHEET_FRAMES_MAX)));

/** How `count` pictures of `width` by `height` are laid out on one sheet: large, and with few empty places. { columns, rows, cellWidth, cellHeight } */
export function sheetLayout(count, width, height, side = SHEET_SIDE) {
  let best = null;
  for (let columns = 1; columns <= count; columns += 1) {
    const rows = Math.ceil(count / columns);
    const scale = Math.min((side - GAP * (columns - 1)) / columns / width, (side - GAP * (rows - 1)) / rows / height, 1);
    const worth = scale * (count / (columns * rows)) ** 1.5;
    // Of two that are as good (small frames, which fit as they are), the one nearer to a square.
    const longest = Math.max(columns * width, rows * height);
    if (!best || worth > best.worth + 1e-9 || (worth > best.worth - 1e-9 && longest < best.longest)) best = { columns, rows, scale, worth, longest };
  }
  return { columns: best.columns, rows: best.rows, cellWidth: Math.max(1, Math.floor(width * best.scale)), cellHeight: Math.max(1, Math.floor(height * best.scale)) };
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
  // A frame of a video is a file ({ data, mimeType }), one of a GIF is its pixels ({ rgba, width, height }).
  const drawableOf = async (frame) => {
    if (!frame.rgba) return kit.loadImage(frame.data, frame.mimeType);
    const { context } = kit.createCanvas(frame.width, frame.height);
    const pixels = context.createImageData(frame.width, frame.height);
    pixels.data.set(frame.rgba);
    context.putImageData(pixels, 0, 0);
    return context.canvas;
  };
  const drawn = async (source, area, most) => {
    const part = area || { x: 0, y: 0, w: 1, h: 1 };
    const width = Math.max(1, source.width * part.w);
    const height = Math.max(1, source.height * part.h);
    const longest = Math.max(width, height);
    for (const side of [PICTURE_SIDE, 900, 600]) {
      const scale = Math.min(side / longest, most);
      const surface = blank(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), 'white');
      surface.context.drawImage(source, source.width * part.x, source.height * part.y, width, height, 0, 0, Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
      const made = await finish(surface);
      if (made) return made;
    }
    return null;
  };
  return {
    /** A picture, or a part of it, at most PICTURE_SIDE on its longest side; a small part is drawn up to twice as large. */
    picture: async (bytes, mimeType, area = null) => drawn(await kit.loadImage(bytes, mimeType), area, area ? 2 : 1),
    /** One frame as a picture of its own (`enlarge`: up to twice as large, for a part of one). */
    still: async (frame, { enlarge = false } = {}) => drawn(await drawableOf(frame), null, enlarge ? 2 : 1),
    /**
     * A sheet for `count` frames of `width` by `height` (SHEET_FRAMES_MAX at most), read from left to right and down: `put(frame)` one after another ({ data (bytes), mimeType } or { rgba, width, height }), so that
     * no more than one has to be in memory; `finish()` gives the picture, `columns` says how many stand in a row.
     */
    beginSheet(count, width, height) {
      const { columns, rows, cellWidth, cellHeight } = sheetLayout(count, width, height);
      const surface = blank(columns * cellWidth + (columns - 1) * GAP, rows * cellHeight + (rows - 1) * GAP, 'black');
      let index = 0;
      return {
        async put(frame) {
          const picture = await drawableOf(frame);
          surface.context.drawImage(picture, 0, 0, picture.width, picture.height, (index % columns) * (cellWidth + GAP), Math.floor(index / columns) * (cellHeight + GAP), cellWidth, cellHeight);
          index += 1;
        },
        async finish() {
          const made = await finish(surface);
          return made && { ...made, columns };
        }
      };
    },
    /** The files of some frames ([{ data (bytes), mimeType }]) on one sheet. */
    async sheet(frames) {
      const first = await drawableOf(frames[0]);
      const sheet = this.beginSheet(frames.length, first.width, first.height);
      for (const frame of frames) await sheet.put(frame);
      return sheet.finish();
    }
  };
}

/**
 * `look(entry, { bytes (Uint8Array), mimeType, name }, look)` resolves the pictures the model is shown: [{ mimeType, data (base64), times? (the seconds of its frames), columns? (how many of them in a row), page? }], or null for a file that cannot be
 * looked at. `openMedia({ data, name, mime })` opens a video (createMediaToolbox), `openPdf(bytes)` a scan (openPdfPages). `parallel`: frames taken at the same time (one on a page).
 * `lookAtMoving(file, asked)`: the pictures of a GIF (shared/pictures/gif-look.js), or null for one that cannot be read, which is then a picture like any other.
 */
export function createLooker({ painter, openMedia, openPdf, toBase64, parallel = 1, lookAtMoving = null }) {
  return async function look(entry, { bytes, mimeType = '', name = '' }, asked) {
    if (lookAtMoving && /^image\/gif\b/i.test(mimeType)) {
      const shown = await lookAtMoving({ bytes, painter, look: asked });
      if (shown) return shown;
    }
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
        // (Drawn large when a sheet has few of them: two on a sheet are each as wide as it is.)
        const large = times.length <= 4 || (asked.perSheet !== null && asked.perSheet !== undefined && asked.perSheet <= 2);
        const frames = new Array(times.length).fill(null);
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(parallel, times.length) }, async () => {
          while (next < times.length) {
            const index = next;
            next += 1;
            const frame = await media.frame(times[index], { side: large ? PICTURE_SIDE : FRAME_SIDE, area: asked.area });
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
        const size = framesPerSheet(taken.length, asked.perSheet);
        for (let index = 0; index < taken.length; index += size) {
          const group = taken.slice(index, index + size);
          const made = group.length === 1 ? await painter.picture(group[0].data, group[0].mimeType) : await painter.sheet(group);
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
