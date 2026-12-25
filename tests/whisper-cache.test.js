import assert from 'node:assert/strict';
import test from 'node:test';

import { downloadedWhisperModels, removeWhisperModel } from '../src/app/runtime/transcription/whisper-cache.js';

// The Whisper models the browser keeps, as the library puts them in the Cache API: listed by what they take, and removed one size at a time.

const address = (model, file) => `https://huggingface.co/onnx-community/${model}/resolve/main/${file}`;
function fakeStorage(files) {
  const kept = new Map(files.map(([url, length]) => [url, length]));
  const cache = {
    keys: async () => [...kept.keys()].map((url) => ({ url })),
    match: async (request) => ({ headers: new Headers(kept.get(request.url) ? { 'content-length': String(kept.get(request.url)) } : {}) }),
    delete: async (request) => kept.delete(request.url)
  };
  return { kept, has: async (name) => name === 'transformers-cache', open: async () => cache };
}

test('a model counts once its weights are kept, with the length of all its files', async () => {
  const storage = fakeStorage([
    [address('whisper-base', 'config.json'), 10], [address('whisper-base', 'onnx/encoder_model_quantized.onnx'), 100], [address('whisper-base', 'onnx/decoder_model_merged_quantized.onnx'), 200],
    [address('whisper-small', 'config.json'), 10], [address('another-model', 'onnx/model.onnx'), 999]
  ]);
  assert.deepEqual(await downloadedWhisperModels(storage), [{ size: 'base', bytes: 310 }], 'small has only a settings file: nothing to speak of');
});

test('removing one size leaves the other and whatever else is kept', async () => {
  const storage = fakeStorage([[address('whisper-base', 'onnx/a.onnx'), 1], [address('whisper-base', 'config.json'), 1], [address('whisper-small', 'onnx/a.onnx'), 1], [address('another-model', 'onnx/a.onnx'), 1]]);
  await removeWhisperModel('base', storage);
  assert.deepEqual([...storage.kept.keys()], [address('whisper-small', 'onnx/a.onnx'), address('another-model', 'onnx/a.onnx')]);
});

test('a browser with nothing kept, or with no such storage, has no models', async () => {
  assert.deepEqual(await downloadedWhisperModels(null), []);
  assert.deepEqual(await downloadedWhisperModels({ has: async () => false, open: async () => { throw new Error('not to be made'); } }), []);
});
