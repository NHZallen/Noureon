import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';

import { createLatestUpdateNotice } from '../src/app/runtime/features/latest-update-notice.js';

const LOGS = [{ version: '2.1.0', date: '2026-12-01', content: ['<ul><li>New</li></ul>'] }, { version: '2.0.0', date: '2026-11-01', content: ['<ul><li>Old</li></ul>'] }];

const start = (config, productVersion = '2.1.0') => {
  const { document } = new Window();
  document.body.innerHTML = '<div id="latest-update-modal"><h2></h2><div id="content"></div></div>';
  const seen = { loads: 0, shown: 0, saves: 0 };
  const elements = { latestUpdateContent: document.getElementById('content'), latestUpdateModal: document.getElementById('latest-update-modal') };
  const notice = createLatestUpdateNotice({
    document, elements, getConfig: () => config, i18n: { 'zh-TW': { newVersionsFound: '{count}' } }, productVersion, sanitizeTrustedHTML: String,
    toggleModal: () => { seen.shown += 1; }, saveConfig: async () => { seen.saves += 1; }, loadStyles: async () => {}, loadUpdateLogs: async () => { seen.loads += 1; return LOGS; }
  });
  return { notice, seen, document };
};

test('the update notes, which are long, are fetched only when there is a version the person has not seen', async () => {
  for (const config of [{ enableUpdateNotifications: true, lastSeenVersion: '2.1.0' }, { enableUpdateNotifications: false, lastSeenVersion: '1.0.0' }]) {
    const { notice, seen } = start({ uiLanguage: 'zh-TW', ...config });
    await notice.checkAndShowLatestUpdate();
    assert.deepEqual(seen, { loads: 0, shown: 0, saves: 0 });
  }
  const config = { uiLanguage: 'zh-TW', enableUpdateNotifications: true, lastSeenVersion: '2.0.0' };
  const { notice, seen, document } = start(config);
  await notice.checkAndShowLatestUpdate();
  assert.deepEqual(seen, { loads: 1, shown: 1, saves: 1 });
  assert.equal(document.querySelector('h2').textContent, '1');
  assert.equal(config.lastSeenVersion, '2.1.0');
});
