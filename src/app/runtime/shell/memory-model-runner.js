/** Runs structured background-memory requests through the normal provider transport. */
import { NOURAS_REQUEST_PURPOSE } from '../nouras/nouras-policy.js';

/** The notes of a turn take a few hundred of these; the rest is for the models that cannot stop thinking. */
const genConfig = Object.freeze({ temperature: 0, topP: null, maxTokens: 4096 });

export function createMemoryModelRunner({ streamApiCall, models = [] } = {}) {
  if (typeof streamApiCall !== 'function') throw new TypeError('Memory model runner requires streamApiCall.');

  /** Quick, with the least the model can think; `think`: with the depth it takes by itself, for work nobody waits for that has to be weighed (the tidying of the notes). */
  return async function runMemoryModel({ modelId, prompt, parts = [{ text: prompt }], signal, think = false } = {}) {
    const modelInfo = models.find(model => model.id === modelId);
    if (!modelInfo || modelInfo.category === 'image_generation' || modelInfo.outputModality === 'image') {
      throw new Error(`The selected memory model (${modelId || 'unknown'}) is unavailable.`);
    }
    let fullText = '';
    await streamApiCall(parts, chunk => { fullText += chunk; }, signal, false, {
      modelInfo,
      conversation: {
        messages: [],
        astrasId: null,
        isWebSearchEnabled: false,
        genConfig
      },
      historyForApi: [],
      currentMessageForApi: { role: 'user', parts },
      genConfig,
      leastReasoning: !think,
      ignoreConversationWebSearch: true,
      skipMemoryContext: true,
      skipConversationSystemContext: true,
      requestPurpose: NOURAS_REQUEST_PURPOSE.BACKGROUND_MEMORY
    });
    if (!fullText.trim()) throw new Error(`The selected memory model (${modelInfo.name}) returned no text.`);
    return fullText;
  };
}
