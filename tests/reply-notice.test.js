import assert from 'node:assert/strict';
import test from 'node:test';

import { createLocalReply } from '../src/app/runtime/reply/single-model-reply-local.js';
import { createStreamApiCall } from '../src/app/runtime/reply/stream-api-call.js';
import { buildMessageRenderView } from '../src/app/runtime/messages/message-markup-renderer.js';
import { MODELS } from '../src/app/runtime/shell/model-registry.js';
import { replyNoticeHTML } from '../src/app/ui/reply-notice/reply-notice.js';
import { NOTICE_KINDS, finishKindOf, noticeOfMessage, noticeText } from '../src/shared/run-record/reply-notice.js';

test('the end of an answer is told in the same way whichever service gave it', () => {
  for (const reason of ['length', 'max_tokens', 'MAX_TOKENS', 'max_output_tokens']) assert.equal(finishKindOf(reason), 'length', reason);
  for (const reason of ['content_filter', 'SAFETY', 'PROHIBITED_CONTENT', 'refusal', 'RECITATION']) assert.equal(finishKindOf(reason), 'blocked', reason);
  for (const reason of ['stop', 'STOP', 'end_turn', 'tool_calls', 'completed', '', undefined]) assert.equal(finishKindOf(reason), '', String(reason));
});

test('every notice has its words in the five languages', () => {
  for (const language of ['zh-TW', 'en', 'fr', 'ru', 'es']) {
    const words = NOTICE_KINDS.map((kind) => noticeText(language, kind));
    assert.equal(new Set(words).size, NOTICE_KINDS.length, language);
    assert.ok(words.every(Boolean), language);
  }
  assert.equal(noticeText('constructor', 'length'), noticeText('en', 'length'));
});

test('a notice is one line in its colour; only a failure has what the service said, as text', () => {
  const failed = replyNoticeHTML({ kind: 'failed', detail: '<img src=x onerror=alert(1)>' }, 'en');
  assert.match(failed, /is-error/);
  assert.match(failed, /&lt;img/);
  assert.doesNotMatch(failed, /<img/);
  const cut = replyNoticeHTML({ kind: 'interrupted', detail: 'socket hang up' }, 'en');
  assert.match(cut, /is-warning/);
  assert.doesNotMatch(cut, /socket/);
  assert.equal(replyNoticeHTML({ kind: 'other' }, 'en'), '');
  assert.equal(replyNoticeHTML(null, 'en'), '');
});

const draw = (message, uiLanguage = 'en') => buildMessageRenderView({
  message: { role: 'model', createdAt: 't', ...message }, renderUserText: (text) => text, renderMarkdownWithFormulas: (text) => `<p>${text}</p>`,
  buildMediaAttachmentView: () => ({ html: '', previewMediaParts: [] }), formatTimestamp: () => 'now', copyTitle: 'Copy', uiLanguage
}).messageHTML;

test('a message drawn again has its notice: under the words of a reply that was cut short, in place of the words of one that failed', () => {
  const cut = draw({ parts: [{ text: 'half an answer' }], metadata: { replyNotice: { kind: 'length' } } });
  assert.match(cut, /half an answer[\s\S]*reply-notice is-warning/);
  const failed = draw({ parts: [{ text: 'Sorry, an error occurred: No credits.' }], metadata: { replyNotice: { kind: 'failed', detail: 'No credits.' } } });
  assert.match(failed, /reply-notice is-error/);
  assert.doesNotMatch(failed, /Sorry/);
  assert.doesNotMatch(draw({ parts: [{ text: 'whole' }] }), /reply-notice/);
});

test('an error the server wrote before there were notices is drawn as one, and a reply with words is not', () => {
  assert.deepEqual(noticeOfMessage({ parts: [{ text: '抱歉，發生錯誤：額度不足' }], metadata: { serverError: { code: 'provider_error' } } }), { kind: 'failed', detail: '額度不足' });
  assert.equal(noticeOfMessage({ parts: [{ text: 'half an answer' }], metadata: { serverError: { code: 'time_limit' } } }), null);
  assert.equal(noticeOfMessage({ parts: [{ text: 'Sorry, an error occurred: is what I wrote' }] }), null, 'words alone are not an error');
});

const geminiCall = (events) => {
  const model = MODELS.find((entry) => entry.provider === 'gemini' && !entry.outputModality);
  const streamApiCall = createStreamApiCall({
    getActiveConversation: () => null, normalizeConversationModel: () => model, getModelApiId: (info) => info.id, getApiKeyForProvider: () => 'k',
    getDefaultGenConfig: () => ({ temperature: null, topP: null, maxTokens: null }), getConfig: () => ({ uiLanguage: 'en' }), getAstras: () => [],
    modelSupportsUploadedFile: () => true, modelSupportsVision: () => true, warn: () => {},
    fetchImpl: async () => new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), { status: 200 })
  });
  const seen = { kind: null };
  return streamApiCall([{ text: 'hi' }], () => {}, undefined, false, { systemInstructionText: '', onFinishKind: (kind) => { seen.kind = kind; } }).then((text) => ({ text, ...seen }));
};
const words = (text, finishReason) => ({ candidates: [{ content: { parts: [{ text }] }, ...(finishReason ? { finishReason } : {}) }] });

test('Gemini: an answer cut at the limit, one that is blocked, and a question that is refused are told; an error in the middle is an error', async () => {
  assert.deepEqual(await geminiCall([words('whole', 'STOP')]), { text: 'whole', kind: '' });
  assert.deepEqual(await geminiCall([words('half', 'MAX_TOKENS')]), { text: 'half', kind: 'length' });
  assert.deepEqual(await geminiCall([words('half'), { candidates: [{ finishReason: 'SAFETY' }] }]), { text: 'half', kind: 'blocked' });
  assert.deepEqual(await geminiCall([{ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } }]), { text: '', kind: 'blocked' });
  await assert.rejects(geminiCall([words('half'), { error: { code: 503, message: 'The model is overloaded.' } }]), /overloaded\. \(503\)/);
});

test('a reply made on this device keeps what was written when the provider breaks off, and fails when nothing was', async () => {
  const make = async (streamApiCall) => {
    const reply = { requestParts: [], usedTools: [], notice: null };
    const view = { answering() {}, wrote() {}, showThinking() {}, event() {}, noteOwnSearch() {}, workResumed() {} };
    const local = createLocalReply({ streamApiCall, getConfig: () => ({}), now: Date.now }, {
      request: { modelInfo: {}, conversation: {}, userParts: [], uiLanguage: 'en' }, prep: { researchByModel: false, invokedSkills: [], makeSkillLoader: () => null }, reply, view, streamOptions: {}
    });
    let shown = '';
    const text = await local.runStandard((chunk) => { shown += chunk; });
    return { text, shown, notice: reply.notice };
  };
  const broken = await make(async (parts, onChunk) => { onChunk('half '); onChunk('an answer'); throw new Error('socket hang up'); });
  assert.deepEqual(broken, { text: 'half an answer', shown: 'half an answer', notice: { kind: 'interrupted', detail: 'socket hang up' } });
  await assert.rejects(make(async () => { throw new Error('No credits.'); }), /No credits/);
});
