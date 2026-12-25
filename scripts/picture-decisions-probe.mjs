// Does a decision model choose the right photograph for an interactive panel, and how fast (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §27)? The very pages a search gave on
// 2026-12-25 go to our server, which makes the numbered sheets as it does for the page; each sheet is put to the decision models with the question of the page
// (src/app/runtime/decisions/picture-decisions.js). Prints what each chose and writes a page with the sheets, to look at.
//
//   OPENROUTER_API_KEY=… GEMINI_API_KEY=… node scripts/picture-decisions-probe.mjs          (one key is enough: the models of the other provider are left out)
//   --server https://api.noureon.com --origin https://noureon.com                            (the real site instead of the test site)

import { writeFileSync } from 'node:fs';
import { createDecisionService } from '../src/app/runtime/decisions/decision-client.js';
import { DECISION_MODELS } from '../src/app/runtime/decisions/decision-model-list.js';
import { buildPictureDecisionRequest, parsePictureDecisionResponse } from '../src/app/runtime/decisions/picture-decisions.js';

const option = (name, otherwise) => { const at = process.argv.indexOf(`--${name}`); return at > 0 ? process.argv[at + 1] : otherwise; };
const SERVER = option('server', 'https://api-staging.noureon.com');
const ORIGIN = option('origin', 'https://staging.noureon.com');
const OUT = option('out', 'picture-decisions.html');
const KEYS = { openrouter: process.env.OPENROUTER_API_KEY || '', gemini: process.env.GEMINI_API_KEY || '' };

const wiki = (language, name) => `https://${language}.wikipedia.org/wiki/${encodeURIComponent(name)}`;
const SEARCHES = {
  '台北101 觀景台 外觀': ['https://www.taipei-101.com.tw/tw/observatory/feature/scenery', 'https://www.taipei-101.com.tw/en/observatory/cityview89', wiki('zh', '台北101'), 'https://taipei101observatory.com/zh/guide'],
  '龍山寺 台北': [wiki('zh', '艋舺龍山寺'), 'https://lungshan.org.tw/visit', 'https://taiwangods.moi.gov.tw/html/landscape_cn/1_0011.aspx?i=15', 'https://map.culture.tw/locations/17', 'https://www.taiwan.net.tw/m1.aspx?sNo=0001090&id=93'],
  '士林夜市': [wiki('zh', '士林夜市'), 'https://www.taiwan.net.tw/m1.aspx?sNo=0001090&id=154', wiki('zh-yue', '士林夜市'), 'https://izataiwan.com/articles/shilin-night-market'],
  '日月潭 南投': ['https://travel.nantou.gov.tw/attractions/sun-moon-lake', wiki('zh', '日月潭'), wiki('zh', '日月潭國家風景區'), 'https://taiwan.net.tw/m1.aspx?id=412&sNo=0001114'],
  'Girl with a Pearl Earring painting Vermeer': ['https://vermeer.gallery/paintings/girl-with-a-pearl-earring', 'https://commons.wikimedia.org/wiki/File:Johannes_Vermeer_(1632-1675)_-_The_Girl_With_The_Pearl_Earring_(1665).jpg'],
  'Sagrada Familia interior Barcelona': ['https://sagradafamilia.org.es/en/inside.html', 'https://visitsagradafamilia.org/es/interior', 'https://barcelona.com/barcelona-attractions/sagrada-familia/inside', wiki('en', 'Sagrada_Família')],
  'Shiba Inu dog': ['https://www.akc.org/dog-breeds/shiba-inu/', wiki('en', 'Shiba_Inu'), 'https://www.royalcanin.com/us/dogs/breeds/shiba-inu', 'https://www.dogfoodadvisor.com/breeds/shiba-inu/'],
  // None of these pages is about it: the right answer is no picture.
  'Eiffel Tower at night': [wiki('zh', '日月潭'), wiki('en', 'Shiba_Inu'), wiki('zh', '艋舺龍山寺')]
};
const from = (link) => Buffer.from(link.split('/').pop(), 'base64url').toString();

const models = DECISION_MODELS.filter((model) => KEYS[model.provider]);
if (!models.length) { console.error('Set OPENROUTER_API_KEY or GEMINI_API_KEY.'); process.exit(1); }

const sheets = await Promise.all(Object.entries(SEARCHES).map(async ([find, pages]) => {
  const began = Date.now();
  try {
    const response = await fetch(`${SERVER}/v1/pictures`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify({ words: find, candidates: pages.map((page) => ({ page, title: decodeURIComponent(page.split('/').pop()) })), most: 6, sheet: true }) });
    const { pictures = [], sheet = '' } = await response.json();
    return { find, pictures, sheet, ms: Date.now() - began, error: sheet ? '' : `HTTP ${response.status}, no sheet` };
  } catch (error) { return { find, pictures: [], sheet: '', ms: Date.now() - began, error: error.message }; }
}));

const page = [];
for (const { find, pictures, sheet, ms, error } of sheets) {
  console.log(`\n${find}: ${error || `${pictures.length} pictures, ${Math.round(sheet.length / 1024)} KB, ${ms} ms`}`);
  if (error) continue;
  pictures.forEach((one, i) => console.log(`   ${i + 1} ${from(one.link).slice(0, 130)}`));
  const lines = await Promise.all(models.map(async (model) => {
    let said = '';
    const service = createDecisionService({ getApiKey: (provider) => KEYS[provider], getModel: () => model.id, fetchImpl: async (...args) => { const response = await fetch(...args); const text = await response.text(); said = `HTTP ${response.status} ${text}`; return { ok: response.ok, status: response.status, json: async () => JSON.parse(text) }; } });
    const began = Date.now();
    const answer = await service.ask(buildPictureDecisionRequest, parsePictureDecisionResponse, { find, titles: pictures.map((one) => one.title), sheet }, { timeoutMs: 20_000 });
    const took = Date.now() - began;
    if (!answer) return `${model.id} (${model.provider}): NO ANSWER, ${took} ms, ${said.slice(0, 400)}`;
    const { answers } = JSON.parse(said.replace(/^HTTP \d+ /, ''));
    return `${model.id} (${model.provider}): ${answer.fit.map((at) => at + 1).join(', ') || 'none'}   ${took} ms   shows ${pictures.map((_one, i) => Number(answers[`shows_${i + 1}`]?.noul ?? NaN).toFixed(2)).join(' ')}   best ${pictures.map((_one, i) => Number(answers.best?.probabilities?.[`picture_${i + 1}`] ?? NaN).toFixed(2)).join(' ')}`;
  }));
  lines.forEach((line) => console.log(`   ${line}`));
  page.push(`<h2>${find}</h2><img src="data:image/jpeg;base64,${sheet}"><pre>${lines.join('\n').replace(/</g, '&lt;')}</pre>`);
}
writeFileSync(OUT, `<!doctype html><meta charset="utf-8"><title>Pictures chosen</title><style>body{font:15px system-ui;margin:24px}img{max-width:100%}pre{white-space:pre-wrap}</style>${page.join('')}`);
console.log(`\nThe sheets to look at: ${OUT}`);
