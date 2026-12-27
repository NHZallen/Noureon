// A small question of the scheduled tasks to a small model of the person (what could be scheduled, what a new task is called), with their own key: the model the memory uses for such things.

import { pickCuratorModel } from '../../../data/memory-curator.js';
import { createMemoryModelRunner } from '../shell/memory-model-runner.js';

/** Resolves the words of the answer, or null (no key, no answer in time, an error). `service`: SERVICES.replyParts; `active`: the model of the open chat. */
export async function askSmallModel({ service, models, active = null, prompt, waitMs = 25_000, logger = console }) {
  const hasKey = (provider) => Boolean(service?.getApiKeyForProvider(provider));
  if (!service) return null;
  const model = pickCuratorModel({ settingsId: '', current: active && hasKey(active.provider) ? active : models.find((entry) => entry.category !== 'image_generation' && entry.outputModality !== 'image' && hasKey(entry.provider)), models, hasKey });
  if (!model) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), waitMs);
  try {
    return await createMemoryModelRunner({ streamApiCall: service.streamApiCall, models })({ modelId: model.id, prompt, signal: controller.signal });
  } catch (error) {
    logger.warn?.('A small question of the scheduled tasks was not answered.', error?.message || error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
