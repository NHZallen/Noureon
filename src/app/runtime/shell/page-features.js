// The page features of the chat page: the theme and its colours, the time analysis chart, the Noura store and the avatar editor, the
// change of the interface language, the menus of a long press on a phone, the scroll button and the visibility of messages, the
// notice of the latest update and the trash. Made once by the application shell (shell.js), which hands in what they use.

import { createTrashLifecycle } from '../features/trash-lifecycle.js';
import { createAstraStoreLifecycle } from '../features/astra-store-lifecycle.js';
import { createLanguageApply } from '../features/language-apply.js';
import { createChatScrollLifecycle } from '../features/chat-scroll-lifecycle.js';
import { createLatestUpdateNotice } from '../features/latest-update-notice.js';
import { createMobileContextMenus } from '../features/mobile-context-menus.js';
import { createThemeAppearanceLifecycle } from '../features/theme-appearance-lifecycle.js';
import { rememberEarlyPresses } from '../../ui/pages/early-press.js';

export function createPageFeatures({
    window, document, navigator, fetch, File, Event, Image, FileReader, Chart, Cropper, loadChart, loadCropper,
    ResizeObserver, IntersectionObserver, requestAnimationFrame, setTimeout, clearTimeout, crypto, console,
    elements: ALL_ELEMENTS, runtimeConfigAccess, runtimeAppDataStore, liveConversationsBridge, runtimeDialogCoordinator, i18n,
    OFFICIAL_ASTRAS, updateLogs, productVersion, UI_THEME_COLORS,
    updateInputState, updateApiKeyWarningBadge = () => {}, setTheme, updateThemeButtons, saveConfig, saveAppData,
    deleteConversationsFromCloud, deleteAstrasFromCloud = async () => {},
    showNotification, showCustomConfirm, toggleModal, escapeHTML, sanitizeTrustedHTML,
    renderAll, renderAstras, renderInputIndicators, renderCouncilControls = () => {},
    showRenameModal, togglePinChat, archiveChat, deleteChat, moveConversationToFolder, renderBatchMoveModal,
    showFolderSettingsModal, deleteFolder, deleteAstras, editAstras,
    formatFullTimestamp, renderUserText, renderMarkdownWithFormulas, bindGeneratedImageAssets = async () => {}
}) {
    const getConfig = () => runtimeConfigAccess.getConfig();
    const getUiLanguage = () => runtimeConfigAccess.getUiLanguage();
    const getConversations = () => liveConversationsBridge.getConversations();
    rememberEarlyPresses(document);
    // Says once if the API keys kept on this device cannot be read (security/local-key-seal.js).
    // (Loaded after the page: a key found unreadable before that is told when it starts.)
    import('../security/local-key-notice.js').then(({ startLocalKeyNotice }) => startLocalKeyNotice({ window, getText: (key, fallback) => i18n[getUiLanguage()]?.[key] || fallback, showNotification }));
    // The header follows keys that arrive from the sync or the unlock of the vault (loaded after the page: the first of them comes later).
    import('../security/keys-arrived.js').then(({ refreshWhenKeysArrive }) => refreshWhenKeysArrive({ window, refresh: () => { updateApiKeyWarningBadge(); updateInputState(); } }));
    const themeAppearanceLifecycle = createThemeAppearanceLifecycle({
        window,
        document,
        Image,
        FileReader,
        Cropper,
        elements: ALL_ELEMENTS,
        getConfig,
        i18n,
        UI_THEME_COLORS,
        setTheme,
        updateThemeButtons,
        saveConfig,
        showNotification,
        toggleModal,
        logger: console
    });
    const applyUiTheme = (...args) => themeAppearanceLifecycle.applyUiTheme(...args);
    const renderUiColorOptions = (...args) => themeAppearanceLifecycle.renderUiColorOptions(...args);
    // (Loaded when the dashboard is opened, the only place that shows it.)
    let timeAnalysis = null;
    const setupTimeAnalysis = () => {
        timeAnalysis ||= import('../features/time-analysis-chart.js').then(({ createTimeAnalysisChart }) => createTimeAnalysisChart({ document, elements: ALL_ELEMENTS, getConversations, runtimeConfigAccess, i18n, Chart, loadChart }));
        return timeAnalysis.then((chart) => chart.setupTimeAnalysis()).catch((error) => { timeAnalysis = null; console.error('The time analysis did not load.', error); });
    };
    const {
        openStore,
        closeStore,
        renderStore,
        handleSubscription,
        openAvatarEditor,
        handleAvatarUpload,
        handleConfirmAvatarCrop,
        cancelAvatarCrop
    } = createAstraStoreLifecycle({
        document, elements: ALL_ELEMENTS, i18n, OFFICIAL_ASTRAS, getUiLanguage,
        getAstras: () => runtimeAppDataStore.getAstras(),
        replaceAstras: (next) => runtimeAppDataStore.replaceAstras(next),
        requestAnimationFrame, crypto, console, FileReader, Cropper, loadCropper, escapeHTML, deleteAstrasFromCloud, showNotification, toggleModal, saveAppData, renderAstras
    });
    const applyLanguage = createLanguageApply({
        window, document, elements: ALL_ELEMENTS, i18n, updateInputState, console,
        renderAstras, renderInputIndicators, renderCouncilControls, renderStore,
        renderTrash: (...args) => renderTrash(...args),
    });
    const { showMobileContextMenu, showMobileContextMenuForFolder, showMobileContextMenuForAstras } = createMobileContextMenus({
        document, elements: ALL_ELEMENTS, i18n, getUiLanguage, getConversations,
        getFolders: () => runtimeAppDataStore.getFolders(),
        getAstras: () => runtimeAppDataStore.getAstras(),
        requestAnimationFrame, setTimeout,
        showRenameModal, togglePinChat, archiveChat, deleteChat, moveConversationToFolder, renderBatchMoveModal,
        showFolderSettingsModal, deleteFolder, deleteAstras, openAvatarEditor, editAstras, toggleModal
    });
    const { setupScrollToBottomButton, setupMessageIntersectionObserver, disconnectMessageObserver, isAutoScrolling } = createChatScrollLifecycle({
        elements: ALL_ELEMENTS, requestAnimationFrame, setTimeout, clearTimeout, ResizeObserver, IntersectionObserver
    });
    const { checkAndShowLatestUpdate, updateDisplayedVersion } = createLatestUpdateNotice({
        document, elements: ALL_ELEMENTS, getConfig, i18n, updateLogs, productVersion, sanitizeTrustedHTML, toggleModal, saveConfig
    });
    const {
        renderTrash,
        handleRestoreTrashItem,
        handleDeleteTrashItemPermanently,
        showTrashItemInViewModal,
        toggleTrashSelectionMode,
        renderTrashBatchActionBar,
        handleBatchRestoreFromTrash,
        handleBatchDeleteFromTrash,
        handleEmptyTrash
    } = createTrashLifecycle({
        document,
        navigator,
        fetch,
        File,
        elements: ALL_ELEMENTS,
        getConversations,
        replaceConversations: (nextConversations) => liveConversationsBridge.replaceConversations(nextConversations),
        saveAppData,
        renderAll,
        getI18n: () => i18n,
        getUiLanguage,
        showCustomConfirm,
        showNotification,
        showCoordinatedNotification: (...args) => runtimeDialogCoordinator.showNotification(...args),
        deleteConversationsFromCloud,
        toggleModal,
        formatFullTimestamp,
        renderUserText,
        renderModelText: renderMarkdownWithFormulas,
        bindGeneratedImageAssets,
        escapeHTML,
        scheduleTimeout: setTimeout,
        clearScheduledTimeout: clearTimeout,
        createChangeEvent: () => new Event('change')
    });
    return Object.freeze({
        setupTimeAnalysis,
        applyUiTheme,
        renderUiColorOptions,
        openStore,
        closeStore,
        renderStore,
        handleSubscription,
        openAvatarEditor,
        handleAvatarUpload,
        handleConfirmAvatarCrop,
        cancelAvatarCrop,
        applyLanguage,
        showMobileContextMenu,
        showMobileContextMenuForFolder,
        showMobileContextMenuForAstras,
        setupScrollToBottomButton,
        checkAndShowLatestUpdate,
        setupMessageIntersectionObserver,
        disconnectMessageObserver,
        isAutoScrolling,
        renderTrash,
        handleRestoreTrashItem,
        handleDeleteTrashItemPermanently,
        showTrashItemInViewModal,
        toggleTrashSelectionMode,
        renderTrashBatchActionBar,
        handleBatchRestoreFromTrash,
        handleBatchDeleteFromTrash,
        handleEmptyTrash,
        updateDisplayedVersion
    });
}
