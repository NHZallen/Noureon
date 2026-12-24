// Tool calling in each provider's own format, for Advanced mode's Python
// tool. The app describes tools and earlier tool rounds neutrally:
//
//   tool:  { name, description, parameters }            (JSON Schema)
//   turn:  { assistant: { text, toolCalls, parts, reasoningDetails },
//            results: [{ id, name, content }] }
//   call:  { id, name, arguments (JSON text), args (object or null) }
//   turn.steer: what the person added while the reply was made (reply/steer-queue.js); with files, `turn.steerContent` is the same as the
//   content of a message in the form of the provider (reply/stream-api-call.js makes it).
//
// Gemini wants the model's own parts back exactly as sent (they carry the
// thought signatures Gemini 3 checks); OpenAI-compatible APIs (OpenRouter,
// NVIDIA) want the assistant message with its tool_calls, then one `tool`
// message per result, and OpenRouter the reasoning details as well. The Responses
// API (used for GPT-6.1 Sol, which only accepts tools there) wants the items the
// model produced (reasoning, function calls, messages) sent back unchanged, each
// call answered by a `function_call_output` item with the same call_id.

import { roundImages } from '../../../data/tool-result.js';

const parseArguments = (text) => {
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
};

import { steerNote } from '../reply/steer-queue.js';

export function applyGeminiTools(payload, { tools = [], toolTurns = [] } = {}) {
  if (tools.length) {
    payload.tools = [...(payload.tools || []), {
      functionDeclarations: tools.map(({ name, description, parameters }) => ({ name, description, parameters }))
    }];
    payload.toolConfig = { functionCallingConfig: { mode: 'AUTO' } };
  }
  for (const turn of toolTurns) {
    const parts = turn.assistant?.parts?.length
      ? turn.assistant.parts
      : (turn.assistant?.toolCalls || []).map((call) => ({ functionCall: { name: call.name, args: call.args || {}, ...(call.id ? { id: call.id } : {}) } }));
    payload.contents.push({ role: 'model', parts });
    payload.contents.push({
      role: 'user',
      parts: [
        ...(turn.results || []).map((result) => ({
          functionResponse: {
            name: result.name,
            ...(result.geminiId ? { id: result.geminiId } : {}),
            response: { result: result.content }
          }
        })),
        // The pictures a tool shows the model (the one it has just drawn) follow the answers, in the same turn.
        ...roundImages(turn.results).flatMap((image) => [
          ...(image.label ? [{ text: image.label }] : []),
          { inlineData: { mimeType: image.mimeType, data: image.data } }
        ]),
        // What the person added while the reply was being made.
        ...(turn.steer?.length ? turn.steerContent || [{ text: steerNote(turn.steer) }] : [])
      ]
    });
  }
  return payload;
}

export function applyOpenAiTools(payload, { tools = [], toolTurns = [], reasoningDetails = true } = {}) {
  if (tools.length) {
    payload.tools = tools.map(({ name, description, parameters }) => ({ type: 'function', function: { name, description, parameters } }));
    payload.tool_choice = 'auto';
  }
  for (const turn of toolTurns) {
    const assistant = {
      role: 'assistant',
      content: turn.assistant?.text || '',
      tool_calls: (turn.assistant?.toolCalls || []).map((call) => ({
        id: call.id,
        type: 'function',
        function: { name: call.name, arguments: call.arguments || '{}' }
      }))
    };
    if (reasoningDetails && turn.assistant?.reasoningDetails?.length) assistant.reasoning_details = turn.assistant.reasoningDetails;
    payload.messages.push(assistant);
    for (const result of turn.results || []) {
      payload.messages.push({ role: 'tool', tool_call_id: result.id, content: result.content });
    }
    // A tool message holds words only: the pictures a tool shows the model follow as a message of the user.
    const images = roundImages(turn.results);
    if (images.length) {
      payload.messages.push({
        role: 'user',
        content: images.flatMap((image) => [
          ...(image.label ? [{ type: 'text', text: image.label }] : []),
          { type: 'image_url', image_url: { url: `data:${image.mimeType};base64,${image.data}` } }
        ])
      });
    }
    if (turn.steer?.length) payload.messages.push({ role: 'user', content: turn.steerContent || steerNote(turn.steer) });
  }
  return payload;
}

export function applyResponsesTools(payload, { tools = [], toolTurns = [] } = {}) {
  if (tools.length) {
    // The Responses API describes a function flat, not under a `function` key.
    // The tools the provider brings (OpenAI's web_search) stay beside the functions.
    payload.tools = [...(payload.tools || []).filter((tool) => tool.type !== 'function'), ...tools.map(({ name, description, parameters }) => ({ type: 'function', name, description, parameters }))];
    payload.tool_choice = 'auto';
  }
  for (const turn of toolTurns) {
    // The searches of OpenAI's own tool are not sent back: only the text, the thinking and the calls of functions are needed for the next round.
    const items = turn.assistant?.responseItems?.filter((item) => item?.type !== 'web_search_call');
    if (items?.length) {
      payload.input.push(...items);
    } else {
      for (const call of turn.assistant?.toolCalls || []) {
        payload.input.push({ type: 'function_call', call_id: call.id, name: call.name, arguments: call.arguments || '{}' });
      }
    }
    for (const result of turn.results || []) {
      payload.input.push({ type: 'function_call_output', call_id: result.id, output: result.content });
    }
    const images = roundImages(turn.results);
    if (images.length) {
      payload.input.push({
        role: 'user',
        content: images.flatMap((image) => [
          ...(image.label ? [{ type: 'input_text', text: image.label }] : []),
          { type: 'input_image', image_url: `data:${image.mimeType};base64,${image.data}` }
        ])
      });
    }
    if (turn.steer?.length) payload.input.push({ role: 'user', content: turn.steerContent || [{ type: 'input_text', text: steerNote(turn.steer) }] });
  }
  return payload;
}

// Some providers stream the model's own thinking (DeepSeek, GLM, Kimi, MiniMax
// and other open-weight models, on OpenRouter or NVIDIA); Gemini, Claude and
// OpenAI only give a summary of it (or none). Either is shown, labelled as what it is.
const SUMMARY_ONLY_PREFIXES = ['anthropic/', 'openai/', 'google/'];

/** 'raw' when the model's own thinking streams, 'summary' when only a summary of it does. */
export function modelThinkingKind(provider, modelId = '') {
  if (provider === 'gemini') return 'summary';
  const id = String(modelId).toLowerCase();
  // OpenCode Go: Claude, GPT, Grok and Muse Spark give a summary of their thinking (or none); the others stream their own.
  if (provider === 'opencode-go') return /^(claude|gpt|grok|muse|gemini)/.test(id) ? 'summary' : 'raw';
  return SUMMARY_ONLY_PREFIXES.some((prefix) => id.startsWith(prefix)) ? 'summary' : 'raw';
}

/**
 * The string value of `key` in JSON that is still arriving (a tool call's
 * arguments so far): what has been written of it, escapes decoded. With
 * `complete`, only a value whose closing quote has arrived ('' until then).
 */
export function partialJsonString(raw = '', key = 'code', { complete = false } = {}) {
  const start = new RegExp(`"${key}"\\s*:\\s*"`).exec(raw);
  if (!start) return '';
  const escapes = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '"': '"', '\\': '\\', '/': '/' };
  let out = '';
  let closed = false;
  for (let index = start.index + start[0].length; index < raw.length; index += 1) {
    const char = raw[index];
    if (char === '"') {
      closed = true;
      break;
    }
    if (char !== '\\') {
      out += char;
      continue;
    }
    const next = raw[index + 1];
    if (next === undefined) break;
    if (next === 'u') {
      const hex = raw.slice(index + 2, index + 6);
      if (hex.length < 4) break;
      out += String.fromCharCode(Number.parseInt(hex, 16));
      index += 5;
    } else {
      out += escapes[next] ?? next;
      index += 1;
    }
  }
  return complete && !closed ? '' : out;
}

// Collects one Gemini streamed response: its visible text, every part (to
// send back unchanged) and its function calls. `onReasoning(text)` hears the
// model's thought summaries and `onToolArguments({ name, arguments })` its
// function calls, as they arrive.
export function createGeminiCollector({ onReasoning = null, onToolArguments = null } = {}) {
  const parts = [];
  const toolCalls = [];
  // The pages Gemini's own web search used (grounding chunks), once each.
  const sources = [];
  // Which words of the answer a page supports (`groundingSupports`), as { text, urls }: where the answer cites its pages.
  const supports = [];
  const supportKeys = new Set();
  let text = '';
  let finishReason = '';
  let failure = '';
  return {
    // Returns the visible text of one streamed chunk.
    add(chunk) {
      // An error in the middle of the stream comes as a chunk of its own; a question that is refused has no answer at all, only the reason; an answer that is cut short says why in its last chunk.
      if (chunk?.error && !failure) failure = `${chunk.error.message || 'The response stream reported an error.'}${chunk.error.code ? ` (${chunk.error.code})` : ''}`;
      const refused = chunk?.promptFeedback?.blockReason;
      if (refused) finishReason = refused === 'OTHER' ? 'SAFETY' : refused;
      if (chunk?.candidates?.[0]?.finishReason) finishReason = chunk.candidates[0].finishReason;
      const grounding = chunk?.candidates?.[0]?.groundingMetadata;
      for (const support of grounding?.groundingSupports || []) {
        const words = String(support?.segment?.text || '');
        const urls = (support?.groundingChunkIndices || []).map((index) => String(grounding.groundingChunks?.[index]?.web?.uri || '')).filter(Boolean);
        const key = `${words}|${urls.join(',')}`;
        if (words && urls.length && !supportKeys.has(key)) {
          supportKeys.add(key);
          supports.push({ text: words, urls });
        }
      }
      for (const found of chunk?.candidates?.[0]?.groundingMetadata?.groundingChunks || []) {
        const url = String(found?.web?.uri || '');
        if (url && !sources.some((source) => source.url === url)) sources.push({ title: String(found.web.title || ''), url });
      }
      let visible = '';
      for (const part of chunk?.candidates?.[0]?.content?.parts || []) {
        parts.push(part);
        if (part.functionCall) {
          const args = part.functionCall.args && typeof part.functionCall.args === 'object' ? part.functionCall.args : {};
          onToolArguments?.({ name: String(part.functionCall.name || ''), arguments: JSON.stringify(args) });
          toolCalls.push({
            id: part.functionCall.id || `gemini-call-${toolCalls.length + 1}`,
            geminiId: part.functionCall.id || '',
            name: String(part.functionCall.name || ''),
            arguments: JSON.stringify(args),
            args
          });
        } else if (typeof part.text === 'string' && part.thought) {
          if (part.text) onReasoning?.(part.text);
        } else if (typeof part.text === 'string') {
          visible += part.text;
        }
      }
      text += visible;
      return visible;
    },
    get failure() { return failure; },
    result: () => ({ text, parts, finishReason, toolCalls, reasoningDetails: [], sources: [...sources], supports: [...supports] })
  };
}

// Collects one Responses API streamed response (server-sent events, each a JSON
// object with a `type`). Text, the thinking summary and function call arguments
// arrive in pieces; the finished items are kept to be sent back with the tool
// results. An error event is not thrown here (the stream reader swallows what
// a collector throws): it is left in `failure` for the caller.
export function createResponsesCollector({ onReasoning = null, onToolArguments = null } = {}) {
  const calls = new Map();
  const items = [];
  // The pages a built-in web search of the provider cited (OpenAI's `url_citation` notes in the text), for the "Searched N sites" row.
  const sources = [];
  const addSource = (note) => {
    const url = typeof note?.url === 'string' ? note.url : '';
    if (note?.type === 'url_citation' && url && !sources.some((source) => source.url === url)) sources.push({ title: String(note.title || ''), url });
  };
  let text = '';
  let finishReason = '';
  let failure = '';
  let summaryStarted = false;
  const callFor = (itemId) => {
    if (!calls.has(itemId)) calls.set(itemId, { id: '', name: '', arguments: '' });
    return calls.get(itemId);
  };
  return {
    add(event) {
      switch (event?.type) {
        case 'response.output_text.delta':
          if (typeof event.delta === 'string') {
            text += event.delta;
            return event.delta;
          }
          return '';
        case 'response.reasoning_summary_part.added':
          // Each summary part is its own paragraph.
          if (summaryStarted) onReasoning?.('\n\n');
          summaryStarted = true;
          return '';
        case 'response.reasoning_summary_text.delta':
        case 'response.reasoning_text.delta':
          summaryStarted = true;
          if (event.delta) onReasoning?.(event.delta);
          return '';
        case 'response.output_text.annotation.added':
          addSource(event.annotation);
          return '';
        case 'response.output_item.added':
          if (event.item?.type === 'function_call') {
            const call = callFor(event.item.id);
            call.id = event.item.call_id || call.id;
            call.name = event.item.name || call.name;
          }
          return '';
        case 'response.function_call_arguments.delta': {
          const call = callFor(event.item_id);
          if (typeof event.delta === 'string') call.arguments += event.delta;
          onToolArguments?.({ name: call.name, arguments: call.arguments });
          return '';
        }
        case 'response.function_call_arguments.done': {
          const call = callFor(event.item_id);
          if (typeof event.arguments === 'string') call.arguments = event.arguments;
          return '';
        }
        case 'response.output_item.done':
          if (event.item) {
            items[Number.isInteger(event.output_index) ? event.output_index : items.length] = event.item;
            if (event.item.type === 'function_call') {
              const call = callFor(event.item.id);
              call.id = event.item.call_id || call.id;
              call.name = event.item.name || call.name;
              if (typeof event.item.arguments === 'string') call.arguments = event.item.arguments;
            }
          }
          return '';
        case 'response.completed':
        case 'response.incomplete':
          finishReason = event.type === 'response.completed' ? 'completed' : (event.response?.incomplete_details?.reason || 'incomplete');
          // The final list is the one to send back.
          if (Array.isArray(event.response?.output) && event.response.output.length) {
            items.length = 0;
            items.push(...event.response.output);
          }
          for (const item of items) for (const part of item?.content || []) for (const note of part?.annotations || []) addSource(note);
          return '';
        case 'response.failed':
          failure = event.response?.error?.message || event.response?.error?.code || 'The response failed.';
          return '';
        case 'error':
          failure = event.message || event.error?.message || 'The response stream reported an error.';
          return '';
        default:
          return '';
      }
    },
    get failure() { return failure; },
    result: () => ({
      text,
      parts: [],
      reasoningDetails: [],
      responseItems: items.filter(Boolean),
      sources: [...sources],
      finishReason,
      toolCalls: [...calls.values()].filter((call) => call.id || call.name).map((call, index) => ({
        id: call.id || `call_${index}`,
        name: call.name,
        arguments: call.arguments || '{}',
        args: parseArguments(call.arguments)
      }))
    })
  };
}

// Collects one OpenAI-compatible streamed response. Tool call arguments
// arrive in pieces keyed by `index`.
export function createOpenAiCollector({ onReasoning = null, onToolArguments = null } = {}) {
  const calls = new Map();
  const reasoningDetails = [];
  let text = '';
  let finishReason = '';
  let failure = '';
  return {
    add(chunk) {
      // OpenRouter answers 200 and reports a refusal of the model's provider as a chunk of its own: `{ error: { code, message } }`.
      if (chunk?.error && !failure) {
        const { message, code } = chunk.error;
        failure = `${typeof message === 'string' && message ? message : 'The response stream reported an error.'}${code ? ` (${code})` : ''}`;
      }
      const choice = chunk?.choices?.[0];
      const delta = choice?.delta || {};
      if (choice?.finish_reason) finishReason = choice.finish_reason;
      for (const piece of delta.tool_calls || []) {
        const index = Number.isInteger(piece.index) ? piece.index : calls.size;
        const call = calls.get(index) || { id: '', name: '', arguments: '' };
        if (piece.id) call.id = piece.id;
        if (piece.function?.name) call.name += piece.function.name;
        if (typeof piece.function?.arguments === 'string') call.arguments += piece.function.arguments;
        calls.set(index, call);
        onToolArguments?.({ name: call.name, arguments: call.arguments });
      }
      if (Array.isArray(delta.reasoning_details)) reasoningDetails.push(...delta.reasoning_details);
      // The thinking, whichever way the provider names it (OpenRouter, DeepSeek, NVIDIA).
      let thought = typeof delta.reasoning === 'string' ? delta.reasoning : typeof delta.reasoning_content === 'string' ? delta.reasoning_content : '';
      if (!thought && Array.isArray(delta.reasoning_details)) {
        thought = delta.reasoning_details.map((detail) => (typeof detail?.text === 'string' ? detail.text : typeof detail?.summary === 'string' ? detail.summary : '')).join('');
      }
      if (thought) onReasoning?.(thought);
      const visible = typeof delta.content === 'string' ? delta.content : '';
      text += visible;
      return visible;
    },
    get failure() { return failure; },
    result: () => ({
      text,
      parts: [],
      reasoningDetails,
      finishReason,
      toolCalls: [...calls.entries()].sort(([a], [b]) => a - b).map(([index, call]) => ({
        id: call.id || `call_${index}`,
        name: call.name,
        arguments: call.arguments || '{}',
        args: parseArguments(call.arguments)
      }))
    })
  };
}
