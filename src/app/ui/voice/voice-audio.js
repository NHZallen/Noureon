// The sound of a dictation (voice input): what the microphone gives, taken down to 16 kHz mono 16-bit (what the speech models are given), how loud it is, whether
// anything was said at all, the pieces of a minute at most (cut at the quietest place near the end of each) and the WAV of a piece. Pure: no window.

export const VOICE_RATE = 16000;

/** Takes the pieces of the microphone (Float32 at `inputRate`) down to `outputRate`, averaging the samples that fall into one; what is left of a piece waits for the next. */
export function createDownsampler(inputRate, outputRate = VOICE_RATE) {
  const ratio = inputRate / outputRate;
  let taken = 0;
  let made = 0;
  let sum = 0;
  let count = 0;
  let last = 0;
  return (input) => {
    const out = [];
    for (let index = 0; index < input.length; index += 1) {
      sum += input[index];
      count += 1;
      taken += 1;
      while (taken >= (made + 1) * ratio) {
        if (count) last = sum / count;
        out.push(Math.max(-32768, Math.min(32767, Math.round(last * 32767))));
        sum = 0;
        count = 0;
        made += 1;
      }
    }
    return Int16Array.from(out);
  };
}

/** The pieces one after the other. */
export function joinSamples(pieces) {
  const out = new Int16Array(pieces.reduce((total, piece) => total + piece.length, 0));
  let offset = 0;
  for (const piece of pieces) {
    out.set(piece, offset);
    offset += piece.length;
  }
  return out;
}

const rootMeanSquare = (samples, from, to, full) => {
  let energy = 0;
  for (let index = from; index < to; index += 1) energy += samples[index] * samples[index];
  return to > from ? Math.sqrt(energy / (to - from)) / full : 0;
};

/** How high a bar of the waveform stands for a piece of the microphone (Float32): 0 (silence, about -52 dB) to 1 (about -10 dB). */
export function levelOf(samples) {
  const loud = rootMeanSquare(samples, 0, samples.length, 1);
  return loud > 0 ? Math.max(0, Math.min(1, (20 * Math.log10(loud) + 52) / 42)) : 0;
}

/** Whether something was said: some tenth of a second is louder than a quiet room (a model asked to write down silence makes words up). */
export function hasSound(samples, rate = VOICE_RATE) {
  const window = Math.round(rate / 10);
  if (samples.length < window * 3) return false;
  for (let from = 0; from + window <= samples.length; from += window) {
    if (rootMeanSquare(samples, from, from + window, 32768) > 0.004) return true;
  }
  return false;
}

/** Pieces of at most `most` seconds, each cut in the quietest fifth of a second after `from` seconds, so that a word is not cut in two. */
export function splitAtQuiet(samples, { rate = VOICE_RATE, most = 60, from = 45 } = {}) {
  const longest = most * rate;
  const window = Math.round(rate / 5);
  const pieces = [];
  let start = 0;
  while (samples.length - start > longest) {
    let quietest = start + longest - window;
    let quiet = Infinity;
    for (let at = start + from * rate; at + window <= start + longest; at += window >> 1) {
      const loud = rootMeanSquare(samples, at, at + window, 1);
      if (loud < quiet) {
        quiet = loud;
        quietest = at;
      }
    }
    const cut = quietest + (window >> 1);
    pieces.push(samples.subarray(start, cut));
    start = cut;
  }
  pieces.push(samples.subarray(start));
  return pieces;
}

/** A 16-bit mono WAV file of the samples. */
export function wavOfSamples(samples, rate = VOICE_RATE) {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const tag = (offset, name) => { for (let index = 0; index < 4; index += 1) view.setUint8(offset + index, name.charCodeAt(index)); };
  tag(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let index = 0; index < samples.length; index += 1) view.setInt16(44 + index * 2, samples[index], true);
  return bytes;
}
