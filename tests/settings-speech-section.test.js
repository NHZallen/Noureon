import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';

import { createSpeechSettings } from '../src/app/runtime/settings/settings-speech-section.js';
import { createPageTranscription } from '../src/app/runtime/transcription/page-transcription.js';
import { normalizeSpeech } from '../src/data/speech-settings.js';

// Speech to text in the Models settings, below the API keys: not in the memory, and it does not need the memory to be on.

const TEXTS = { mnSttTitle: 'Speech to text', mnSttSwitch: 'Attachments', mnSttLangTitle: 'Lang', mnSttLangDesc: 'd', mnSttLangAuto: 'auto', mnSttIsBrowser: 'On: Whisper', mnSttIs: 'On: {provider} ({model})', mnSttGeminiTitle: 'Model', mnSttGeminiDesc: 'd', mnSttGeminiTranscribe: 'Transcribe', mnSttSizeTitle: 'Size', mnSttSizeDesc: 'd', mnSttSizeSmall: 'small', mnSttSizeBase: 'base', mnSttModelRow: 'Downloaded: {model}', mnSttModelSize: '{mb} MB', mnSttModelDelete: 'Delete', mnSttModelDeleteTitle: 'Delete?', mnSttModelDeleteBody: 'remove {model} {mb}', mnSttModelDeleted: 'deleted', mnSttModelDeleteFailed: 'failed', mnSttConsentBrowser: 'consent {model}', mnSttConsentApi: 'consent api', mnSttConsentTitle: 'Turn on?', mnSttConsentOk: 'Agree', mnSttNotReady: 'no', mnSttOffDone: 'off', mnSttProviderTitle: 'How', mnSttProviderDesc: 'x', mnSttDesc: 'desc', mnCancel: 'Cancel', mnConfirm: 'OK' };

test('the card is drawn below the API keys of the Models settings; turning it on asks first, keeps the choice in the config and saves it; the size of Whisper can be chosen', async () => {
  const window = new Window({ url: 'https://noureon.test/' });
  const { document } = window;
  document.body.innerHTML = '<div id="model-management-section"><div class="pz"><section id="keys">keys</section></div></div>';
  const config = { speechToText: normalizeSpeech() };
  let saved = 0;
  const transcription = createPageTranscription({ getSettings: () => config.speechToText, setSettings: (next) => { config.speechToText = next; }, getApiKeyForProvider: () => '', now: () => '2026-11-02T00:00:00.000Z', logger: { warn() {} } });
  const asked = [];
  const settings = createSpeechSettings({ document, getTranscription: () => transcription, saveConfig: async () => { saved += 1; }, getText: (key) => TEXTS[key], showNotification() {}, showCustomDialog: async (options) => { asked.push(options.message); return true; } });
  settings.mount();
  const host = document.querySelector('#model-management-section .pz');
  assert.deepEqual([...host.children].map((node) => node.id), ['keys', 'speech-settings-card'], 'below the keys');
  const card = () => document.querySelector('#speech-settings-card');
  const choose = (name, value) => { const node = card().querySelector(`select[data-stt="${name}"]`); node.value = value; node.dispatchEvent(new window.Event('change')); };
  const flip = (on) => { const node = card().querySelector('input[type="checkbox"]'); node.checked = on; node.dispatchEvent(new window.Event('change')); };
  assert.deepEqual([...card().querySelectorAll('select')].map((node) => node.getAttribute('data-stt')), ['provider', 'size', 'language'], 'voice input uses these, so they are there with the switch off');
  flip(true);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.match(asked[0], /^consent onnx-community\/whisper-small/, 'no key at all: Whisper, said before it is turned on');
  assert.equal(config.speechToText.enabled, true);
  assert.equal(config.speechToText.provider, 'browser');
  assert.equal(saved, 1, 'the config is saved');
  assert.ok(document.querySelector('#speech-settings-card').textContent.includes('On: Whisper'));
  choose('size', 'base');
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(config.speechToText.whisperSize, 'base');
  assert.equal(saved, 2);
  flip(false);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(config.speechToText.enabled, false);
  assert.equal(document.querySelectorAll('#speech-settings-card').length, 1, 'drawn again in place, not twice');
});

test('each downloaded model has a row that says what it takes; it is removed only after a yes', async () => {
  const window = new Window({ url: 'https://noureon.test/' });
  const { document } = window;
  document.body.innerHTML = '<div id="model-management-section"><div class="pz"></div></div>';
  const config = { speechToText: normalizeSpeech() };
  let kept = [{ size: 'base', bytes: 80 * 1048576 }, { size: 'small', bytes: 0 }];
  const whisperCache = async () => ({ downloadedWhisperModels: async () => kept, removeWhisperModel: async (size) => { kept = kept.filter((model) => model.size !== size); } });
  const transcription = createPageTranscription({ getSettings: () => config.speechToText, setSettings: (next) => { config.speechToText = next; }, getApiKeyForProvider: () => '', whisperCache, logger: { warn() {} } });
  const asked = [];
  let answer = null;
  const told = [];
  const settings = createSpeechSettings({ document, getTranscription: () => transcription, getText: (key) => TEXTS[key], showNotification: (message) => told.push(message), showCustomDialog: async (options) => { asked.push(options.message); return answer; } });
  settings.mount();
  const tick = () => new Promise((resolve) => setTimeout(resolve, 10));
  const rows = () => [...document.querySelectorAll('#speech-settings-card [data-stt-model]')];
  await tick();
  assert.deepEqual(rows().map((row) => [row.getAttribute('data-stt-model'), row.textContent]), [['base', 'Downloaded: Whisper base80 MBDelete'], ['small', 'Downloaded: Whisper small250 MBDelete']], 'what is known, else what the size usually takes');
  rows()[0].querySelector('button').click();
  await tick();
  assert.deepEqual(asked, ['remove Whisper base 80']);
  assert.equal(rows().length, 2, 'not removed without a yes');
  answer = true;
  rows()[0].querySelector('button').click();
  await tick();
  assert.deepEqual(rows().map((row) => row.getAttribute('data-stt-model')), ['small']);
  assert.deepEqual(told, ['deleted']);
});

test('with Gemini the model can be chosen; OpenRouter has no model to choose', async () => {
  const window = new Window({ url: 'https://noureon.test/' });
  const { document } = window;
  document.body.innerHTML = '<div id="model-management-section"><div class="pz"></div></div>';
  const config = { speechToText: normalizeSpeech({ provider: 'gemini' }) };
  const transcription = createPageTranscription({ getSettings: () => config.speechToText, setSettings: (next) => { config.speechToText = next; }, getApiKeyForProvider: () => 'key', logger: { warn() {} } });
  createSpeechSettings({ document, getTranscription: () => transcription, getText: (key) => TEXTS[key], showNotification() {}, showCustomDialog: async () => true }).mount();
  const selects = () => [...document.querySelectorAll('#speech-settings-card select')].map((node) => node.getAttribute('data-stt'));
  const choose = async (name, value) => { const node = document.querySelector(`#speech-settings-card select[data-stt="${name}"]`); node.value = value; node.dispatchEvent(new window.Event('change')); await new Promise((resolve) => setTimeout(resolve, 10)); };
  assert.deepEqual(selects(), ['provider', 'model', 'language']);
  assert.deepEqual([...document.querySelector('[data-stt="model"]').options].map((option) => [option.value, option.textContent]), [['gemini-transcribe-1', 'Transcribe'], ['gemini-helium', 'Gemini Helium']]);
  await choose('model', 'gemini-helium');
  assert.equal(config.speechToText.geminiModel, 'gemini-helium');
  await choose('provider', 'openrouter');
  assert.deepEqual(selects(), ['provider', 'language']);
});
