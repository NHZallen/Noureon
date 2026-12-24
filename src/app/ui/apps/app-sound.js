// What an app wishes for besides its picture: a tone, a word said aloud. A browser only lets a page sound after the person touched it, and a phone only from inside that touch, so
// `wake()` is called with every press on an app that may sound.

import { clamp, num } from './blocks/dom.js';

let audio = null;
let spoke = false;

const context = () => {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  audio ||= Context ? new Context() : null;
  return audio;
};

export function wake({ sound = false, speech = false } = {}) {
  try {
    if (sound && context()?.state === 'suspended') void audio.resume();
    if (speech && !spoke && globalThis.speechSynthesis) {
      spoke = true;
      speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    }
  } catch { /* this browser has no sound */ }
}

/** One tone: how high (Hz), how long and after how long (ms). */
export function playTone([hz, ms, after]) {
  try {
    const player = context();
    if (!player) return;
    if (player.state === 'suspended') void player.resume();
    const start = player.currentTime + clamp(num(after), 0, 20_000) / 1000;
    const end = start + clamp(num(ms, 200), 20, 6000) / 1000;
    const [wave, loud] = [player.createOscillator(), player.createGain()];
    wave.type = 'triangle';
    wave.frequency.value = clamp(num(hz, 440), 30, 8000);
    loud.gain.setValueAtTime(0, start);
    loud.gain.linearRampToValueAtTime(0.22, start + 0.008);
    loud.gain.exponentialRampToValueAtTime(0.0008, end);
    wave.connect(loud).connect(player.destination);
    wave.start(start);
    wave.stop(end + 0.02);
  } catch { /* this browser has no sound */ }
}

export function sayAloud([text, language]) {
  try {
    if (!globalThis.speechSynthesis) return;
    const words = new SpeechSynthesisUtterance(text);
    if (/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/.test(language)) words.lang = language;
    speechSynthesis.cancel();
    speechSynthesis.speak(words);
  } catch { /* this browser cannot speak */ }
}

/** Nothing goes on sounding when the app has gone. */
export function hush() { try { globalThis.speechSynthesis?.cancel(); } catch { /* it was silent */ } }
