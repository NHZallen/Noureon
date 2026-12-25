import assert from 'node:assert/strict';
import test from 'node:test';
import { assertFileWithinBudget, collectCssSelectorHits, readSource, readUiSource } from '../helpers/source-guards.js';
import { assertSelectorHits } from '../helpers/settings-css-surface.js';

test('settings API key controls use masked intent helpers and scoped clear button styles', () => {
  const settingsAuthProviderLifecycle = readUiSource('src/app/runtime/settings/settings-auth-provider-lifecycle.js');
  const settingsApiKeyControls = readUiSource('src/app/runtime/settings/settings-api-key-controls.js');
  const css = readUiSource('src/styles/main.css');

  assert.match(settingsAuthProviderLifecycle, /createSettingsApiKeyControls/);
  assert.match(settingsApiKeyControls, /prepareApiKeyInput\(input,\s*\{/);
  assert.match(settingsApiKeyControls, /readApiKeyInputIntent\(input\)/);
  assert.match(settingsApiKeyControls, /markApiKeyInputCleared\(input\)/);
  assert.match(settingsApiKeyControls, /createApiKeyVisibilityButton/);
  assert.match(settingsApiKeyControls, /id\s*=\s*'clear-all-api-keys-btn'/);
  assert.doesNotMatch(settingsAuthProviderLifecycle, /ALL_ELEMENTS\.geminiApiKeyInput\.value\s*=\s*getApiKeyForProvider/);
  assert.doesNotMatch(settingsApiKeyControls, /dataset\.[A-Za-z0-9_$]*\s*=\s*rawValue/);

  assert.match(css, /\.api-key-input-group\s*\{/);
  assert.match(css, /\.api-key-visibility-btn,\s*\.api-key-clear-btn,\s*\.api-key-clear-all-btn\s*\{/);
  assert.match(css, /\.api-key-clear-all-btn\s*\{[^}]*width:\s*100%;/s);

  const settingsCss = readUiSource('src/styles/settings.css');
  const settingsApiKeysCss = readUiSource('src/styles/settings-api-keys.css');
  assert.doesNotMatch(settingsCss, /\.api-key-input-group\s*\{/);
  assert.match(settingsApiKeysCss, /\.api-key-input-group\s*\{/);
  assert.match(settingsApiKeysCss, /\.api-key-visibility-btn,\s*\.api-key-clear-btn,\s*\.api-key-clear-all-btn\s*\{/);
});

test('settings navigation starts below the modal header divider on desktop', () => {
  const css = readUiSource('src/styles/main.css');

  assert.match(css, /#settings-modal\s+\.settings-sidebar\s*\{[^}]*margin-top:\s*4\.5rem(?:\s*!important)?;/s);
  assert.match(css, /#settings-modal\s+\.settings-sidebar\s*\{[^}]*height:\s*calc\(100%\s*-\s*4\.5rem\)(?:\s*!important)?;/s);
});

test('settings close control centers the x glyph inside the circular button', () => {
  const css = readUiSource('src/styles/main.css');

  assert.match(css, /#close-settings-btn\s*\{[\s\S]*display:\s*inline-flex\s*!important;[\s\S]*align-items:\s*center\s*!important;[\s\S]*justify-content:\s*center\s*!important;/s);
  assert.match(css, /#close-settings-btn::before\s*\{[\s\S]*display:\s*flex\s*!important;[\s\S]*align-items:\s*center\s*!important;[\s\S]*justify-content:\s*center\s*!important;[\s\S]*height:\s*100%\s*!important;/s);
});

// (On every screen since 25 December 2026: a button is given no transform, so on a computer it stood 20px beside the middle.)
test('the scroll-to-bottom button is centered by its margins, without horizontal translate', () => {
  const css = readUiSource('src/styles/main.css');

  assert.match(css, /#scroll-to-bottom-btn\s*\{[^}]*left:\s*0;[^}]*right:\s*0;[^}]*margin-inline:\s*auto;[^}]*transform:\s*scale\(0\.8\);/s);
  assert.match(css, /#scroll-to-bottom-btn\.visible\s*\{[^}]*transform:\s*scale\(1\);/s);
  assert.doesNotMatch(css, /#scroll-to-bottom-btn[^{]*\{[^}]*translateX/s);
});

test('mobile settings cover the viewport before drilling into category details', () => {
  const css = readUiSource('src/styles/main.css');

  assert.match(css, /#settings-modal\s+#settings-mobile-header,\s*#settings-modal\s+#settings-mobile-list\s*\{[^}]*display:\s*none\s*!important;/s);
  assert.match(css, /@media\s*\(max-width:\s*768px\)[^{]*\{[\s\S]*#settings-modal\.settings-mobile-detail-open\s+#settings-mobile-header[^{]*\{[^}]*display:\s*flex\s*!important;/s);
  assert.match(css, /@media\s*\(max-width:\s*768px\)[^{]*\{[\s\S]*#settings-modal\.visible[^{]*\{[^}]*align-items:\s*stretch\s*!important;[^}]*padding:\s*0\s*!important;/s);
  assert.match(css, /@media\s*\(max-width:\s*768px\)[^{]*\{[\s\S]*#settings-modal\s*>\s*div[^{]*\{[^}]*flex:\s*1\s+1\s+auto\s*!important;[^}]*width:\s*100vw\s*!important;[^}]*height:\s*100%\s*!important;[^}]*max-width:\s*none\s*!important;[^}]*max-height:\s*none\s*!important;[^}]*margin:\s*0\s*!important;[^}]*border-radius:\s*0\s*!important;/s);
  assert.match(css, /@media\s*\(max-width:\s*768px\)[^{]*\{[\s\S]*#settings-modal\s+#settings-mobile-list[^{]*\{[^}]*display:\s*block\s*!important;/s);
  assert.match(css, /#settings-modal\.settings-mobile-detail-open\s+#settings-mobile-header[^{]*\{[^}]*position:\s*absolute\s*!important;[^}]*background:\s*[^;]+?\s*!important;[^}]*backdrop-filter:\s*blur\(20px\)\s+saturate\(1\.15\);[^}]*pointer-events:\s*none;/s);
  assert.match(css, /#settings-modal\s+#settings-mobile-list[^{]*\{[^}]*inset:\s*0\s*!important;/s);
  assert.match(css, /#settings-modal\.settings-mobile-detail-open\s+#settings-mobile-list[^{]*\{[^}]*transform:\s*translateX\(-28%\);/s);
  assert.match(css, /#settings-modal\s+\.flex-1\.p-6\.overflow-y-auto[^{]*\{[^}]*transform:\s*translateX\(100%\);/s);
  assert.match(css, /#settings-modal\.settings-mobile-detail-open\s+\.flex-1\.p-6\.overflow-y-auto[^{]*\{[^}]*transform:\s*none;/s);
  assert.match(css, /#settings-modal\.settings-mobile-returning\s+\.flex-1\.p-6\.overflow-y-auto[^{]*\{[^}]*transform:\s*translateX\(100%\);/s);
  assert.match(css, /#settings-modal:not\(\.settings-mobile-detail-open\)\s+\.settings-section[^{]*\{[^}]*display:\s*none\s*!important;/s);
  assert.match(css, /#settings-modal\.settings-mobile-detail-open\s+\.settings-section[^{]*\{[^}]*display:\s*none\s*!important;/s);
  assert.match(css, /#settings-modal\s*>\s*div\s*>\s*\.p-4\.bg-\\\[var\\\(--sidebar-bg\\\)\\\]\.border-t[^{]*\{[^}]*transition:[^}]*opacity\s+0\.34s\s+ease-in-out[^}]*transform\s+0\.34s\s+ease-in-out/s);
  assert.match(css, /#settings-modal\.settings-mobile-detail-open\s*>\s*div\s*>\s*\.p-4\.bg-\\\[var\\\(--sidebar-bg\\\)\\\]\.border-t[^{]*\{[^}]*opacity:\s*0;[^}]*transform:\s*translateY\(-0\.35rem\)\s+scale\(0\.96\);/s);
  assert.match(css, /#settings-modal\.settings-mobile-returning\s*>\s*div\s*>\s*\.p-4\.bg-\\\[var\\\(--sidebar-bg\\\)\\\]\.border-t[^{]*\{(?:(?!opacity:|transform:)[^}])*animation:\s*settingsCloseReturnIn\s+0\.34s\s+ease-in-out/s);
  assert.match(css, /#settings-mobile-back-btn[^{]*\{[^}]*translate:\s*0\s+-0\.35rem;[^}]*scale:\s*0\.96;[^}]*transition:[^}]*opacity\s+0\.34s\s+ease-in-out[^}]*translate\s+0\.34s\s+ease-in-out[^}]*scale\s+0\.34s\s+ease-in-out/s);
  assert.match(css, /#settings-modal\.settings-mobile-returning\s+#settings-mobile-back-btn[^{]*\{(?:(?!opacity:|transform:)[^}])*animation:\s*settingsBackReturnOut\s+0\.34s\s+ease-in-out/s);
  assert.doesNotMatch(css, /#settings-mobile-title[^{]*\{[^}]*opacity:\s*0/s);
  assert.match(css, /@keyframes\s+settingsCloseReturnIn\s*\{[\s\S]*from\s*\{[^}]*opacity:\s*0;[^}]*transform:\s*translateY\(-0\.35rem\)\s+scale\(0\.96\);[^}]*\}[\s\S]*to\s*\{[^}]*opacity:\s*1;[^}]*transform:\s*translateY\(0\)\s+scale\(1\);/s);
  assert.match(css, /@keyframes\s+settingsBackReturnOut\s*\{[\s\S]*from\s*\{[^}]*opacity:\s*1;[^}]*translate:\s*0\s+0;[^}]*scale:\s*1;[^}]*\}[\s\S]*to\s*\{[^}]*opacity:\s*0;[^}]*translate:\s*0\s+-0\.35rem;[^}]*scale:\s*0\.96;/s);
  assert.match(css, /#settings-modal\.settings-mobile-detail-open\s+\.settings-section\.active[^{]*\{[^}]*display:\s*block\s*!important;/s);
  assert.match(css, /#settings-modal\.settings-mobile-detail-open\s+\.settings-section\.active\s*>\s*h3[^{]*\{[^}]*margin-left:\s*0\s*!important;[^}]*width:\s*100%\s*!important;[^}]*text-align:\s*left\s*!important;/s);
});

test('mobile settings use readable default surfaces without dark mode selectors', () => {
  const css = readUiSource('src/styles/main.css');

  assert.doesNotMatch(css, /\.dark\b|dark\\:|dark:/);
  assert.match(css, /#settings-modal\s*>\s*div[^{]*\{[^}]*background:\s*[^;]+?\s*!important;/s);
  assert.match(css, /#settings-modal\s+#settings-mobile-list[^{]*\{[^}]*background:\s*[^;]+?\s*!important;/s);
  assert.match(css, /#settings-modal\s+\.settings-mobile-list-item,\s*#settings-modal\s+\.settings-mobile-list-item\.settings-nav-item[^{]*\{[^}]*background:\s*[^;]+?\s*!important;[^}]*color:\s*[^;]+?\s*!important;/s);
  assert.match(css, /#settings-modal\s+\.settings-mobile-row-label[^{]*\{[^}]*color:\s*[^;]+?;/s);
});

test('app typography uses restrained GPT-like system weights and mobile settings sheet motion', () => {
  const css = readUiSource('src/styles/main.css');

  assert.match(css, /--astra-ui-font:\s*ui-sans-serif,\s*-apple-system,\s*BlinkMacSystemFont,\s*"Segoe UI",\s*system-ui,\s*sans-serif;/);
  assert.match(css, /html,\s*body,\s*button,\s*input,\s*textarea,\s*select[^{]*\{[^}]*font-family:\s*var\(--astra-ui-font\)\s*!important;/s);
  assert.match(css, /\.font-bold,\s*\.font-semibold,\s*strong,\s*b[^{]*\{[^}]*font-weight:\s*var\(--astra-font-semibold\)\s*!important;/s);
  assert.match(css, /#settings-modal\s+\.settings-mobile-group-title[^{]*\{[^}]*font-weight:\s*var\(--astra-font-medium\)\s*!important;/s);
  assert.match(css, /#settings-mobile-list\s+\.settings-mobile-group:first-child\s+\.settings-mobile-group-title[^{]*\{[^}]*font-weight:\s*var\(--astra-font-regular\)\s*!important;/s);
  assert.match(css, /#settings-modal\s+\.settings-mobile-list-item,\s*#settings-modal\s+\.settings-mobile-list-item\.settings-nav-item[^{]*\{[^}]*font-weight:\s*var\(--astra-font-regular\)\s*!important;/s);
  assert.match(css, /#settings-modal\s+#settings-mobile-list\s+\.settings-mobile-group-title[^{]*\{[^}]*font-size:\s*0\.95rem\s!important;/s);
  assert.match(css, /#settings-modal\s+#settings-mobile-list\s+\.settings-mobile-list-item,\s*#settings-modal\s+#settings-mobile-list\s+\.settings-mobile-list-item\.settings-nav-item[^{]*\{[^}]*font-size:\s*1\.06rem\s*!important;[^}]*min-height:\s*3\.85rem\s*!important;/s);
  assert.match(css, /#settings-modal\s+#settings-mobile-list\s+\.settings-mobile-row-icon[^{]*\{[^}]*width:\s*2\.05rem\s*!important;[^}]*height:\s*2\.05rem\s*!important;/s);
  // Only the svg takes the size: the same width on `svg *` replaces the width of a rect inside it and clips the icon (the shield, the model icon).
  assert.match(css, /#settings-modal\s+#settings-mobile-list\s+\.settings-mobile-row-icon\s+svg\s*\{[^}]*width:\s*1\.42rem\s!important;[^}]*height:\s*1\.42rem\s!important;/s);
  assert.doesNotMatch(css, /\.settings-mobile-row-icon\s+svg\s+\*[^{]*\{[^}]*(?<![-\w])(width|height):/s);
  assert.match(css, /#settings-mobile-title[^{]*\{[^}]*font-weight:\s*var\(--astra-font-semibold\)\s*!important;/s);
  assert.match(css, /\.settings-mobile-row-icon\s+svg,\s*\.settings-mobile-row-icon\s+svg\s+\*[^{]*\{[^}]*stroke-width:\s*1\.65\s*!important;/s);
  assert.match(css, /#settings-mobile-back-btn\s+svg,\s*#settings-mobile-back-btn\s+svg\s+\*[^{]*\{[^}]*stroke-width:\s*2\s!important;/s);
  // They come up and go down as one opaque page (settings-motion.css).
  assert.match(css, /#settings-modal\s*>\s*div\s*\{\s*transform:\s*translateY\(100%\);\s*transition:\s*transform\s+0\.36s\s+var\(--ease-drawer\)/s);
  assert.match(css, /#settings-modal\.visible\s*>\s*div\s*\{\s*transform:\s*none;\s*transition:\s*none;/s);
  assert.doesNotMatch(css, /#settings-modal\.visible\s*\{[^}]*background:\s*var\(--surface-muted\)/s);
});

test('settings modal CSS surface selectors are mapped before extraction', () => {
  const settingsOnlySelectors = [
    ['#settings-modal', ['src/styles/settings.css', 'src/styles/settings-mobile.css', 'src/styles/typography.css']],
    ['#settings-modal > div', ['src/styles/settings.css', 'src/styles/settings-mobile.css', 'src/styles/settings-motion.css']],
    ['#settings-modal nav', ['src/styles/settings-desktop.css', 'src/styles/settings-mobile.css']],
    ['#settings-nav', ['src/styles/settings-desktop.css']],
    ['.settings-sidebar', ['src/styles/regression-overrides.css']],
    ['.settings-section', ['src/styles/settings-desktop.css', 'src/styles/settings-mobile.css', 'src/styles/typography.css']],
    ['.settings-section.active', ['src/styles/settings-desktop.css', 'src/styles/settings-mobile.css', 'src/styles/typography.css']],
    ['.settings-nav-item', ['src/styles/settings-desktop.css', 'src/styles/settings-mobile.css', 'src/styles/typography.css']]
  ];

  for (const [selector, expectedFiles] of settingsOnlySelectors) {
    assertSelectorHits(selector, expectedFiles);
  }
});

test('desktop settings nav and section selectors are scoped to the desktop settings surface', () => {
  const desktopSelectors = [
    ['#settings-modal nav', ['src/styles/settings-desktop.css', 'src/styles/settings-mobile.css']],
    ['#settings-modal #settings-nav', ['src/styles/settings-desktop.css']],
    ['#settings-nav', ['src/styles/settings-desktop.css']],
    ['.settings-sidebar', ['src/styles/regression-overrides.css']],
    ['.settings-nav-item', ['src/styles/settings-desktop.css', 'src/styles/settings-mobile.css', 'src/styles/typography.css']],
    ['.settings-desktop-logout-btn', ['src/styles/settings-desktop.css']],
    ['.settings-nav-item.active', ['src/styles/settings-desktop.css']],
    ['#settings-modal .settings-section', ['src/styles/settings-desktop.css', 'src/styles/settings-mobile.css', 'src/styles/typography.css']],
    ['#settings-modal .settings-section.active', ['src/styles/settings-desktop.css', 'src/styles/settings-mobile.css']],
    ['#settings-modal .settings-section.active::before', ['src/styles/settings-desktop.css', 'src/styles/settings-mobile.css']],
    ['#settings-modal .flex-1.p-6.overflow-y-auto', ['src/styles/settings-desktop.css', 'src/styles/settings-mobile.css', 'src/styles/settings-motion.css']]
  ];

  for (const [selector, expectedFiles] of desktopSelectors) {
    assertSelectorHits(selector, expectedFiles);
  }

  const settingsCss = readUiSource('src/styles/settings.css');
  const settingsDesktopCss = readUiSource('src/styles/settings-desktop.css');
  const regressionOverridesCss = readUiSource('src/styles/regression-overrides.css');
  assert.doesNotMatch(settingsCss, /#settings-modal\s+nav\s*\{/);
  assert.doesNotMatch(settingsCss, /#settings-modal\s+#settings-nav\s*\{/);
  assert.doesNotMatch(settingsCss, /#settings-modal\s+\.settings-section\.active::before\s*\{/);
  assert.match(settingsDesktopCss, /@media\s*\(min-width:\s*769px\)/);
  assert.match(settingsDesktopCss, /#settings-modal\s+#settings-nav\s*\{/);
  assert.match(settingsDesktopCss, /#settings-modal\s+\.settings-desktop-logout-btn\s*\{/);
  assert.match(settingsDesktopCss, /#settings-modal\s+\.settings-desktop-logout-btn[^{]*\{[^}]*margin:\s*auto\s+0\.5rem\s+0\.25rem\s*!important;/s);
  assert.match(settingsDesktopCss, /#settings-modal\s+button\.settings-desktop-logout-btn\s+span,[\s\S]*?#settings-modal\s+button\.settings-desktop-logout-btn\s+svg\s+\*[^{]*\{[^}]*color:\s*[^;]+?\s*!important;[^}]*stroke:\s*currentColor\s*!important;/s);
  assert.match(settingsDesktopCss, /#settings-modal\s+\.settings-section\.active::before\s*\{/);
  assert.match(
    regressionOverridesCss,
    /#settings-modal\s+\.settings-sidebar\s*\{[^}]*margin-top:\s*4\.5rem\s*!important;[^}]*height:\s*calc\(100%\s*-\s*4\.5rem\)\s*!important;/s
  );
});

test('mobile settings CSS surface is explicitly mapped before extraction', () => {
  const mobileSelectors = [
    ['#settings-modal.visible', ['src/styles/settings-mobile.css', 'src/styles/settings-motion.css']],
    ['#settings-modal .flex-1.p-6.overflow-y-auto', ['src/styles/settings-desktop.css', 'src/styles/settings-mobile.css', 'src/styles/settings-motion.css']],
    ['#settings-mobile-header', ['src/styles/settings-mobile.css']],
    ['#settings-mobile-list', ['src/styles/settings-mobile.css', 'src/styles/typography.css']],
    ['#settings-mobile-title', ['src/styles/settings-mobile.css', 'src/styles/typography.css']],
    ['#settings-mobile-back-btn', ['src/styles/settings-mobile.css', 'src/styles/typography.css']],
    ['.settings-mobile-group', ['src/styles/settings-mobile.css', 'src/styles/typography.css']],
    ['.settings-mobile-card', ['src/styles/settings-mobile.css']],
    ['.settings-mobile-list-item', ['src/styles/settings-mobile.css', 'src/styles/typography.css']],
    ['.settings-mobile-row-icon', ['src/styles/settings-mobile.css', 'src/styles/typography.css']],
    ['.settings-mobile-row-label', ['src/styles/settings-mobile.css']]
  ];

  for (const [selector, expectedFiles] of mobileSelectors) {
    assertSelectorHits(selector, expectedFiles);
  }

  const settingsCss = readUiSource('src/styles/settings.css');
  const settingsMobileCss = readUiSource('src/styles/settings-mobile.css');
  const mobileCss = readUiSource('src/styles/mobile.css');
  assert.doesNotMatch(settingsCss, /#settings-modal\.visible[^{]*\{[^}]*padding:\s*0\.75rem\s*!important;/s);
  assert.match(settingsMobileCss, /#settings-modal\.visible[^{]*\{[^}]*padding:\s*0\s*!important;/s);
  assert.match(settingsMobileCss, /#settings-modal\s+nav[^{]*\{[^}]*display:\s*none\s*!important;/s);
  assert.match(settingsMobileCss, /#settings-modal\s+\.flex-1\.p-6\.overflow-y-auto[^{]*\{[^}]*padding:\s*5rem\s+1\.15rem\s+1\.4rem\s*!important;/s);
  assert.doesNotMatch(mobileCss, /#settings-mobile-|\.settings-mobile-/);
  assert.doesNotMatch(mobileCss, /settings-mobile-detail-open|settings-mobile-returning/);
  assert.doesNotMatch(settingsMobileCss, /\.dark\b|dark\\:|dark:/);
});

test('settings control selectors stay visible and scoped by surface', () => {
  const controlSelectors = [
    ['.api-key-input-group', ['src/styles/settings-api-keys.css']],
    ['.api-key-visibility-btn', ['src/styles/settings-api-keys.css']],
    ['.api-key-clear-btn', ['src/styles/settings-api-keys.css']],
    ['.api-key-clear-all-btn', ['src/styles/settings-api-keys.css']],
    ['.translator-picker-menu', ['src/styles/settings-output-translator.css']],
    ['.translator-picker-button', ['src/styles/settings-output-translator.css']],
    ['.translator-picker-option', ['src/styles/settings-output-translator.css']],
    ['#settings-modal #delete-all-data-btn', ['src/styles/settings-danger.css']]
  ];

  for (const [selector, expectedFiles] of controlSelectors) {
    assertSelectorHits(selector, expectedFiles);
  }

  const css = readUiSource('src/styles/main.css');
  assert.match(css, /\.api-key-visibility-btn,\s*\.api-key-clear-btn,\s*\.api-key-clear-all-btn\s*\{/);
  assert.match(css, /\.translator-picker-button[^{]*\{/);

  const settingsCss = readUiSource('src/styles/settings.css');
  assert.doesNotMatch(settingsCss, /\.api-key-visibility-btn/);
  assert.doesNotMatch(settingsCss, /\.api-key-clear-btn/);
  assert.doesNotMatch(settingsCss, /\.api-key-clear-all-btn/);
  assert.doesNotMatch(settingsCss, /\.translator-picker-/);
  assert.doesNotMatch(settingsCss, /\.custom-output-mode-/);
});

test('provider-adjacent and desktop-adjacent risky selectors remain classified as shared or deferred', () => {
  const settingsCss = readUiSource('src/styles/settings.css');
  const settingsDesktopCss = readUiSource('src/styles/settings-desktop.css');
  const settingsDangerCss = readUiSource('src/styles/settings-danger.css');

  assertSelectorHits('#settings-modal', ['src/styles/settings.css', 'src/styles/settings-mobile.css', 'src/styles/typography.css']);
  assertSelectorHits('#settings-modal > div', ['src/styles/settings.css', 'src/styles/settings-mobile.css', 'src/styles/settings-motion.css']);
  assertSelectorHits('#settings-modal.visible', ['src/styles/settings.css', 'src/styles/settings-mobile.css', 'src/styles/settings-motion.css']);
  assertSelectorHits('.modal input', ['src/styles/settings.css', 'src/styles/personalization.css']);
  assertSelectorHits('.modal select', ['src/styles/settings.css', 'src/styles/personalization.css']);
  assertSelectorHits('#settings-modal input[type="radio"]', ['src/styles/settings.css']);
  assertSelectorHits('#settings-modal input[type="checkbox"]', ['src/styles/settings.css']);
  assertSelectorHits('.model-row-action', ['src/styles/settings.css']);
  assertSelectorHits('#settings-modal #delete-all-data-btn', ['src/styles/settings-danger.css']);

  assert.match(settingsCss, /#settings-modal\s+input\[type="radio"\],\s*#settings-modal\s+input\[type="checkbox"\]\s*\{/);
  assert.match(settingsCss, /\.store-category-btn,[\s\S]*?\.model-row-action\s*\{/);
  assert.doesNotMatch(settingsCss, /#delete-all-data-btn/);
  assert.doesNotMatch(settingsCss, /#settings-modal\s+#settings-nav/);
  assert.match(settingsDesktopCss, /#settings-modal\s+#settings-nav/);
  assert.match(settingsDangerCss, /#settings-modal\s+#delete-all-data-btn/);
  assert.doesNotMatch(settingsDangerCss, /#export-data-btn/);
  assert.doesNotMatch(settingsDangerCss, /#import-data-btn/);
  assert.doesNotMatch(settingsDangerCss, /#trash-batch/);
  assert.doesNotMatch(settingsCss, /\[data-theme/);
});

test('settings CSS surface stays within its post-mobile-extraction budget', () => {
  const stats = assertFileWithinBudget(
    assert,
    ['src', 'styles', 'settings.css'],
    { maxBytes: 40000, maxLines: 1400 }
  );
  const settingsMobileStats = assertFileWithinBudget(
    assert,
    ['src', 'styles', 'settings-mobile.css'],
    { maxBytes: 14000, maxLines: 450 }
  );
  const mobileStats = assertFileWithinBudget(
    assert,
    ['src', 'styles', 'mobile.css'],
    { maxBytes: 8000, maxLines: 220 }
  );
  const apiKeyStats = assertFileWithinBudget(
    assert,
    ['src', 'styles', 'settings-api-keys.css'],
    { maxBytes: 3000, maxLines: 100 }
  );
  const outputTranslatorStats = assertFileWithinBudget(
    assert,
    ['src', 'styles', 'settings-output-translator.css'],
    { maxBytes: 7000, maxLines: 240 }
  );
  const themeBubbleStats = assertFileWithinBudget(
    assert,
    ['src', 'styles', 'settings-theme-bubble.css'],
    { maxBytes: 7000, maxLines: 240 }
  );
  const desktopStats = assertFileWithinBudget(
    assert,
    ['src', 'styles', 'settings-desktop.css'],
    { maxBytes: 9000, maxLines: 260 }
  );
  const dangerStats = assertFileWithinBudget(
    assert,
    ['src', 'styles', 'settings-danger.css'],
    { maxBytes: 5000, maxLines: 160 }
  );

  const settingsModalHits = collectCssSelectorHits(/#settings-modal/, ['src/styles/settings.css']);
  const settingsMobileShellHits = collectCssSelectorHits(/#settings-modal/, ['src/styles/settings-mobile.css']);
  const settingsCssApiKeyHits = collectCssSelectorHits(/\.api-key-/, ['src/styles/settings.css']);
  const apiKeySurfaceHits = collectCssSelectorHits(/\.api-key-/, ['src/styles/settings-api-keys.css']);
  const settingsCssOutputTranslatorHits = collectCssSelectorHits(/(?:translator-picker|custom-output-mode)/, ['src/styles/settings.css']);
  const outputTranslatorSurfaceHits = collectCssSelectorHits(/(?:translator-picker|custom-output-mode)/, ['src/styles/settings-output-translator.css']);
  const settingsCssThemeBubbleHits = collectCssSelectorHits(/(?:theme-btn|theme-button-group|color-dropdown|color-option)/, ['src/styles/settings.css']);
  const themeBubbleSurfaceHits = collectCssSelectorHits(/(?:theme-btn|theme-button-group|color-dropdown|color-option)/, ['src/styles/settings-theme-bubble.css']);
  const settingsCssDesktopHits = collectCssSelectorHits(/(?:#settings-modal\s+nav|#settings-modal\s+#settings-nav|\.settings-nav-item|#settings-modal\s+\.settings-section|#settings-nav)/, ['src/styles/settings.css']);
  const desktopSurfaceHits = collectCssSelectorHits(/(?:#settings-modal\s+nav|#settings-modal\s+#settings-nav|\.settings-nav-item|#settings-modal\s+\.settings-section|#settings-nav)/, ['src/styles/settings-desktop.css']);
  const settingsCssDangerHits = collectCssSelectorHits(/#delete-all-data-btn/, ['src/styles/settings.css']);
  const dangerSurfaceHits = collectCssSelectorHits(/#delete-all-data-btn/, ['src/styles/settings-danger.css']);
  const mobileCssSettingsHits = collectCssSelectorHits(/settings-mobile/, ['src/styles/mobile.css']);
  const typographySurfaceHits = collectCssSelectorHits(/settings-mobile/, ['src/styles/typography.css']);

  assert.ok(stats.lines > 500,'settings.css should still be tracked as the base settings surface after extraction');
  assert.ok(settingsMobileStats.lines > 250, 'settings-mobile.css should own the mobile settings shell surface');
  assert.ok(mobileStats.lines > 100, 'mobile.css should keep generic mobile app rules');
  assert.ok(apiKeyStats.lines > 0, 'settings-api-keys.css should own API key control styles');
  assert.ok(outputTranslatorStats.lines > 0, 'settings-output-translator.css should own output/translator control styles');
  assert.ok(themeBubbleStats.lines > 0, 'settings-theme-bubble.css should own theme and bubble control styles');
  assert.ok(desktopStats.lines > 0, 'settings-desktop.css should own desktop settings nav and section styles');
  assert.ok(dangerStats.lines > 0, 'settings-danger.css should own delete-all danger styles');
  assert.equal(settingsModalHits.length, 1);
  assert.equal(settingsMobileShellHits.length, 1);
  assert.equal(settingsCssApiKeyHits.length, 0);
  assert.equal(apiKeySurfaceHits.length, 1);
  assert.equal(settingsCssOutputTranslatorHits.length, 0);
  assert.equal(outputTranslatorSurfaceHits.length, 1);
  assert.equal(settingsCssThemeBubbleHits.length, 0);
  assert.equal(themeBubbleSurfaceHits.length, 1);
  assert.equal(settingsCssDesktopHits.length, 0);
  assert.equal(desktopSurfaceHits.length, 1);
  assert.equal(settingsCssDangerHits.length, 0);
  assert.equal(dangerSurfaceHits.length, 1);
  assert.equal(mobileCssSettingsHits.length, 0);
  assert.equal(typographySurfaceHits.length, 1);
});

test('the settings dialog sheet imports settings surface styles before broad overrides', () => {
  const mainCss = readSource('src/styles/settings-dialog.css');
  const settingsIndex = mainCss.indexOf("@import './settings.css';");
  const settingsMobileIndex = mainCss.indexOf("@import './settings-mobile.css';");
  const settingsApiKeysIndex = mainCss.indexOf("@import './settings-api-keys.css';");
  const settingsOutputTranslatorIndex = mainCss.indexOf("@import './settings-output-translator.css';");
  const settingsThemeBubbleIndex = mainCss.indexOf("@import './settings-theme-bubble.css';");
  const settingsDesktopIndex = mainCss.indexOf("@import './settings-desktop.css';");
  const settingsDangerIndex = mainCss.indexOf("@import './settings-danger.css';");
  const regressionIndex = mainCss.indexOf("@import './regression-overrides.css';");

  assert.ok(settingsIndex >= 0, 'settings-dialog.css should import settings.css');
  assert.ok(settingsMobileIndex > settingsIndex, 'settings-mobile.css should refine settings.css');
  assert.ok(settingsApiKeysIndex > settingsMobileIndex, 'settings-api-keys.css should refine settings controls after settings-mobile.css');
  assert.ok(settingsOutputTranslatorIndex > settingsApiKeysIndex, 'settings-output-translator.css should refine output and translator controls after API key styles');
  assert.ok(settingsThemeBubbleIndex > settingsOutputTranslatorIndex, 'settings-theme-bubble.css should refine theme and bubble controls after output/translator styles');
  assert.ok(settingsDesktopIndex > settingsThemeBubbleIndex, 'settings-desktop.css should load after extracted settings control styles');
  assert.ok(settingsDesktopIndex < regressionIndex, 'settings-desktop.css should load before final regression overrides');
  assert.ok(settingsDangerIndex > settingsDesktopIndex, 'settings-danger.css should load after desktop settings styles');
  assert.ok(settingsDangerIndex < regressionIndex, 'settings-danger.css should load before final regression overrides');
  assert.ok(regressionIndex > settingsDangerIndex, 'regression overrides should remain later in the cascade after settings danger styles');
});

test('settings keeps inactive user navigation regular-weight', () => {
  const desktopCss = readUiSource('src/styles/settings-desktop.css');

  assert.match(desktopCss, /#settings-modal\s+\.settings-nav-item:not\(\.active\)\s*\{[^}]*font-weight:\s*400\s*!important;/s);
  assert.match(desktopCss, /#settings-modal\s+#user-section-nav:not\(\.active\)\s*\{[^}]*font-weight:\s*400\s*!important;/s);
});
