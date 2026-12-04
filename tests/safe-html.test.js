import assert from 'node:assert/strict';
import test from 'node:test';

import { html, raw, escapeText, SafeHtml } from '../src/app/ui/dom/safe-html.js';

test('every value put into a template is escaped, in text and in a quoted attribute', () => {
  const evil = '<img src=x onerror="alert(1)"> & \'quote\' `tick`';
  const out = String(html`<p title="${evil}">${evil}</p>`);
  assert.equal(out.includes('<img'), false);
  assert.equal(out.includes('onerror="'), false);
  assert.match(out, /^<p title="&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt; &amp; &#39;quote&#39; &#96;tick&#96;">/);
  assert.equal(escapeText(undefined), '');
  assert.equal(escapeText(0), '0');
});

test('markup made by html or marked raw goes in as it is, and a template can hold a template', () => {
  const item = (name) => html`<li>${name}</li>`;
  assert.equal(String(html`<ul>${['<a>', 'b'].map(item)}</ul>`), '<ul><li>&lt;a&gt;</li><li>b</li></ul>');
  assert.equal(String(html`<b>${raw('<i>x</i>')}</b>`), '<b><i>x</i></b>');
  assert.ok(html`x` instanceof SafeHtml);
});

test('nothing, false and null are nothing; a number and zero are text; a text that looks like markup made by html is only text', () => {
  assert.equal(String(html`[${null}${undefined}${false}${0}${'<b>'}]`), '[0&lt;b&gt;]');
  assert.equal(String(html`${'<b>x</b>'}`), '&lt;b&gt;x&lt;/b&gt;');
});

test('a user text that is the name of a property of every object stays text', () => {
  assert.equal(String(html`${'__proto__'}${'constructor'}`), '__proto__constructor');
});
