// The work of showing a streaming answer, in a real browser with the processor slowed four times (about a phone). `node scripts/perf/reply/stream-render.mjs`
import { build } from 'vite';
import { launchBrowser } from '../../../tests/helpers/browser/launch.js';

const root = new URL('../../../', import.meta.url).pathname;
const built = await build({ root, configFile: false, logLevel: 'error', build: { write: false, minify: true, lib: { entry: `${root}scripts/perf/reply/stream-entry.js`, formats: ['iife'], name: 'StreamEntry' } } });
const code = (Array.isArray(built) ? built : [built]).flatMap((entry) => entry.output).find((chunk) => chunk.type === 'chunk').code;
const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  await page.setContent('<!doctype html><body></body>');
  await page.addScriptTag({ content: code });
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  console.log(JSON.stringify(await page.evaluate(() => window.run()), null, 1));
} finally {
  await browser.close();
}
