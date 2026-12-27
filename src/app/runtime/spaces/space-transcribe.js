// Speech of a space turned into words (space.transcribe, docs/superpowers/specs/2026-12-27-spaces-design.md, §4): with the way the person chose for speech to text (a provider with their key, or Whisper in this
// browser), as the voice input of the message box does it. The first time the person is asked, with the words of the voice input: where the sound goes is theirs to say.

import { i18n } from '../../../data/i18n/index.js';
import { getPageTranscription } from '../memory-store/memory-ref.js';
import { inTaiwanCharacters, wordsOfSamples } from '../../ui/voice/voice-text.js';
import { VOICE_RATE, hasSound } from '../../ui/voice/voice-audio.js';

const MOST_BYTES = 100 * 1024 * 1024;
let asking = null;

/** The sound of a file (what MediaRecorder gave, a WAV, an MP3 …) as 16 kHz samples of one channel. */
async function samplesOf(window, bytes) {
  const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const sound = await new Context(1, 1, VOICE_RATE).decodeAudioData(bytes);
  const out = new Int16Array(sound.length);
  const channels = Array.from({ length: sound.numberOfChannels }, (_, index) => sound.getChannelData(index));
  for (let at = 0; at < out.length; at += 1) out[at] = Math.max(-1, Math.min(1, channels.reduce((sum, channel) => sum + channel[at], 0) / channels.length)) * 32767;
  return out;
}

/**
 * `ask({ title, body, yes, no })` asks the person; `bytes`: an ArrayBuffer; `wanted`: the language of the speech, '' for the one of the settings. Resolves the words ('' when nothing was said); an Error tells the space.
 */
export async function transcribeForSpace({ window, language, bytes, wanted = '', ask, words = (key, values = {}) => Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), String(i18n[language]?.[key] ?? '')), transcription = getPageTranscription() }) {
  if (!(bytes instanceof ArrayBuffer) || !bytes.byteLength || bytes.byteLength > MOST_BYTES) throw new Error('There is no sound in it.');
  const way = transcription?.dictation?.();
  if (!way) throw new Error('No speech to text is set up.');
  if (!transcription.dictationAgreed()) {
    asking ||= ask({ title: words('voiceConsentTitle'), body: words(way.provider === 'browser' ? 'voiceConsentBrowser' : 'voiceConsentApi', { provider: way.label, model: way.model }) }).finally(() => { asking = null; });
    if (!await asking) throw new Error('The user does not want speech turned into text.');
    await transcription.agreeDictation();
  }
  try {
    const samples = await samplesOf(window, bytes).catch(() => { throw new Error('This sound cannot be read.'); });
    if (!hasSound(samples)) return '';
    const heard = await wordsOfSamples({ samples, transcriber: way.transcriber, language: String(wanted || '').split('-')[0] || way.language });
    return heard.text && language === 'zh-TW' ? await inTaiwanCharacters(heard.text) : heard.text;
  } finally { way.done(); }
}
