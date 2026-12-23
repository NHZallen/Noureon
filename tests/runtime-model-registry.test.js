import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  CHEAP_MODEL_ID,
  COUNCIL_MAX_MODELS,
  COUNCIL_MIN_MODELS,
  MODELS,
  MODEL_CATALOG,
  TOOL_CALLING_MODEL_IDS,
  OPENROUTER_VISION_MODELS,
  createModelRegistry,
  getCanonicalModelId,
  getModelApiId,
  getModelReasoningConfig,
  getDefaultReasoningLabel,
  getReasoningEffortLabel,
  getModelTiers,
  getProviderLabel,
  isCouncilEnabled,
  isModelRetired,
  modelSupportsReasoningSelection,
  modelSupportsUploadedFile,
  modelSupportsDocumentUpload,
  modelSupportsVision,
  modelSupportsToolCalling,
  modelSupportsWebSearch,
  normalizeReasoningEffort
} from '../src/app/runtime/shell/model-registry.js';

const projectFile = (path) => new URL(`../${path}`, import.meta.url);
const readSource = (path) => readFileSync(projectFile(path), 'utf8');

test('model registry exports the canonical model inventory', () => {
  assert.ok(Array.isArray(MODELS));
  assert.ok(MODELS.length > 0);
  assert.ok(MODELS.some((model) => model.id === 'gemini-helium' && model.provider === 'gemini'));
  assert.ok(MODELS.some((model) => model.id === 'gemini-4-carbon' && model.provider === 'gemini'));
  assert.equal(MODELS.some((model) => model.id === 'gemini-3.8-flash'), false, 'Hydrogen took its place, then Helium');
  assert.equal(MODELS.some((model) => model.id === 'gemini-3.7-flash'), false);
  assert.equal(MODELS.some((model) => model.id === 'gemini-3.5-flash-lite'), false, 'Flash Lite is gone');
  assert.ok(MODELS.some((model) => model.id === 'gemini-4-neon' && model.provider === 'gemini'));
  assert.equal(MODELS.some((model) => model.id === 'gemini-4-argon' && model.provider !== 'opencode-go'), false, 'Neon took its place');
  assert.equal(MODELS.some((model) => model.provider === 'openai'), false, 'OpenAI\'s own API is gone (2026-11-23)');
  assert.ok(MODELS.some((model) => model.id === 'moonshotai/kimi-k3.1-pro' && model.provider === 'openrouter'));
  assert.equal(MODELS.some((model) => model.id === 'poolside/laguna-s-2.1:free'), false, 'OpenRouter took it down (2026-12-23)');
  assert.ok(MODELS.find((model) => model.id === 'nvidia/nemotron-3-ultra-550b-a55b:free').legacyIds.includes('poolside/laguna-s-2.1:free'), 'a chat that names it goes to a free model');
  assert.ok(MODELS.some((model) => model.id === 'anthropic/claude-opus-5.6' && model.provider === 'openrouter'));
  assert.equal(MODELS.some((model) => model.id === 'anthropic/claude-opus-4.8'), false);
  assert.ok(MODELS.some((model) => model.id === 'nvidia/nemotron-3.5-lightning:free' && model.provider === 'openrouter'));
  assert.ok(MODELS.some((model) => model.id === 'nvidia/moonshotai/kimi-k3.1-pro'
    && model.apiId === 'moonshotai/kimi-k3.1-pro'
    && model.provider === 'nvidia'));
  assert.ok(MODELS.some((model) => model.id === 'nvidia/z-ai/glm-5.3-flash'
    && model.apiId === 'z-ai/glm-5.3-flash' && model.provider === 'nvidia'));
  assert.ok(MODELS.some((model) => model.id === 'nvidia/z-ai/glm-5.3-flash'
    && model.apiId === 'z-ai/glm-5.3-flash' && model.provider === 'nvidia'));
  assert.equal(MODELS.some((model) => model.id === 'nvidia/z-ai/glm-5.3'), false, 'GLM-5.3 (the full one) was taken out on 2026-11-13');
  assert.equal(MODELS.some((model) => ['nvidia/deepseek-ai/deepseek-v4-flash-0731', 'nvidia/deepseek-ai/deepseek-v4-pro-0813', 'nvidia/z-ai/glm-5.2', 'nvidia/stepfun-ai/step-3.7-flash'].includes(model.id)), false);
  // NVIDIA ended its Kimi K3 on 2026-10-15 (410 Gone): the model is gone from the catalog.
  assert.equal(MODEL_CATALOG.some((model) => model.id === 'nvidia/moonshotai/kimi-k3'), false);
  assert.equal(MODELS.some((model) => model.id === 'nvidia/moonshotai/kimi-k2.6'), false);
  assert.ok(MODELS.some((model) => model.id === 'deepseek/deepseek-v4.1-flash-1214'
    && model.provider === 'openrouter'
    && model.outputPricePerMillion === 0.6));
  assert.equal(MODELS.some((model) => model.id === 'deepseek/deepseek-v4-flash-0731'), false);
  assert.equal(MODELS.some((model) => model.id === 'deepseek/deepseek-v4-flash-vision-exp'), false);
  assert.equal(MODELS.some((model) => model.id === 'deepseek/deepseek-v4-pro-0813'), false);
  assert.ok(MODELS.some((model) => model.id === 'qwen/qwen3.7-flash' && model.provider === 'openrouter'));
  assert.ok(MODELS.some((model) => model.id === 'qwen/qwen4-max' && model.provider === 'openrouter'));
  assert.ok(MODELS.some((model) => model.id === 'z-ai/glm-5.4' && model.provider === 'openrouter'));
  assert.ok(MODELS.some((model) => model.id === 'z-ai/glm-5.3-flash'
    && model.provider === 'openrouter'
    && model.outputPricePerMillion === 0.25));
  assert.ok(MODELS.some((model) => model.id === 'anthropic/claude-fable-5.2' && model.provider === 'openrouter'));
  assert.equal(MODELS.some((model) => model.id === 'anthropic/claude-fable-5.1'), false);
  assert.ok(MODELS.some((model) => model.id === 'google/gemini-helium' && model.provider === 'openrouter'));
  assert.ok(MODELS.some((model) => model.id === 'google/gemini-4-carbon' && model.provider === 'openrouter'));
  assert.equal(MODELS.some((model) => model.id === 'anthropic/claude-fable-5'), false);
  assert.ok(MODELS.some((model) => model.id === 'openai/gpt-6.3-astra' && model.provider === 'openrouter'));
  assert.equal(MODELS.some((model) => model.id === 'openai/gpt-5.5'), false);
  assert.ok(MODELS.some((model) => model.id === 'openai/gpt-image-2.6-flare' && model.provider === 'openrouter'));
  assert.ok(MODELS.some((model) => model.id === 'openai/gpt-image-2.6-sunburst' && model.provider === 'openrouter'));
  assert.equal(MODELS.some((model) => 'supportsImageStreaming' in model), false, 'no image model streams preview pictures');
  assert.equal(MODELS.some((model) => model.id === 'openai/gpt-image-2'), false);
  assert.equal(MODELS.some((model) => model.id === 'stealth/ox-alpha'), false);
  assert.ok(MODELS.some((model) => model.provider === 'openrouter'));
  assert.ok(MODELS.some((model) => model.id === 'x-ai/grok-4.7' && model.provider === 'openrouter'));
  assert.equal(MODELS.some((model) => model.provider === 'stepfun'), false);
  assert.ok(MODELS.some((model) => model.id === 'xiaomi/mimo-v2.6-pro' && model.provider === 'openrouter'));
  assert.ok(MODELS.some((model) => model.id === 'xiaomi/mimo-v2.6-flash' && model.provider === 'openrouter'));
  assert.ok(MODELS.some((model) => model.provider === 'nvidia'));
  assert.ok(MODELS.some((model) => model.id === CHEAP_MODEL_ID));
  assert.equal(CHEAP_MODEL_ID, 'gemini-helium');

  assert.equal(getCanonicalModelId('gemini-3.7-flash'), 'gemini-helium');
  assert.equal(getCanonicalModelId('gemini-3.8-flash'), 'gemini-helium');
  assert.equal(getCanonicalModelId('google/gemini-3.8-flash'), 'google/gemini-helium');
  assert.equal(getCanonicalModelId('anthropic/claude-fable-5.1'), 'anthropic/claude-fable-5.2');
  assert.equal(getCanonicalModelId('anthropic/claude-fable-5'), 'anthropic/claude-fable-5.2');
  assert.equal(getCanonicalModelId('openai/gpt-5.5'), 'openai/gpt-6.3-astra');
  assert.equal(getCanonicalModelId('nvidia/deepseek-ai/deepseek-v4-pro'), 'nvidia/moonshotai/kimi-k3.1-pro');
  assert.equal(getCanonicalModelId('nvidia/z-ai/glm-5.2'), 'nvidia/z-ai/glm-5.3-flash');
  assert.equal(getCanonicalModelId('nvidia/z-ai/glm-5.3'), 'nvidia/z-ai/glm-5.3-flash');
  assert.equal(getCanonicalModelId('qwen/qwen3.8-max'), 'qwen/qwen4-max');
  assert.equal(getCanonicalModelId('openai/gpt-5.6-sol'), 'openai/gpt-6.2-sol');
  assert.equal(getCanonicalModelId('openai/gpt-6-sol'), 'openai/gpt-6.2-sol', 'chats saved with GPT-6 Sol move to 6.1');
  assert.equal(getCanonicalModelId('anthropic/claude-sonnet-5'), 'anthropic/claude-sonnet-5.6', 'chats saved with Sonnet 5 move to 5.5');
  assert.equal(getCanonicalModelId('openai/gpt-5.6-luna'), 'openai/gpt-6-luna');
  assert.equal(getCanonicalModelId('openai/gpt-5.6-terra'), 'openai/gpt-6.1-terra', 'chats saved with GPT-5.6 Terra move to 6.1 Terra');
  assert.equal(getCanonicalModelId('anthropic/claude-opus-5'), 'anthropic/claude-opus-5.6');
  // NVIDIA's Kimi K3 is retired (2026-10-15), so the old Kimi K2.6 ids no longer lead anywhere in the list.
  assert.equal(getCanonicalModelId('deepseek/deepseek-v4.1-flash'), 'deepseek/deepseek-v4.1-flash-1214');
  assert.equal(getCanonicalModelId('deepseek/deepseek-v4-flash-0731'), 'deepseek/deepseek-v4.1-flash-1214');
  assert.equal(getCanonicalModelId('deepseek/deepseek-v4-flash-vision-exp'), 'deepseek/deepseek-v4.1-flash-1214');
  assert.equal(getCanonicalModelId('deepseek/deepseek-v4-pro-0813'), 'deepseek/deepseek-v4.1-flash-1214');
  assert.equal(getCanonicalModelId('openai/gpt-image-2'), 'openai/gpt-image-2.6-flare');
  // GPT Image 2.6 took the place of 2.5 (both providers): a chat or a setting that names a 2.5 model goes to the same one of 2.6.
  assert.equal(getCanonicalModelId('openai/gpt-image-2.5-flare'), 'openai/gpt-image-2.6-flare');
  assert.equal(getCanonicalModelId('openai/gpt-image-2.5-sunburst'), 'openai/gpt-image-2.6-sunburst');
  assert.equal(getCanonicalModelId('openai-api/gpt-image-2.5-flare'), 'openai/gpt-image-2.6-flare', 'OpenAI\'s own API was taken out: its picture models go to the same ones of OpenRouter');
  assert.equal(getCanonicalModelId('openai-api/gpt-image-2.5-sunburst'), 'openai/gpt-image-2.6-sunburst');
  assert.equal(getCanonicalModelId('openai-api/gpt-6-astra'), 'openai/gpt-6.3-astra');
  assert.equal(getCanonicalModelId('openai-api/gpt-6.1-sol'), 'openai/gpt-6.2-sol');
  assert.equal(getCanonicalModelId('openai-api/gpt-6-luna'), 'openai/gpt-6-luna');
  assert.equal(getCanonicalModelId('openai/gpt-6.1-sol'), 'openai/gpt-6.2-sol');
  assert.equal(getCanonicalModelId('openai/gpt-6-astra'), 'openai/gpt-6.3-astra');
  assert.equal(getCanonicalModelId('qwen/qwen3.8-max-0902'), 'qwen/qwen4-max');
  assert.equal(getCanonicalModelId('nvidia/deepseek-ai/deepseek-v4.1-flash'), 'nvidia/moonshotai/kimi-k3.1-pro', 'DeepSeek V4.1 Flash left NVIDIA: Kimi K3.1 Pro took its place');
});

test('model registry preserves provider labels and API id aliases', () => {
  const nvidiaModel = MODELS.find((model) => model.id === 'nvidia/z-ai/glm-5.3-flash');

  assert.equal(getProviderLabel('gemini'), 'Gemini');
  assert.equal(getProviderLabel('openrouter'), 'OpenRouter');
  assert.equal(getProviderLabel('nvidia'), 'NVIDIA');
  assert.equal(getProviderLabel('tavily'), 'Tavily');
  assert.equal(getModelApiId(nvidiaModel), 'z-ai/glm-5.3-flash');
});

test('model registry preserves vision and document capability behavior', () => {
  const geminiModel = MODELS.find((model) => model.id === 'gemini-helium');
  const kimiK3Model = MODELS.find((model) => model.id === 'moonshotai/kimi-k3.1-pro');
  const textOnlyModel = MODELS.find((model) => model.id === 'nvidia/nemotron-3-ultra-550b-a55b:free');
  const opus5Model = MODELS.find((model) => model.id === 'anthropic/claude-opus-5.6');
  const openRouterVisionModel = MODELS.find((model) => model.id === 'openai/gpt-6.3-astra');
  const openRouterGpt56Models = ['openai/gpt-6-luna', 'openai/gpt-6.1-terra', 'openai/gpt-6.2-sol']
    .map((id) => MODELS.find((model) => model.id === id));
  const openRouterGrokVisionModel = MODELS.find((model) => model.id === 'x-ai/grok-4.7');
  const deepseekVisionModel = MODELS.find((model) => model.id === 'deepseek/deepseek-v4.1-flash-1214');
  const glmFlashVisionModel = MODELS.find((model) => model.id === 'z-ai/glm-5.3-flash');
  const nvidiaDeepseekVisionModel = MODELS.find((model) => model.id === 'nvidia/moonshotai/kimi-k3.1-pro');
  const nvidiaFlashVisionModel = MODELS.find((model) => model.id === 'nvidia/z-ai/glm-5.3-flash');
  const nvidiaVisionModel = MODELS.find((model) => model.id === 'nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b');

  assert.equal(modelSupportsVision(geminiModel), true);
  assert.equal(modelSupportsVision(kimiK3Model), true);
  assert.equal(modelSupportsVision(textOnlyModel), false);
  assert.equal(modelSupportsVision(opus5Model), true);
  assert.equal(modelSupportsVision(openRouterVisionModel), true);
  assert.ok(openRouterGpt56Models.every(modelSupportsVision));
  assert.equal(modelSupportsVision(openRouterGrokVisionModel), true);
  assert.equal(modelSupportsVision(deepseekVisionModel), true);
  assert.equal(modelSupportsVision(glmFlashVisionModel), true);
  assert.equal(modelSupportsVision(nvidiaDeepseekVisionModel), true);
  assert.equal(modelSupportsVision(nvidiaFlashVisionModel), true);
  assert.equal(modelSupportsVision(MODELS.find((model) => model.id === 'xiaomi/mimo-v2.6-pro')), true);
  assert.equal(modelSupportsVision(MODELS.find((model) => model.id === 'xiaomi/mimo-v2.6-flash')), true);
  assert.equal(modelSupportsVision(nvidiaVisionModel), true);

  assert.equal(modelSupportsDocumentUpload(geminiModel), true);
  assert.equal(modelSupportsDocumentUpload(openRouterGrokVisionModel), true);
  assert.equal(modelSupportsDocumentUpload(deepseekVisionModel), true);
  // The probe of 2026-10-17 on the -1017 build: pictures and PDF work, a video is refused (404, no endpoint takes video input).
  assert.equal(modelSupportsUploadedFile(deepseekVisionModel, { type: 'image/png' }), true);
  assert.equal(modelSupportsUploadedFile(deepseekVisionModel, { type: 'video/mp4' }), false);
  assert.equal(modelSupportsDocumentUpload(nvidiaVisionModel), false);
});

test('model registry exposes precise reasoning depth options for supported models only', () => {
  const deepseekModel = MODELS.find((model) => model.id === 'deepseek/deepseek-v4.1-flash-1214');
  const grokModel = MODELS.find((model) => model.id === 'x-ai/grok-4.7');
  const openAiModel = MODELS.find((model) => model.id === 'openai/gpt-6.3-astra');
  const gpt56Model = MODELS.find((model) => model.id === 'openai/gpt-6-luna');
  const gpt61TerraModel = MODELS.find((model) => model.id === 'openai/gpt-6.1-terra');
  const gpt61SolModel = MODELS.find((model) => model.id === 'openai/gpt-6.2-sol');
  const sonnet55Model = MODELS.find((model) => model.id === 'anthropic/claude-sonnet-5.6');
  const imageModel = MODELS.find((model) => model.id === 'google/gemini-nano-banana-3');
  const geminiFlashModel = MODELS.find((model) => model.id === 'gemini-helium');
  const kimiK3Model = MODELS.find((model) => model.id === 'moonshotai/kimi-k3.1-pro');
  const opus5Model = MODELS.find((model) => model.id === 'anthropic/claude-opus-5.6');
  const fableModel = MODELS.find((model) => model.id === 'anthropic/claude-fable-5.2');
  const glmFlashModel = MODELS.find((model) => model.id === 'z-ai/glm-5.3-flash');
  const nvidiaDeepseekModel = MODELS.find((model) => model.id === 'nvidia/moonshotai/kimi-k3.1-pro');
  const nvidiaGlmModel = MODELS.find((model) => model.id === 'nvidia/z-ai/glm-5.3-flash');
  const nvidiaNemotronModel = MODELS.find((model) => model.id === 'nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b');

  assert.deepEqual(getModelReasoningConfig(deepseekModel)?.options, ['none', 'low', 'high', 'max']);
  assert.equal(normalizeReasoningEffort(deepseekModel, 'max'), 'max');
  assert.equal(getReasoningEffortLabel('xhigh', 'zh-TW'), '超高');

  assert.deepEqual(getModelReasoningConfig(grokModel)?.options, ['low', 'medium', 'high', 'xhigh']);
  assert.equal(normalizeReasoningEffort(grokModel, 'max'), 'high');

  assert.deepEqual(getModelReasoningConfig(openAiModel)?.options, ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(normalizeReasoningEffort(openAiModel, 'none'), 'medium');
  assert.deepEqual(getModelReasoningConfig(gpt56Model)?.options, ['none', 'low', 'medium', 'high', 'xhigh', 'max']);
  // GPT-6.1 Sol has no "none" and defaults to medium; Sonnet 5.5 keeps the five Claude levels.
  assert.deepEqual(getModelReasoningConfig(gpt61SolModel)?.options, ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(normalizeReasoningEffort(gpt61SolModel, 'none'), 'medium', 'a chat saved with GPT-6 Sol at "none" falls back');
  assert.deepEqual(getModelReasoningConfig(gpt61TerraModel)?.options, ['low', 'medium', 'high', 'xhigh', 'max'], 'GPT-6.1 Terra cannot turn its thinking off');
  assert.equal(normalizeReasoningEffort(gpt61TerraModel, 'none'), 'medium', 'a chat saved with GPT-5.6 Terra at "none" falls back');
  assert.equal(gpt61TerraModel.responsesApiForTools, undefined, 'it takes tools through the usual API (the probe of 2026-10-27)');
  assert.deepEqual(getModelReasoningConfig(sonnet55Model)?.options, ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(normalizeReasoningEffort(sonnet55Model, 'max'), 'max');
  assert.equal(gpt61SolModel.responsesApiForTools, true, 'GPT-6.1 Sol takes tools through the Responses API');
  assert.equal(MODELS.filter((model) => model.responsesApiForTools).length, 1, 'and no other model is sent there');
  assert.equal(getModelReasoningConfig(sonnet55Model)?.defaultEffort, 'high', 'Sonnet 5.5 starts at high, as Anthropic\'s API does');
  const haiku55Model = MODELS.find((model) => model.id === 'anthropic/claude-haiku-5.5');
  assert.deepEqual(getModelReasoningConfig(haiku55Model)?.options, ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(getModelReasoningConfig(haiku55Model)?.defaultEffort, 'medium', 'Haiku 5.5 starts at medium, as Anthropic\'s API does');
  assert.equal(getCanonicalModelId('anthropic/claude-haiku-4.5'), 'anthropic/claude-haiku-5.5', 'chats saved with Haiku 4.5 move to 5.5');
  assert.equal(MODELS.some((model) => model.id === 'anthropic/claude-haiku-4.5'), false);
  assert.equal(modelSupportsVision(haiku55Model), true, 'Haiku 5.5 takes images');
  assert.ok(TOOL_CALLING_MODEL_IDS.includes('anthropic/claude-haiku-5.5'));
  assert.equal(normalizeReasoningEffort(gpt56Model, 'max'), 'max');
  assert.equal(getReasoningEffortLabel('none', 'zh-TW'), '快速模式');

  assert.deepEqual(getModelReasoningConfig(imageModel)?.options, ['minimal', 'high']);
  assert.deepEqual(getModelReasoningConfig(geminiFlashModel)?.options, ['minimal', 'low', 'medium', 'high', 'xhigh']);
  assert.deepEqual(getModelReasoningConfig(kimiK3Model)?.options, ['none', 'low', 'medium', 'high', 'xhigh', 'max']);
  assert.deepEqual(getModelReasoningConfig(opus5Model)?.options, ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(getModelReasoningConfig(opus5Model)?.defaultEffort, 'medium');
  assert.deepEqual(getModelReasoningConfig(fableModel)?.options, ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(getModelReasoningConfig(fableModel)?.defaultEffort, 'high');
  assert.deepEqual(getModelReasoningConfig(glmFlashModel)?.options, ['low', 'high', 'max']);
  assert.equal(getModelReasoningConfig(glmFlashModel)?.defaultEffort, 'max');
  assert.deepEqual(getModelReasoningConfig(nvidiaDeepseekModel)?.options, ['none', 'low', 'medium', 'high'], 'the probe of 2026-11-23: none, low, medium and high are taken');
  assert.equal(getModelReasoningConfig(nvidiaDeepseekModel)?.providerParameter, 'nvidiaReasoningEffort');
  assert.deepEqual(getModelReasoningConfig(nvidiaGlmModel)?.options, ['low', 'high', 'max']);
  assert.equal(getModelReasoningConfig(nvidiaGlmModel)?.defaultEffort, 'max');
  assert.deepEqual(getModelReasoningConfig(MODELS.find((model) => model.id === 'qwen/qwen4-max'))?.options, ['none', 'low', 'medium', 'xhigh']);
  assert.deepEqual(getModelReasoningConfig(MODELS.find((model) => model.id === 'xiaomi/mimo-v2.6-pro'))?.options, ['none', 'high']);
  assert.deepEqual(getModelReasoningConfig(nvidiaNemotronModel)?.options, ['none', 'low', 'medium', 'high']);
  assert.equal(getModelReasoningConfig(nvidiaNemotronModel)?.defaultEffort, 'medium');
  assert.equal(getReasoningEffortLabel('minimal', 'zh-TW'), '極低');
});

test('reasoning labels support Russian and Spanish', () => {
  assert.equal(getReasoningEffortLabel('high', 'ru'), 'Высокий');
  assert.equal(getReasoningEffortLabel('high', 'es'), 'Alto');
  assert.equal(getDefaultReasoningLabel('ru'), 'По умолчанию');
  assert.equal(getDefaultReasoningLabel('es'), 'Predeterminado');
});

test('model registry lists the Nemotron 3.5 Super VL and NVIDIA Step 5 Preview models with pictures and videos', () => {
  const find = (id) => MODELS.find((model) => model.id === id);
  const viaOpenRouter = find('nvidia/nemotron-3.5-super-vl:free');
  assert.ok(viaOpenRouter);
  assert.equal(viaOpenRouter.provider, 'openrouter');
  assert.equal(modelSupportsVision(viaOpenRouter), true);
  assert.equal(modelSupportsUploadedFile(viaOpenRouter, { type: 'video/mp4' }), true);
  assert.equal(modelSupportsToolCalling(viaOpenRouter), true);
  assert.deepEqual(getModelTiers(viaOpenRouter), ['free']);
  for (const [id, apiId] of [['nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b', 'nvidia/nemotron-3.5-super-vl-120b-a12b'], ['nvidia/stepfun-ai/step-5-preview', 'stepfun-ai/step-5-preview']]) {
    const model = find(id);
    assert.ok(model, id);
    assert.equal(model.provider, 'nvidia');
    assert.equal(model.apiId, apiId);
    assert.deepEqual(getModelTiers(model), ['free']);
    assert.equal(modelSupportsVision(model), true, `${id} sees pictures`);
    assert.equal(modelSupportsToolCalling(model), true, `${id} calls tools`);
    assert.equal(modelSupportsUploadedFile(model, { type: 'image/png' }), true);
    assert.equal(modelSupportsUploadedFile(model, { type: 'video/mp4' }), id !== 'nvidia/stepfun-ai/step-5-preview', `${id}: only Step 5 Preview refuses a video`);
  }
  // Mistral Large 4 on NVIDIA was taken out on 2026-12-22 (the owner).
  assert.equal(find('nvidia/mistralai/mistral-large-4-1t-a52b'), undefined);
  // The probe of 2026-10-16 on the other NVIDIA models: tools work on three, a video is refused (400) by DeepSeek V4.1 Flash and GLM-5.3 Flash, GLM-5.3 sees no pictures.
  for (const id of ['nvidia/moonshotai/kimi-k3.1-pro', 'nvidia/z-ai/glm-5.3-flash']) assert.equal(modelSupportsToolCalling(find(id)), true, `${id} calls tools`);
  for (const id of ['nvidia/moonshotai/kimi-k3.1-pro', 'nvidia/z-ai/glm-5.3-flash']) assert.equal(modelSupportsUploadedFile(find(id), { type: 'image/png' }), true);
  assert.equal(modelSupportsUploadedFile(find('nvidia/z-ai/glm-5.3-flash'), { type: 'video/mp4' }), false, 'GLM-5.3 Flash refuses a video');
  assert.equal(modelSupportsUploadedFile(find('nvidia/moonshotai/kimi-k3.1-pro'), { type: 'video/mp4' }), false, 'Kimi K3.1 Pro at NVIDIA refuses a video (400, the probe of 2026-11-23)');
  for (const id of ['openai/gpt-6.2-sol', 'openai/gpt-6.3-astra']) assert.equal(modelSupportsUploadedFile(find(id), { type: 'video/mp4' }), false, `${id}: no endpoint takes a video (404, the probe of 2026-11-23)`);
  assert.deepEqual(getModelReasoningConfig(find('nvidia/stepfun-ai/step-5-preview')).options, ['low', 'medium', 'high'], 'Step 5 Preview cannot be turned off');
  assert.deepEqual(getModelReasoningConfig(find('nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b')).options, ['none', 'low', 'medium', 'high'], 'Nemotron has a fast mode');
  assert.equal(getModelReasoningConfig(find('nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b')).providerParameter, 'nvidiaReasoningEffort');
  assert.deepEqual(getModelReasoningConfig(viaOpenRouter).options, ['none', 'low', 'medium', 'high']);
  assert.equal(getModelReasoningConfig(viaOpenRouter).providerParameter, 'openrouterReasoningEffort');
});

test('model registry leaves excluded models on default reasoning', () => {
  const excludedIds = [
    'black-forest-labs/flux-3-image',
    'black-forest-labs/flux-3-image-klein',
    'krea/k3-edit',
    'minimax/minimax-m3',
    'nvidia/nemotron-3.5-lightning:free',
    'qwen/qwen3.7-flash',
    'qwen/qwen3.7-plus',
    'openai/gpt-image-2.6-flare',
    'openai/gpt-image-2.6-sunburst'
  ];

  for (const id of excludedIds) {
    const model = MODELS.find((candidate) => candidate.id === id);
    assert.equal(modelSupportsReasoningSelection(model), false, `${id} should not be selectable`);
    assert.equal(getModelReasoningConfig(model), null, `${id} should use the provider default`);
  }
});

test('model registry keeps council and translator helpers live-config backed', () => {
  const state = {
    config: {
      modelSettings: [
        { id: 'openai/gpt-6.3-astra', hidden: false, order: 2 },
        { id: 'gemini-helium', hidden: false, order: 1 },
        { id: 'deepseek/deepseek-v4.1-flash-1214', hidden: true, order: 0 }
      ],
      councilTranslatorModelId: 'openai/gpt-6.3-astra',
      singleDocumentTranslatorModelId: 'gemini-4-neon'
    }
  };
  const registry = createModelRegistry({
    getConfig: () => state.config,
    normalizeConversationModel: (conversation) => MODELS.find((model) => model.id === conversation.model)
  });

  assert.equal(COUNCIL_MIN_MODELS, 2);
  assert.equal(COUNCIL_MAX_MODELS, 5);
  assert.deepEqual(registry.getVisibleCouncilModels().map((model) => model.id), [
    'gemini-helium',
    'openai/gpt-6.3-astra'
  ]);
  assert.equal(registry.getCouncilTranslatorModel()?.id, 'openai/gpt-6.3-astra');
  assert.equal(registry.getSingleDocumentTranslatorModel()?.id, 'gemini-4-neon');

  state.config.councilTranslatorModelId = 'missing-model';
  assert.equal(registry.getCouncilTranslatorModel()?.id, 'gemini-helium');
});

test('model registry import is inert and independent from retired runtime fragments', () => {
  const source = readSource('src/app/runtime/shell/model-registry.js');

  assert.doesNotMatch(source, /virtual:legacy-app-runtime|legacy-runtime\/fragments/);
  assert.doesNotMatch(source, /runtime-entry|legacy-app\.js|document\.querySelector|indexedDB|localStorage|sessionStorage/);
});

test('a model leaves the list on its retirement date by itself', () => {
  // A model that was taken down (Space Bunny Alpha, 5 October 2026) is removed from the list for good; this is how the next one is handled.
  const model = { id: 'a-model-that-retires', retirementDate: '2026-10-05' };
  assert.equal(isModelRetired(model, new Date('2026-10-04T23:59:59')), false, 'still there the day before');
  assert.equal(isModelRetired(model, new Date('2026-10-05T00:00:00')), true, 'gone on the day');
  assert.equal(isModelRetired(model, new Date('2027-01-01T00:00:00')), true);
  assert.equal(isModelRetired({ id: 'no-date' }, new Date('2099-01-01')), false, 'no date: stays');
  assert.equal(isModelRetired({ id: 'bad', retirementDate: 'soon' }, new Date('2099-01-01')), false, 'not a date: stays');
  assert.deepEqual(MODELS.filter((entry) => isModelRetired(entry)), [], 'nothing retired is offered');
  assert.equal(MODELS.length + MODEL_CATALOG.filter((entry) => isModelRetired(entry)).length, MODEL_CATALOG.length);
});

test('a temporary chat has no council, whatever its saved settings say', () => {
  assert.equal(isCouncilEnabled({ council: { enabled: true } }), true);
  assert.equal(isCouncilEnabled({ council: { enabled: true }, retentionMode: 'ephemeral' }), false);
  assert.equal(isCouncilEnabled({ council: { enabled: true }, retentionMode: 'persistent' }), true);
  assert.equal(isCouncilEnabled(null), false);
});

test('the Gemini models are also on OpenRouter, with the settings of their native twins; StepFun Step 5 sees pictures, calls tools and cannot stop thinking', () => {
  const twins = [['gemini-helium', 'google/gemini-helium'], ['gemini-4-carbon', 'google/gemini-4-carbon'], ['gemini-4-neon', 'google/gemini-4-neon']];
  for (const [nativeId, openRouterId] of twins) {
    const native = MODELS.find((model) => model.id === nativeId);
    const viaOpenRouter = MODELS.find((model) => model.id === openRouterId);
    assert.ok(native && viaOpenRouter, openRouterId);
    assert.equal(viaOpenRouter.provider, 'openrouter');
    assert.equal(viaOpenRouter.name, native.name, 'the same name: the row says where it comes from');
    assert.equal(viaOpenRouter.descriptionKey, native.descriptionKey, 'the same price line');
    assert.equal(viaOpenRouter.releasedAt, native.releasedAt);
    assert.equal(viaOpenRouter.outputPricePerMillion, native.outputPricePerMillion);
    assert.equal(modelSupportsVision(viaOpenRouter), true);
    assert.equal(modelSupportsDocumentUpload(viaOpenRouter), true);
    assert.equal(modelSupportsToolCalling(viaOpenRouter), true);
    assert.equal(modelSupportsWebSearch(viaOpenRouter), true);
    assert.deepEqual(getModelReasoningConfig(viaOpenRouter).options, getModelReasoningConfig(native).options, 'the same thinking levels');
    assert.equal(getModelReasoningConfig(viaOpenRouter).defaultEffort, getModelReasoningConfig(native).defaultEffort);
    assert.equal(getModelReasoningConfig(viaOpenRouter).providerParameter, 'openrouterReasoningEffort');
  }
  const step = MODELS.find((model) => model.id === 'stepfun/step-5');
  assert.ok(step);
  assert.equal(step.provider, 'openrouter');
  assert.equal(modelSupportsVision(step), true);
  assert.equal(modelSupportsToolCalling(step), true);
  assert.equal(modelSupportsWebSearch(step), true);
  assert.equal(step.outputPricePerMillion, 2.7);
  assert.equal(step.releasedAt, 20261201, 'released on 1 December 2026');
  const config = getModelReasoningConfig(step);
  assert.deepEqual(config.options, ['low', 'medium', 'high', 'xhigh', 'max'], 'it cannot be turned off');
  assert.equal(config.providerParameter, 'openrouterReasoningEffort');
  assert.equal(config.options.includes('none'), false);
  assert.equal(config.defaultEffort, 'medium');
});


test('MiniMax M3.1 Flash (paid now, OpenRouter) is in the list with what the probe of 2026-10-20 found: pictures and video, tools, a PDF, and a thinking that cannot be turned off', async () => {
  const { MODELS, modelSupportsVision, modelSupportsToolCalling, modelSupportsUploadedFile, getModelTiers, getModelReasoningConfig, normalizeReasoningEffort } = await import('../src/app/runtime/shell/model-registry.js');
  const model = MODELS.find((entry) => entry.id === 'minimax/minimax-m3.1-flash');
  assert.ok(model);
  assert.deepEqual([model.provider, model.category, getModelTiers(model)], ['openrouter', 'general', ['paid']]);
  // The free version left OpenRouter's list: a conversation that names it goes to this one.
  assert.equal(MODELS.some((entry) => entry.id === 'minimax/minimax-m3.1-flash:free'), false);
  assert.equal((await import('../src/app/runtime/shell/model-registry.js')).getCanonicalModelId('minimax/minimax-m3.1-flash:free'), 'minimax/minimax-m3.1-flash');
  assert.ok(modelSupportsVision(model) && modelSupportsToolCalling(model));
  for (const mimeType of ['image/png', 'video/mp4', 'application/pdf']) assert.equal(modelSupportsUploadedFile(model, { mimeType }), true, mimeType);
  const reasoning = getModelReasoningConfig(model);
  assert.deepEqual([reasoning.options, reasoning.defaultEffort], [['low', 'medium', 'high', 'xhigh', 'max'], 'medium']);
  assert.equal(reasoning.options.includes('none'), false, 'OpenRouter refuses none: the reasoning is mandatory');
  assert.equal(normalizeReasoningEffort(model, 'none'), 'medium');
});

test('Kimi K3.1 Pro (OpenRouter) is in the list with what the probe of 2026-10-24 found: pictures, video and a PDF, tools, $2 and $10 per million, and a thinking that none turns off', async () => {
  const { MODELS, modelSupportsVision, modelSupportsToolCalling, modelSupportsUploadedFile, getModelTiers, getModelReasoningConfig } = await import('../src/app/runtime/shell/model-registry.js');
  const model = MODELS.find((entry) => entry.id === 'moonshotai/kimi-k3.1-pro');
  assert.ok(model);
  assert.deepEqual([model.provider, model.name, getModelTiers(model)], ['openrouter', 'Kimi K3.1 Pro', ['paid']]);
  assert.ok(modelSupportsVision(model) && modelSupportsToolCalling(model));
  for (const mimeType of ['image/png', 'video/mp4', 'application/pdf']) assert.equal(modelSupportsUploadedFile(model, { mimeType }), true, mimeType);
  const reasoning = getModelReasoningConfig(model);
  assert.deepEqual([reasoning.options, reasoning.defaultEffort], [['none', 'low', 'medium', 'high', 'xhigh', 'max'], 'high']);
  // Kimi K3 and the free Nemotron 3 Super (its function at the provider is gone) left the list; a chat that names them goes to the model that replaces them.
  const { getCanonicalModelId } = await import('../src/app/runtime/shell/model-registry.js');
  assert.equal(MODELS.some((entry) => entry.id === 'moonshotai/kimi-k3'), false);
  assert.equal(MODELS.some((entry) => entry.id === 'nvidia/nemotron-3-super-120b-a12b:free'), false);
  assert.equal(getCanonicalModelId('moonshotai/kimi-k3'), 'moonshotai/kimi-k3.1-pro');
  assert.equal(getCanonicalModelId('nvidia/nemotron-3-super-120b-a12b:free'), 'nvidia/nemotron-3.5-super-vl:free');
});

test('Crouton Alpha, the anonymous test model of OpenRouter, was taken out on 2026-12-22 (the owner): in no list, and the vendor count does not change', async () => {
  assert.equal(MODELS.some((entry) => entry.id === 'stealth/crouton-alpha'), false);
  assert.equal(TOOL_CALLING_MODEL_IDS.includes('stealth/crouton-alpha'), false);
  assert.equal(OPENROUTER_VISION_MODELS.includes('stealth/crouton-alpha'), false);
  const { computeAppCounts } = await import('../scripts/app-counts.mjs');
  const counts = await computeAppCounts();
  const { HOME_FACTS } = await import('../src/data/home-texts.js');
  assert.equal(counts.vendors, HOME_FACTS.vendors);
});

test('no Claude through OpenRouter is sent a video (the list of OpenRouter gives none of them a video input); pictures still go', () => {
  const claude = MODELS.filter((model) => model.provider === 'openrouter' && model.id.startsWith('anthropic/'));
  assert.equal(claude.length, 4);
  for (const model of claude) {
    assert.equal(modelSupportsUploadedFile(model, { type: 'video/mp4' }), false, model.id);
    assert.equal(modelSupportsUploadedFile(model, { type: 'image/png' }), true, model.id);
  }
});

test('the models replaced on 2026-12-22: a choice or a chat that names an old one goes to the new one', () => {
  const moved = {
    'gemini-4-hydrogen': 'gemini-helium', 'google/gemini-4-hydrogen': 'google/gemini-helium', 'google/gemini-nano-banana-2.1': 'google/gemini-nano-banana-3',
    'anthropic/claude-opus-5.5': 'anthropic/claude-opus-5.6', 'anthropic/claude-sonnet-5.5': 'anthropic/claude-sonnet-5.6', 'openai/gpt-6.2-astra': 'openai/gpt-6.3-astra',
    'z-ai/glm-5.3': 'z-ai/glm-5.4', 'minimax/minimax-m3': 'minimax/minimax-m4', 'deepseek/deepseek-v4.1-flash-1017': 'deepseek/deepseek-v4.1-flash-1214',
    'x-ai/grok-4.6': 'x-ai/grok-4.7', 'stepfun/step-5-preview': 'stepfun/step-5', 'black-forest-labs/flux-3-image': 'black-forest-labs/flux-3-1-image'
  };
  for (const [old, now] of Object.entries(moved)) {
    assert.equal(MODELS.some((entry) => entry.id === old), false, old);
    assert.equal(getCanonicalModelId(old), now, old);
    assert.ok(MODELS.some((entry) => entry.id === now), now);
  }
});
