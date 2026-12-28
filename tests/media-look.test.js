// How the model looks at a video, a picture or a page of a scan (src/data/media-look.js), drawn for real with the canvas and the ffmpeg of the server.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createCanvas, loadImage } from '@napi-rs/canvas';

import { createServerMediaViewer } from '../server/project-media-view.js';
import { SHEET_FRAMES_MAX, areaOf, clockOf, framesAt, framesPerSheet, lookKey, lookOf, sheetLayout } from '../src/data/media-look.js';
import { PROJECT_VIEW_CHARS_MAX, createProjectFilesLoader } from '../src/data/project-files-tool.js';

let has = true;
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { has = false; }

test('the model says where and how closely: the whole video, a part, how many frames, or the very seconds', () => {
  assert.deepEqual([5, 15, 90, 3600].map((seconds) => framesAt(seconds, lookOf({})).length), [9, 15, 24, 24], 'about one a second over the whole when nothing is said, on one sheet');
  assert.deepEqual(framesAt(90, lookOf({ frames: 9 })), [5, 15, 25, 35, 45, 55, 65, 75, 85]);
  assert.deepEqual(framesAt(90, lookOf({ start: 10, end: 20, frames: 5 })), [11, 13, 15, 17, 19]);
  assert.deepEqual(framesAt(90, lookOf({ at: 40, frames: 3 })), [45, 55, 65], 'only a start: thirty seconds from it');
  assert.deepEqual(framesAt(90, lookOf({ start: 20, end: 10, frames: 2 })), [12.5, 17.5], 'the wrong way round is understood');
  assert.deepEqual(framesAt(90, lookOf({ times: [30.04, 5, 5, 400] })), [5, 30, 89.9], 'in order, each once, none past the end');
  assert.deepEqual(framesAt(90, lookOf({ start: 200 })), [89.9], 'a start past the end');
  assert.equal(framesAt(3600, lookOf({ frames: 500 })).length, 500, 'as many as it asks for');
  assert.equal(framesAt(90, lookOf({ start: 1, end: 1.5, frames: 40 })).length, 5, 'never more than ten a second');
  assert.deepEqual(framesAt(0, lookOf({})), [0]);
  assert.equal(lookKey(lookOf({ file: 'a', start: 3 })), lookKey(lookOf({ file: 'b', start: '3' })));
});

test('seconds are written as a clock, and a part of a picture is four percents; anything else is the whole', () => {
  assert.deepEqual([clockOf(5), clockOf(65.5), clockOf(3723), clockOf(59.96)], ['0:05', '1:05.5', '1:02:03', '1:00']);
  assert.deepEqual(areaOf([50, 0, 100, 40]), { x: 0.5, y: 0, w: 0.5, h: 0.4 });
  for (const value of [undefined, null, 'x', [1, 2, 3], [0, 0, 100, 100], [50, 0, 40, 10], [10, 10, 11, 50], ['a', 0, 1, 2]]) assert.equal(areaOf(value), null, JSON.stringify(value));
});

test('the frames of a sheet are laid out large, with few empty places, wide or tall', () => {
  assert.deepEqual([sheetLayout(9, 1920, 1080).columns, sheetLayout(16, 1920, 1080).columns, sheetLayout(2, 1920, 1080).columns], [3, 4, 1]);
  const tall = sheetLayout(8, 1080, 1920);
  assert.deepEqual([tall.columns, tall.rows], [4, 2]);
  assert.ok(sheetLayout(9, 1920, 1080).cellWidth * 3 <= 1536);
});

test('the model chooses how many frames go on a sheet: fewer are each larger, and the sheets are as alike as can be', () => {
  assert.deepEqual(['6', 0, 100, undefined].map((value) => lookOf({ per_sheet: value }).perSheet), [6, 1, SHEET_FRAMES_MAX, null]);
  assert.notEqual(lookKey(lookOf({ frames: 12 })), lookKey(lookOf({ frames: 12, per_sheet: 6 })), 'another layout of the same frames is another look');
  assert.deepEqual([framesPerSheet(16, 6), framesPerSheet(24), framesPerSheet(30, null), framesPerSheet(7, 6)], [6, 24, 15, 4]);
  // Six frames of a wide recording: two across and three down, each nearly as wide as half the sheet.
  const six = sheetLayout(6, 768, 432);
  assert.deepEqual([six.columns, six.rows], [2, 3]);
  assert.ok(six.cellWidth > 750);
  assert.ok(sheetLayout(24, 768, 432).cellWidth < 400);
});

const decode = async (picture) => {
  const image = await loadImage(Buffer.from(picture.data, 'base64'));
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  return { width: image.width, height: image.height, at: (x, y) => { const [r, g, b] = context.getImageData(Math.floor(x * image.width), Math.floor(y * image.height), 1, 1).data; return r > 200 && g > 200 && b < 90 ? 'yellow' : r > 180 && g < 90 && b < 90 ? 'red' : b > 180 && r < 90 && g < 90 ? 'blue' : `${r},${g},${b}`; } };
};

test('a video of three colours: a sheet shows them in order, one second is one large picture, and a part is cut from the original', { skip: !has }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'look-'));
  try {
    const path = join(folder, 'v.mp4');
    // Six seconds: blue, yellow, red, two seconds each, and a small red mark at the upper right that a whole frame shows as a few dots.
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=blue:s=1280x720:d=2:r=10', '-f', 'lavfi', '-i', 'color=yellow:s=1280x720:d=2:r=10', '-f', 'lavfi', '-i', 'color=red:s=1280x720:d=2:r=10', '-filter_complex', '[0][1][2]concat=n=3,drawbox=x=1180:y=20:w=80:h=80:color=red:t=fill', '-pix_fmt', 'yuv420p', path]);
    const view = createServerMediaViewer({ files: { load: async () => readFileSync(path) }, userId: 'u' });
    const entry = { kind: 'video', name: 'v.mp4', mimeType: 'video/mp4', fileHash: 'x' };
    const [sheet, ...more] = await view(entry, lookOf({ frames: 3 }));
    assert.equal(more.length, 0);
    assert.deepEqual([sheet.times, sheet.columns], [[1, 3, 5], sheetLayout(3, 1280, 720).columns]);
    const seen = await decode(sheet);
    const { columns, rows } = sheetLayout(3, 1280, 720);
    const colours = sheet.times.map((_, index) => seen.at(((index % columns) + 0.5) / columns, (Math.floor(index / columns) + 0.5) / rows));
    assert.deepEqual(colours, ['blue', 'yellow', 'red']);
    // Nothing is written on a frame: its lower left corner, where the second used to stand, is the picture too.
    assert.deepEqual(sheet.times.map((_, index) => seen.at(((index % columns) + 0.02) / columns, (Math.floor(index / columns) + 0.96) / rows)), ['blue', 'yellow', 'red']);
    const chosen = await view(entry, lookOf({ frames: 12, per_sheet: 6 }));
    assert.deepEqual(chosen.map((item) => [item.times.length, item.columns]), [[6, 2], [6, 2]]);
    assert.ok((await decode(chosen[0])).width > 1500, 'two frames across the whole of the sheet');
    const [one] = await view(entry, lookOf({ times: [3] }));
    const large = await decode(one);
    assert.deepEqual([large.width, large.height, large.at(0.5, 0.5), large.at(0.955, 0.08)], [1280, 720, 'yellow', 'red']);
    const [part] = await view(entry, lookOf({ times: [3], area: [90, 0, 100, 20] }));
    const close = await decode(part);
    assert.equal(close.width, 256, 'a small part is drawn twice as large');
    assert.deepEqual([close.at(0.6, 0.4), close.at(0.05, 0.9)], ['red', 'yellow']);
    const many = await view(entry, lookOf({ frames: 40 }));
    assert.deepEqual(many.map((picture) => picture.times.length), [20, 20], 'more than twenty-four go on more sheets');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('a part of a picture is cut from the original, not from its small copy', async () => {
  const canvas = createCanvas(4000, 3000);
  const context = canvas.getContext('2d');
  context.fillStyle = 'yellow';
  context.fillRect(0, 0, 4000, 3000);
  context.fillStyle = 'red';
  context.fillRect(2000, 1500, 40, 40);
  const bytes = canvas.toBuffer('image/png');
  const view = createServerMediaViewer({ files: { load: async () => bytes }, userId: 'u' });
  const [part] = await view({ kind: 'image', name: 'p.png', mimeType: 'image/png', fileHash: 'x' }, lookOf({ area: [50, 50, 60, 60] }));
  const seen = await decode(part);
  assert.deepEqual([seen.width, seen.height], [800, 600]);
  assert.deepEqual([seen.at(0.05, 0.06), seen.at(0.2, 0.2)], ['red', 'yellow']);
});

test('without the canvas a video is shown as a few single frames, and an enlarged part of a picture as nothing it cannot make', { skip: !has }, async () => {
  const view = createServerMediaViewer({ files: { load: async () => new Uint8Array([1]) }, userId: 'u', getKit: async () => null, toolbox: { open: async () => ({ probe: async () => ({ duration: 60 }), frame: async (at) => ({ mimeType: 'image/jpeg', data: new Uint8Array([at]) }), close: async () => {} }) } });
  const shown = await view({ kind: 'video', name: 'v.mp4', fileHash: 'x' }, lookOf({ frames: 30 }));
  assert.deepEqual(shown.map((picture) => picture.times), [[5], [15], [25], [35], [45], [55]]);
});

test('a reply may look at as many frames as it asks for, on as many sheets as they need; only the size of them all together ends it', async () => {
  const sheet = 'A'.repeat(390_000);
  const loader = createProjectFilesLoader({
    entries: [], mediaEntries: [{ id: 'v', name: 'v.mp4', kind: 'video', size: 1, fileHash: 'x', duration: 3600, attached: false }], canView: true, readText: async () => '',
    viewMedia: async (_entry, look) => {
      const times = framesAt(3600, look);
      return Array.from({ length: Math.ceil(times.length / SHEET_FRAMES_MAX) }, (_, index) => ({ mimeType: 'image/jpeg', data: sheet, times: times.slice(index * SHEET_FRAMES_MAX, (index + 1) * SHEET_FRAMES_MAX), columns: 6 }));
    }
  });
  const look = (args) => loader.run({ name: 'view_project_file', args: { file: 'v.mp4', ...args } });
  assert.equal((await look({ frames: 480 })).images.length, 20, 'twenty sheets in one look');
  const rest = await look({ start: 0, end: 900, frames: 480 });
  assert.equal(20 + rest.images.length, Math.floor(PROJECT_VIEW_CHARS_MAX / sheet.length));
  assert.match(rest.content, /as many as one reply can carry/);
  assert.match(await look({ start: 0, end: 900, frames: 480 }), /shown to you earlier/);
  assert.equal(loader.stepEvent({ name: 'view_project_file' }, 'en').key, 'projectFilesViewing');
});
