// A message that asks for a browser in words (browser-intent.js) and the switch that follows (browser-agent-menu.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { asksForBrowser, opensASite, refusesBrowser } from '../src/app/runtime/browser-agent/browser-intent.js';

test('a request for a browser in any of the five languages is one; talk about a browser is not', () => {
  for (const yes of [
    '幫我開瀏覽器查一下機票', '請打開瀏覽器去看看', '用瀏覽器幫我訂位', '开浏览器搜一下', 'Open a browser and find flights', 'please use the browser to check this', 'Launch a real browser for me',
    'Ouvre le navigateur et cherche des vols', 'Открой браузер и найди рейсы', 'Abre el navegador y busca vuelos', 'use the browser agent',
    '開著瀏覽器給我用', '瀏覽器借我用一下', '把瀏覽器開著', 'keep the browser open for me', 'lend me a browser'
  ]) assert.equal(asksForBrowser(yes), true, yes);
  for (const no of [
    '', '這個網頁在瀏覽器裡打不開', 'which browser is faster?', '瀏覽器給我的感覺很慢', 'leave the browser alone', 'it works in the browser', 'Pourquoi mon navigateur est lent ?', 'Какой браузер лучше?', '¿Qué navegador es mejor?', 'Open the file and summarize it'
  ]) assert.equal(asksForBrowser(no), false, no);
  assert.equal(asksForBrowser(null), false);
});

test('with the agent on, a site to open or look at is a task for it, in the five languages, also for news; a sentence that only names a site is not', () => {
  for (const yes of [
    '打開推特看看有啥新聞', '开推特看看', '去 YouTube 看看有什麼新影片', '逛一下蝦皮', '看看我的 Gmail', '打開X', '上 IG 看一下', '打開 momo.com.tw', 'open Twitter and see what is new', 'check my gmail', 'Go to reddit',
    'open X', 'look at news.ycombinator.com', 'ouvre Twitter', 'va sur YouTube', 'открой твиттер', 'зайди на YouTube', 'abre Twitter', 'entra en Instagram'
  ]) assert.equal(opensASite(yes), true, yes);
  for (const no of ['', '推特是誰創辦的', '今天有什麼新聞', 'who owns Twitter?', '打開這個檔案', '畫一張 X 軸是時間的圖', 'open the file', 'write a tweet for me', '1+1', 'Combien coûte Netflix ?']) assert.equal(opensASite(no), false, no);
});

test('"do not use the browser" is heard', () => {
  for (const yes of ['不要用瀏覽器，直接回答', '別開瀏覽器', "don't use the browser", 'sans navigateur', 'без браузера', 'sin navegador']) assert.equal(refusesBrowser(yes), true, yes);
  for (const no of ['用瀏覽器', '我要你用瀏覽器', 'use the browser', '']) assert.equal(refusesBrowser(no), false, no);
});
