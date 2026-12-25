// The microphone of a dictation: the sound as it comes (an AudioWorklet, public/voice-capture-worklet.js), how loud it is for the waveform, and the whole recording taken down
// to 16 kHz when it is stopped. Page only.

import { createDownsampler, joinSamples, levelOf } from './voice-audio.js';

export const WORKLET_URL = '/voice-capture-worklet.js';

/** Whether this browser can record. */
export const canRecord = (window) => Boolean(window?.navigator?.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext) && window.AudioWorkletNode);

/** The audio context of a recording. Made at once in the press of the button: a phone lets sound run only from a press. */
export function createContext(window) {
  const Context = window.AudioContext || window.webkitAudioContext;
  const context = new Context();
  context.resume?.()?.catch?.(() => {});
  return context;
}

/**
 * Starts recording with `context`. `onLevel(0..1)` is told as the sound comes, `onEnded()` when the phone takes the microphone away. Resolves { stop() -> Int16Array (16 kHz), cancel() };
 * the microphone and the context are let go by either. Throws as getUserMedia does (NotAllowedError when the person refused).
 */
export async function startCapture({ window, context, onLevel = () => {}, onEnded = () => {} }) {
  const stream = await window.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const release = () => {
    for (const track of stream.getTracks()) track.stop();
    context.close?.()?.catch?.(() => {});
  };
  try {
    await context.audioWorklet.addModule(WORKLET_URL);
    await context.resume?.();
    const source = context.createMediaStreamSource(stream);
    const node = new window.AudioWorkletNode(context, 'voice-capture');
    // A node whose sound goes nowhere is not run by every browser: it goes to the speaker, silenced.
    const silent = context.createGain();
    silent.gain.value = 0;
    const down = createDownsampler(context.sampleRate);
    const pieces = [];
    let done = false;
    node.port.onmessage = ({ data }) => {
      if (done) return;
      pieces.push(down(data));
      onLevel(levelOf(data));
    };
    source.connect(node);
    node.connect(silent);
    silent.connect(context.destination);
    for (const track of stream.getTracks()) track.addEventListener?.('ended', () => { if (!done) onEnded(); });
    // A phone stops the sound while the page is out of sight: it goes on when the page is back.
    const wake = () => { if (context.state !== 'running') context.resume?.()?.catch?.(() => {}); };
    window.document?.addEventListener?.('visibilitychange', wake);
    const finish = () => {
      if (done) return;
      done = true;
      window.document?.removeEventListener?.('visibilitychange', wake);
      node.port.onmessage = null;
      try { source.disconnect(); node.disconnect(); silent.disconnect(); } catch { /* The context is closed next. */ }
      release();
    };
    return {
      stop() {
        finish();
        return joinSamples(pieces);
      },
      cancel() {
        finish();
        pieces.length = 0;
      }
    };
  } catch (error) {
    release();
    throw error;
  }
}
