import { normalizeSearchProvider } from '../kernel/search-provider.js';
import { normalizeColorScheme } from '../../../data/color-scheme-choices.js';
import { normalizeReplyInputMode } from '../features/reply-steering.js';

export function collectSettingsSaveFormValues({
    document,
    elements,
    config
} = {}) {
    // The colour menu keeps the choice on its own element until it is saved.
    const selectedThemeMode = (elements.uiColorOptions.dataset.mode || config.uiTheme.mode) === 'custom' ? 'custom' : 'default';
    const selectedCustomColor = elements.uiColorOptions.dataset.color || config.uiTheme.customColor;

    return {
        // Kept as it was where the setting is not shown.
        searchProvider: elements.searchProviderSelect ? normalizeSearchProvider(elements.searchProviderSelect.value) : normalizeSearchProvider(config.searchProvider),
        tavilySearchDepth: elements.tavilySearchDepthSelect?.value === 'advanced' ? 'advanced' : 'basic',
        councilTranslatorModelId: elements.councilTranslatorModelSelect?.value || null,
        singleDocumentTranslatorModelId: elements.singleDocumentTranslatorModelSelect?.value || null,
        enableAutoWebSearch: elements.autoWebSearchToggleSwitch.checked,
        visionCheckEnabled: elements.visionCheckToggleSwitch?.checked !== false,
        // Kept as it was where the setting is not shown.
        colorScheme: normalizeColorScheme(elements.colorSchemeSelect ? elements.colorSchemeSelect.value : config.colorScheme),
        // Kept as it was where the setting is not shown.
        processOpen: elements.processToggle ? elements.processToggle.checked : config.processOpen === true,
        // Kept as it was where the setting is not shown.
        fileModeDefault: elements.fileModeDefaultSelect?.value === 'standard' ? 'standard'
            : elements.fileModeDefaultSelect ? 'advanced' : (config.fileModeDefault === 'standard' ? 'standard' : 'advanced'),
        // Kept as it was where the setting is not shown.
        replyInputMode: normalizeReplyInputMode(elements.replyInputModeSelect ? elements.replyInputModeSelect.value : config.replyInputMode),
        autoNaming: elements.autoNamingToggleSwitch.checked,
        uiLanguage: elements.uiLanguageSelect.value,
        aiDefaultLanguage: elements.aiLanguageSelect.value,
        visualReplies: elements.visualRepliesSelect?.value === 'concise' ? 'concise' : 'default',
        enableUpdateNotifications: elements.enableUpdateNotificationsToggle.checked,
        uiTheme: {
            mode: selectedThemeMode,
            customColor: selectedCustomColor
        }
    };
}
