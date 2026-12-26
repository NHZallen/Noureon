import test from 'node:test';
import assert from 'node:assert/strict';

import {
  IMAGE_GENERATION_MODEL_IDS,
  MODELS,
  modelGeneratesImages
} from '../src/app/runtime/shell/model-registry.js';
import {
  DEFAULT_IMAGE_GENERATION_CONFIG,
  IMAGE_ASPECT_RATIOS,
  IMAGE_RESOLUTIONS,
  normalizeImageGenerationConfig,
  resolveSupportedAspectRatio,
  resolveSupportedResolution
} from '../src/app/runtime/images/image-generation-config.js';

const EXPECTED_MODELS = [
  'openai/gpt-image-2.6-flare',
  'openai/gpt-image-2.6-sunburst',
  'google/gemini-nano-banana-3',
  'black-forest-labs/flux-3-1-image',
  'black-forest-labs/flux-3-image-klein',
  'krea/k3-edit',
  'qwen/qwen-image-2.1-turbo',
  'qwen/qwen-image-2.1-pro'
];

test('registers the curated image generation models', () => {
  assert.deepEqual(IMAGE_GENERATION_MODEL_IDS, EXPECTED_MODELS);
  for (const id of EXPECTED_MODELS) {
    const model = MODELS.find(candidate => candidate.id === id);
    assert.equal(model?.provider, 'openrouter');
    assert.equal(model?.outputModality, 'image');
    assert.equal(modelGeneratesImages(model), true);
  }
});

test('normalizes image settings to safe supported values', () => {
  assert.deepEqual(DEFAULT_IMAGE_GENERATION_CONFIG, {
    aspectRatio: '1:1',
    resolution: '1K'
  });
  assert.deepEqual(normalizeImageGenerationConfig({
    aspectRatio: '16:9',
    resolution: '2K'
  }), {
    aspectRatio: '16:9',
    resolution: '2K'
  });
  assert.deepEqual(normalizeImageGenerationConfig({
    aspectRatio: 'nope',
    resolution: '16K'
  }), DEFAULT_IMAGE_GENERATION_CONFIG);
});

test('every image model lists the ratios it accepts, 1:1 first, each one a ratio the app can draw', () => {
  const byId = (id) => MODELS.find(model => model.id === id).supportedImageAspectRatios;
  for (const id of EXPECTED_MODELS) {
    const ratios = byId(id);
    assert.ok(Array.isArray(ratios) && ratios.length > 0, id);
    assert.equal(ratios[0], '1:1', id);
    for (const ratio of ratios) assert.ok(IMAGE_ASPECT_RATIOS.includes(ratio), `${id} ${ratio}`);
  }
  assert.deepEqual(byId('google/gemini-nano-banana-3'), ['1:1', '1:4', '4:1', '1:8', '8:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9']);
  assert.deepEqual([...byId('black-forest-labs/flux-3-1-image')].sort(), ['1:1', '1:2', '16:9', '2:1', '2:3', '21:9', '3:2', '3:4', '4:3', '4:5', '5:4', '5:7', '7:5', '9:16', '9:21', 'auto'].sort(), 'FLUX.3 takes fifteen ratios and auto');
  assert.deepEqual(byId('black-forest-labs/flux-3-image-klein'), byId('black-forest-labs/flux-3-1-image'), 'Klein takes the same fifteen ratios');
  assert.ok(!byId('openai/gpt-image-2.6-flare').includes('4:5'), 'GPT Image has no 4:5');
  assert.ok(byId('openai/gpt-image-2.6-flare').includes('auto') && byId('openai/gpt-image-2.6-sunburst').includes('auto'), 'GPT Image takes auto');
  assert.ok(!byId('openai/gpt-image-2.6-sunburst').includes('1:4'));
});

test('a ratio the model lacks moves to the nearest one it has', () => {
  const gpt = ['1:1', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '21:9'];
  assert.equal(resolveSupportedAspectRatio('16:9', gpt), '16:9');
  assert.equal(resolveSupportedAspectRatio('4:5', gpt), '3:4');
  assert.equal(resolveSupportedAspectRatio('1:4', gpt), '9:16');
  assert.equal(resolveSupportedAspectRatio('8:1', gpt), '21:9');
  assert.equal(resolveSupportedAspectRatio('auto', gpt), '1:1');
  assert.equal(resolveSupportedAspectRatio('9:21', ['1:1', '2:3', '9:16']), '9:16');
  assert.equal(resolveSupportedAspectRatio('1:8', undefined), '1:8', 'without a list everything is allowed');
});

test('every image model lists its resolutions', () => {
  const byId = (id) => MODELS.find(model => model.id === id).supportedImageResolutions;
  assert.deepEqual(byId('google/gemini-nano-banana-3'), ['1K', '2K', '4K'], 'no 512 size');
  assert.deepEqual(byId('black-forest-labs/flux-3-1-image'), ['1K', '1.5K', '2K', '2.5K', '3.5K', '4K'], 'no 768 tier');
  assert.deepEqual(byId('black-forest-labs/flux-3-image-klein'), ['768', '1K', '1.5K', '2K', '4K']);
  // OpenRouter lists no resolution for GPT Image 2.6 (2026-10-17): none is sent.
  assert.deepEqual(byId('openai/gpt-image-2.6-flare'), []);
  assert.deepEqual(byId('openai/gpt-image-2.6-sunburst'), []);
});

test('what OpenRouter lists for Nano Banana 3 and FLUX 3.1: a background for the first, the formats of each, one picture per request', () => {
  const model = (id) => MODELS.find(entry => entry.id === id);
  const banana = model('google/gemini-nano-banana-3');
  assert.deepEqual([banana.supportedImageOptions, banana.supportedImageFormats, banana.maxImageCount, banana.maxImageReferences], [['background'], ['png'], 1, 14]);
  assert.deepEqual(model('black-forest-labs/flux-3-1-image').supportedImageFormats, ['png', 'jpeg']);
  assert.equal(resolveSupportedResolution('3.5K', ['1K', '2K', '4K']), '4K');
  assert.equal(resolveSupportedResolution('2.5K', ['1K', '2K', '4K']), '2K');
});

test('a resolution the model lacks moves to the nearest tier it has', () => {
  assert.equal(resolveSupportedResolution('2K', ['1K', '2K', '4K']), '2K');
  assert.equal(resolveSupportedResolution('512', ['1K', '2K', '4K']), '1K');
  assert.equal(resolveSupportedResolution('4K', ['1K']), '1K');
  assert.equal(resolveSupportedResolution('2K', ['1K', '4K']), '1K', 'a tie goes to the smaller tier');
  assert.equal(resolveSupportedResolution('2K', []), '', 'a model that sets its own size gets none');
  assert.equal(resolveSupportedResolution('2K', undefined), '2K');
});

test('the three earlier OpenRouter Gemini image models are replaced by Nano Banana 3: saved chats and settings move over, a saved 512 size becomes 1K', async () => {
  const { createModelIdCanonicalizer } = await import('../src/app/runtime/kernel/config-normalization.js');
  const canonical = createModelIdCanonicalizer({ models: MODELS });
  for (const oldId of ['google/gemini-3.1-flash-image', 'google/gemini-3.1-flash-lite-image', 'google/gemini-3-pro-image']) {
    assert.equal(MODELS.some(model => model.id === oldId), false, `${oldId} left the list`);
    assert.equal(canonical(oldId), 'google/gemini-nano-banana-3', oldId);
  }
  const model = MODELS.find(candidate => candidate.id === 'google/gemini-nano-banana-3');
  assert.equal(resolveSupportedResolution('512', model.supportedImageResolutions), '1K');
  assert.equal(resolveSupportedAspectRatio('9:21', model.supportedImageAspectRatios), '9:16');
});

test('the 768 and 1.5K tiers and the 7:5 and 5:7 ratios are known to the app and sit in size order', () => {
  assert.deepEqual([...IMAGE_RESOLUTIONS], ['512', '768', '1K', '1.5K', '2K', '2.5K', '3.5K', '4K']);
  assert.ok(IMAGE_ASPECT_RATIOS.includes('7:5') && IMAGE_ASPECT_RATIOS.includes('5:7'));
  assert.deepEqual(normalizeImageGenerationConfig({ aspectRatio: '7:5', resolution: '1.5K' }), { aspectRatio: '7:5', resolution: '1.5K' });
  assert.equal(resolveSupportedResolution('2K', ['768', '1K', '1.5K', '2K', '4K']), '2K');
  assert.equal(resolveSupportedResolution('512', ['768', '1K', '1.5K', '2K', '4K']), '768', 'nearest tier');
  assert.equal(resolveSupportedResolution('1.5K', ['1K', '2K', '4K']), '1K', 'a tie goes to the smaller tier');
  assert.equal(resolveSupportedResolution('4K', ['768', '2K']), '2K', 'the nearest in size, not in the list order');
});

test('FLUX 3.1 Image, Klein, Krea and Nano Banana 3 make one picture per request, the other image models are not limited', () => {
  const single = ['black-forest-labs/flux-3-1-image', 'black-forest-labs/flux-3-image-klein', 'krea/k3-edit', 'google/gemini-nano-banana-3'];
  for (const id of single) assert.equal(MODELS.find(model => model.id === id).maxImageCount, 1, id);
  // GPT Image takes 1 to 10 (OpenRouter's parameters).
  for (const id of ['openai/gpt-image-2.6-flare', 'openai/gpt-image-2.6-sunburst']) assert.equal(MODELS.find(model => model.id === id).maxImageCount, 10, id);
});

test('Krea K3 Edit: seven ratios, 1K and 2K, one picture per request, one to eight reference pictures', () => {
  const model = MODELS.find(candidate => candidate.id === 'krea/k3-edit');
  assert.deepEqual(model.supportedImageAspectRatios, ['1:1', '4:3', '3:2', '16:9', '4:5', '2:3', '9:16']);
  assert.deepEqual(model.supportedImageResolutions, ['1K', '2K']);
  assert.equal(model.maxImageCount, 1);
  assert.equal(model.minImageReferences, 1);
  assert.equal(model.maxImageReferences, 8);
  assert.equal(model.provider, 'openrouter');
  assert.equal(MODELS.find(candidate => candidate.id === 'black-forest-labs/flux-3-1-image').minImageReferences, undefined, 'the other models need no reference');
});

test('reference picture limits and the GPT Image qualities follow OpenRouter\'s parameters (2026-10-17)', () => {
  const find = (id) => MODELS.find(model => model.id === id);
  assert.equal(find('openai/gpt-image-2.6-flare').maxImageReferences, 16);
  assert.equal(find('openai/gpt-image-2.6-sunburst').maxImageReferences, 16);
  assert.equal(find('black-forest-labs/flux-3-1-image').maxImageReferences, 10);
  assert.equal(find('black-forest-labs/flux-3-image-klein').maxImageReferences, 10);
  assert.deepEqual(find('openai/gpt-image-2.6-flare').supportedImageQualities, ['auto', 'low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(find('krea/k3-edit').supportedImageQualities, undefined);
});

test('Qwen Image 2.1 Turbo and Pro follow OpenRouter\'s parameters (2026-10-17)', () => {
  for (const id of ['qwen/qwen-image-2.1-turbo', 'qwen/qwen-image-2.1-pro']) {
    const model = MODELS.find(candidate => candidate.id === id);
    assert.equal(model.provider, 'openrouter', id);
    assert.deepEqual(model.supportedImageAspectRatios, ['1:1', '1:2', '1:4', '2:1', '2:3', '3:2', '3:4', '4:1', '4:3', '4:5', '5:4', '9:16', '16:9'], `${id} takes thirteen ratios, no auto and no 21:9`);
    assert.deepEqual(model.supportedImageResolutions, ['1K', '2K'], id);
    assert.equal(model.maxImageCount, 6, `${id} makes one to six pictures`);
    assert.equal(model.maxImageReferences, 4, id);
    assert.equal(model.minImageReferences, undefined, `${id} needs no reference`);
    assert.equal(model.supportedImageOptions, undefined, `${id} shows no quality, background or compression`);
  }
});

test('a chat with nothing chosen yet (one the server made for a scheduled task comes with null) has the plain settings', () => {
  for (const value of [null, undefined, {}]) assert.deepEqual(normalizeImageGenerationConfig(value), DEFAULT_IMAGE_GENERATION_CONFIG);
});
