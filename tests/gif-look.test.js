// How a model sees a GIF (src/shared/pictures/gif-look.js): the frames side by side on one sheet, drawn for real with the canvas of the server.
import assert from 'node:assert/strict';
import test from 'node:test';

import { createCanvas, loadImage } from '@napi-rs/canvas';

import { createServerGifReader, createServerMediaViewer } from '../server/project-media-view.js';
import { encodeGif } from '../src/app/runtime/images/gif-encode.js';
import { gifFramesOf, gifTimes } from '../src/app/runtime/images/gif-frames.js';
import { createStreamApiCall } from '../src/app/runtime/reply/stream-api-call.js';
import { timesOnSheet } from '../src/data/media-look.js';
import { createProjectFilesLoader } from '../src/data/project-files-tool.js';
import { gifFrameNumbers } from '../src/shared/pictures/gif-look.js';

const COLOURS = [[255, 0, 0], [0, 0, 255], [255, 255, 0], [0, 255, 0]];
const NAMES = ['red', 'blue', 'yellow', 'green'];
/** A GIF whose frame `n` is all of one colour (red, blue, yellow, green, red…); `hole`: a frame with nothing in it. */
const gifOf = (count, { width = 40, height = 30, delayMs = 100, hole = -1 } = {}) => encodeGif({
  width, height,
  frames: Array.from({ length: count }, (_, number) => {
    const rgba = new Uint8ClampedArray(width * height * 4);
    if (number !== hole) for (let at = 0; at < rgba.length; at += 4) rgba.set([...COLOURS[number % 4], 255], at);
    return { rgba, delayMs };
  })
});
const base64 = (bytes) => Buffer.from(bytes).toString('base64');
const nameOf = ([r, g, b]) => (r > 230 && g > 230 && b > 230 ? 'white' : NAMES[COLOURS.findIndex((colour) => colour.every((value, index) => Math.abs(value - [r, g, b][index]) < 60))] || `${r},${g},${b}`);
/** The colours of the cells of a sheet, in order. */
async function cellsOf(data, columns, count) {
  const image = await loadImage(Buffer.from(data, 'base64'));
  const context = createCanvas(image.width, image.height).getContext('2d');
  context.drawImage(image, 0, 0);
  const rows = Math.ceil(count / columns);
  return Array.from({ length: count }, (_, index) => nameOf(context.getImageData(Math.floor(((index % columns) + 0.5) * image.width / columns), Math.floor((Math.floor(index / columns) + 0.5) * image.height / rows), 1, 1).data));
}

test('the times of a GIF are read without drawing it, however many frames it has', () => {
  const gif = gifTimes(gifOf(200, { delayMs: 40 }));
  assert.equal(gif.starts.length, 200);
  assert.equal(gif.duration, 8);
  assert.equal(gif.starts[10], 0.4);
  assert.equal(gifTimes(gifOf(3, { delayMs: 0 })).duration, 0.3, 'a frame with no time stays 100 ms, as in a browser');
  assert.equal(gifTimes(new Uint8Array([1, 2, 3])), null);
  assert.equal(gifTimes(gifOf(6).subarray(0, 700))?.starts.length > 0, true, 'what comes before the damage');
});

test('which frames are shown: all of them, or the part that is asked for', () => {
  const short = gifTimes(gifOf(6));
  assert.deepEqual(gifFrameNumbers(short), [0, 1, 2, 3, 4, 5]);
  assert.equal(gifFrameNumbers(gifTimes(gifOf(200))).length, 200, 'however many there are');
  const long = gifTimes(gifOf(100));
  const spread = gifFrameNumbers(long, { frames: 10 });
  assert.deepEqual([spread.length, spread[0], spread.at(-1)], [10, 0, 99], 'fewer when the model says so: the first and the last are among them');
  assert.ok(gifFrameNumbers({ starts: Array.from({ length: 5000 }, (_, n) => n / 10), duration: 500 }).length < 5000, 'only what a request can carry');
  assert.deepEqual(gifFrameNumbers(long, { from: 2, to: 2.5 }), [20, 21, 22, 23, 24, 25]);
  assert.deepEqual(gifFrameNumbers(long, { times: [9.95, 0.31, 0.32] }), [3, 99]);
  assert.equal(gifFrameNumbers(long, { frames: 48 }).length, 48);
});

test('the drawing stops at the limit of the pixels, and a hole is white', async () => {
  const drawn = new Map();
  for await (const { number, rgba } of gifFramesOf(gifOf(10, { hole: 2 }), [0, 2, 9], { maxPixels: 40 * 30 * 5 })) drawn.set(number, rgba);
  assert.deepEqual([...drawn.keys()], [0, 2]);
  assert.deepEqual([...drawn.get(2).slice(0, 4)], [255, 255, 255, 255]);
});

test('frames faster than a tenth of a second are told in hundredths', () => {
  assert.equal(timesOnSheet([0, 0.04, 0.08, 0.12], 2), 'row 1: 0:00, 0:00.04; row 2: 0:00.08, 0:00.12');
  assert.equal(timesOnSheet([0, 1, 2.5], 3), 'row 1: 0:00, 0:01, 0:02.5');
});

test('a GIF of a request becomes the sheet of its frames with their seconds; the message keeps the GIF', async () => {
  const reader = createServerGifReader();
  const parts = [{ text: 'what moves?' }, { inlineData: { mimeType: 'image/gif', name: 'x.gif', data: base64(gifOf(4)), attachmentLabel: 'Image 1 of 1 in this message: x.gif' } }];
  const [message] = await reader.expandMessages([{ role: 'user', parts }]);
  assert.equal(parts[1].inlineData.mimeType, 'image/gif');
  assert.equal(message.parts.length, 3);
  assert.match(message.parts[1].text, /^\[Image 1 of 1 in this message: x\.gif\] A moving picture \(GIF\) of 4 frames that lasts 0\.4 seconds/);
  assert.match(message.parts[1].text, /All its frames/);
  const sheet = message.parts[2].inlineData;
  assert.equal(sheet.mimeType, 'image/jpeg');
  assert.equal(sheet.attachmentLabel, undefined);
  assert.deepEqual(await cellsOf(sheet.data, 2, 4), NAMES);
  const [again] = await reader.expandMessages([{ role: 'user', parts }]);
  assert.equal(again.parts[2].inlineData.data, sheet.data, 'the same every round, so the service can keep the conversation');
});

test('a GIF with more frames than a sheet holds comes on several, in order, each with its seconds', async () => {
  const reader = createServerGifReader();
  const [note, ...sheets] = await reader.expandParts([{ inlineData: { mimeType: 'image/gif', name: 'x.gif', data: base64(gifOf(30)) } }]);
  assert.equal(sheets.length, 2);
  assert.match(note.text, /All its frames are on the 2 pictures that follow, one after the other/);
  assert.match(note.text, /picture 1: row 1: 0:00, 0:00\.1.*\. picture 2: row 1: 0:01\.5, 0:01\.6/);
  const columns = note.text.match(/picture 1: row 1: ([^;]*);/)[1].split(', ').length;
  const seen = [...await cellsOf(sheets[0].inlineData.data, columns, 15), ...await cellsOf(sheets[1].inlineData.data, columns, 15)];
  assert.deepEqual(seen, Array.from({ length: 30 }, (_, number) => NAMES[number % 4]), 'no frame is missing or twice');
  assert.equal((await reader.expandParts([{ inlineData: { mimeType: 'image/gif', data: base64(gifOf(200)) } }])).length, 10, 'nine sheets for two hundred frames, and the note');
});

test('a GIF that does not move is a picture; what cannot be read, and what is kept in the cloud, goes as it is', async () => {
  const reader = createServerGifReader();
  const still = await reader.expandParts([{ inlineData: { mimeType: 'image/gif', data: base64(gifOf(1)), attachmentLabel: 'a' } }]);
  assert.equal(still.length, 1);
  assert.deepEqual([still[0].inlineData.mimeType, still[0].inlineData.attachmentLabel], ['image/jpeg', 'a']);
  const broken = [{ inlineData: { mimeType: 'image/gif', data: base64(Buffer.from('GIF89a')) } }, { inlineData: { mimeType: 'image/gif', data: { __astraCloudAsset: {} } } }];
  assert.deepEqual(await reader.expandParts(broken), broken);
});

const callWith = async ({ provider, vision }) => {
  let body = null;
  const model = { id: 'm', name: 'M', provider };
  const stream = createStreamApiCall({
    getActiveConversation: () => ({ messages: [] }), normalizeConversationModel: () => model, getModelApiId: () => 'm', getApiKeyForProvider: () => 'k',
    getDefaultGenConfig: () => ({ temperature: null, topP: null, maxTokens: null }), getConfig: () => ({ aiDefaultLanguage: 'en' }), getAstras: () => [],
    modelSupportsUploadedFile: () => vision, modelSupportsVision: () => vision, gifReader: createServerGifReader(),
    fetchImpl: async (_url, init) => { body = init.body; return new Response('data: [DONE]\n\n', { status: 200 }); }
  });
  const gif = { inlineData: { mimeType: 'image/gif', name: 'x.gif', data: base64(gifOf(4)) } };
  await stream([{ text: 'and now?' }, gif], () => {}, undefined, false, { historyForApi: [{ role: 'user', parts: [{ text: 'before' }, gif] }, { role: 'model', parts: [{ text: 'ok' }] }] }).catch(() => {});
  return body;
};

for (const provider of ['openrouter', 'gemini', 'nvidia']) {
  test(`${provider} is never sent a GIF: the message and the history have the sheets`, async () => {
    const body = await callWith({ provider, vision: true });
    assert.ok(!body.includes('image/gif'), 'no GIF');
    assert.equal(body.split('A moving picture (GIF)').length - 1, 2, 'one in the history, one in the message');
    assert.equal(body.split('/9j/').length - 1, 2, 'two JPEG pictures');
  });
}

test('for a model that sees no pictures nothing is drawn', async () => {
  const body = await callWith({ provider: 'nvidia', vision: false });
  assert.ok(!body.includes('A moving picture'));
});

test('the model looks closer at a GIF with the tool: the part and the seconds it names, or one frame enlarged', async () => {
  const bytes = gifOf(60, { delayMs: 50 });
  const view = createServerMediaViewer({ files: { load: async () => bytes }, userId: 'u' });
  const entry = { id: 'chat-video:abc', name: 'x.gif', kind: 'image', mimeType: 'image/gif', fileHash: 'h', attached: true };
  const loader = createProjectFilesLoader({ entries: [], mediaEntries: [entry], readText: async () => '', canView: true, viewMedia: view });
  const call = (args) => loader.run({ name: 'view_project_file', args: { file: 'x.gif', ...args } });
  assert.match(await call({}), /already in front of you\. Give "area" .* or "start" and "end" or "times" for more of its frames/);
  const part = await call({ start: 1, end: 1.35 });
  assert.match(part.content, /x\.gif 8 frames, row 1: 0:01, 0:01\.05; row 2: 0:01\.10, 0:01\.15/);
  assert.equal(part.images.length, 1);
  const one = await call({ times: [2.06], area: [0, 0, 50, 50] });
  assert.match(one.images[0].label, /@0:02\.1/);
  const image = await loadImage(Buffer.from(one.images[0].data, 'base64'));
  assert.deepEqual([image.width, image.height], [40, 30], 'half of it, twice as large');
});
