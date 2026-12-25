import assert from 'node:assert/strict';
import test from 'node:test';

import { createPageTranscription } from '../src/app/runtime/transcription/page-transcription.js';
import { hasTranscript, transcriptTextPart, withTranscriptText, TRANSCRIPT_IN_REQUEST_CHARS } from '../src/app/runtime/transcription/transcript-parts.js';
import { normalizeSpeech } from '../src/data/speech-settings.js';
import { MODELS } from '../src/app/runtime/shell/model-registry.js';

// Speech to text on the page: off until agreed; a recording or a video of a message gets its transcript once; a model that cannot take the file is given the words instead.

const b64 = (bytes) => Buffer.from(bytes).toString('base64');
// The settings are `config.speechToText`: a holder with the same two functions the page gives.
const fakeStore = (initial = {}) => {
  const holder = { speechToText: normalizeSpeech(initial) };
  return { holder, getSettings: () => holder.speechToText, setSettings: (next) => { holder.speechToText = next; } };
};
const fakeToolbox = (log) => ({ open: async ({ name }) => { log.opened.push(name); return { probe: async () => ({ duration: 130, hasAudio: true, hasVideo: false }), audioWindow: async (start) => ({ mimeType: 'audio/wav', data: new Uint8Array([start]) }), close: async () => { log.closed += 1; } }; } });

function make({ keys = { openrouter: 'or-key' }, store = fakeStore(), text = (start) => `words at ${start}` } = {}) {
  const log = { opened: [], closed: 0, sent: [] };
  const fetchImpl = async (url, options) => { const body = JSON.parse(options.body); log.sent.push(url); return Response.json({ text: text(Buffer.from(body.input_audio.data, 'base64')[0]) }); };
  const transcription = createPageTranscription({ getSettings: store.getSettings, setSettings: store.setSettings, getApiKeyForProvider: (name) => keys[name] || '', getToolbox: async () => fakeToolbox(log), fetchImpl, now: () => '2026-11-02T00:00:00.000Z', logger: { warn() {} } });
  return { transcription, log, store };
}
const part = (mimeType, name, bytes = [1, 2, 3]) => ({ inlineData: { mimeType, name, data: b64(bytes) } });

test('the settings keep when and how it was agreed to; nothing is done before', async () => {
  const { transcription, store } = make();
  assert.equal(transcription.isEnabled(), false);
  assert.equal(await transcription.ensureParts([part('audio/mpeg', 'a.mp3')]), 0, 'off: nothing is sent');
  assert.deepEqual(transcription.providers().map((way) => [way.name, way.current]), [['openrouter', true], ['browser', false]]);
  assert.equal(await transcription.enable('openrouter'), true);
  assert.deepEqual({ ...store.getSettings() }, { enabled: true, consentAt: '2026-11-02T00:00:00.000Z', provider: 'openrouter', geminiModel: 'gemini-transcribe-1', whisperSize: 'small', language: '', dictationAt: null, dictationProvider: '' });
  assert.equal(transcription.isEnabled(), true);
  assert.equal(await transcription.setProvider('gemini'), false, 'no key for it');
  assert.equal(await transcription.setProvider('browser'), true);
  assert.equal(transcription.provider(), 'browser');
  await transcription.disable();
  assert.equal(transcription.isEnabled(), false);
  assert.equal(normalizeSpeech({ enabled: true }).enabled, false, 'no consent time, not on');
  assert.equal(await transcription.setWhisperSize('base'), true);
  assert.equal(transcription.whisperSize(), 'base');
  assert.equal(await transcription.setWhisperSize('large'), false, 'only the sizes that can be run');
  const saved = [];
  transcription.setSaver(async () => { saved.push(true); });
  await transcription.setWhisperSize('small');
  assert.equal(saved.length, 1, 'the settings are saved when they change');
});

test('a recording and a video get their transcript once, with the time of each minute; a picture, a file that has one and a part with no data are left alone', async () => {
  const { transcription, log } = make();
  await transcription.enable();
  const recording = part('audio/mpeg', 'memo.mp3');
  const video = part('video/mp4', 'talk.mp4');
  const picture = part('image/png', 'p.png');
  const done = part('audio/mpeg', 'old.mp3');
  done.transcript = { text: 'kept', model: 'm', at: '' };
  const progress = [];
  const made = await transcription.ensureParts([recording, video, picture, done, { text: 'hello' }, { inlineData: { mimeType: 'audio/wav', name: 'x' } }], { onProgress: (value) => progress.push(value.file) });
  assert.equal(made, 2);
  assert.equal(recording.transcript.text, '[0:00] words at 0\n[1:00] words at 60\n[2:00] words at 120');
  assert.equal(recording.transcript.model, 'openai/whisper-large-v3');
  assert.equal(video.transcript.at, '2026-11-02T00:00:00.000Z');
  assert.equal(picture.transcript, undefined);
  assert.equal(done.transcript.text, 'kept');
  assert.deepEqual(log.opened, ['memo.mp3', 'talk.mp4']);
  assert.equal(log.closed, 2, 'the copy in the tool is let go');
  assert.ok(progress.includes(2));
  assert.equal(await transcription.ensureParts([recording]), 0, 'made once');
});

test('a file that fails keeps no transcript and does not stop the reply; a stop ends it', async () => {
  const refusing = make({ text: () => { throw new Error('nope'); } });
  await refusing.transcription.enable();
  const failing = part('audio/mpeg', 'a.mp3');
  assert.equal(await refusing.transcription.ensureParts([failing]), 0);
  assert.equal(failing.transcript, undefined, 'tried again the next time');
  const stopped = make();
  await stopped.transcription.enable();
  const controller = new AbortController();
  controller.abort();
  assert.equal(await stopped.transcription.ensureParts([part('audio/mpeg', 'b.mp3')], { signal: controller.signal }), 0);
});

const MODEL = (id) => JSON.parse(JSON.stringify(MODELS.find((model) => model.id === id)));

test('a model that cannot take the file is given the words in its place, one that can is given the file, and the label of the file stays in front', () => {
  const recording = { inlineData: { mimeType: 'audio/mpeg', name: 'memo.mp3', data: 'AAAA', attachmentLabel: 'File 1 of 1 in this message: memo.mp3' }, transcript: { text: '[0:00] hello', model: 'openai/whisper-large-v3' } };
  const picture = { inlineData: { mimeType: 'image/png', name: 'p.png', data: 'AAAA' } };
  assert.equal(hasTranscript(recording), true);
  assert.equal(hasTranscript(picture), false);
  const blind = MODEL('nvidia/z-ai/glm-5.3-flash');
  const out = withTranscriptText([{ text: 'Summarise' }, recording, picture], blind, (item) => `[${item.inlineData.attachmentLabel}]`);
  assert.equal(out[0].text, 'Summarise');
  assert.match(out[1].text, /^\[File 1 of 1 in this message: memo\.mp3\]\nTranscript of what is said in this recording, written by a speech to text model \(openai\/whisper-large-v3\)/);
  assert.match(out[1].text, /\[0:00\] hello$/);
  assert.equal(out[2], picture);
  const hearing = MODEL('gemini-helium');
  assert.equal(withTranscriptText([recording], hearing)[0], recording, 'a model that takes the recording itself is given the recording');
  const nothing = [{ text: 'x' }, picture];
  assert.equal(withTranscriptText(nothing, blind), nothing, 'the same list when there is nothing to replace');
  const long = { inlineData: { mimeType: 'video/mp4', name: 'v.mp4', data: 'AAAA' }, transcript: { text: 'w'.repeat(TRANSCRIPT_IN_REQUEST_CHARS + 50), model: 'm' } };
  assert.match(transcriptTextPart(long).text, /The transcript goes on; it was cut here\.\]$/);
  assert.match(transcriptTextPart(long).text, /Only the words are given/);
});

test('a reply the server makes is told the way and the key for that reply; the browser\'s Whisper is the server\'s Whisper there (no key), and off is nothing', async () => {
  const withKey = make({ keys: { openrouter: 'or-key', gemini: 'sk' } });
  assert.equal(withKey.transcription.serverAccess(), null, 'off');
  await withKey.transcription.enable('gemini');
  assert.deepEqual(withKey.transcription.serverAccess(), { provider: 'gemini', key: 'sk', geminiModel: 'gemini-transcribe-1' });
  await withKey.transcription.setProvider('browser');
  assert.deepEqual(withKey.transcription.serverAccess(), { provider: 'whisper', model: 'small' });
  const noKey = make({ keys: {} });
  await noKey.transcription.enable();
  assert.deepEqual(noKey.transcription.serverAccess(), { provider: 'whisper', model: 'small' }, 'no key at all: Whisper');
});

test('the language chosen for the recordings goes to the server with the way, and a language that does not exist is refused', async () => {
  const made = make({ keys: { gemini: 'sk' } });
  await made.transcription.enable('gemini');
  assert.equal(made.transcription.language(), '');
  assert.equal(await made.transcription.setLanguage('zh'), true);
  assert.deepEqual(made.transcription.serverAccess(), { provider: 'gemini', key: 'sk', geminiModel: 'gemini-transcribe-1', language: 'zh' });
  await made.transcription.setProvider('browser');
  assert.deepEqual(made.transcription.serverAccess(), { provider: 'whisper', model: 'small', language: 'zh' });
  assert.equal(await made.transcription.setLanguage('klingon'), false);
  assert.equal(made.transcription.language(), 'zh');
  assert.equal(await made.transcription.setLanguage(''), true);
  assert.deepEqual(made.transcription.serverAccess(), { provider: 'whisper', model: 'small' });
});

test('voice input: asked once for the way used, and asked again when the sound would go to another company; agreeing to speech to text counts', async () => {
  const keys = { openrouter: 'or-key', gemini: 'g-key' };
  const { transcription, store } = make({ keys });
  assert.equal(transcription.dictationAgreed(), false);
  assert.equal(transcription.dictation().provider, 'openrouter');
  assert.equal(transcription.dictation().model, 'openai/whisper-large-v3');
  await transcription.agreeDictation();
  assert.equal(transcription.dictationAgreed(), true);
  assert.equal(store.getSettings().enabled, false, 'attachments are still not turned into text');
  delete keys.openrouter;
  assert.equal(transcription.dictation().provider, 'gemini');
  assert.equal(transcription.dictationAgreed(), false, 'another company');
  await transcription.setProvider('browser');
  assert.equal(transcription.dictationAgreed(), true, 'Whisper in this browser sends nothing anywhere');
  await transcription.enable('gemini');
  assert.equal(transcription.dictationAgreed(), true);
});

test('a Whisper being fetched says one percentage for all its files, which never goes back', async () => {
  const store = fakeStore({ provider: 'browser' });
  const seen = [];
  const createWhisper = async ({ onProgress }) => async () => {
    for (const event of [{ status: 'progress', file: 'a', progress: 90 }, { status: 'progress_total', progress: 29.4 }, { status: 'progress', file: 'b', progress: 2 }, { status: 'progress_total', progress: 56 }, { status: 'progress_total', progress: 37 }, { status: 'progress_total', progress: 100 }]) onProgress(event);
    return 'words';
  };
  const transcription = createPageTranscription({ getSettings: store.getSettings, setSettings: store.setSettings, createWhisper, logger: { warn() {} } });
  transcription.subscribe((state) => { if (state.status === 'loading-model') seen.push(state.done); });
  const way = transcription.dictation();
  assert.equal(way.provider, 'browser');
  assert.equal(await way.transcriber.transcribe({ mimeType: 'audio/wav', data: new Uint8Array(2) }), 'words');
  way.done();
  assert.deepEqual(seen, [29, 56, 56, 100]);
  assert.equal(transcription.getState().status, 'idle');
});

test('when the library could not learn the sizes beforehand, the percentage is counted from the two big files', async () => {
  const store = fakeStore({ provider: 'browser' });
  const seen = [];
  const sizes = [];
  const createWhisper = async ({ size, onProgress }) => {
    sizes.push(size);
    return async () => {
      for (const [file, loaded, total] of [['config.json', 2000, 2000], ['encoder', 5e6, 20e6], ['decoder', 1e6, 60e6], ['encoder', 20e6, 20e6], ['decoder', 60e6, 60e6]]) onProgress({ status: 'progress', file, loaded, total });
      return 'words';
    };
  };
  const transcription = createPageTranscription({ getSettings: store.getSettings, setSettings: store.setSettings, createWhisper, logger: { warn() {} } });
  transcription.subscribe((state) => { if (state.status === 'loading-model') seen.push(state.done); });
  await transcription.dictation().transcriber.transcribe({ mimeType: 'audio/wav', data: new Uint8Array(2) });
  assert.deepEqual(seen, [25, 25, 26, 100]);
  assert.deepEqual(sizes, ['small']);
});

test('the size chosen is the one run, here and on the server; a model that is removed is let go of and loaded again', async () => {
  const store = fakeStore({ provider: 'browser' });
  const made = [];
  const createWhisper = async ({ size }) => {
    const run = async () => 'words';
    const entry = { size, dropped: false };
    run.dispose = () => { entry.dropped = true; };
    made.push(entry);
    return run;
  };
  const removed = [];
  const whisperCache = async () => ({ downloadedWhisperModels: async () => [{ size: 'small', bytes: 5 }], removeWhisperModel: async (size) => { removed.push(size); } });
  const transcription = createPageTranscription({ getSettings: store.getSettings, setSettings: store.setSettings, createWhisper, whisperCache, logger: { warn() {} } });
  const speak = () => transcription.dictation().transcriber.transcribe({ mimeType: 'audio/wav', data: new Uint8Array(2) });
  await speak();
  await speak();
  assert.deepEqual(made.map((entry) => entry.size), ['small'], 'kept between recordings');
  await transcription.setWhisperSize('base');
  await speak();
  assert.deepEqual(made.map((entry) => [entry.size, entry.dropped]), [['small', true], ['base', false]]);
  await transcription.enable('browser');
  assert.deepEqual(transcription.serverAccess(), { provider: 'whisper', model: 'base' });
  assert.deepEqual(await transcription.downloadedModels(), [{ size: 'small', bytes: 5 }]);
  assert.equal(await transcription.removeModel('small'), true);
  assert.equal(made[1].dropped, false, 'the model in use is another one');
  assert.equal(await transcription.removeModel('base'), true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(made[1].dropped, true);
  await speak();
  assert.equal(made.length, 3, 'loaded again the next time');
  assert.deepEqual(removed, ['small', 'base']);
});

test('the Gemini model chosen is the one asked, on the page and, in a field of its own, for a reply the server makes', async () => {
  const store = fakeStore({ provider: 'gemini' });
  const { transcription } = make({ keys: { gemini: 'g-key' }, store });
  assert.equal(transcription.dictation().model, 'gemini-transcribe-1');
  await transcription.enable('gemini');
  assert.deepEqual(transcription.serverAccess(), { provider: 'gemini', key: 'g-key', geminiModel: 'gemini-transcribe-1' });
  assert.equal(await transcription.setGeminiModel('gemini-helium'), true);
  assert.equal(await transcription.setGeminiModel('gemini-of-tomorrow'), false);
  assert.equal(transcription.geminiModel(), 'gemini-helium');
  assert.equal(transcription.dictation().model, 'gemini-helium');
  assert.deepEqual(transcription.providers().map((way) => [way.name, way.model]), [['gemini', 'gemini-helium'], ['browser', 'onnx-community/whisper-small']]);
  assert.equal(transcription.serverAccess().geminiModel, 'gemini-helium');
});
