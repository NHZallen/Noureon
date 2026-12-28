import assert from 'node:assert/strict';
import test from 'node:test';

import { chatVideoNote, lookableVideoParts, prepareChatMedia, prepareChatVideos, withChatVideoNotes } from '../src/app/runtime/messages/chat-video.js';
import { hasLookable } from '../src/app/runtime/messages/lookable-videos.js';
import { videoRefusal } from '../src/app/runtime/messages/video-gate.js';
import { projectInstructionTextFor } from '../src/app/runtime/projects/project-instructions.js';
import { createProjectFilesAccess } from '../src/app/runtime/projects/project-files-access.js';
import { createMediaViewer } from '../src/app/runtime/projects/project-media-view.js';
import { MODELS, modelSupportsVision } from '../src/app/runtime/shell/model-registry.js';

// A video attached to a message is looked at with view_project_file by a model that sees pictures but cannot take a video whole (docs/superpowers/specs/2026-11-02-chat-video-audio-design.md, §2).

const MODEL = (id) => JSON.parse(JSON.stringify(MODELS.find((model) => model.id === id)));
const b64 = (bytes) => Buffer.from(bytes).toString('base64');
const video = (name, bytes = [1, 2, 3, 4]) => ({ inlineData: { mimeType: 'video/mp4', name, data: b64(bytes), attachmentLabel: `Video 1 of 1 in this message: ${name}` } });
const toolbox = (log, found = { duration: 130, hasVideo: true, hasAudio: true }) => async () => ({ open: async ({ name }) => { log.opened.push(name); return { probe: async () => found, frame: async (at) => ({ mimeType: 'image/jpeg', data: new Uint8Array([at]) }), close: async () => { log.closed += 1; } }; } });

test('only a video that the model cannot take itself is looked at with the tool, and only when the model can look (sees pictures, calls tools)', () => {
  const blind = MODEL('nvidia/z-ai/glm-5.3-flash');
  const hearing = MODEL('gemini-helium');
  const parts = [{ text: 'hi' }, video('a.mp4'), { inlineData: { mimeType: 'image/png', name: 'p.png', data: 'AAAA' } }];
  assert.equal(lookableVideoParts(parts, blind, true).length, 1);
  assert.equal(lookableVideoParts(parts, blind, false).length, 0, 'a model that cannot look: no');
  assert.equal(lookableVideoParts(parts, hearing, true).length, 0, 'a model that takes the video itself is given the video');
});

test('a video learns its hash and length once (kept with the part), becomes an entry for the tool, and a file with no picture in it is left alone', async () => {
  const log = { opened: [], closed: 0 };
  const part = video('talk.mp4', [9, 9]);
  const crypto = { subtle: { digest: async () => new Uint8Array(32).fill(171).buffer } };
  const prepared = await prepareChatVideos([{ text: 'hi' }, part], MODEL('nvidia/z-ai/glm-5.3-flash'), true, { getToolbox: toolbox(log), cryptoProvider: crypto });
  assert.equal(prepared.entries.length, 1);
  assert.deepEqual(part.mediaInfo, { hash: 'ab'.repeat(32), duration: 130 });
  const [entry] = prepared.entries;
  assert.equal(entry.id, `att-${'ab'.repeat(8)}`);
  assert.equal(entry.name, 'talk.mp4');
  assert.equal(entry.kind, 'video');
  assert.equal(entry.fileHash, 'ab'.repeat(32));
  assert.deepEqual(await entry.bytes(), { mimeType: 'video/mp4', data: part.inlineData.data });
  assert.equal(log.closed, 1);
  await prepareChatVideos([part], MODEL('nvidia/z-ai/glm-5.3-flash'), true, { getToolbox: toolbox(log), cryptoProvider: crypto });
  assert.equal(log.opened.length, 1, 'learned once: not opened again');
  const silent = video('s.mp4');
  const none = await prepareChatVideos([silent], MODEL('nvidia/z-ai/glm-5.3-flash'), true, { getToolbox: toolbox({ opened: [], closed: 0 }, { duration: 5, hasVideo: false, hasAudio: true }), cryptoProvider: crypto });
  assert.equal(none.entries.length, 0);
  assert.equal(silent.mediaInfo, undefined);
  // Two videos with the same name are told apart.
  const twin = await prepareChatVideos([video('x.mp4', [1]), video('x.mp4', [2])], MODEL('nvidia/z-ai/glm-5.3-flash'), true, { getToolbox: toolbox({ opened: [], closed: 0 }), cryptoProvider: { subtle: { digest: async (_name, bytes) => new Uint8Array(32).fill(bytes[0]).buffer } } });
  assert.deepEqual(twin.entries.map((item) => item.name), ['x.mp4', 'x (2).mp4']);
});

test('the request has a note in place of the video (what it is, how long, how to look at it, and the words said in it when there are), and the message keeps the video', async () => {
  const log = { opened: [], closed: 0 };
  const part = video('talk.mp4');
  part.transcript = { text: '[0:00] hello\n[1:00] bye', model: 'openai/whisper-large-v3' };
  const picture = { inlineData: { mimeType: 'image/png', name: 'p.png', data: 'AAAA' } };
  const message = [{ text: 'What happens?' }, part, picture];
  const prepared = await prepareChatVideos(message, MODEL('nvidia/z-ai/glm-5.3-flash'), true, { getToolbox: toolbox(log), cryptoProvider: { subtle: { digest: async () => new Uint8Array(32).fill(1).buffer } } });
  const request = withChatVideoNotes(message, prepared);
  assert.equal(request[0], message[0]);
  assert.equal(request[2], picture);
  assert.match(request[1].text, /^\[Video 1 of 1 in this message: talk\.mp4\] A video of 2:10\. You cannot watch it whole: look at it with the tool view_project_file \(file: "talk\.mp4"\)\./);
  assert.match(request[1].text, /\[0:00\] hello\n\[1:00\] bye$/);
  assert.equal(message[1], part, 'the message itself still has the video');
  assert.equal(withChatVideoNotes(message, { entries: [] }), message);
  assert.match(chatVideoNote(video('v.mp4'), { name: 'v.mp4', duration: 61 }).text, /No transcript of what is said in it is given\.$/);
});

test('a chat that is not in a project has the tools for the videos of the message: the tool looks at one from the second it is told, the server is told only the facts of the file, and a model that cannot see gets nothing', async () => {
  const log = { opened: [], closed: 0 };
  const part = video('talk.mp4');
  const prepared = await prepareChatVideos([part], MODEL('nvidia/z-ai/glm-5.3-flash'), true, { getToolbox: toolbox(log), cryptoProvider: { subtle: { digest: async () => new Uint8Array(32).fill(2).buffer } } });
  const asked = [];
  const viewer = async (source, entry, place) => { asked.push([source, entry.name, place]); return [{ mimeType: 'image/jpeg', data: 'QUJD', times: [place.from] }]; };
  const access = await createProjectFilesAccess({ conversation: { id: 'c' }, canViewPictures: true, attachments: prepared.entries, viewer });
  assert.ok(access);
  const loader = access.make('en');
  assert.deepEqual(loader.tools.map((tool) => tool.name), ['search_project_files', 'view_project_file']);
  const shown = await loader.run({ name: 'view_project_file', args: { file: 'talk.mp4', at: 40 } });
  assert.deepEqual(asked, [[null, 'talk.mp4', { times: null, from: 40, to: null, frames: null, perSheet: null, page: null, area: null }]]);
  assert.equal(shown.images.length, 1);
  assert.equal(shown.images[0].label, 'talk.mp4 @0:40');
  const snapshot = access.snapshot();
  assert.deepEqual(snapshot.media, [{ id: `att-${'02'.repeat(8)}`, name: 'talk.mp4', kind: 'video', size: snapshot.media[0].size, fileHash: '02'.repeat(32), mimeType: 'video/mp4', duration: 130, attached: false }]);
  assert.equal(snapshot.canView, true);
  assert.deepEqual(snapshot.entries, []);
  assert.equal(await createProjectFilesAccess({ conversation: { id: 'c' }, canViewPictures: true, attachments: [] }), null, 'no project and no video: nothing');
});

// A canvas that only remembers: what is drawn is not looked at here (tests/media-look.test.js draws for real).
const plainKit = () => ({ createCanvas: () => ({ context: { fillRect() {}, drawImage() {} }, toJpeg: () => new Uint8Array(3) }), loadImage: async () => ({ width: 160, height: 90 }) });

test('the frames of a video of a message are taken from its own bytes (no source of a project), over the part named, and come on one sheet', async () => {
  const log = { opened: [], closed: 0 };
  const view = createMediaViewer({ getToolbox: toolbox(log), getKit: plainKit });
  const entry = { name: 'talk.mp4', kind: 'video', duration: 130, bytes: async () => ({ mimeType: 'video/mp4', data: b64([1, 2, 3]) }) };
  const shown = await view(null, entry, { from: 40, to: 80, frames: 4 });
  assert.deepEqual(shown.map((picture) => picture.times), [[45, 55, 65, 75]]);
  assert.deepEqual(log.opened, ['talk.mp4']);
  assert.equal(log.closed, 1);
});

const digest = { subtle: { digest: async (_name, bytes) => new Uint8Array(32).fill(bytes[0]).buffer } };
const picture = (name, first) => ({ inlineData: { mimeType: 'image/png', name, data: b64([first, 7]) } });

test('the model is told of the pictures and videos of the whole conversation, the newest first: a video sent earlier can be looked at again, a picture can be enlarged; each once', async () => {
  const log = { opened: [], closed: 0 };
  const old = video('old.mp4', [1]);
  const again = picture('chart.png', 2);
  const now = [{ text: 'closer at 0:30' }, picture('chart.png', 2), picture('new.png', 3)];
  const conversation = { messages: [{ role: 'user', parts: [old, again] }, { role: 'model', parts: [{ text: 'ok' }] }, { role: 'user', parts: now }] };
  const blind = MODEL('openai/gpt-6-luna');
  assert.equal(hasLookable(conversation, now, blind, true), true);
  assert.equal(hasLookable(conversation, now, blind, false), false, 'a model that calls no tools');
  assert.equal(hasLookable({ messages: [{ role: 'user', parts: [{ text: 'hi' }] }] }, [], blind, true), false);
  const prepared = await prepareChatMedia({ conversation, userParts: now, modelInfo: blind, getToolbox: toolbox(log), cryptoProvider: digest });
  assert.deepEqual(prepared.entries.map((entry) => [entry.name, entry.kind, entry.attached]), [['chart.png', 'image', true], ['new.png', 'image', true], ['old.mp4', 'video', false]]);
  assert.deepEqual(prepared.parts, [], 'no video in this message: no note');
  assert.equal(prepared.pictures.length, 2);
  // A model that watches videos is given them itself: only the pictures are left to look at.
  const watching = await prepareChatMedia({ conversation, userParts: now, modelInfo: MODEL('gemini-helium'), getToolbox: toolbox(log), cryptoProvider: digest });
  assert.deepEqual(watching.entries.map((entry) => entry.name), ['chart.png', 'new.png']);
  // A picture whose bytes are in the cloud is known by the hash in its place.
  const kept = { inlineData: { mimeType: 'image/jpeg', name: 'k.jpg', data: { __astraCloudAsset: { path: `user/${'0a'.repeat(32)}` } } } };
  const cloud = await prepareChatMedia({ conversation: { messages: [{ role: 'user', parts: [kept] }] }, userParts: [], modelInfo: blind, cryptoProvider: digest });
  assert.equal(cloud.entries[0].fileHash, '0a'.repeat(32));

  const access = await createProjectFilesAccess({ conversation: { id: 'c' }, canViewPictures: true, attachments: watching.entries, viewer: async (_source, _entry, look) => [{ mimeType: 'image/jpeg', data: look.area ? 'UEFSVA==' : 'QUJD' }] });
  assert.deepEqual(access.make('en').tools.map((tool) => tool.name), ['view_project_file'], 'pictures alone need no search');
  assert.match(access.catalogText, /^Pictures and videos sent in this conversation/);
  assert.equal(projectInstructionTextFor({ id: 'c' }, { filesCatalog: access.catalogText }), access.catalogText, 'told in a chat outside every project too');
  const loader = access.make('en');
  assert.match(await loader.run({ name: 'view_project_file', args: { file: 'new.png' } }), /already in front of you\. Give "area"/);
  const enlarged = await loader.run({ name: 'view_project_file', args: { file: 'new.png', area: [50, 0, 100, 40] } });
  assert.deepEqual(enlarged.images, [{ label: 'new.png (the part from 50% to 100% of its width and 0% to 40% of its height)', mimeType: 'image/jpeg', data: 'UEFSVA==' }]);
});

test('a video is attached only when somebody can see it: a model that sees neither videos nor pictures is refused by name, in five languages; one member of a council that can is enough', () => {
  const file = [{ type: 'video/mp4' }];
  const blind = 'opencode-go/glm-5.3';
  for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) assert.match(videoRefusal({ model: blind }, file, language), /GLM-5\.3/);
  assert.equal(new Set(['zh-TW', 'en', 'fr', 'ru', 'es'].map((language) => videoRefusal({ model: blind }, file, language))).size, 5);
  assert.equal(videoRefusal({ model: blind }, [{ type: 'image/png' }, { type: 'audio/mpeg' }], 'en'), '');
  for (const model of MODELS.filter((entry) => entry.outputModality !== 'image')) {
    assert.equal(Boolean(videoRefusal({ model: model.id }, file, 'en')), !modelSupportsVision(model), `${model.id}: whoever serves it`);
  }
  const council = (...ids) => ({ model: blind, council: { enabled: true, participantModelIds: ids, synthesizerModelId: blind } });
  assert.match(videoRefusal(council(blind, 'opencode-go/deepseek-v4-pro'), file, 'en'), /None of the models/);
  assert.equal(videoRefusal(council(blind, 'openai/gpt-6-luna'), file, 'en'), '');
});
