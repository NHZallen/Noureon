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
