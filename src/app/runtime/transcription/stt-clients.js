// Speech to text for the recordings and the videos a person attaches (docs/superpowers/specs/2026-11-02-chat-video-audio-design.md, §3): a short piece of sound (16 kHz mono WAV, a minute) goes
// to the speech model of a provider with the person's own key, and the words come back. Three ways, all with the same shape `transcribe({ mimeType, data (Uint8Array) }, { signal, language }) -> text`:
// OpenRouter (Whisper large v3 by default), Gemini (its transcription model, or a general model asked with a sentence), and Whisper run in this browser (nothing leaves the device). Page only: the fetch and the
// pipeline of the browser are given from outside, so the tests need neither.

import { GEMINI_STT_MODELS } from '../../../data/speech-settings.js';

export const STT_PROVIDERS = Object.freeze({
  openrouter: Object.freeze({ model: 'openai/whisper-large-v3', keyProvider: 'openrouter', label: 'OpenRouter' }),
  gemini: Object.freeze({ model: GEMINI_STT_MODELS[0], keyProvider: 'gemini', label: 'Gemini' }),
  browser: Object.freeze({ model: 'onnx-community/whisper-base', keyProvider: '', label: 'Whisper' })
});

/** The order a provider is picked in when the person did not choose: the ones with a key first, the browser last (it needs no key). */
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
const RETRY_WAITS_MS = Object.freeze([1500, 4000]);

export const STT_ORDER = Object.freeze(['openrouter', 'gemini', 'browser']);

/** The provider to use: the one the person chose when it can be used (it has a key, or it is the browser), else the first of STT_ORDER that can; '' when none. */
export function pickSttProvider({ chosen = '', hasKey = () => false, browserCan = true } = {}) {
  const usable = (name) => STT_PROVIDERS[name] && (name === 'browser' ? browserCan : hasKey(STT_PROVIDERS[name].keyProvider));
  if (usable(chosen)) return chosen;
  return STT_ORDER.find(usable) || '';
}

const toBase64 = (bytes) => {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
};
const clean = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

async function failure(response, label) {
  let detail = '';
  try { detail = String((await response.text()) || '').replace(/\s+/g, ' ').slice(0, 160); } catch { /* The status is enough. */ }
  const error = new Error(`${label} transcription failed (${response?.status || 'unknown'})${detail ? `: ${detail}` : ''}`);
  error.status = response?.status || 0;
  return error;
}

// The language hint of Gemini's transcription model. Chinese is left to it: it offers one code for Mandarin, with simplified characters, and finds Cantonese by itself only without one.
const GEMINI_CODES = Object.freeze({ en: 'en-US', ja: 'ja-JP', ko: 'ko-KR', fr: 'fr-FR', ru: 'ru-RU', es: 'es-US', de: 'de-DE' });

const formatOf = (mimeType) => (/wav/i.test(mimeType) ? 'wav' : /mpeg|mp3/i.test(mimeType) ? 'mp3' : /flac/i.test(mimeType) ? 'flac' : /ogg/i.test(mimeType) ? 'ogg' : 'wav');

/**
 * `provider`: 'openrouter' | 'gemini' | 'browser'. `getApiKey()` gives the key of the provider (not for the browser). `model` replaces the default. For the browser, `runWhisper({ mimeType, data }, { signal })`
 * resolves the text (whisper-browser.js). Throws when there is no key or the provider refuses (the error has `status`).
 */
export function createTranscriber({ provider, getApiKey = () => '', model = '', fetchImpl = (...args) => globalThis.fetch(...args), runWhisper = null, sleep = (ms, signal) => new Promise((resolve) => { const timer = setTimeout(resolve, ms); signal?.addEventListener?.('abort', () => { clearTimeout(timer); resolve(); }, { once: true }); }) }) {
  const spec = STT_PROVIDERS[provider];
  if (!spec) throw new Error(`There is no speech to text provider "${provider}".`);
  const key = () => {
    const value = String(getApiKey() || '').trim();
    if (!value) throw new Error(`A ${spec.label} key is needed for speech to text.`);
    return value;
  };
  const used = model || spec.model;
  // OpenRouter's route is JSON with the sound in `input_audio`; a route that wants the form of OpenAI's (a file in multipart) is tried after a refusal, and the way that worked is kept.
  let openRouterForm = false;

  async function openRouter({ mimeType, data }, { signal, language }) {
    const headers = { Authorization: `Bearer ${key()}` };
    const url = 'https://openrouter.ai/api/v1/audio/transcriptions';
    const asJson = () => fetchImpl(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: used, input_audio: { data: toBase64(data), format: formatOf(mimeType) }, ...(language ? { language } : {}) }), signal });
    const asForm = () => {
      const form = new FormData();
      form.append('model', used);
      form.append('file', new Blob([data], { type: mimeType }), `audio.${formatOf(mimeType)}`);
      if (language) form.append('language', language);
      return fetchImpl(url, { method: 'POST', headers, body: form, signal });
    };
    let response = await (openRouterForm ? asForm() : asJson());
    if (!response?.ok && [400, 415, 422].includes(response?.status)) {
      const other = await (openRouterForm ? asJson() : asForm());
      if (other?.ok) { openRouterForm = !openRouterForm; response = other; }
    }
    if (!response?.ok) throw await failure(response, 'OpenRouter');
    return clean((await response.json())?.text);
  }

  // The model made for transcription is asked through the Interactions API. `store: false`: by default Google keeps each such request for days.
  // (The `Api-Revision` header of Google's examples is not sent: a browser is refused before the request.)
  async function geminiTranscribe({ mimeType, data }, { signal, language }) {
    const code = GEMINI_CODES[language];
    const response = await fetchImpl('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key() },
      body: JSON.stringify({ model: used, input: [{ type: 'audio', data: toBase64(data), mime_type: mimeType }], store: false, ...(code ? { generation_config: { transcription_config: { language_codes: [code] } } } : {}) }),
      signal
    });
    if (!response?.ok) throw await failure(response, 'Gemini');
    const body = await response.json();
    if (body?.status === 'failed') throw new Error('Gemini transcription failed.');
    const content = Array.isArray(body?.steps) ? body.steps.filter((step) => step?.type === 'model_output').flatMap((step) => step.content || []) : body?.outputs;
    // (A finished answer with nothing in it is a piece with no speech; any other shape is an error, not silence.)
    if (!Array.isArray(content) && body?.status !== 'completed') throw new Error('Gemini answered in a form that is not known.');
    return clean((content || []).map((part) => part?.text || '').join(' '));
  }

  async function gemini({ mimeType, data }, { signal }) {
    const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${used}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key() },
      body: JSON.stringify({ contents: [{ parts: [{ text: 'Transcribe the speech in this audio word for word, in the language spoken. Give only the words, with no comment. If there is no speech, give nothing.' }, { inline_data: { mime_type: mimeType, data: toBase64(data) } }] }], generationConfig: { thinkingConfig: { thinkingLevel: 'low' } } }),
      signal
    });
    if (!response?.ok) throw await failure(response, 'Gemini');
    const parts = (await response.json())?.candidates?.[0]?.content?.parts;
    return clean((Array.isArray(parts) ? parts : []).map((part) => part?.text || '').join(' '));
  }

  const once = async (audio, { signal, language }) => {
    if (provider === 'openrouter') return openRouter(audio, { signal, language });
    if (provider === 'gemini') return used.includes('transcribe') ? geminiTranscribe(audio, { signal, language }) : gemini(audio, { signal });
    if (typeof runWhisper !== 'function') throw new Error('Whisper in this browser is not available.');
    return clean(await runWhisper(audio, { signal, language }));
  };

  return {
    provider,
    model: used,
    // A provider that is busy (429, or a 5xx; OpenRouter says "could not verify available credits in time, retry shortly") is asked again after a short wait, twice at most; any other refusal ends it.
    async transcribe(audio, { signal, language = '' } = {}) {
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await once(audio, { signal, language });
        } catch (error) {
          if (!RETRY_STATUSES.has(error?.status) || attempt >= RETRY_WAITS_MS.length || signal?.aborted) throw error;
          await sleep(RETRY_WAITS_MS[attempt], signal);
        }
      }
    }
  };
}
