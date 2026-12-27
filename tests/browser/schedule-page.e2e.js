import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test, { after, before } from 'node:test';

import { launchBrowser } from '../helpers/browser/launch.js';
import { serveDist } from '../helpers/browser/serve-dist.js';

// The page of the scheduled tasks as it is BUILT, on a computer and on a phone: its style files are parts of their own that are loaded when it is first opened, and the build once left the first of them out
// (2026-12-27: `import(a).then(() => import(b))` in the page, right on the dev server, wrong on the site). What is looked at here is what each file gives.

const dist = new URL('../../dist/', import.meta.url).pathname;
let site;
let browser;

before(async () => {
  assert.ok(existsSync(`${dist}index.html`), 'dist/ is missing: run `npm run build` first');
  site = await serveDist(dist);
  browser = await launchBrowser();
}, { timeout: 60_000 });
after(async () => {
  await browser?.close();
  await site?.close();
});

const opened = async (viewport) => {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const problems = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  await context.route((url) => !url.href.startsWith(site.url) && !url.href.startsWith('data:') && !url.href.startsWith('blob:'), (route) => route.abort());
  await page.goto(site.url, { waitUntil: 'networkidle' });
  await page.fill('#username-input', 'planner');
  await page.fill('#password-input', 'correct horse battery');
  await page.click('#register-btn');
  await page.waitForSelector('#app-container.visible');
  await page.click('#close-latest-update-modal-btn');
  await page.evaluate(() => document.getElementById('open-schedules-btn').click());
  await page.waitForSelector('.sch');
  await page.locator('.sch .pj-head .has-label').click();
  await page.waitForSelector('.sch-editor');
  // (It has come in: it grows a little while it does.)
  await page.waitForTimeout(450);
  const box = (selector) => page.evaluate((wanted) => { const { left, right, top, bottom, width, height } = document.querySelector(wanted).getBoundingClientRect(); return { left, right, top, bottom, width, height, middle: (top + bottom) / 2 }; }, selector);
  const style = (selector, name) => page.evaluate(([wanted, property]) => getComputedStyle(document.querySelector(wanted))[property], [selector, name]);
  return { context, page, problems, box, style };
};

test('on a computer: the arrow stands where it does in the projects, and the dialog has all of its styles', async () => {
  const { context, page, problems, box, style } = await opened({ width: 1440, height: 900 });
  try {
    const sheet = await box('.sch-editor');
    assert.equal(Math.round(sheet.width), 680);
    // schedule.css: the rows spread over the width, the field for the words fills its box.
    const row = await box('.sch-group .sch-row');
    const pick = await box('.sch-group .sch-pick');
    assert.ok(row.right - pick.right < 16, 'what is chosen stands at the right end of its row');
    const prompt = await box('.sch-prompt');
    const field = await box('.sch-prompt-input');
    assert.ok(Math.abs(prompt.width - field.width) < 4 && Math.abs(prompt.height - field.height) < 4);
    assert.equal(await style('.sch-prompt-input', 'resize'), 'none');
    // schedule-wide.css: what is folded away, the switch, the buttons at the foot.
    await page.click('.sch-fold');
    assert.equal(await style('.sch-advanced .sch-row', 'borderTopStyle'), 'solid');
    const knob = await box('.sch-switch');
    assert.ok(knob.width > 30 && knob.height > 18);
    const foot = await box('.sch-foot');
    const make = await box('.sch-foot .sch-save');
    assert.ok(foot.right - make.right < 24 && make.left > foot.left + 400, 'the buttons stand at the right end of the foot');
    assert.notEqual(await style('.sch-foot .sch-save', 'backgroundColor'), 'rgba(0, 0, 0, 0)');
    assert.equal(Math.round((await box('.sch-editor')).top), Math.round(sheet.top), 'it grows downwards only');
    // It goes out once: what is left of it only fades, it does not go, come back half seen and fade (Allen's recording of 14:26, 2026-12-27).
    const seen = await page.evaluate(() => new Promise((done) => {
      const steps = [];
      const start = performance.now();
      document.querySelector('.sch-editor .sch-head > .pj-round').click();
      const look = () => {
        const copy = document.querySelector('.pj-backdrop[data-ghost]');
        if (!copy && (steps.length || performance.now() - start > 3000)) { done(steps); return; }
        if (!copy) { requestAnimationFrame(look); return; }
        steps.push([Number(getComputedStyle(copy).opacity), Number(getComputedStyle(copy.querySelector('.pj-sheet')).opacity)]);
        requestAnimationFrame(look);
      };
      look();
    }));
    assert.ok(seen.length > 1 && seen[0][0] > 0.4 && seen[0][1] > 0.4, `the first picture is the dialog as it was: ${JSON.stringify(seen)}`);
    for (const part of [0, 1]) assert.ok(seen.every((step, at) => !at || step[part] <= seen[at - 1][part] + 0.001), JSON.stringify(seen));
    await page.waitForFunction(() => !document.querySelector('.sch-editor:not([data-ghost] *)'));
    const arrow = await box('.sch .pj-head > .pj-round');
    assert.equal(await style('.sch .sch-cards', 'display'), 'grid');
    await page.click('.sch .pj-head > .pj-round');
    await page.waitForFunction(() => !document.querySelector('.sch'));
    await page.evaluate(() => (document.getElementById('open-projects-btn') || document.querySelector('[data-lang-key-title="pjEntry"]')).click());
    await page.waitForSelector('.pj.is-list');
    await page.waitForTimeout(400);
    const other = await box('.pj.is-list .pj-head > .pj-round');
    assert.deepEqual([Math.round(arrow.left), Math.round(arrow.middle)], [Math.round(other.left), Math.round(other.middle)]);
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
});

test('on a phone: the editor is a page whose groups are filled and whose rows are spread', async () => {
  const { context, problems, box, style } = await opened({ width: 390, height: 844 });
  try {
    assert.equal(Math.round((await box('.sch-editor')).width), 390);
    assert.notEqual(await style('.sch-group', 'backgroundColor'), 'rgba(0, 0, 0, 0)');
    const row = await box('.sch-group .sch-row');
    const value = await box('.sch-group .sch-value');
    assert.ok(row.right - value.right < 24);
    assert.ok((await box('.sch-switch')).width >= 40);
    assert.deepEqual(problems, []);
  } finally {
    await context.close();
  }
});
