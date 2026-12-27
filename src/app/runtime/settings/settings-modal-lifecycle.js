// The settings dialog (part of settings-auth-provider-lifecycle.js): built and filled with the current settings when it opens (the
// account part loaded the first time), and every setting saved as it changes.

import { collectSettingsSaveFormValues } from './settings-save-settings-helper.js';
import { getSearchProvider } from '../kernel/search-provider.js';
import { normalizeReplyInputMode } from '../features/reply-steering.js';
import { ensureAutoWebSearchSettingsControl as ensureAutoWebSearchControl, ensureProcessOpenSettingsControl } from './settings-vision-check-control.js';

export function createSettingsModalLifecycle({
    window, document, console, elements: ALL_ELEMENTS, getCurrentUser, runtimeStorageAdapter, models: MODELS, i18n, config,
    getSettingsText, getTavilySearchDepth, getApiKeyForProvider, saveConfig, showNotification, showCustomPrompt, showCustomDialog,
    showCustomConfirm, toggleModal, applyUiTheme, applyLanguage, renderModelSwitcher, renderTrash, renderUiColorOptions,
    updateThemeButtons, updateApiKeyWarningBadge, updateInputState, ensureSettingsMobileShell, renderSettingsMobileList, showSettingsMobileList,
    bindDesktopSettingsSections, activateDefaultDesktopSettingsSection, syncSettingsSectionForViewport,
    ensureCouncilTranslatorSettingsControls, prepareApiKeyInputsForSettings, persistApiKeyInputIntents, syncSearchProviderControls,
    renderTranslatorModelPickers
}) {
    const ensureUserSettingsNavigationShell = () => {
        const settingsNav = ALL_ELEMENTS.settingsNav;
        const personalizationNav = settingsNav?.querySelector('[data-section="personalization"]');
        if (!settingsNav || !personalizationNav) return;

        if (!document.getElementById('user-section-nav')) {
            const nav = document.createElement('li');
            nav.id = 'user-section-nav';
            nav.className = 'settings-nav-item p-3 rounded-md';
            nav.dataset.section = 'user';
            nav.dataset.langKey = 'userSettings';
            nav.textContent = getSettingsText('userSettings', 'User settings');
            personalizationNav.before(nav);
        }

        if (!document.getElementById('user-section')) {
            const personalizationSection = document.getElementById('personalization-section');
            if (!personalizationSection) return;
            const section = document.createElement('div');
            section.id = 'user-section';
            section.className = 'settings-section';
            personalizationSection.before(section);
        }

        // The security page (the login password, the sync password, the authenticator app) is beside the user page; its markup is made with it.
        if (!document.getElementById('security-section-nav')) {
            const nav = document.createElement('li');
            nav.id = 'security-section-nav';
            nav.className = 'settings-nav-item p-3 rounded-md';
            nav.dataset.section = 'security';
            nav.dataset.langKey = 'securitySettings';
            nav.textContent = getSettingsText('securitySettings', 'Security and sign-in');
            document.getElementById('user-section-nav').after(nav);
        }
        if (!document.getElementById('security-section')) {
            const section = document.createElement('div');
            section.id = 'security-section';
            section.className = 'settings-section';
            document.getElementById('user-section').after(section);
        }
    };
    let syncVaultControlsPromise;
    const loadSyncVaultControls = () => {
        if (!syncVaultControlsPromise) {
            syncVaultControlsPromise = import('./settings-sync-vault-controls.js').then(({ createSettingsSyncVaultControls }) => (
                createSettingsSyncVaultControls({
                    window,
                    document,
                    storage: runtimeStorageAdapter,
                    getCurrentUser,
                    getText: getSettingsText,
                    showNotification
                })
            ));
        }
        return syncVaultControlsPromise;
    };
    const ensureAutoWebSearchSettingsControl = () => ensureAutoWebSearchControl({ document, elements: ALL_ELEMENTS });
    // The rows of the replies card that load with the page; the visual check row loads with the dialog's parts.
    const ensureReplyRowsSettingsControl = () => {
        ensureProcessOpenSettingsControl({ document, elements: ALL_ELEMENTS, config });
    };
    // The heavier parts of the dialog load when it is first built (settings-dialog-parts.js): the visual check row with the Privacy and
    // Permissions tabs and the memory of notes. Saving waits for them.
    let dialogParts;
    const loadDialogParts = () => dialogParts ||= import('./settings-dialog-parts.js').then(({ createSettingsDialogParts }) => createSettingsDialogParts({
        document, elements: ALL_ELEMENTS, models: MODELS, i18n, config, getApiKeyForProvider, saveConfig,
        showNotification, showCustomPrompt, showCustomDialog
    }));
    let partsFilled = Promise.resolve();
    // The dialog's stylesheets load with it (styles/settings-dialog.css), not with the page.
    let settingsStyles;
    let styled = false;
    const loadSettingsStyles = () => settingsStyles ||= import('../../../styles/settings-dialog.css').then(() => { styled = true; }, (error) => {
        settingsStyles = null;
        console.warn('Loading the styles of the settings failed.', error);
    });
    // The controls show the settings as they are held. Saving reads all of them, so one left with an older value would write it back.
    const fillSettingsControls = () => {
        if (ALL_ELEMENTS.tavilySearchDepthSelect) ALL_ELEMENTS.tavilySearchDepthSelect.value = getTavilySearchDepth();
        if (ALL_ELEMENTS.searchProviderSelect) ALL_ELEMENTS.searchProviderSelect.value = getSearchProvider(config);
        syncSearchProviderControls();
        renderTranslatorModelPickers();
        ALL_ELEMENTS.autoNamingToggleSwitch.checked = config.autoNaming;
        ALL_ELEMENTS.autoWebSearchToggleSwitch.checked = config.enableAutoWebSearch;
        if (ALL_ELEMENTS.processToggle) ALL_ELEMENTS.processToggle.checked = config.processOpen === true;
        if (ALL_ELEMENTS.visionCheckToggleSwitch) ALL_ELEMENTS.visionCheckToggleSwitch.checked = config.visionCheckEnabled !== false;
        if (ALL_ELEMENTS.replyInputModeSelect) ALL_ELEMENTS.replyInputModeSelect.value = normalizeReplyInputMode(config.replyInputMode);
        ALL_ELEMENTS.uiLanguageSelect.value = config.uiLanguage;
        if (ALL_ELEMENTS.colorSchemeSelect) ALL_ELEMENTS.colorSchemeSelect.value = config.colorScheme || 'light';
        ALL_ELEMENTS.aiLanguageSelect.value = config.aiDefaultLanguage;
        if (ALL_ELEMENTS.visualRepliesSelect) ALL_ELEMENTS.visualRepliesSelect.value = config.visualReplies === 'concise' ? 'concise' : 'default';
        ALL_ELEMENTS.enableUpdateNotificationsToggle.checked = config.enableUpdateNotifications;
        updateThemeButtons();
        renderUiColorOptions();
    };
    let filled = false;
    // Settings from the cloud ("Sync now", a change on another device) come while the dialog is there. (After the page has taken them.)
    window?.addEventListener?.('astra:cloud-config', () => queueMicrotask(() => { if (filled) fillSettingsControls(); }));
    // `keepOpen`: the page is only built ahead (when the page is idle), not opened: a section the person has chosen on the phone meanwhile stays open.
    // `loadOnly`: the modules and styles it is built from are loaded, nothing more.
    // `listOnly`: the list of the sections of a phone, which is what is seen first; nothing is to be waited for once the styles are there.
    const setupSettingsModal = ({ keepOpen = false, loadOnly = false, listOnly = false } = {}) => {
        if (listOnly) {
            showSettingsMobileList({ animate: false });
            return styled ? null : loadSettingsStyles();
        }
        if (loadOnly) return Promise.all([loadSettingsStyles(), loadDialogParts(), loadSyncVaultControls()]).catch(() => null);
        const stylesReady = loadSettingsStyles();
        ensureSettingsMobileShell();
        ensureUserSettingsNavigationShell();
        ensureAutoWebSearchSettingsControl();
        ensureReplyRowsSettingsControl();
        ensureCouncilTranslatorSettingsControls();
        prepareApiKeyInputsForSettings();
        fillSettingsControls();
        filled = true;
        applyLanguage(config.uiLanguage);
        renderTrash();
        renderSettingsMobileList();
        const navItems = bindDesktopSettingsSections();
        activateDefaultDesktopSettingsSection(navItems);
        syncSettingsSectionForViewport(navItems, { keepOpen });
        const rebuildNavigation = () => {
            applyLanguage(config.uiLanguage);
            renderSettingsMobileList();
            const nextNavItems = bindDesktopSettingsSections();
            activateDefaultDesktopSettingsSection(nextNavItems);
            syncSettingsSectionForViewport(nextNavItems, { keepOpen: true });
        };
        // Built ahead it is done in pieces, with a breath between them, and the navigation once for all of them: a phone answers nothing while one is made.
        const breath = () => (keepOpen ? new Promise((resolve) => setTimeout(resolve, 80)) : null);
        let changed = false;
        const hasChanged = () => {
            if (keepOpen) changed = true;
            else rebuildNavigation();
        };
        partsFilled = loadDialogParts().then(async (parts) => {
            await breath();
            if (parts.build()) hasChanged();
        });
        partsFilled.catch(error => console.error('Failed to load the settings parts:', error));
        // The account part of the page is built once, when its module has loaded (the first open); the page is then built again from the start.
        // Every later open only refreshes its values: rebuilding the page again while it slides in made it flicker.
        const built = loadSyncVaultControls().catch((error) => {
            if (changed) rebuildNavigation();
            throw error;
        }).then(async (controls) => {
            if (keepOpen) await partsFilled.catch(() => {});
            await breath();
            const alreadyBuilt = document.getElementById('user-section')?.dataset.syncVaultSettingsInitialized === 'true';
            controls.ensureSyncVaultSettings();
            if (!alreadyBuilt) hasChanged();
            if (changed) {
                await breath();
                rebuildNavigation();
            }
            return controls;
        });
        built.then((controls) => controls.refreshSyncVaultControls()).catch(error => console.error('Failed to load sync vault settings:', error));
        // Resolves when the page is built (what the opener may wait for a moment, so it is not built while it moves).
        return Promise.all([built, partsFilled, stylesReady]).then(([controls]) => controls).catch(() => null);
    };
    const saveSettings = async ({ close = true, notify = true } = {}) => {
        const { uiLanguage: shownLanguage } = config;
        await persistApiKeyInputIntents();
        // The toggles of the loaded parts are read from the dialog: they are filled first.
        await partsFilled.catch(() => {});
        await loadDialogParts();
        const collectedSettings = collectSettingsSaveFormValues({
            document,
            elements: ALL_ELEMENTS,
            config
        });
        Object.assign(config, {
            searchProvider: collectedSettings.searchProvider,
            tavilySearchDepth: collectedSettings.tavilySearchDepth,
            councilTranslatorModelId: collectedSettings.councilTranslatorModelId,
            singleDocumentTranslatorModelId: collectedSettings.singleDocumentTranslatorModelId,
            enableAutoWebSearch: collectedSettings.enableAutoWebSearch,
            visionCheckEnabled: collectedSettings.visionCheckEnabled,
            colorScheme: collectedSettings.colorScheme,
            processOpen: collectedSettings.processOpen,
            fileModeDefault: collectedSettings.fileModeDefault,
            replyInputMode: collectedSettings.replyInputMode,
            autoNaming: collectedSettings.autoNaming,
            uiLanguage: collectedSettings.uiLanguage,
            aiDefaultLanguage: collectedSettings.aiDefaultLanguage,
            visualReplies: collectedSettings.visualReplies,
            enableUpdateNotifications: collectedSettings.enableUpdateNotifications
        });
        Object.assign(config.uiTheme, collectedSettings.uiTheme);
        applyUiTheme();
        await saveConfig();
        // (The words and what is made of them only in another language: every switch that was pressed had the whole page written again, the store too.)
        if (config.uiLanguage !== shownLanguage) applyLanguage(config.uiLanguage);
        renderModelSwitcher();
        if (close) {
            toggleModal(ALL_ELEMENTS.settingsModal, false);
        }
        updateApiKeyWarningBadge();
        updateInputState();
        if (notify) {
            showNotification(i18n[config.uiLanguage].settingsSaved || '設定已儲存！');
        }
    };
    return { setupSettingsModal, saveSettings };
}
