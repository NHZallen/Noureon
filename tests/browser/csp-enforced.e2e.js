import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after, before } from 'node:test';

import { closeSettings, openSettings } from '../helpers/browser/app.js';
import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// The content security policy that the app enforces on every host of its own (vercel.json), in a real browser: the page is served with exactly that header, a person
// goes through the main flow (sign up, key, settings, a reply with formulas, code, a file and a small app, a PowerPoint download that embeds fonts with
// WebAssembly) and nothing may be blocked. The same run without 'wasm-unsafe-eval' must be caught, or "nothing was blocked" would prove nothing.

const dist = new URL('../../dist/', import.meta.url).pathname;
const vercel = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
const enforced = vercel.headers.find((rule) => rule.source === '/(.*)' && rule.missing?.some((condition) => condition.value === 'run.noureon.com'))
  .headers.find((header) => header.key === 'Content-Security-Policy').value;

let browser;
before(async () => { browser = await launchBrowser(); }, { timeout: 60_000 });
after(async () => { await browser?.close(); });

const sse = (payload) => `data: ${JSON.stringify(payload)}\n\n`;
const REPLY = 'Here is **bold**, math $x^2$, a file and code:\n\n````file deck.pptx\n# 標題\n\n- 項目一\n- Item two\n\n---\n\n# 第二頁\n\n你好世界\n````\n\n```js\nlet a = 1;\n```\n\n```ui\nconst [n, setN] = useState(4);\n<Card><Stepper label="People" value={n} onChange={setN} /><Big label="Each" value={3680 / n} /></Card>\n```\n';

// Runs the flow under `policy` and returns what the browser blocked.
const blockedUnder = async (policy, { opensApps = true } = {}) => {
  const site = await serveDist(dist, { headers: { 'Content-Security-Policy': policy } });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await context.addInitScript(() => {
      window.__blocked = [];
      document.addEventListener('securitypolicyviolation', (event) => window.__blocked.push(`${event.effectiveDirective} ${event.blockedURI}`));
    });
    await context.route((url) => !url.href.startsWith(site.url) && !url.href.startsWith('data:') && !url.href.startsWith('blob:'), (route) => route.abort());
    await context.route('https://openrouter.ai/**', async (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      if (request.url().includes('/decisions')) return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: '{}' });
      return route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' },
        body: sse({ choices: [{ delta: { content: REPLY } }] }) + sse({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + 'data: [DONE]\n\n'
      });
    });
    const page = await context.newPage();
    await page.goto(site.url, { waitUntil: 'networkidle' });
    await page.fill('#username-input', 'tester');
    await page.fill('#password-input', 'correct horse battery');
    await page.click('#register-btn');
    await page.waitForSelector('#app-container.visible');
    await page.click('#close-latest-update-modal-btn');

    await openSettings(page);
    for (const section of ['model-management', 'user', 'memory']) {
      await page.locator(`#settings-nav [data-section="${section}"]`).click().catch(() => {});
    }
    await page.locator('#settings-nav [data-section="model-management"]').click();
    const key = page.locator('#openrouter-api-key-input-all');
    await key.click();
    await key.pressSequentially('sk-or-test-key', { delay: 10 });
    await page.waitForFunction(() => document.querySelector('#openrouter-api-key-input-all')?.dataset.apiKeyState === 'masked', null, { timeout: 10_000 });
    await closeSettings(page);
    await page.click('#model-picker-btn');
    await page.getByText('OpenRouter · Vision', { exact: false }).first().click();
    // The choice is written a moment after the click; a reload in that very moment is faster than any person.
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('#app-container.visible');
    await page.waitForFunction(() => document.querySelector('#message-input') && !document.querySelector('#message-input').disabled);

    await page.fill('#message-input', 'make a deck');
    await page.click('#submit-btn');
    await page.locator('[data-file-action="download"]').first().waitFor({ timeout: 20_000 });
    if (opensApps) {
      // The small app of the reply: a worker with an engine in WebAssembly, and a press on it goes there and back.
      await page.locator('.answer-app[data-state="open"]').waitFor({ timeout: 20_000 });
      await page.locator('.answer-app .aa-stepper button').last().click();
      await page.waitForFunction(() => document.querySelector('.answer-app .aa-value')?.textContent === '736', null, { timeout: 5000 });
    }
    await page.locator('[data-file-action="preview"]').first().click();
    await page.locator('[class*="ac-file-preview"]').first().waitFor();
    await page.locator('[class*="ac-file-preview-close"]').first().click();
    const download = page.waitForEvent('download', { timeout: 30_000 });
    await page.locator('[data-file-action="download"]').first().click();
    assert.equal((await download).suggestedFilename(), 'deck.pptx');
    await page.waitForTimeout(1000);
    return await page.evaluate(() => window.__blocked);
  } finally {
    await context.close();
    await site.close();
  }
};

test('the policy the app enforces blocks nothing in the main flow, including a PowerPoint download that uses WebAssembly', async () => {
  assert.deepEqual(await blockedUnder(enforced), []);
});

test('the same flow is caught when the policy lacks what the page needs (the check can fail)', async () => {
  const blocked = await blockedUnder(enforced.replace("'wasm-unsafe-eval' ", ''), { opensApps: false });
  assert.ok(blocked.some((entry) => entry.startsWith('script-src wasm-eval')), `expected a wasm-eval violation, got ${JSON.stringify(blocked)}`);
});
