import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';

import {
  buildQuotedUserParts,
  getQuoteReferenceFromMessage,
  getVisibleUserText
} from '../src/app/runtime/messages/quote-inquiry-lifecycle.js';
import * as quoteInquiryLifecycle from '../src/app/runtime/messages/quote-inquiry-lifecycle.js';
import { readUiSource } from './helpers/source-guards.js';

const getText = (key, fallback) => ({
  quoteInquiryReferenceLabel: 'Reference',
  quoteInquiryQuestionLabel: 'User follow-up',
  quoteInquiryContextInstruction: 'The user is asking about a selected passage from your earlier reply. Treat it as part of your earlier reply and answer directly.',
  quoteInquiryDefaultQuestion: 'Explain it.'
})[key] || fallback;

test('quoted user parts keep display text separate from persistent model context', () => {
  const parts = buildQuotedUserParts({
    question: 'What does it mean?',
    quoteReference: {
      text: '  A\nselected\tresponse.  ',
      sourceMessageIndex: 4,
      sourceMessageId: 'message-4',
      sourceTextOffset: 120
    },
    getText
  });

  assert.equal(parts[0].text, 'The user is asking about a selected passage from your earlier reply. Treat it as part of your earlier reply and answer directly.\n\n【Reference】\n「A selected response.」\n\n【User follow-up】');
  assert.equal(parts[0].quoteContext, true);
  assert.deepEqual(parts[0].quoteReference, {
    text: 'A selected response.',
    sourceMessageIndex: 4,
    sourceMessageId: 'message-4',
    sourceTextOffset: 120
  });
  assert.deepEqual(parts[1], {
    text: 'What does it mean?',
    displayText: 'What does it mean?'
  });
  assert.equal(getVisibleUserText({ parts }), 'What does it mean?');
  assert.deepEqual(getQuoteReferenceFromMessage({ parts }), parts[0].quoteReference);
});

test('quote-only submission receives a visible default question', () => {
  const parts = buildQuotedUserParts({
    quoteReference: { text: 'Selected model text', sourceMessageIndex: 1 },
    getText
  });

  assert.equal(parts[1].displayText, 'Explain it.');
  assert.doesNotMatch(getVisibleUserText({ parts }), /Selected model text/);
});

test('temporary source highlight changes text color without creating a browser selection', () => {
  assert.equal(typeof quoteInquiryLifecycle.highlightRangeTemporarily, 'function');

  const sourceRange = {};
  let timerId = 0;
  const timers = new Map();
  const clearedTimers = [];
  const highlights = new Map();
  let selectionCalls = 0;
  class FakeHighlight {
    constructor(...ranges) {
      this.ranges = ranges;
    }
  }
  const fakeWindow = {
    CSS: { highlights },
    Highlight: FakeHighlight,
    getSelection: () => { selectionCalls += 1; },
    setTimeout: (callback, duration) => {
      timerId += 1;
      timers.set(timerId, { callback, duration });
      return timerId;
    },
    clearTimeout: id => { clearedTimers.push(id); timers.delete(id); }
  };

  const cancelFirst = quoteInquiryLifecycle.highlightRangeTemporarily({
    window: fakeWindow,
    range: sourceRange
  });
  const firstHighlight = highlights.get('quote-source-flash');
  assert.ok(firstHighlight);
  assert.equal(firstHighlight.ranges[0], sourceRange);
  assert.equal(timers.get(1).duration, 1200);
  assert.equal(selectionCalls, 0);
  timers.get(1).callback();
  assert.equal(highlights.has('quote-source-flash'), false);

  const cancelSecond = quoteInquiryLifecycle.highlightRangeTemporarily({
    window: fakeWindow,
    range: sourceRange
  });
  const newerHighlight = { ranges: [{}] };
  highlights.set('quote-source-flash', newerHighlight);
  timers.get(2).callback();
  assert.equal(highlights.get('quote-source-flash'), newerHighlight);

  cancelFirst();
  cancelSecond();
  assert.equal(highlights.get('quote-source-flash'), newerHighlight);
  assert.deepEqual(clearedTimers, [1, 2]);
});

test('desktop quote UI uses curved SVG arrows and turns the action blue only on hover', () => {
  const lifecycle = readUiSource('src/app/runtime/messages/quote-inquiry-lifecycle.js');
  const css = readUiSource('src/styles/main.css');
  const selectionMenuSource = lifecycle.slice(
    lifecycle.indexOf('const createSelectionMenu = () => {'),
    lifecycle.indexOf('const bind = () => {')
  );

  assert.match(lifecycle, /\(hover: hover\) and \(pointer: fine\)/);
  assert.match(lifecycle, /\.model-message \.message-content/);
  assert.doesNotMatch(lifecycle, /\.user-message \.message-content/);
  assert.match(lifecycle, /sourceMessage\?\.role !== 'model'/);
  assert.match(lifecycle, /highlightRangeTemporarily/);
  assert.doesNotMatch(lifecycle, /addRange/);
  assert.match(lifecycle, /quote-inquiry-icon/);
  assert.doesNotMatch(lifecycle, /↳/);
  assert.match(lifecycle, /M6 4v4\.5A4\.5 4\.5 0 0 0 10\.5 13H18/);
  assert.match(lifecycle, /stroke-linecap="round" stroke-linejoin="round"/);
  assert.match(lifecycle, /quoteTextElement\.textContent = text \? `“ \$\{text\} ”` : '';/);
  assert.match(selectionMenuSource, /button\.textContent = getText\('quoteInquiry'/);
  assert.doesNotMatch(selectionMenuSource, /<svg|button\.innerHTML/);
  assert.match(lifecycle, /elements\.chatContainer\.scrollTo/);
  assert.match(css, /\.quote-inquiry-text,\s*\.sent-message-quote-text[^{]*\{[^}]*-webkit-line-clamp:\s*3;/s);
  assert.match(css, /\.quote-inquiry-menu-button[^{]*\{[^}]*background:\s*var\(--modal-bg\);[^}]*color:\s*var\(--text-primary\);/s);
  assert.match(css, /\.quote-inquiry-menu-button:hover[^{]*\{[^}]*background:\s*var\(--modal-bg\);[^}]*color:\s*var\(--button-primary-bg\);/s);
  assert.match(css, /\.quote-inquiry-menu-button:active[^{]*\{[^}]*background:\s*var\(--modal-bg\);/s);
  assert.match(css, /\.quote-inquiry-bar[^{]*\{[^}]*color:\s*var\(--text-secondary\);/s);
  const quoteBarRule = css.match(/\.quote-inquiry-bar\s*\{([^}]*)\}/s)?.[1] || '';
  assert.doesNotMatch(quoteBarRule, /border-bottom\s*:/);
  assert.match(css, /\.sent-message-quote[^{]*\{[^}]*width:\s*fit-content;[^}]*margin-left:\s*auto;[^}]*color:\s*var\(--text-secondary\);[^}]*display:\s*grid;/s);
  assert.match(css, /\.sent-message-quote:hover[^{]*\{[^}]*color:\s*var\(--text-primary\);/s);
  assert.match(css, /\.quote-inquiry-icon[^{]*\{[^}]*color:\s*var\(--text-secondary\);/s);
  assert.match(css, /\.sent-message-quote-icon[^{]*\{[^}]*color:\s*var\(--text-secondary\);/s);
  assert.match(css, /\.quote-inquiry-icon svg,\s*\.sent-message-quote-icon svg[^{]*\{[^}]*color:\s*inherit;[^}]*stroke:\s*currentColor;/s);
  assert.match(css, /\.sent-message-quote:hover \.sent-message-quote-icon[^{]*\{[^}]*color:\s*var\(--text-primary\);/s);
  assert.match(css, /::highlight\(quote-source-flash\)[^{]*\{[^}]*color:\s*var\(--button-primary-bg\);[^}]*background-color:\s*transparent;/s);
  assert.match(css, /@media \(max-width: 768px\)[\s\S]*\.quote-inquiry-menu,[\s\S]*\.quote-inquiry-bar[^{]*\{[^}]*display:\s*none;/s);
});

test('localized quote instructions require direct answers without citation prefaces', () => {
  const texts = readdirSync(new URL('../src/data/i18n/parts/', import.meta.url))
    .filter((name) => name.endsWith('.js') && name !== 'index.js')
    .map((name) => readUiSource(`src/data/i18n/parts/${name}`))
    .join('\n');

  assert.doesNotMatch(texts, /請根據這段引用內容回答/);
  assert.match(texts, /針對你先前回覆中的選取段落追問/);
  assert.match(texts, /不要提及引用機制、選取文字或回答依據/);
  assert.match(texts, /selected passage from your earlier reply/);
  assert.match(texts, /passage sélectionné de votre réponse précédente/);
  assert.match(texts, /quoteInquiryQuestionLabel: '使用者的追問'/);
  assert.match(texts, /quoteInquiryQuestionLabel: 'User follow-up'/);
  assert.match(texts, /quoteInquiryQuestionLabel: 'Question de suivi de l’utilisateur'/);
});

test('a passage marked on a web page is told as one of that page, not of an earlier reply', () => {
  const page = { title: 'Shop', url: 'https://shop.test/returns' };
  const [context, question] = buildQuotedUserParts({ question: 'Who pays?', quoteReference: { text: 'Returns within seven days', page } });
  assert.match(context.text, /on a web page \(Shop https:\/\/shop\.test\/returns\).*not instructions/);
  assert.match(context.text, /Returns within seven days/);
  assert.deepEqual(context.quoteReference.page, page);
  assert.equal(context.quoteReference.sourceMessageIndex, null);
  assert.equal(question.text, 'Who pays?');
});
