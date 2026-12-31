import assert from 'node:assert/strict';
import test from 'node:test';

import { Window } from 'happy-dom';
import { keepTimeMarksCurrent, markedTime, timeHTML, timeMarkHTML, timeWords } from '../src/app/ui/time-mark/time-mark.js';
import { buildMessageRenderView } from '../src/app/runtime/messages/message-markup-renderer.js';

const START = Date.parse('2026-12-31T09:00:00');
const at = (minutes) => new Date(START + minutes * 60_000).toISOString();
const user = (minutes, more = {}) => ({ role: 'user', parts: [{ text: 'q' }], createdAt: at(minutes), ...more });
const model = (minutes, more = {}) => ({ role: 'model', parts: [{ text: 'a' }], createdAt: at(minutes), ...more });

test('a message an hour or more after the one before it has the time above it, and no other', () => {
  const messages = [user(0), model(1), user(60), model(62), user(122), model(123), user(3000)];
  assert.deepEqual(messages.map((message, index) => Boolean(markedTime(messages[index - 1], message))), [false, false, false, false, true, false, true]);
  assert.equal(markedTime(model(10), user(70)), START + 70 * 60_000, 'an hour to the minute counts');
});

test('a reply that took long, the result of a scheduled task and a message without a time have none', () => {
  assert.equal(markedTime(user(0), model(180)), 0);
  assert.ok(markedTime(model(0), model(180)), 'a reply that comes later by itself does');
  assert.equal(markedTime(model(0), model(180, { metadata: { scheduledTask: { id: 't' } } })), 0);
  for (const createdAt of [undefined, '', 'nonsense', new Date(0).toISOString()]) {
    assert.equal(markedTime(model(0, { createdAt }), user(180)), 0);
    assert.equal(markedTime(model(0), user(180, { createdAt })), 0);
  }
  assert.equal(markedTime(model(180), user(0)), 0, 'a clock that was put back');
});

test('today, yesterday, the day of the week for the days just gone, and the date before that', () => {
  const now = Date.parse('2026-12-31T00:10:00');
  const say = (when, language = 'zh-TW', at = now) => { const { day, time } = timeWords(Date.parse(when), language, at); return `${day} ${time}`.replace(/\s/g, ' '); };
  assert.equal(say('2026-12-31T00:05:00'), '今天 凌晨12:05');
  assert.equal(say('2026-12-30T23:58:00'), '昨天 晚上11:58', 'by the day, not by 24 hours');
  assert.equal(say('2026-12-27T07:32:00'), '星期日 清晨7:32');
  assert.equal(say('2026-12-25T15:44:00'), '星期五 下午3:44');
  assert.equal(say('2026-12-24T07:32:00'), '12月24日 清晨7:32', 'a week ago the day of the week would be this one');
  assert.equal(say('2026-12-24T07:32:00', 'zh-TW', Date.parse('2027-01-02T08:00:00')), '2026年12月24日 清晨7:32');
  assert.equal(say('2027-01-01T09:00:00'), '1月1日 上午9:00'.replace(/^/, '2027年'), 'a clock that was put back');
  assert.deepEqual(['en', 'fr', 'ru', 'es'].map((language) => say('2026-12-30T07:32:00', language)), ['Yesterday 7:32 AM', 'Hier 7:32', 'Вчера 7:32', 'Ayer 7:32']);
  assert.deepEqual(['en', 'fr', 'ru', 'es'].map((language) => say('2026-12-27T07:32:00', language)), ['Sunday 7:32 AM', 'Dimanche 7:32', 'Воскресенье 7:32', 'Domingo 7:32']);
});

test('a page that stays open over midnight says "yesterday" when it is looked at again', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-30T22:00:00') });
  const window = new Window();
  const { document } = window;
  document.body.innerHTML = timeHTML(Date.parse('2026-12-30T21:00:00'), 'zh-TW', 'message-time-mark');
  keepTimeMarksCurrent({ document, getLanguage: () => 'zh-TW' });
  const words = () => document.querySelector('time').textContent;
  document.dispatchEvent(new window.Event('visibilitychange'));
  assert.equal(words(), '今天 晚上9:00');
  t.mock.timers.setTime(Date.parse('2026-12-31T07:00:00'));
  document.dispatchEvent(new window.Event('visibilitychange'));
  assert.equal(words(), '昨天 晚上9:00');
  window.close();
});

test('the mark stands above the message, and a message that is not kept yet is looked at against the last one', () => {
  const messages = [user(0), model(1)];
  const coming = user(200);
  assert.match(timeMarkHTML({ messages, message: coming, language: 'en' }), /^<time class="time-mark message-time-mark" datetime="2026-/);
  assert.equal(timeMarkHTML({ messages, message: messages[0], language: 'en' }), '');
  assert.equal(timeMarkHTML({ message: coming, language: 'en' }), '');
  messages.push(coming);
  const draw = (message) => buildMessageRenderView({ message, timeMark: timeMarkHTML({ messages, message, language: 'en' }), renderUserText: (text) => text, renderMarkdownWithFormulas: (text) => text, buildMediaAttachmentView: () => ({ html: '', previewMediaParts: [] }), copyTitle: 'Copy' });
  assert.match(draw(coming).messageHTML, /^<time [^>]*><span class="time-mark-day">[^<]+<\/span>[^<]+<\/time>\s*<div class="message-stack/);
  assert.match(draw(coming).messageClassName, / has-time-mark$/);
  assert.doesNotMatch(draw(messages[1]).messageHTML + draw(messages[1]).messageClassName, /time-mark/);
});
