import assert from 'node:assert/strict';
import test from 'node:test';

import { COUNCIL_TEXT } from '../src/app/runtime/shell/model-registry.js';
import { getCouncilRuntimeTexts } from '../src/app/runtime/shell/council-runtime-texts.js';

const languages = ['zh-TW', 'en', 'fr', 'ru', 'es'];
const councilKeys = Object.keys(COUNCIL_TEXT.en).sort();
const runtimeKeys = Object.keys(getCouncilRuntimeTexts('en')).sort();

test('model council copy is complete for every supported UI language', () => {
  for (const language of languages) {
    assert.deepEqual(Object.keys(COUNCIL_TEXT[language]).sort(), councilKeys, language);
    for (const value of Object.values(COUNCIL_TEXT[language])) {
      assert.ok(String(value).trim(), `${language} contains an empty council label`);
    }
  }
});

test('model council runtime copy is complete for every supported UI language', () => {
  for (const language of languages) {
    const texts = getCouncilRuntimeTexts(language);
    assert.deepEqual(Object.keys(texts).sort(), runtimeKeys, language);
    for (const value of Object.values(texts)) {
      assert.ok(String(value).trim(), `${language} contains an empty runtime label`);
    }
  }
});

test('Russian and Spanish council labels do not fall back to Chinese or English', () => {
  assert.equal(COUNCIL_TEXT.ru.title, 'Совет моделей');
  assert.equal(COUNCIL_TEXT.ru.synthesizer, 'Итоговая модель');
  assert.equal(getCouncilRuntimeTexts('ru').comparisonToggle, 'Обобщить совпадения и различия');
  assert.equal(COUNCIL_TEXT.es.title, 'Consejo de modelos');
  assert.equal(getCouncilRuntimeTexts('es').comparisonToggle, 'Resumir coincidencias y diferencias');
});

test('the title of the comparison and the note of a synthesizer that failed follow the language, and a comparison is known in every language (and in the councils written before)', async () => {
  const { isCouncilComparisonSummary } = await import('../src/app/runtime/council/streaming-council-details.js');
  const languages = ['zh-TW', 'en', 'fr', 'ru', 'es'];
  const titles = languages.map((language) => getCouncilRuntimeTexts(language).comparisonTitle);
  assert.equal(new Set(titles).size, 5);
  for (const title of [...titles, '共識與差異整理']) assert.equal(isCouncilComparisonSummary(title), true, title);
  assert.equal(isCouncilComparisonSummary('GPT-6 Luna'), false);
  for (const language of languages) assert.match(getCouncilRuntimeTexts(language).synthesisFailed, /\{model\}[\s\S]*\{reason\}/);
});
