import test from 'node:test';
import assert from 'node:assert/strict';

import { createImageGenerationResponseLifecycle } from '../src/app/runtime/images/image-generation-response-lifecycle.js';
import { buildOpenRouterImagePayload } from '../src/app/runtime/images/openrouter-image-generation.js';

test('uses translated search context and new image attachments for generation', async () => {
  let request;
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => [{ text: '# Web search packet\ncurrent facts' }, ...parts],
    generateImage: async value => {
      request = value;
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async image => ({ id: 'new-1', storageKey: 'key', mediaType: image.mediaType, size: 5 }),
    getStoredImageDataUrl: async () => 'data:image/png;base64,old',
    getApiKey: () => 'secret'
  });

  const result = await lifecycle.run({
    targetElement: { innerHTML: '' },
    userParts: [
      { text: 'turn it into watercolor' },
      { inlineData: { mimeType: 'image/jpeg', data: 'new-reference' } }
    ],
    modelInfo: { id: 'openai/gpt-image-2.6-flare', provider: 'openrouter' },
    conversation: {
      imageConfig: { aspectRatio: '16:9', resolution: '2K' },
      messages: [{ role: 'model', parts: [{ generatedImage: { id: 'old', storageKey: 'old-key' } }] }]
    }
  });

  assert.match(request.prompt, /Web search packet/);
  assert.match(request.prompt, /turn it into watercolor/);
  assert.deepEqual(request.inputReferences, ['data:image/jpeg;base64,new-reference']);
  assert.deepEqual(request.config, { aspectRatio: '16:9', resolution: '2K' });
  assert.deepEqual(result.parts, [{ generatedImage: { id: 'new-1', storageKey: 'key', mediaType: 'image/png', size: 5 } }]);
});

test('preserves prompts when translation returns the original OpenRouter request parts', async () => {
  let request;
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      request = value;
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'image', storageKey: 'image-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'openrouter-key'
  });

  await lifecycle.run({
    targetElement: { innerHTML: '' },
    userParts: [{ text: '畫一隻穿雨衣的柴犬' }],
    modelInfo: { id: 'openai/gpt-image-2.6-flare', provider: 'openrouter' },
    conversation: { messages: [] }
  });

  assert.equal(request.prompt, '畫一隻穿雨衣的柴犬');
  assert.equal(request.model, 'openai/gpt-image-2.6-flare');
});

test('falls back to the latest generated image when there is no new attachment', async () => {
  let references;
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      references = value.inputReferences;
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'new', storageKey: 'new-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async descriptor => `data:image/png;base64,${descriptor.id}`,
    getApiKey: () => 'secret'
  });

  await lifecycle.run({
    targetElement: { innerHTML: '' },
    userParts: [{ text: 'make it darker' }],
    modelInfo: { id: 'openai/gpt-image-2.6-flare', provider: 'openrouter' },
    conversation: {
      messages: [
        { role: 'model', parts: [{ generatedImage: { id: 'older', storageKey: '1' } }] },
        { role: 'model', parts: [{ generatedImage: { id: 'latest', storageKey: '2' } }] }
      ]
    }
  });

  assert.deepEqual(references, ['data:image/png;base64,latest']);
});

test('tells the user when the latest generated image can no longer be reused', async () => {
  let request;
  const notices = [];
  const label = { textContent: '正在建立圖像', dataset: {} };
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      request = value;
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'fresh', storageKey: 'fresh-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'secret',
    getText: key => (key === 'imageReferenceUnavailableLabel' ? '參考圖已遺失，正在重新生成' : '上一張圖片已遺失'),
    showNotification: (message, type) => notices.push({ message, type })
  });

  await lifecycle.run({
    targetElement: { innerHTML: '', querySelector: () => label },
    userParts: [{ text: 'make it darker' }],
    modelInfo: { id: 'openai/gpt-image-2.6-flare', provider: 'openrouter' },
    conversation: {
      messages: [{ role: 'model', parts: [{ generatedImage: { id: 'latest', storageKey: 'gone' } }] }]
    }
  });

  assert.deepEqual(notices, [{ message: '上一張圖片已遺失', type: 'warning' }]);
  assert.equal(label.textContent, '參考圖已遺失，正在重新生成');
  assert.deepEqual(request.inputReferences, []);
  // There are no preview pictures any more: the request never carries a callback for them.
  assert.equal(request.onPartial, undefined);
});

test('stays silent when the conversation has no generated image to reuse', async () => {
  const notices = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async () => ({ images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] }),
    saveImageAsset: async () => ({ id: 'fresh', storageKey: 'fresh-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'secret',
    showNotification: message => notices.push(message)
  });

  await lifecycle.run({
    targetElement: { innerHTML: '' },
    userParts: [{ text: 'a shiba inu in a raincoat' }],
    modelInfo: { id: 'openai/gpt-image-2.6-flare', provider: 'openrouter' },
    conversation: { messages: [] }
  });

  assert.deepEqual(notices, []);
});

test('keeps image-to-image requests buffered even when the model supports generation streaming', async () => {
  let request;
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      request = value;
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'edited', storageKey: 'edited-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'secret'
  });

  await lifecycle.run({
    targetElement: { innerHTML: '' },
    userParts: [
      { text: 'make it winter' },
      { inlineData: { mimeType: 'image/png', data: 'reference' } }
    ],
    modelInfo: { id: 'openai/gpt-image-2.6-flare', provider: 'openrouter' },
    conversation: { messages: [] }
  });

  assert.equal(request.onPartial, undefined);
  assert.deepEqual(request.inputReferences, ['data:image/png;base64,reference']);
});

test('passes selected image reasoning effort into generation requests', async () => {
  let request;
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      request = value;
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'reasoned', storageKey: 'reasoned-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'secret',
    getModelReasoningConfig: () => ({
      providerParameter: 'openrouterReasoningEffort',
      options: ['minimal', 'high'],
      defaultEffort: 'minimal'
    }),
    normalizeReasoningEffort: (_model, value) => value || 'minimal'
  });

  await lifecycle.run({
    targetElement: { innerHTML: '' },
    userParts: [{ text: 'make the lighting more cinematic' }],
    modelInfo: { id: 'google/gemini-nano-banana-3', provider: 'openrouter' },
    conversation: { reasoningEffort: 'high', messages: [] }
  });

  assert.equal(request.config.reasoningEffort, 'high');
});

test('adds precise edit guidance for annotated references', async () => {
  let prompt;
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      prompt = value.prompt;
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'targeted', storageKey: 'targeted-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'secret'
  });

  await lifecycle.run({
    targetElement: { innerHTML: '' },
    userParts: [
      { text: 'replace this fruit with flowers' },
      { inlineData: { mimeType: 'image/png', data: 'annotated', targetedEdit: true } }
    ],
    modelInfo: { id: 'google/gemini-nano-banana-3', provider: 'openrouter' },
    conversation: { messages: [] }
  });

  assert.match(prompt, /exact target area/);
  assert.match(prompt, /remove all annotation marks/);
});

test('OpenRouter image payload emits reasoning effort without changing image config fields', () => {
  const payload = buildOpenRouterImagePayload({
    model: 'google/gemini-nano-banana-3',
    prompt: 'paint a neon alley',
    config: {
      aspectRatio: '16:9',
      resolution: '2K',
      reasoningEffort: 'minimal'
    }
  });

  assert.deepEqual(payload.reasoning, { effort: 'minimal' });
  assert.equal(payload.aspect_ratio, '16:9');
  assert.equal(payload.resolution, '2K');
  assert.equal(payload.image_config, undefined);
});

test('sends the nearest ratio and resolution the model supports, and no resolution to a model with none to choose', async () => {
  const requests = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      requests.push(value);
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'image', storageKey: 'image-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'openrouter-key'
  });
  const conversation = { imageConfig: { aspectRatio: '1:8', resolution: '4K' }, messages: [] };
  const run = (modelInfo) => lifecycle.run({ targetElement: { innerHTML: '' }, userParts: [{ text: 'a cat' }], modelInfo, conversation });

  await run({ id: 'x/ratios-without-extremes', provider: 'openrouter', supportedImageAspectRatios: ['1:1', '2:3', '9:16'], supportedImageResolutions: ['1K', '2K', '4K'] });
  assert.equal(requests[0].config.aspectRatio, '9:16');
  assert.equal(requests[0].config.resolution, '4K');

  await run({ id: 'x/one-size-only', provider: 'openrouter', supportedImageAspectRatios: ['1:1', '1:8'], supportedImageResolutions: ['1K'] });
  assert.equal(requests[1].config.aspectRatio, '1:8');
  assert.equal(requests[1].config.resolution, '1K');

  await run({ id: 'x/no-sizes', provider: 'openrouter', supportedImageAspectRatios: ['1:1', '9:16'], supportedImageResolutions: [] });
  assert.equal(requests[2].config.resolution, '');
  assert.equal('resolution' in buildOpenRouterImagePayload({ model: 'm', prompt: 'p', config: requests[2].config }), false, 'nothing is sent for it');
  assert.equal(conversation.imageConfig.resolution, '4K', 'the saved choice itself is left alone');
});

test('a count saved with another model is cut to one picture for a model that makes one per request', async () => {
  const requests = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      requests.push(value);
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'image', storageKey: 'image-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'key'
  });
  const run = (modelInfo) => lifecycle.run({
    targetElement: { innerHTML: '' },
    userParts: [{ text: 'a cat' }],
    modelInfo,
    conversation: { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: { n: 4 }, messages: [] }
  });
  await run({ id: 'black-forest-labs/flux-3-image-klein', provider: 'openrouter', maxImageCount: 1 });
  await run({ id: 'black-forest-labs/flux-3-1-image', provider: 'openrouter' });
  assert.equal(requests[0].config.n, 1, 'Klein takes one');
  assert.equal(requests[1].config.n, 4, 'the other models keep the count');
});

test('an editing model is not asked without a picture to edit, and gets at most the references it takes', async () => {
  const requests = [];
  const notices = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      requests.push(value);
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'edited', storageKey: 'edited-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'secret',
    getText: (_key, fallback) => fallback,
    showNotification: (text, kind) => notices.push([text, kind])
  });
  const krea = { id: 'krea/k3-edit', provider: 'openrouter', minImageReferences: 1, maxImageReferences: 4 };
  const run = (userParts) => lifecycle.run({ targetElement: { innerHTML: '' }, userParts, modelInfo: krea, conversation: { messages: [] } });

  await assert.rejects(run([{ text: 'make it night' }]), /attach the picture to edit/);
  assert.equal(requests.length, 0, 'nothing is sent without a picture');

  const picture = (name) => ({ inlineData: { mimeType: 'image/png', data: name } });
  await run([{ text: 'make it night' }, ...['a', 'b', 'c', 'd'].map(picture)]);
  assert.equal(requests[0].inputReferences.length, 4, 'four are what it takes');
  // More than it takes: nothing is sent, and the words say how many it takes and how many were attached.
  await assert.rejects(run([{ text: 'make it night' }, ...['a', 'b', 'c', 'd', 'e', 'f'].map(picture)]), /takes 4 reference pictures at most and you attached 6, so nothing was sent/);
  assert.equal(requests.length, 1, 'the request of six was not sent');
});

test('quality, background and compression are sent only to a model that lists them', async () => {
  const requests = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      requests.push(value);
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'image', storageKey: 'image-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'key'
  });
  const advanced = { n: 2, quality: 'high', background: 'opaque', outputCompression: '80', outputFormat: 'png' };
  const run = (modelInfo) => lifecycle.run({
    targetElement: { innerHTML: '' },
    userParts: [{ text: 'a cat' }],
    modelInfo,
    conversation: { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: { ...advanced }, messages: [] }
  });
  await run({ id: 'openai/gpt-image-2.6-flare', provider: 'openrouter', supportedImageOptions: ['quality', 'background', 'outputCompression'] });
  await run({ id: 'black-forest-labs/flux-3-1-image', provider: 'openrouter' });
  assert.equal(requests[0].config.quality, 'high');
  assert.equal(requests[0].config.background, 'opaque');
  assert.equal(requests[0].config.outputCompression, '80');
  for (const key of ['quality', 'background', 'outputCompression']) assert.equal(key in requests[1].config, false, `${key} is not sent to FLUX`);
  assert.equal(requests[1].config.outputFormat, 'png', 'the rest is left as it is');
  assert.equal(requests[1].config.n, 2);
});

const spokenHarness = (decision, overrides = {}) => {
  const requests = [];
  const asked = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      requests.push(value);
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'image', storageKey: 'image-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const model = { id: 'qwen/qwen-image-2.1-pro', provider: 'openrouter', maxImageCount: 6, maxImageReferences: 4, supportedImageAspectRatios: ['1:1', '1:2', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9'], ...overrides };
  const run = (text, { advanced = {}, requestImageDecisions = async (input) => { asked.push(input); return decision; } } = {}) => lifecycle.run({
    targetElement: { innerHTML: '' },
    userParts: [{ text }],
    modelInfo: model,
    conversation: { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: { n: 1, ...advanced }, messages: [] },
    requestImageDecisions
  });
  return { run, requests, asked, model };
};
const answers = (over = {}) => ({ collage: 0.05, countSaid: over.count ? 0.95 : 0.05, count: null, more: 0.02, ratioStated: 0.05, portrait: 0.05, landscape: 0.05, square: 0.05, ...over });

test('what is said about the count and the shape is used for this message: two pictures of 9:16', async () => {
  const { run, requests, asked } = spokenHarness(answers({ count: 2, ratioStated: 0.95, portrait: 0.92 }));
  await run('給我兩張9:16草原的圖片', { advanced: { n: 1 } });
  assert.equal(requests[0].config.n, 2);
  assert.equal(requests[0].config.aspectRatio, '9:16');
  assert.ok(requests[0].prompt.startsWith('給我兩張9:16草原的圖片'), 'the words stay');
  assert.match(requests[0].prompt, /Make exactly ONE picture of a single scene \(no collage, no panels, no frames\)/, 'and the model is told the count is made elsewhere, so it does not draw two panels');
  assert.equal(asked[0].message, '給我兩張9:16草原的圖片');
  assert.deepEqual(asked[0].limits, { maxCount: 6, minReferences: undefined, maxReferences: 4 });
  assert.equal(asked[0].attached, 0);
});

test('a collage is one picture made of parts: the count is one whatever the settings say, and the prompt says so', async () => {
  const { run, requests } = spokenHarness(answers({ collage: 0.9, count: 2, ratioStated: 0.9, portrait: 0.9 }));
  await run('請給我一張9:16的拼貼圖片', { advanced: { n: 4 } });
  assert.equal(requests[0].config.n, 1);
  assert.equal(requests[0].config.aspectRatio, '9:16');
  assert.match(requests[0].prompt, /ONE single image, composed as a collage/);
});

test('a word for the shape (portrait) takes the nearest shape the model has; nothing said keeps the settings', async () => {
  const noNineSixteen = { supportedImageAspectRatios: ['1:1', '3:4', '4:3'] };
  const tall = spokenHarness(answers({ ratioStated: 0.9, portrait: 0.9 }), noNineSixteen);
  await tall.run('a vertical picture of a meadow');
  assert.equal(tall.requests[0].config.aspectRatio, '3:4');

  const plain = spokenHarness(answers());
  await plain.run('a meadow', { advanced: { n: 3 } });
  assert.equal(plain.requests[0].config.n, 3, 'the count of the settings stays when none is said');
  assert.equal(plain.requests[0].config.aspectRatio, '1:1');
});

test('more than the model can do is not sent: a count over its limit, a shape it does not take', async () => {
  const over = spokenHarness(answers({ count: 8, more: 0.95 }));
  await assert.rejects(over.run('給我八張logo'), /makes 6 pictures per request at most and you asked for 8, so nothing was sent/);
  assert.equal(over.requests.length, 0);

  const beyond = spokenHarness(answers({ more: 0.95 }));
  await assert.rejects(beyond.run('thirty pictures of cats'), /more pictures than this model makes per request \(6 at most\), so nothing was sent/);
  assert.equal(beyond.requests.length, 0);

  const shape = spokenHarness(answers({ ratioStated: 0.95, landscape: 0.9 }), { supportedImageAspectRatios: ['1:1', '9:16'] });
  await assert.rejects(shape.run('a 21:9 banner'), /does not take the shape 21:9, so nothing was sent/);
  assert.equal(shape.requests.length, 0);
});

test('without answers of the Decisions model (no key, slow, paused) the request goes with the settings', async () => {
  const none = spokenHarness(null);
  await none.run('給我兩張9:16草原的圖片', { advanced: { n: 3 } });
  assert.equal(none.requests[0].config.n, 3);
  assert.equal(none.requests[0].config.aspectRatio, '1:1');

  const failing = spokenHarness(null);
  await failing.run('two pictures', { requestImageDecisions: async () => { throw new Error('down'); } });
  assert.equal(failing.requests.length, 1, 'a failing question does not stop the picture');
  const without = spokenHarness(null);
  await without.run('two pictures', { requestImageDecisions: null });
  assert.equal(without.requests.length, 1);
});

test('a shape said without a count tells the model the shape is set elsewhere; nothing said adds nothing', async () => {
  const shaped = spokenHarness(answers({ ratioStated: 0.95, portrait: 0.9 }));
  await shaped.run('一張草原的直式圖');
  assert.match(shaped.requests[0].prompt, /The shape of the picture is set separately/);
  const plain = spokenHarness(answers());
  await plain.run('a meadow');
  assert.equal(plain.requests[0].prompt, 'a meadow');
});

test('a picture built on the earlier one keeps its shape; a shape that was said, or an attached picture, decides otherwise', async () => {
  const requests = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      requests.push(value);
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/png' }] };
    },
    saveImageAsset: async () => ({ id: 'new', storageKey: 'new-key', mediaType: 'image/png', size: 5 }),
    getStoredImageDataUrl: async () => 'data:image/png;base64,old',
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const model = { id: 'openai/gpt-image-2.6-sunburst', provider: 'openrouter', supportedImageAspectRatios: ['1:1', '3:2', '9:16', '16:9'] };
  const earlier = (aspectRatio) => ({ role: 'model', parts: [{ generatedImage: { id: 'old', storageKey: 'old-key', aspectRatio } }] });
  const run = (userParts, aspectRatio = '9:16', requestImageDecisions = null) => lifecycle.run({
    targetElement: { innerHTML: '' }, userParts, modelInfo: model, requestImageDecisions,
    conversation: { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, messages: [earlier(aspectRatio)] }
  });

  await run([{ text: 'add some animals' }]);
  assert.equal(requests[0].config.aspectRatio, '9:16', 'the shape of the picture it builds on, not the one of the settings');
  assert.equal(requests[0].inputReferences.length, 1);

  await run([{ text: 'add some animals' }], '4:5');
  assert.equal(requests[1].config.aspectRatio, '1:1', 'a shape the model does not take is not used');

  await run([{ text: 'add some animals' }, { inlineData: { mimeType: 'image/png', data: 'mine' } }]);
  assert.equal(requests[2].config.aspectRatio, '1:1', 'a picture the person attached is not the earlier one');

  await run([{ text: 'a wide meadow, 16:9' }], '9:16', async () => ({ collage: 0.05, countSaid: 0.05, count: null, more: 0.02, ratioStated: 0.95, portrait: 0.05, landscape: 0.9, square: 0.05 }));
  assert.equal(requests[3].config.aspectRatio, '16:9', 'a shape that was said wins');
});

test('two pictures wanted after two pictures: the picture at each place is built on by the picture at the same place, each in its own shape', async () => {
  const requests = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      requests.push(value);
      return { images: [{ b64Json: 'one', aspectRatio: '9:16' }, { b64Json: 'two', aspectRatio: '16:9' }] };
    },
    saveImageAsset: async image => ({ id: image.b64Json, storageKey: image.b64Json, mediaType: 'image/png', size: 5, aspectRatio: image.aspectRatio }),
    getStoredImageDataUrl: async (picture) => `data:image/png;base64,${picture.id}`,
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const model = { id: 'openai/gpt-image-2.6-sunburst', provider: 'openrouter', maxImageCount: 10, supportedImageAspectRatios: ['1:1', '9:16', '16:9'] };
  const earlier = { role: 'model', parts: [{ generatedImage: { id: 'old-1', storageKey: 'k1', aspectRatio: '9:16' } }, { generatedImage: { id: 'old-2', storageKey: 'k2', aspectRatio: '16:9' } }] };
  const run = (userParts, { advanced = { n: 2 }, decision = null, messages = [earlier], serverReply = null } = {}) => lifecycle.run({
    targetElement: { innerHTML: '' }, userParts, modelInfo: model, serverReply, assistantMessageId: serverReply ? 'a1' : null,
    conversation: { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: advanced, messages },
    requestImageDecisions: decision ? async () => decision : null
  });

  const result = await run([{ text: 'add some animals' }]);
  assert.deepEqual(requests[0].groups, [
    { inputReferences: ['data:image/png;base64,old-1'], aspectRatio: '9:16' },
    { inputReferences: ['data:image/png;base64,old-2'], aspectRatio: '16:9' }
  ]);
  assert.equal(requests[0].config.n, 2);
  assert.equal(result.descriptors.length, 2);
  assert.deepEqual(result.descriptors.map(picture => picture.aspectRatio), ['9:16', '16:9'], 'each picture is kept in its own shape');

  // Said in words: two pictures
  await run([{ text: 'these two, with animals' }], { advanced: { n: 1 }, decision: { collage: 0.05, countSaid: 0.95, count: 2, more: 0.02, ratioStated: 0.05, portrait: 0.05, landscape: 0.05, square: 0.05 } });
  assert.equal(requests[1].groups?.length, 2);

  // Not the same number as the last reply held, a picture the person attached, or one earlier picture only: the last picture alone, as before.
  await run([{ text: 'add some animals' }], { advanced: { n: 1 } });
  assert.equal(requests[2].groups, undefined);
  assert.equal(requests[2].inputReferences.length, 1);
  await run([{ text: 'add some animals' }, { inlineData: { mimeType: 'image/png', data: 'mine' } }]);
  assert.equal(requests[3].groups, undefined);
  await run([{ text: 'add some animals' }], { messages: [{ role: 'model', parts: [earlier.parts[0]] }] });
  assert.equal(requests[4].groups, undefined);
  await run([{ text: 'a collage of these' }], { decision: { collage: 0.95, countSaid: 0.9, count: null, more: 0.02, ratioStated: 0.05, portrait: 0.05, landscape: 0.05, square: 0.05 } });
  assert.equal(requests[5].groups, undefined, 'a collage is one picture');

  // To the server the groups go as pictures to start from and a shape each.
  const started = [];
  const serverReply = {
    planImage: () => ({ ok: true }),
    startImage: async (args) => { started.push(args); return { ok: false, reason: 'busy', notify: false }; },
    notify: () => {}
  };
  await run([{ text: 'add some animals' }], { serverReply });
  assert.deepEqual(started[0].groups, [
    { references: ['data:image/png;base64,old-1'], aspectRatio: '9:16' },
    { references: ['data:image/png;base64,old-2'], aspectRatio: '16:9' }
  ]);
});

test('GPT Image 2.6: a gif asks for its frames, an svg for one picture, pictures may be attached to either, and a format the model lacks falls back to png', async () => {
  const requests = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => {
      requests.push(value);
      return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/gif' }] };
    },
    saveImageAsset: async () => ({ id: 'image', storageKey: 'image-key', mediaType: 'image/gif', size: 5 }),
    getStoredImageDataUrl: async () => 'data:image/png;base64,earlier',
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const gpt = { id: 'openai/gpt-image-2.6-flare', provider: 'openrouter', maxImageCount: 10, maxImageReferences: 16, supportedImageFormats: ['png', 'jpeg', 'webp', 'gif', 'svg'], supportedImageOptions: ['quality', 'background', 'outputCompression', 'frameCount', 'frameDuration'] };
  const earlier = { messages: [{ role: 'model', parts: [{ generatedImage: { id: 'e1', mediaType: 'image/png' } }] }] };
  const run = (modelInfo, advanced, extra = {}, parts = [{ text: 'a spinning cat' }]) => lifecycle.run({
    targetElement: { innerHTML: '' },
    userParts: parts,
    modelInfo,
    conversation: { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: { ...advanced }, ...earlier, ...extra }
  });

  // A png builds on the earlier picture; an svg does not (the endpoint that edits does not make one), nor does a gif on OpenRouter (it answers a PNG sheet).
  await run(gpt, { outputFormat: 'png', n: 2 });
  assert.deepEqual(requests[0].inputReferences, ['data:image/png;base64,earlier']);
  await run(gpt, { outputFormat: 'gif', frameCount: 6, frameDuration: 150, outputCompression: 80, n: 2 });
  assert.deepEqual(requests[1].inputReferences, [], 'a gif on OpenRouter is made from words');
  await run({ ...gpt, id: 'gpt-image-2.6-flare', provider: 'openai' }, { outputFormat: 'gif' });
  assert.deepEqual(requests.at(-1).inputReferences, ['data:image/png;base64,earlier'], 'a gif of OpenAI is made from the earlier picture');
  assert.deepEqual([requests[1].config.outputFormat, requests[1].config.frameCount, requests[1].config.frameDuration, requests[1].config.n, 'outputCompression' in requests[1].config], ['gif', 6, 150, 2, false]);
  await run(gpt, { outputFormat: 'svg', n: 4, frameCount: 6 });
  assert.deepEqual(requests.at(-1).inputReferences, []);
  assert.deepEqual([requests.at(-1).config.outputFormat, requests.at(-1).config.n, 'frameCount' in requests.at(-1).config], ['svg', 1, false], 'an svg is one picture and has no frames');

  // Pictures the person attached go with a gif and an svg as with any format.
  const attached = [{ text: 'animate this' }, { inlineData: { mimeType: 'image/png', data: 'AAAA' } }];
  for (const outputFormat of ['svg', 'webp']) {
    await run(gpt, { outputFormat }, {}, attached);
    assert.equal(requests.at(-1).inputReferences.length, 1, `a ${outputFormat} takes them`);
  }
  await run({ ...gpt, id: 'gpt-image-2.6-flare', provider: 'openai' }, { outputFormat: 'gif' }, {}, attached);
  assert.equal(requests.at(-1).inputReferences.length, 1, 'a gif of OpenAI takes them');
  // OpenRouter makes no GIF from a picture: nothing is sent, and it says why.
  const sent = requests.length;
  await assert.rejects(run(gpt, { outputFormat: 'gif' }, {}, attached), /OpenRouter cannot make a GIF from a picture/);
  assert.equal(requests.length, sent);

  // An earlier gif or svg is not a picture to build on: the new picture is made from the words.
  const gifEarlier = { messages: [{ role: 'model', parts: [{ generatedImage: { id: 'g1', mediaType: 'image/gif' } }] }] };
  await run(gpt, { outputFormat: 'png' }, gifEarlier);
  assert.deepEqual(requests.at(-1).inputReferences, []);

  // A format saved with GPT Image goes back to png for a model that does not make it, and its animation settings are not sent.
  const flux = { id: 'black-forest-labs/flux-3-1-image', provider: 'openrouter' };
  await run(flux, { outputFormat: 'gif', frameCount: 6, frameDuration: 150 });
  assert.equal(requests.at(-1).config.outputFormat, 'png');
  assert.ok(!('frameCount' in requests.at(-1).config) && !('frameDuration' in requests.at(-1).config));
});

test('GPT Image 2.6: "make a GIF, 6 frames, 150 ms" in words sets the format and the animation for that message, and the settings stay', async () => {
  const requests = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => { requests.push(value); return { images: [{ b64Json: 'aGVsbG8=', mediaType: 'image/gif' }] }; },
    saveImageAsset: async () => ({ id: 'image', storageKey: 'image-key', mediaType: 'image/gif', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const gpt = { id: 'openai/gpt-image-2.6-flare', provider: 'openrouter', maxImageCount: 10, supportedImageFormats: ['png', 'jpeg', 'webp', 'gif', 'svg'], supportedImageOptions: ['quality', 'frameCount', 'frameDuration'] };
  const none = { collage: 0.05, countSaid: 0.05, count: null, more: 0.02, ratioStated: 0.05, portrait: 0.05, landscape: 0.05, square: 0.05, animated: 0.03, vector: 0.03, framesStated: 0.02, frameTimeStated: 0.02 };
  const conversation = { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: { outputFormat: 'png', frameCount: 9, frameDuration: 200 } };
  const run = (text, decision, modelInfo = gpt) => lifecycle.run({ targetElement: { innerHTML: '' }, userParts: [{ text }], modelInfo, conversation, requestImageDecisions: async () => ({ ...none, ...decision }) });

  await run('make a GIF of a bouncing ball, 6 frames, 150 ms per frame', { animated: 0.95, framesStated: 0.9, frameTimeStated: 0.9 });
  const gif = requests.at(-1);
  assert.deepEqual([gif.config.outputFormat, gif.config.frameCount, gif.config.frameDuration], ['gif', 6, 150]);
  assert.match(gif.prompt, /animation is made from this picture as a GIF/);
  assert.deepEqual(conversation.imageAdvancedConfig, { outputFormat: 'png', frameCount: 9, frameDuration: 200 }, 'the settings are not changed by what was said');

  // An SVG in words: one picture, no frames, even though the settings hold some.
  await run('a logo as an SVG', { vector: 0.95 });
  const svg = requests.at(-1);
  assert.deepEqual([svg.config.outputFormat, svg.config.n, 'frameCount' in svg.config], ['svg', 1, false]);
  assert.match(svg.prompt, /vector graphic \(SVG\)/);

  // Frames said with no GIF asked for are not used; the saved png stays a png.
  await run('6 frames of a cat', { framesStated: 0.9 });
  assert.deepEqual([requests.at(-1).config.outputFormat, 'frameCount' in requests.at(-1).config], ['png', false]);

  // A model that does not make a GIF: nothing is sent, and it says so.
  const before = requests.length;
  await assert.rejects(run('a GIF please', { animated: 0.95 }, { id: 'flux', provider: 'openrouter' }), /does not make GIF, so nothing was sent/);
  assert.equal(requests.length, before);
});

test('a text model that is asked for an SVG in a chat writes it: the format is SVG, the canvas is its own, and the request says so', async () => {
  const requests = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => { requests.push(value); return { images: [{ b64Json: 'PHN2Zy8+', mediaType: 'image/svg+xml' }] }; },
    saveImageAsset: async () => ({ id: 'image', storageKey: 'image-key', mediaType: 'image/svg+xml', size: 5 }),
    getStoredImageDataUrl: async () => 'data:image/png;base64,earlier',
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const text = { id: 'openai/gpt-6-luna', provider: 'openrouter', supportedImageFormats: ['svg'], supportedImageOptions: [], maxImageCount: 1 };
  const conversation = { imageConfig: { aspectRatio: '16:9', resolution: '1K' }, imageAdvancedConfig: { outputFormat: 'png', n: 4 }, messages: [{ role: 'model', parts: [{ generatedImage: { id: 'e1', mediaType: 'image/png' } }] }] };
  const result = await lifecycle.run({ targetElement: { innerHTML: '' }, userParts: [{ text: 'draw a fox logo as an SVG' }], modelInfo: text, conversation, svgByTextModel: true });
  assert.equal(result.parts.length, 1);
  const request = requests[0];
  assert.deepEqual([request.model, request.provider, request.config.outputFormat, request.config.svgWriter, request.config.n, request.config.aspectRatio], ['openai/gpt-6-luna', 'openrouter', 'svg', true, 1, 'auto']);
  assert.deepEqual(request.inputReferences, [], 'an earlier picture is not carried into an SVG');
  assert.equal(request.modelInfo, text, 'the model is given as the app knows it, for the request of its own provider');
});

test('a text model asked for several SVGs in a chat is asked for that many (the Count, or the number said in words)', async () => {
  const requests = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => { requests.push(value); return { images: [{ b64Json: 'PHN2Zy8+', mediaType: 'image/svg+xml' }] }; },
    saveImageAsset: async () => ({ id: 'image', storageKey: 'image-key', mediaType: 'image/svg+xml', size: 5 }),
    getStoredImageDataUrl: async () => '',
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const text = { id: 'openai/gpt-6-luna', provider: 'openrouter', supportedImageFormats: ['svg'], supportedImageOptions: [], maxImageCount: 10 };
  const conversation = (n) => ({ imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: { outputFormat: 'png', n }, messages: [] });
  await lifecycle.run({ targetElement: { innerHTML: '' }, userParts: [{ text: 'draw fox logos as SVG' }], modelInfo: text, conversation: conversation(4), svgByTextModel: true });
  assert.equal(requests.at(-1).config.n, 4);
  await lifecycle.run({ targetElement: { innerHTML: '' }, userParts: [{ text: 'draw three fox logos as SVG' }], modelInfo: text, conversation: conversation(1), svgByTextModel: true, requestImageDecisions: async () => ({ countSaid: 0.98, count: 3 }) });
  assert.equal(requests.at(-1).config.n, 3);
});

test('the frames of a GIF marked in the editor are edited one by one and put back in that GIF, here in the page, with any model', async () => {
  const calls = [];
  const generated = [];
  const saved = [];
  const gifDescriptor = { id: 'gif-1', mediaType: 'image/gif', storageKey: 'k' };
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => { generated.push(value); return { images: [] }; },
    saveImageAsset: async (image) => { saved.push(image); return { id: 'new', storageKey: 'new-key', mediaType: image.mediaType, size: 5 }; },
    getStoredImageDataUrl: async (descriptor) => (descriptor.id === 'gif-1' ? 'data:image/gif;base64,R0lGODlh' : ''),
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback,
    editGifFrames: async (input) => { calls.push(input); return { images: [{ b64Json: 'R0lGODlh', mediaType: 'image/gif', aspectRatio: '1:1' }] }; }
  });
  const frame = (index) => ({ inlineData: { mimeType: 'image/png', data: `F${index}`, targetedEdit: { index, count: 9, source: 'gif-1' } } });
  const conversation = { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: { outputFormat: 'png' }, messages: [{ role: 'model', parts: [{ generatedImage: gifDescriptor }] }] };
  const run = (modelInfo, extra = {}) => lifecycle.run({ targetElement: { innerHTML: '' }, userParts: [{ text: 'remove the waves' }, frame(2), frame(5)], modelInfo, conversation: { ...conversation, ...extra } });
  // OpenAI and OpenRouter alike: the frames are edited as pictures, whatever the model makes
  for (const model of [{ id: 'gpt-image-2.6-flare', provider: 'openai', maxImageReferences: 16 }, { id: 'black-forest-labs/flux-3-1-image', provider: 'openrouter', maxImageReferences: 10 }]) {
    const result = await run(model);
    const input = calls.at(-1);
    assert.deepEqual(input.edits.map(edit => [edit.index, edit.count, edit.source, edit.dataUrl]), [[2, 9, 'gif-1', 'data:image/png;base64,F2'], [5, 9, 'gif-1', 'data:image/png;base64,F5']]);
    assert.equal(input.gifDataUrl, 'data:image/gif;base64,R0lGODlh');
    assert.match(input.prompt, /^remove the waves\n\nThe colored hand-drawn marks/);
    assert.equal(input.apiKey, 'key');
    assert.equal(result.parts.length, 1);
    assert.equal(saved.at(-1).mediaType, 'image/gif');
  }
  assert.equal(generated.length, 0, 'the lifecycle itself asks nothing of the model: the frames are asked for in gif-frame-edit.js');
  // The GIF is gone from the conversation: the editor of frames is told there is nothing to put them back in
  await run({ id: 'm', provider: 'openai' }, { messages: [] });
  assert.equal(calls.at(-1).gifDataUrl, '');
});

test('frames of a GIF marked in the editor go to the server when it can make them, with the GIF they came from', async () => {
  const started = [];
  const edited = [];
  const marker = { __astraCloudAsset: { path: 'u/x', mimeType: 'image/gif', encoding: 'blob' } };
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async () => ({ images: [] }),
    saveImageAsset: async () => ({ id: 'new', storageKey: 'k', mediaType: 'image/gif', size: 5 }),
    getStoredImageDataUrl: async () => 'data:image/gif;base64,R0lGODlh',
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback,
    editGifFrames: async (input) => { edited.push(input); return { images: [{ b64Json: 'R0lGODlh', mediaType: 'image/gif' }] }; }
  });
  const frame = (index) => ({ inlineData: { mimeType: 'image/png', data: `F${index}`, targetedEdit: { index, count: 9, source: 'gif-1' } } });
  const serverReply = {
    planImage: () => ({ ok: true }),
    startImage: async (args) => { started.push(args); return { ok: true, run: { followImage: async () => ({ parts: [{ generatedImage: { id: 'made', mediaType: 'image/gif' } }] }) } }; },
    notify: () => {}
  };
  const run = (gifDescriptor, reply = serverReply) => lifecycle.run({
    targetElement: { innerHTML: '' }, userParts: [{ text: 'remove the waves' }, frame(2), frame(5)], modelInfo: { id: 'gpt-image-2.6-flare', provider: 'openai', maxImageReferences: 16 },
    conversation: { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: {}, messages: [{ role: 'model', parts: [{ generatedImage: gifDescriptor }] }] },
    serverReply: reply, assistantMessageId: 'message-1', sequence: 4, uiLanguage: 'en'
  });
  // the GIF is a file of the cloud space: the server reads it there
  const result = await run({ id: 'gif-1', mediaType: 'image/gif', storageKey: 'k', aspectRatio: '3:2', cloudAsset: marker });
  assert.equal(edited.length, 0, 'the page did not make it');
  assert.equal(result.parts[0].generatedImage.id, 'made');
  assert.deepEqual(started[0].gifEdit, { source: marker, edits: [{ index: 2, count: 9 }, { index: 5, count: 9 }] });
  assert.deepEqual(started[0].references, ['data:image/png;base64,F2', 'data:image/png;base64,F5']);
  assert.equal(started[0].config.aspectRatio, '3:2');
  assert.match(started[0].prompt, /^remove the waves\n\nThe colored hand-drawn marks/);
  // a GIF that is only in this page goes with the request
  await run({ id: 'gif-1', mediaType: 'image/gif', storageKey: 'k' });
  assert.equal(started[1].gifEdit.source, 'data:image/gif;base64,R0lGODlh');
  // the server cannot take it (too large, busy): the page makes it, as before
  await run({ id: 'gif-1', mediaType: 'image/gif', storageKey: 'k' }, { ...serverReply, startImage: async () => ({ ok: false, reason: 'busy', notify: false }) });
  assert.equal(edited.length, 1);
});

test('"all frames" chosen in the editor goes to the server with the frames', async () => {
  const started = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async () => ({ images: [] }),
    saveImageAsset: async () => ({ id: 'new', storageKey: 'k', mediaType: 'image/gif', size: 5 }),
    getStoredImageDataUrl: async () => 'data:image/gif;base64,R0lGODlh',
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const serverReply = {
    planImage: () => ({ ok: true }),
    startImage: async (args) => { started.push(args); return { ok: true, run: { followImage: async () => ({ parts: [{ generatedImage: { id: 'made', mediaType: 'image/gif' } }] }) } }; },
    notify: () => {}
  };
  const frame = (index, all) => ({ inlineData: { mimeType: 'image/png', data: `F${index}`, targetedEdit: { index, count: 9, source: 'gif-1', ...(all ? { all: true } : {}) } } });
  const run = (all) => lifecycle.run({
    targetElement: { innerHTML: '' }, userParts: [{ text: 'make the nose blue' }, frame(2, all)], modelInfo: { id: 'gpt-image-2.6-flare', provider: 'openai', maxImageReferences: 16 },
    conversation: { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: {}, messages: [{ role: 'model', parts: [{ generatedImage: { id: 'gif-1', mediaType: 'image/gif', storageKey: 'k' } }] }] },
    serverReply, assistantMessageId: 'message-1', sequence: 1, uiLanguage: 'en'
  });
  await run(true);
  assert.equal(started.at(-1).gifEdit.all, true);
  await run(false);
  assert.equal('all' in started.at(-1).gifEdit, false);
});

test('"in every frame" said in words, with frames marked in the editor, makes the same change in the whole GIF', async () => {
  const started = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async () => ({ images: [] }),
    saveImageAsset: async () => ({ id: 'new', storageKey: 'k', mediaType: 'image/gif', size: 5 }),
    getStoredImageDataUrl: async () => 'data:image/gif;base64,R0lGODlh',
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const serverReply = {
    planImage: () => ({ ok: true }),
    startImage: async (args) => { started.push(args); return { ok: true, run: { followImage: async () => ({ parts: [{ generatedImage: { id: 'made', mediaType: 'image/gif' } }] }) } }; },
    notify: () => {}
  };
  await lifecycle.run({
    targetElement: { innerHTML: '' }, userParts: [{ text: 'make the nose blue in every frame' }, { inlineData: { mimeType: 'image/png', data: 'F2', targetedEdit: { index: 2, count: 9, source: 'gif-1' } } }], modelInfo: { id: 'gpt-image-2.6-flare', provider: 'openai', maxImageReferences: 16 },
    conversation: { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: {}, messages: [{ role: 'model', parts: [{ generatedImage: { id: 'gif-1', mediaType: 'image/gif', storageKey: 'k' } }] }] },
    serverReply, assistantMessageId: 'message-1', sequence: 1, uiLanguage: 'en', requestImageDecisions: async () => ({ allFrames: 0.95 })
  });
  assert.equal(started.at(-1).gifEdit.all, true);
});

test('the grid marked in the editor goes to the server as the sheet, with the speed', async () => {
  const started = [];
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async () => ({ images: [] }),
    saveImageAsset: async () => ({ id: 'new', storageKey: 'k', mediaType: 'image/gif', size: 5 }),
    getStoredImageDataUrl: async () => 'data:image/gif;base64,R0lGODlh',
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const serverReply = {
    planImage: () => ({ ok: true }),
    startImage: async (args) => { started.push(args); return { ok: true, run: { followImage: async () => ({ parts: [{ generatedImage: { id: 'made', mediaType: 'image/gif' } }] }) } }; },
    notify: () => {}
  };
  await lifecycle.run({
    targetElement: { innerHTML: '' }, userParts: [{ text: 'make the nose blue' }, { inlineData: { mimeType: 'image/png', data: 'SHEET', targetedEdit: { index: 0, count: 9, source: 'gif-1', sheet: true, speed: 2 } } }], modelInfo: { id: 'gpt-image-2.6-flare', provider: 'openai', maxImageReferences: 16 },
    conversation: { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: {}, messages: [{ role: 'model', parts: [{ generatedImage: { id: 'gif-1', mediaType: 'image/gif', storageKey: 'k' } }] }] },
    serverReply, assistantMessageId: 'message-1', sequence: 1, uiLanguage: 'en'
  });
  const sent = started.at(-1);
  assert.deepEqual(sent.gifEdit.edits, [{ index: 0, count: 9 }]);
  assert.equal(sent.gifEdit.all, true);
  assert.equal(sent.gifEdit.sheet, true);
  assert.equal(sent.gifEdit.speed, 2);
  assert.deepEqual(sent.references, ['data:image/png;base64,SHEET']);
});

test('a drawing marked in the editor goes to the text model with its code and the marked picture, one SVG', async () => {
  const requests = [];
  const code = '<svg width="1024" height="1024" viewBox="0 0 8 8"><circle r="3"/></svg>';
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => { requests.push(value); return { images: [{ b64Json: 'PHN2Zy8+', mediaType: 'image/svg+xml' }] }; },
    saveImageAsset: async () => ({ id: 'image', storageKey: 'image-key', mediaType: 'image/svg+xml', size: 5 }),
    getStoredImageDataUrl: async (descriptor) => (descriptor.id === 'drawing-1' ? `data:image/svg+xml;base64,${btoa(code)}` : ''),
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const text = { id: 'glm', provider: 'nvidia', supportedImageFormats: ['svg'], supportedImageOptions: [], maxImageCount: 10, maxImageReferences: 16 };
  const conversation = { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: { outputFormat: 'png', n: 4 }, messages: [{ role: 'model', parts: [{ generatedImage: { id: 'drawing-1', mediaType: 'image/svg+xml' } }] }] };
  await lifecycle.run({ targetElement: { innerHTML: '' }, userParts: [{ text: 'make the circle orange' }, { inlineData: { mimeType: 'image/png', data: 'QUJD', targetedEdit: { svg: 'drawing-1' } } }], modelInfo: text, conversation, svgByTextModel: true });
  const request = requests[0];
  assert.match(request.prompt, /^make the circle orange/);
  assert.ok(request.prompt.includes(code), 'the code of the drawing is in the words');
  assert.match(request.prompt, /marks drawn on it/);
  assert.deepEqual(request.inputReferences, ['data:image/png;base64,QUJD'], 'the marked picture goes along');
  assert.equal(request.config.n, 1, 'one SVG is changed, not as many as the Count says');
  assert.equal(request.config.outputFormat, 'svg');
});

test('a drawing of GPT Image 2.6 marked in the editor goes back as an SVG with its code and the marked picture (Luna writes the new one)', async () => {
  const requests = [];
  const code = '<svg width="1024" height="1024" viewBox="0 0 8 8"><circle r="3"/></svg>';
  const lifecycle = createImageGenerationResponseLifecycle({
    buildSingleModelTranslatedRequestParts: async parts => parts,
    generateImage: async value => { requests.push(value); return { images: [{ b64Json: 'PHN2Zy8+', mediaType: 'image/svg+xml' }] }; },
    saveImageAsset: async () => ({ id: 'image', storageKey: 'image-key', mediaType: 'image/svg+xml', size: 5 }),
    getStoredImageDataUrl: async (descriptor) => (descriptor.id === 'drawing-1' ? `data:image/svg+xml;base64,${btoa(code)}` : ''),
    getApiKey: () => 'key',
    getText: (_key, fallback) => fallback
  });
  const maker = { id: 'gpt-image-2.6-flare', provider: 'openai', outputModality: 'image', supportedImageFormats: ['png', 'gif', 'svg'], supportedImageOptions: [], maxImageCount: 10, maxImageReferences: 16 };
  const conversation = { imageConfig: { aspectRatio: '1:1', resolution: '1K' }, imageAdvancedConfig: { outputFormat: 'png', n: 3 }, messages: [{ role: 'model', parts: [{ generatedImage: { id: 'drawing-1', mediaType: 'image/svg+xml' } }] }] };
  await lifecycle.run({ targetElement: { innerHTML: '' }, userParts: [{ text: 'make the circle orange' }, { inlineData: { mimeType: 'image/png', data: 'QUJD', targetedEdit: { svg: 'drawing-1' } } }], modelInfo: maker, conversation });
  const request = requests[0];
  assert.equal(request.config.outputFormat, 'svg');
  assert.equal(request.config.n, 1);
  assert.equal(request.config.aspectRatio, 'auto');
  assert.ok(request.prompt.includes(code));
  assert.deepEqual(request.inputReferences, ['data:image/png;base64,QUJD']);
  assert.equal(request.provider, 'openai');
});
