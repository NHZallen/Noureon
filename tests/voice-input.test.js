import assert from 'node:assert/strict';
import test from 'node:test';

import { createDownsampler, hasSound, joinSamples, levelOf, splitAtQuiet, VOICE_RATE, wavOfSamples } from '../src/app/ui/voice/voice-audio.js';
import { inTaiwanCharacters, joinSpoken, looksSimplified, spacedAfter, wordsOfSamples } from '../src/app/ui/voice/voice-text.js';
import { samplesOfWav } from '../src/app/runtime/transcription/whisper-audio.js';

// Voice input of the message box (src/app/ui/voice): the sound that is sent, and the words that come back.

const tone = (seconds, loud = 0.3, rate = VOICE_RATE) => Int16Array.from({ length: Math.round(seconds * rate) }, (_, index) => Math.round(Math.sin(index / 5) * loud * 32767));

test('the microphone\'s pieces come down to 16 kHz, whatever their size', () => {
  for (const rate of [48000, 44100, 16000]) {
    const down = createDownsampler(rate);
    const pieces = [];
    for (let made = 0; made < rate; made += 1024) pieces.push(down(new Float32Array(Math.min(1024, rate - made)).fill(0.5)));
    const samples = joinSamples(pieces);
    assert.ok(Math.abs(samples.length - VOICE_RATE) <= 1, `${rate}: ${samples.length}`);
    assert.ok(samples.every((sample) => Math.abs(sample - 16384) <= 1));
  }
});

test('a WAV of the samples is what Whisper reads', () => {
  const { samples, rate } = samplesOfWav(wavOfSamples(Int16Array.from([0, 16384, -16384])));
  assert.equal(rate, VOICE_RATE);
  assert.deepEqual([...samples], [0, 0.5, -0.5]);
});

test('silence and a press too short are not sent; speech is', () => {
  assert.equal(hasSound(new Int16Array(VOICE_RATE * 3)), false);
  assert.equal(hasSound(tone(0.2)), false);
  assert.equal(hasSound(tone(1, 0.05)), true);
  assert.equal(levelOf(new Float32Array(1024)), 0);
  assert.ok(levelOf(new Float32Array(1024).fill(0.3)) > levelOf(new Float32Array(1024).fill(0.02)));
});

test('a long recording is cut into pieces of a minute at most, at the quiet', () => {
  const samples = joinSamples([tone(52), new Int16Array(VOICE_RATE), tone(50), tone(30)]);
  const pieces = splitAtQuiet(samples);
  assert.equal(pieces.length, 3);
  assert.ok(pieces.every((piece) => piece.length <= 60 * VOICE_RATE));
  assert.ok(pieces[0].length >= 52 * VOICE_RATE && pieces[0].length <= 53 * VOICE_RATE, 'cut in the second of silence');
  assert.equal(pieces.reduce((total, piece) => total + piece.length, 0), samples.length, 'nothing is lost');
  assert.equal(splitAtQuiet(tone(10)).length, 1);
});

test('the words join what is there as they are written', () => {
  assert.equal(spacedAfter('你好嗎?', '明天天氣。'), ' 明天天氣。');
  assert.equal(spacedAfter('你好。', '明天'), '明天');
  assert.equal(spacedAfter('Hello', 'world'), ' world');
  assert.equal(spacedAfter('Hello ', 'world'), 'world');
  assert.equal(spacedAfter('Hello', ', world'), ', world');
  assert.equal(spacedAfter('', 'world'), 'world');
  assert.equal(joinSpoken([' 一二 ', '', '三四']), '一二三四');
});

test('Simplified Chinese is written in Traditional characters; other text is left alone', async () => {
  for (const traditional of ['你好嗎？', '公里和里長，台灣的干擾', '老么跟么妹', 'Hello', '会議はこちらです']) assert.equal(looksSimplified(traditional), false, traditional);
  assert.equal(looksSimplified('你好吗？'), true);
  assert.equal(await inTaiwanCharacters('你好吗? 头发很干燥，台湾的天气。'), '你好嗎? 頭髮很乾燥，台灣的天氣。');
  assert.equal(await inTaiwanCharacters('這是台灣。'), '這是台灣。');
  assert.equal(await inTaiwanCharacters('你好吗', async () => { throw new Error('offline'); }), '你好吗');
});

test('the pieces are written down one after the other; a later one that fails keeps the earlier ones', async () => {
  const samples = tone(130);
  const sent = [];
  const transcriber = { transcribe: async (audio, options) => { sent.push([audio.mimeType, options.language]); return `part ${sent.length}`; } };
  assert.deepEqual(await wordsOfSamples({ samples, transcriber, language: 'en' }), { text: 'part 1 part 2 part 3', partial: false });
  assert.deepEqual(sent[0], ['audio/wav', 'en']);
  let calls = 0;
  const failing = { transcribe: async () => { calls += 1; if (calls === 2) throw new Error('busy'); return 'first'; } };
  assert.deepEqual(await wordsOfSamples({ samples, transcriber: failing }), { text: 'first', partial: true });
  await assert.rejects(wordsOfSamples({ samples: tone(5), transcriber: { transcribe: async () => { throw new Error('refused'); } } }), /refused/);
});
