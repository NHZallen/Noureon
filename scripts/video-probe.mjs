#!/usr/bin/env node
// Which models really watch a video, and in which form of request (docs/superpowers/specs/2026-12-23-bug-fix-and-relay-plan.md, §4). A clip of six seconds is sent (scripts/probe-files/three-colours.mp4:
// blue, then yellow, then red, two seconds each) and the model is asked for the colours in their order. "blue, yellow, red" can only be said by a model that saw the whole clip; one that
// names the first colour alone saw one frame; one that names others guessed.
//
//   OPENCODE_GO_KEY=... node scripts/video-probe.mjs                      every OpenCode Go model of the app that sees pictures
//   OPENCODE_GO_KEY=... node scripts/video-probe.mjs --only qwen4-max,kimi-k3
//   OPENROUTER_API_KEY=... node scripts/video-probe.mjs --openrouter      the two models of OpenRouter whose page says no video and that the app has as taking one
//   --out file.json   where the result goes (default video-probe-result.json)
//
// The key is read from the environment; it is never printed or written, and is taken out of what a service says back. One request at a time, at most three for a model; a form that works ends that model.

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { OPENCODE_GO_BASE_URL, OPENCODE_GO_MODELS, opencodeFormatOf, opencodeModelSupportsVision } from '../src/app/runtime/shell/opencode-models.js';

const QUESTION = 'This video shows full-screen colours, one after the other. Name every colour in the order it appears, separated by commas, and nothing else. If you cannot see a video, answer: NO VIDEO';
const EXPECTED = ['blue', 'yellow', 'red'];
const COLOURS = ['blue', 'yellow', 'red', 'green', 'black', 'white', 'orange', 'purple', 'pink', 'gray', 'grey', 'cyan', 'brown'];
const MAX_TOKENS = 3000;
const TIMEOUT_MS = 120_000;
export const OPENROUTER_IDS = Object.freeze(['openai/gpt-6-luna', 'qwen/qwen3.7-plus']);

const mp4 = () => readFileSync(new URL('./probe-files/three-colours.mp4', import.meta.url)).toString('base64');

/** The forms a video can be sent in, by form of API, the likeliest first: [name, path, body(model, base64)]. */
export const FORMS = Object.freeze({
  chat: [
    ['video_url', '/chat/completions', (model, data) => chatBody(model, { type: 'video_url', video_url: { url: `data:video/mp4;base64,${data}` } })],
    ['file', '/chat/completions', (model, data) => chatBody(model, { type: 'file', file: { filename: 'clip.mp4', file_data: `data:video/mp4;base64,${data}` } })]
  ],
  messages: [
    ['video block', '/messages', (model, data) => messagesBody(model, { type: 'video', source: { type: 'base64', media_type: 'video/mp4', data } })],
    ['video_url', '/messages', (model, data) => messagesBody(model, { type: 'video_url', video_url: { url: `data:video/mp4;base64,${data}` } })],
    ['document block', '/messages', (model, data) => messagesBody(model, { type: 'document', source: { type: 'base64', media_type: 'video/mp4', data } })]
  ],
  responses: [
    ['input_video', '/responses', (model, data) => responsesBody(model, { type: 'input_video', video_url: `data:video/mp4;base64,${data}` })],
    ['input_file', '/responses', (model, data) => responsesBody(model, { type: 'input_file', filename: 'clip.mp4', file_data: `data:video/mp4;base64,${data}` })]
  ],
  gemini: [
    ['inlineData', null, (model, data) => ({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'video/mp4', data } }, { text: QUESTION }] }], generationConfig: { maxOutputTokens: MAX_TOKENS } })]
  ]
});
const chatBody = (model, part) => ({ model, max_tokens: MAX_TOKENS, messages: [{ role: 'user', content: [{ type: 'text', text: QUESTION }, part] }] });
const messagesBody = (model, part) => ({ model, max_tokens: MAX_TOKENS, messages: [{ role: 'user', content: [part, { type: 'text', text: QUESTION }] }] });
const responsesBody = (model, part) => ({ model, max_output_tokens: MAX_TOKENS, input: [{ role: 'user', content: [{ type: 'input_text', text: QUESTION }, part] }] });

/** The words of an answer, whichever form of API it came in. */
export function answerText(data) {
  if (Array.isArray(data?.choices)) return String(data.choices[0]?.message?.content || '');
  if (Array.isArray(data?.candidates)) return (data.candidates[0]?.content?.parts || []).filter((part) => !part.thought).map((part) => part.text || '').join('');
  if (Array.isArray(data?.output)) return data.output.filter((item) => item.type === 'message').flatMap((item) => item.content || []).map((part) => part.text || '').join('');
  if (Array.isArray(data?.content)) return data.content.filter((block) => block.type === 'text').map((block) => block.text || '').join('');
  return '';
}

/** What an answer says about the model: 'watched' (every colour in order), 'one-frame' (the first or the last colour alone), 'not-seen', or 'empty'. */
export function verdictOf(text) {
  const words = String(text).toLowerCase().match(/[a-z]+/g) || [];
  if (!words.length) return 'empty';
  const found = words.filter((word) => COLOURS.includes(word)).filter((word, at, list) => word !== list[at - 1]);
  if (found.join() === EXPECTED.join()) return 'watched';
  return found.length === 1 && EXPECTED.includes(found[0]) ? 'one-frame' : 'not-seen';
}

const clean = (value, key) => String(value ?? '').split(key).join('***').replace(/\s+/g, ' ').trim().slice(0, 220);

async function ask({ url, body, key, headers = {} }) {
  try {
    const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, 'user-agent': 'Noureon-probe/1', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
    const text = await response.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* not JSON: shown as it is */ }
    if (!response.ok || data?.error) return { status: response.status, verdict: 'refused', said: clean(data?.error?.message || data?.message || text, key) };
    const answer = answerText(data);
    return { status: response.status, verdict: verdictOf(answer), said: clean(answer, key) };
  } catch (error) {
    return { status: 0, verdict: 'refused', said: clean(error?.message, key) };
  }
}

async function main(args) {
  const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : '');
  const openrouter = args.includes('--openrouter');
  const variable = openrouter ? 'OPENROUTER_API_KEY' : 'OPENCODE_GO_KEY';
  const key = String(process.env[variable] || '').trim();
  if (!key) {
    console.error(`Set ${variable} first.`);
    process.exit(1);
  }
  const base = openrouter ? 'https://openrouter.ai/api/v1' : OPENCODE_GO_BASE_URL;
  const only = option('--only').split(',').map((id) => id.trim()).filter(Boolean);
  const all = openrouter ? OPENROUTER_IDS.map((id) => ({ id, format: 'chat' })) : OPENCODE_GO_MODELS.filter(opencodeModelSupportsVision).map((model) => ({ id: model.apiId, format: opencodeFormatOf(model) || 'chat' }));
  const models = only.length ? all.filter((model) => only.includes(model.id)) : all;
  if (!models.length) {
    console.error(`No such model. Known: ${all.map((model) => model.id).join(', ')}`);
    process.exit(1);
  }
  const data = mp4();
  const results = [];
  for (const [at, model] of models.entries()) {
    const tries = [];
    for (const [form, path, body] of FORMS[model.format]) {
      const url = `${base}${path || `/models/${model.id}:generateContent`}`;
      const result = await ask({ url, body: body(model.id, data), key, headers: openrouter ? {} : { 'x-opencode-session': 'video-probe' } });
      tries.push({ form, ...result });
      if (result.verdict === 'watched') break;
    }
    const best = tries.find((entry) => entry.verdict === 'watched') || null;
    results.push({ model: model.id, format: model.format, watches: Boolean(best), form: best?.form || null, tries });
    console.log(`${String(at + 1).padStart(2)}/${models.length} ${best ? 'YES' : 'no '} ${model.id} (${model.format})  ${tries.map((entry) => `${entry.form}: ${entry.verdict}${entry.verdict === 'watched' ? '' : ` ${entry.status} "${entry.said.slice(0, 90)}"`}`).join(' | ')}`);
    // Written after every model, so that a run that is stopped keeps what it found.
    writeFileSync(option('--out') || 'video-probe-result.json', `${JSON.stringify({ service: openrouter ? 'openrouter' : 'opencode-go', results }, null, 1)}\n`);
  }
  console.log(`\nWatch a video: ${results.filter((entry) => entry.watches).map((entry) => `${entry.model} [${entry.form}]`).join(', ') || 'none'}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
