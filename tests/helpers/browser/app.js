// What a person does in the page, for the tests in a real browser: the same steps on a desktop (the rail at the left, the settings as a page) and on a phone (the menu, the settings with a close button).

const isDesktop = (page) => page.evaluate(() => document.documentElement.hasAttribute('data-rail-layout') && window.innerWidth >= 768);

/** Opens the settings the way a person does: from the menu of the account on the rail, or from the sidebar of a phone. */
export async function openSettings(page) {
  if (await isDesktop(page)) {
    await page.click('.rail-avatar');
    await page.click('.rail-menu-item[data-item="settings"]');
  } else {
    await page.click('#menu-toggle-btn');
    await page.waitForTimeout(400);
    await page.click('#settings-btn');
  }
  await page.waitForSelector('#settings-modal.visible');
}

/** Leaves the settings: the first icon of the rail (home), or the close button of a phone. */
export async function closeSettings(page) {
  await page.click(await isDesktop(page) ? '[data-rail-item="home"]' : '#close-settings-btn');
  await page.waitForFunction(() => !document.querySelector('#settings-modal')?.classList.contains('visible'));
}

/** The list of chats on the screen (a phone keeps it in the menu). */
export async function showChatList(page) {
  if (!(await isDesktop(page))) await page.click('#menu-toggle-btn');
}

const KEY_FIELD = '#openrouter-api-key-input-all';
const TEST_KEY = 'sk-or-test-key';

/** The key is written to the browser's database a moment after it is typed: a reload before that would lose it, as it would for anyone. */
export const waitForStoredKey = (page, words = TEST_KEY) => page.waitForFunction(async (expected) => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('ChatAppDB');
    request.onsuccess = () => resolve(request.result);
    request.onerror = reject;
  });
  try {
    const store = db.transaction('keyValue').objectStore('keyValue');
    const keys = await new Promise((resolve) => { const all = store.getAllKeys(); all.onsuccess = () => resolve(all.result); });
    const key = keys.find((name) => String(name).startsWith('chatSensitiveConfig_v1_'));
    if (!key) return false;
    const value = await new Promise((resolve) => { const get = store.get(key); get.onsuccess = () => resolve(get.result); });
    return String(value).includes(expected);
  } finally {
    db.close();
  }
}, words, { timeout: 10_000 });

/** Resolves when `words` of a chat are kept on this device: a reply is seen a moment before (30 ms; 190 ms on a computer four times as slow), and a page loaded again in between comes back without it. */
export const waitForKeptChat = (page, words) => page.waitForFunction(async (expected) => {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('ChatAppDB');
    request.onsuccess = () => resolve(request.result);
    request.onerror = reject;
  });
  try {
    const store = db.transaction('keyValue').objectStore('keyValue');
    const all = await new Promise((resolve) => { const get = store.getAll(); get.onsuccess = () => resolve(get.result); });
    return all.some((value) => JSON.stringify(value).includes(expected));
  } finally {
    db.close();
  }
}, words, { timeout: 10_000 });

/** Types a key of OpenRouter in the settings of a computer, and leaves them when it is kept. */
export async function saveKey(page, key = TEST_KEY) {
  await openSettings(page);
  await page.locator('#settings-nav [data-section="model-management"]').click();
  await page.waitForFunction((field) => document.querySelector(field)?.dataset.apiKeyIntentBound === 'true', KEY_FIELD);
  // Typed at once, while the page may still be being built.
  await page.click(KEY_FIELD);
  await page.locator(KEY_FIELD).pressSequentially(key, { delay: 10 });
  await waitForStoredKey(page, key);
  await closeSettings(page);
}

/** What the field of the key shows when the settings are opened again. */
export async function shownKey(page) {
  await openSettings(page);
  const shown = await page.locator(KEY_FIELD).evaluate((field) => ({ state: field.dataset.apiKeyState, value: field.value }));
  await closeSettings(page);
  return shown;
}
