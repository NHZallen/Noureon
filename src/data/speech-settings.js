// Speech to text as the settings keep it (`speechToText` of the config, in the Models settings; docs/superpowers/specs/2026-11-02-chat-video-audio-design.md, §3): whether it is on (and when the person
// agreed), the way it is done ('openrouter', 'gemini' or 'browser': Whisper, run in this browser and, for a reply the server makes, on the server), the model of Gemini or size of Whisper and the language spoken. Pure: no window.

import { DEFAULT_WHISPER_SIZE, SPEECH_LANGUAGES, WHISPER_SIZES } from '../app/runtime/transcription/whisper-audio.js';

export const SPEECH_PROVIDERS = Object.freeze(['openrouter', 'gemini', 'browser']);
/** The Gemini models that can write speech down; the first is the one used when none was chosen. */
export const GEMINI_STT_MODELS = Object.freeze(['gemini-transcribe-1', 'gemini-helium']);

/** The settings as they are used, from whatever was saved: on only with the time of the agreement. */
export function normalizeSpeech(value) {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const consentAt = typeof raw.consentAt === 'string' && !Number.isNaN(Date.parse(raw.consentAt)) ? raw.consentAt : null;
  return {
    enabled: raw.enabled === true && Boolean(consentAt),
    consentAt,
    provider: SPEECH_PROVIDERS.includes(raw.provider) ? raw.provider : '',
    geminiModel: GEMINI_STT_MODELS.includes(raw.geminiModel) ? raw.geminiModel : GEMINI_STT_MODELS[0],
    whisperSize: WHISPER_SIZES.includes(raw.whisperSize) ? raw.whisperSize : DEFAULT_WHISPER_SIZE,
    // The language spoken in the recordings; '' follows the language of the screen (and lets the providers' own Whisper find it).
    language: SPEECH_LANGUAGES.includes(raw.language) ? raw.language : '',
    // Voice input of the message box: when the person agreed to it, and the way that was named then (another company is asked about again).
    dictationAt: typeof raw.dictationAt === 'string' && !Number.isNaN(Date.parse(raw.dictationAt)) ? raw.dictationAt : null,
    dictationProvider: SPEECH_PROVIDERS.includes(raw.dictationProvider) ? raw.dictationProvider : ''
  };
}
