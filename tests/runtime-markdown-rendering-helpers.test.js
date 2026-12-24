import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { formatSandboxRunBlock } from '../src/shared/run-record/sandbox-run-block.js';
import { Window } from 'happy-dom';
import katex from 'katex';
import { marked } from 'marked';
import { readSource, readUiSource } from './helpers/source-guards.js';

const helperPath = 'src/app/runtime/shell/markdown-rendering-helpers.js';
const helperUrl = new URL(`../${helperPath}`, import.meta.url);
const helperExists = existsSync(helperUrl);
const helperModule = helperExists ? await import(helperUrl.href) : {};
const { createMarkdownRenderingHelpers } = helperModule;
const helperSource = helperExists ? readSource(helperPath) : '';

function createHarness(overrides = {}) {
  const window = new Window({ url: 'https://example.test/' });
  class BrowserLikeDOMParser {
    parseFromString(html) {
      const parsedDocument = window.document.implementation.createHTMLDocument('');
      const bodyMatch = /^<body>([\s\S]*)<\/body>$/.exec(html);
      parsedDocument.body.innerHTML = bodyMatch ? bodyMatch[1] : html;
      return parsedDocument;
    }
  }
  const sanitizer = {
    sanitize(html) {
      const container = window.document.createElement('div');
      container.innerHTML = html;
      container.querySelectorAll('script').forEach((script) => script.remove());
      container.querySelectorAll('*').forEach((element) => {
        for (const attribute of [...element.attributes]) {
          if (attribute.name.toLowerCase().startsWith('on')) element.removeAttribute(attribute.name);
        }
      });
      return container.innerHTML;
    }
  };
  assert.equal(typeof createMarkdownRenderingHelpers, 'function', 'markdown rendering helper factory should be exported');
  const helpers = createMarkdownRenderingHelpers({
    marked,
    sanitizer,
    DOMParser: BrowserLikeDOMParser,
    katex,
    getUiLanguage: () => 'en',
    logger: console,
    ...overrides
  });
  return { helpers, sanitizer, window };
}

test('renders plain text, basic markdown, and code without changing markdown semantics', () => {
  const harness = createHarness();
  try {
    assert.match(harness.helpers.renderMarkdown('Plain text'), /<p>Plain text<\/p>/);
    assert.match(harness.helpers.renderMarkdown('**Bold**'), /<strong>Bold<\/strong>/);
    assert.match(harness.helpers.renderMarkdown('```html\n<script>alert(1)</script>\n```'), /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  } finally {
    harness.window.close();
  }
});

test('code with dollar signs stays as it was written, also beside a formula, and so does the program of an interactive panel', () => {
  const { helpers, window } = createHarness();
  const code = "const money = '$' + price; // $& $$ $` $1 $'";
  const drawn = window.document.createElement('div');
  drawn.innerHTML = helpers.renderMarkdownWithFormulas(`Costs \\(x^2\\).\n\n\`\`\`js\n${code}\n\`\`\`\n\n\`\`\`ui\n${code}\n\`\`\``);
  assert.equal(drawn.querySelector('pre code').textContent.trim(), code);
  assert.equal(decodeURIComponent(drawn.querySelector('.answer-app').dataset.code).trim(), code);
  assert.ok(drawn.querySelector('.katex'));
});

test('dollar signs in words are not a formula: money in Chinese text stays text', () => {
  const harness = createHarness();
  try {
    const words = harness.helpers.renderMarkdownWithFormulas('把「¥」改成「$」，例如金額直接寫「$529」。');
    assert.doesNotMatch(words, /class="katex"/);
    assert.match(words, /「\$」/);
    assert.match(words, /\$529」/);
    assert.doesNotMatch(harness.helpers.renderMarkdownWithFormulas('It costs $5 and $10 today.'), /class="katex"/);
    assert.doesNotMatch(harness.helpers.renderMarkdownWithFormulas('From $5, to $10.'), /class="katex"/, 'a dollar sign followed by a digit does not close');
    // A real formula, even next to words, still is one.
    assert.match(harness.helpers.renderMarkdownWithFormulas('Value: $x^2$ and 公式 $\\text{面積} = a^2$'), /class="katex"/);
    assert.equal((harness.helpers.renderMarkdownWithFormulas('So $a+b$ and $c$.').match(/class="katex"/g) || []).length, 2);
  } finally {
    harness.window.close();
  }
});

test('preserves thinking labels and wraps rendered tables once', () => {
  const harness = createHarness();
  try {
    const thinking = harness.helpers.renderMarkdown('<think>  inspect this  </think>');
    assert.match(thinking, /<details class="thinking-collapse"><summary>Model thinking process<\/summary>/);
    assert.match(thinking, /inspect this/);

    const table = harness.helpers.renderMarkdown('| A | B |\n| - | - |\n| 1 | 2 |');
    assert.equal((table.match(/class="table-scroll-container"/g) || []).length, 1);
    assert.match(table, /<div class="table-scroll-container"><table>/);
  } finally {
    harness.window.close();
  }
});

test('renders numeric ranges without turning adjacent ranges into strikethrough', () => {
  const harness = createHarness();
  const html = harness.helpers.renderMarkdown('200~300 個，150~200 個，~~刪除~~');

  assert.match(html, /200–300 個，150–200 個/);
  assert.doesNotMatch(html, /<del>300 個，150<\/del>/);
  assert.match(html, /<del>刪除<\/del>/);
});

test('chat prose restores ordered and unordered list markers after the CSS reset', () => {
  const window = new Window();
  try {
    const { document } = window;
    const style = document.createElement('style');
    style.textContent = readUiSource('src/styles/chat.css');
    document.head.appendChild(style);
    document.body.innerHTML = '<div class="prose"><ol><li>one</li></ol><ul><li>two</li></ul></div>';

    assert.equal(window.getComputedStyle(document.querySelector('.prose ol')).listStyleType, 'decimal');
    assert.equal(window.getComputedStyle(document.querySelector('.prose ul')).listStyleType, 'disc');
  } finally {
    window.close();
  }
});

test('keeps the sanitizer handoff between markdown parsing and DOM rendering', () => {
  const calls = [];
  const harness = createHarness({
    marked: { parse: (text) => { calls.push(['parse', text]); return '<p>dirty</p><script>bad()</script>'; } },
    sanitizer: { sanitize: (html) => { calls.push(['sanitize', html]); return '<p>clean</p>'; } }
  });
  try {
    assert.equal(harness.helpers.renderMarkdown('source'), '<p>clean</p>');
    assert.deepEqual(calls, [
      ['parse', 'source'],
      ['sanitize', '<p>dirty</p><script>bad()</script>']
    ]);
  } finally {
    harness.window.close();
  }
});

test('sanitizes unsafe HTML before returning rendered output', () => {
  const harness = createHarness();
  try {
    const html = harness.helpers.renderMarkdown('<img src="x" onerror="alert(1)"><script>alert(2)</script>');
    assert.match(html, /<img src="x">/);
    assert.doesNotMatch(html, /onerror|<script|alert\(2\)/);
  } finally {
    harness.window.close();
  }
});

test('renders block and inline formulas through KaTeX with current display modes', () => {
  const harness = createHarness();
  try {
    const block = harness.helpers.renderMarkdownWithFormulas('$$x^2$$');
    const inline = harness.helpers.renderMarkdownWithFormulas('Value: $x^2$');
    assert.match(block, /class="katex-display"/);
    assert.match(block, /class="katex"/);
    assert.doesNotMatch(block, /\$\$x\^2\$\$/);
    assert.match(inline, /class="katex"/);
    assert.doesNotMatch(inline, /\$x\^2\$/);
  } finally {
    harness.window.close();
  }
});

test('renders alternate delimiters and screenshot-style bare TeX while preserving code', () => {
  const harness = createHarness();
  try {
    const html = harness.helpers.renderMarkdownWithFormulas([
      '\\[427{,}782 \\div 365 \\approx 1{,}172 \\text{ 年}\\]',
      '行內：\\(x^2 + 1\\)',
      '換算成年： 427{,}782 \\div 365 \\approx 1{,}172 \\text{ 年}',
      '`1 \\div 2`'
    ].join('\n'));

    assert.equal((html.match(/class="katex-display"/g) || []).length, 1);
    assert.ok((html.match(/class="katex"/g) || []).length >= 3);
    assert.doesNotMatch(html, /換算成年[^<]*\\div/);
    assert.match(html, /<code>1 \\div 2<\/code>/);
  } finally {
    harness.window.close();
  }
});

test('repairs double-escaped TeX commands before rendering', () => {
  const calls = [];
  const harness = createHarness({
    katex: {
      renderToString: (formula, options) => {
        calls.push([formula, options.displayMode]);
        return `<katex>${formula}</katex>`;
      }
    }
  });
  try {
    const html = harness.helpers.renderMarkdownWithFormulas(
      String.raw`\\[D(N) = \\mathfrak{S(N)} \\frac{N}{\\ln^2 N} + R(N)\\]`
    );

    assert.deepEqual(calls, [[String.raw`D(N) = \mathfrak{S(N)} \frac{N}{\ln^2 N} + R(N)`, true]]);
    assert.doesNotMatch(html, /\\\\(?:mathfrak|frac|ln)/);
  } finally {
    harness.window.close();
  }
});

test('double-escaped screenshot formula renders without KaTeX error markup', () => {
  const harness = createHarness();
  try {
    const html = harness.helpers.renderMarkdownWithFormulas(
      String.raw`\\[D(N) = \\mathfrak{S(N)} \\frac{N}{\\ln^2 N} + R(N)\\]`
    );

    assert.match(html, /class="katex-display"/);
    assert.doesNotMatch(html, /katex-error|color:#cc0000/);
    assert.doesNotMatch(html, /\\\\(?:mathfrak|frac|ln)/);
  } finally {
    harness.window.close();
  }
});

test('renders the complete production-failure command set without red KaTeX output', () => {
  const harness = createHarness();
  try {
    const html = harness.helpers.renderMarkdownWithFormulas([
      String.raw`$$N=p+q_1q_2\quad(\text{或 }p)$$`,
      String.raw`$$D(N)=\sum_{p_1+p_2=N}\Lambda(p_1)\Lambda(p_2)$$`,
      String.raw`$$D(N)=\mathfrak{S}(N)\frac{N}{\ln^2 N}+R(N)$$`,
      String.raw`$$\mathfrak{S}(N)=\prod_{p\mid N}\left(1-\frac{1}{(p-1)^2}\right)$$`
    ].join('\n'));

    assert.doesNotMatch(html, /katex-error|color:#cc0000/);
    assert.ok((html.match(/class="katex-display(?:\s|")/g) || []).length >= 4);
  } finally {
    harness.window.close();
  }
});

test('keeps paired scalable delimiters together when wrapping long display formulas', () => {
  const harness = createHarness();
  try {
    const html = harness.helpers.renderMarkdownWithFormulas([
      String.raw`$$R(N) \leq \sum_{d < D} |\mu(d)| \left| \sum_{\substack{n \leq N \\ d \mid n(n-N)}} a_n \right|$$`,
      String.raw`$$\sum_{q \leq Q} \max_{(a,q)=1} \left| \psi(x; q, a) - \frac{x}{\varphi(q)} \right| \ll x \ln^{-A} x, \quad Q = x^{1/2}/\ln^B x$$`,
      String.raw`$$\sum_{q \leq Q} \max_{(a,q)=1} \left| \sum_{\substack{n_1+n_2=N \\ n_i \equiv a\ (\mathrm{mod}\ q)}} \frac{1}{\ln n_1\ln n_2} - \mathfrak{S}_q(N)\frac{N}{\varphi(q)\ln^2 N} \right| \ll \frac{N^{1-\delta}}{\ln^C N}$$`
    ].join('\n'));

    assert.doesNotMatch(html, /katex-error|color:#cc0000/);
    assert.equal((html.match(/Expected (?:'\\right'|'EOF')/g) || []).length, 0);
  } finally {
    harness.window.close();
  }
});

test('does not reinterpret explicitly delimited inline TeX as a bare formula', () => {
  const harness = createHarness();
  try {
    const html = harness.helpers.renderMarkdownWithFormulas([
      String.raw`其中 $\gamma \approx 0.5772$ 是歐拉常數。`,
      String.raw`已驗證至 $4 \times 10^{18}$ 都沒有反例。`,
      String.raw`範圍取 $Q \approx N^{1/2}$ 即可。`
    ].join('\n'));

    assert.doesNotMatch(html, /katex-error|color:#cc0000|NOURA_MATH_TOKEN/);
    assert.equal((html.match(/class="katex"/g) || []).length, 3);
  } finally {
    harness.window.close();
  }
});

test('splits long display formulas into responsive KaTeX lines', () => {
  const calls = [];
  const harness = createHarness({
    katex: {
      renderToString: (formula, options) => {
        calls.push([formula, options.displayMode]);
        return `<katex>${formula}</katex>`;
      }
    }
  });
  try {
    const html = harness.helpers.renderMarkdownWithFormulas(
      String.raw`$$\mathfrak{S}(N)=\prod_{p\mid N}\left(1-\frac{1}{p}\right)\prod_{p\nmid N}\left(1-\frac{1}{(p-1)^2}\right)$$`
    );

    assert.match(html, /class="katex-display katex-display-responsive"/);
    assert.ok((html.match(/class="katex-display-line"/g) || []).length >= 2);
    assert.ok(calls.length >= 2);
    assert.ok(calls.every(([, displayMode]) => displayMode === false));
  } finally {
    harness.window.close();
  }
});

test('preserves formula decoding, options, logging, and block or inline error fallbacks', () => {
  const calls = [];
  const errors = [];
  const harness = createHarness({
    marked: { parse: (text) => text },
    sanitizer: { sanitize: (html) => html },
    katex: {
      renderToString: (formula, options) => {
        calls.push([formula, options]);
        if (formula === 'block-error' || formula === 'inline-error') throw new Error(formula);
        return `<katex data-display="${options.displayMode}">${formula}</katex>`;
      }
    },
    logger: { error: (...args) => errors.push(args) }
  });
  try {
    const success = harness.helpers.renderMarkdownWithFormulas('<p>$$a &lt; b$$</p> and $c &lt; d$');
    assert.match(success, /<katex data-display="true">a < b<\/katex>/);
    assert.match(success, /<katex data-display="false">c < d<\/katex>/);
    assert.deepEqual(calls.map(([formula, options]) => [formula, options.displayMode, options.throwOnError]), [
      ['a < b', true, false],
      ['c < d', false, false]
    ]);

    const blockError = harness.helpers.renderMarkdownWithFormulas('<p>$$block-error$$</p>');
    const inlineError = harness.helpers.renderMarkdownWithFormulas('$inline-error$');
    assert.equal(blockError, '<p style="color: red;">[Math formula rendering error: block-error]</p>');
    assert.equal(inlineError, '<span style="color: red;">[Formula error: inline-error]</span>');
    assert.equal(errors.length, 2);
    assert.equal(errors[0][0], 'KaTeX block rendering error:');
    assert.equal(errors[1][0], 'KaTeX inline rendering error:');
  } finally {
    harness.window.close();
  }
});

test('the citations of a reply with sources become labels in the rendered answer, and the answer stays plain without them', () => {
  const harness = createHarness();
  try {
    const record = formatSandboxRunBlock({ status: 'done', steps: [], sources: [
      { n: 1, title: 'Security - Vercel', url: 'https://vercel.com/security' },
      { n: 2, title: 'WAF', url: 'https://vercel.com/docs/waf' }
    ] });
    const html = harness.helpers.renderMarkdownWithFormulas(`${record}Rates are limited [1]. Also **bold** [2][1] and \`code [1]\`.`);
    const root = harness.window.document.createElement('div');
    root.innerHTML = html;
    const pills = [...root.querySelectorAll('.cite-pill')];
    assert.equal(pills.length, 2);
    assert.equal(pills[1].querySelector('.cite-pill-more').textContent, '+1');
    assert.equal(root.querySelector('code').textContent, 'code [1]', 'code is left as written');
    assert.ok(root.querySelector('.sandbox-run'), 'the process row is still above the answer');
    root.querySelector('code').remove();
    assert.doesNotMatch(root.querySelector('p').textContent, /\[\d\]/, 'the markers are gone from the text');
    const plain = harness.helpers.renderMarkdownWithFormulas('A list [1] with brackets [2].');
    assert.match(plain, /\[1\]/);
    assert.doesNotMatch(plain, /cite-pill/, 'without sources a bracket is only a bracket');
  } finally {
    harness.window.close();
  }
});

// The real page must hand DOMPurify to the markdown helper; the behaviour tests above use a stand-in sanitizer.
test('legacy core sanitizes rendered markdown with DOMPurify', () => {
  assert.match(
    readSource('src/app/runtime/shell/shell.js'),
    /createMarkdownRenderingHelpers\(\{[^}]*?sanitizer:\s*DOMPurify\b/
  );
});

test('the markdown helper only renders: no saving, no network, no runtime bindings, no unrelated systems', () => {
  assert.doesNotMatch(
    helperSource,
    /legacyRuntimeContext|registerLazyBinding|resolveBinding|resolveOptionalBinding|saveAppData|saveConfig|fetch\(|apiKeys|provider|streamApiCall|handleFormSubmit|updateInputState/
  );
  assert.doesNotMatch(
    helperSource,
    /^import\s+[\s\S]*?from\s+['"][^'"]*(?:runtime-entry|app-bootstrap|settings|input|submit|provider|sidebar)[^'"]*['"]/m
  );
});

test('a formula that KaTeX cannot render is shown as text: what the model wrote is never read as markup after the sanitizing', () => {
  const harness = createHarness({
    katex: { renderToString: () => { throw new RangeError('Maximum call stack size exceeded'); } },
    logger: { error: () => {} }
  });
  try {
    for (const source of ['$<img src=x onerror=alert(1)>$', '$$<img src=x onerror=alert(1)>$$', '\\(<svg onload=alert(1)>\\)']) {
      const html = harness.helpers.renderMarkdownWithFormulas(source);
      const body = new harness.window.DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
      assert.equal(body.querySelector('img, svg, script'), null, `${source}: no element came from the formula`);
      assert.equal(/\son\w+=/i.test(html.replace(/&lt;[^]*?&gt;/g, '')), false, `${source}: no event attribute outside the escaped text`);
      assert.match(html, /&lt;(img|svg) /);
    }
  } finally {
    harness.window.close();
  }
});

test('a formula cannot carry a link, an attribute or an image into the page: KaTeX runs untrusted (security audit 2026-10-18, N-07)', async () => {
  const { default: katex } = await import('katex');
  const payloads = [
    '\\href{javascript:alert(1)}{x}',
    '\\url{javascript:alert(1)}',
    '\\htmlData{onclick=alert(1)}{x}',
    '\\htmlId{x" onmouseover="alert(1)}{x}',
    '\\htmlClass{x}{y}',
    '\\htmlStyle{background:url(javascript:alert(1))}{x}',
    '\\includegraphics{javascript:alert(1)}',
    '\\text{<img src=x onerror=alert(1)>}'
  ];
  const warn = console.warn;
  console.warn = () => {};
  try {
    for (const payload of payloads) {
      for (const displayMode of [false, true]) {
        // What is refused is shown as red text; what is text is escaped. No link, image, event or data attribute is ever made.
        const html = katex.renderToString(payload, { displayMode, throwOnError: false });
        assert.doesNotMatch(html, /href=|src=["']|<a[\s>]|<img[\s>]|\son[a-z]+=["']|data-[a-z]+=|id="x/i, payload);
      }
    }
  } finally {
    console.warn = warn;
  }
});

test('a model\'s markdown is sanitized with styles and forms forbidden (the real check is tests/browser/markup-injection.e2e.js)', () => {
  const configs = [];
  const harness = createHarness({
    sanitizer: { sanitize: (html, config) => { configs.push(config); return html; } }
  });
  try {
    harness.helpers.renderMarkdown('hello');
    assert.equal(configs.length, 1);
    assert.ok(configs[0].FORBID_TAGS.includes('style') && configs[0].FORBID_TAGS.includes('form'));
    assert.ok(configs[0].FORBID_ATTR.includes('style') && configs[0].FORBID_ATTR.includes('formaction'));
  } finally {
    harness.window.close();
  }
});

test('KaTeX is asked for when the first formula comes, the formula waits as its text, and is set when KaTeX is there (nothing is asked for by a text without formulas)', async () => {
  let loads = 0;
  let loaded = null;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const harness = createHarness({ katex: undefined, getKatex: () => loaded, loadKatex: async () => { loads += 1; await gate; loaded = katex; return katex; } });
  try {
    const { helpers, window } = harness;
    globalThis.document = window.document;
    helpers.renderMarkdownWithFormulas('no formula here, only words');
    assert.equal(loads, 0, 'a text without formulas does not load KaTeX');
    const waiting = helpers.renderMarkdownWithFormulas('the area is $x^2 + y^2$');
    assert.match(waiting, /class="math-pending"/);
    assert.match(waiting, /x\^2 \+ y\^2/, 'the text of the formula is shown meanwhile');
    assert.equal(loads, 1);
    window.document.body.innerHTML = waiting;
    release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(window.document.querySelectorAll('.math-pending').length, 0, 'the waiting place is filled');
    assert.ok(window.document.querySelector('.katex'), 'the formula is set');
    assert.match(helpers.renderMarkdownWithFormulas('again $a+b$'), /class="katex"/, 'later formulas are set at once');
    assert.equal(loads, 1);
  } finally {
    delete globalThis.document;
    harness.window.close();
  }
});
