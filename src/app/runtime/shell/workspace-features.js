// The workspace features of the chat page: the search, the uploads and the sidebar; the batch actions, the import and export;
// the dashboard, made the first time it is used; the warning on the API key; the
// closing of popovers and the copy to the clipboard. Made once by the application shell (shell.js), which hands in what they use.

import { collapseTriggers } from '../features/popover-escape.js';
import { createBatchImportLifecycle } from './batch-import-lifecycle.js';
import { createSearchUploadSidebarLifecycle } from './search-upload-sidebar-lifecycle.js';
import { createApiKeyWarningBadgeUpdater } from './api-key-warning-badge.js';
import { takeFirstModel } from './first-model.js';
import { keysSettled } from '../security/keys-settled.js';
import { createLazyFunctions } from '../kernel/lazy-functions.js';
import { getNotesMemory, setMemoryModelRunner } from '../memory-store/memory-ref.js';

export function createWorkspaceFeatures({
    window, document, navigator, fetch, File, FileReader: FileReaderCtor, Image: ImageCtor, URL, Event,
    Chart, loadChart, loadArchiveVendor, requestAnimationFrame, setTimeout, clearTimeout, crypto, console = globalThis.console,
    elements: ALL_ELEMENTS, i18n, models: MODELS,
    runtimeConfigAccess, runtimeAppDataStore, liveConversationsBridge, runtimeStorageAdapter = null, runtimeDialogCoordinator,
    conversationStateAccess,
    // Who is signed in, the files waiting to be sent, the sidebar and the batch selection (shell/shell-state.js).
    session, uploads, sidebar, selection,
    // Functions made after these features (the page features, the start of the page): each is called only once the page runs.
    updateInputState, renderModelSwitcher = () => {}, setupSettingsModal, initChatApp, applyUiTheme, applyLanguage, setupTimeAnalysis,
    getSensitiveApiKeys, mergeSensitiveApiKeys, saveSensitiveConfig, saveConfig, saveAppData,
    showNotification, showCustomConfirm, showCustomPrompt, toggleModal, toggleSelectionMode,
    escapeHTML, renderUserText, renderMarkdownWithFormulas,
    startNewChat, loadChat, getActiveConversation, moveConversationToFolder, createNewFolder,
    normalizeConversationModel, isCouncilEnabled, modelSupportsVision, getCouncilValidation, getApiKeyForProvider,
    // The store of generated images (generated-image-runtime.js), loaded when first needed.
    getGeneratedImageRuntime,
    streamApiCall = null, runMemoryModel = null, callApiWithSchema, getOutputMode, hashString, constantTimeEqual,
    processInChunks, getBackupUsername, createPasswordRecord, getUserKey, setItem,
    logger = console
}) {
    const getConfig = () => runtimeConfigAccess.getConfig();
    // What is set in the interactive panels of an answer goes into its message, and a panel that does not work goes back to its model; its pictures are looked for with the person's search key. Loaded after the page.
    import('../messages/start-panels.js').then(({ startPanels }) => startPanels({ document, dataStore: runtimeAppDataStore, getActiveConversation, saveAppData, streamApiCall, normalizeConversationModel, getConfig, getApiKeyForProvider })).catch((error) => logger.warn?.('What is set in a panel is not kept.', error));
    // A picture that is looked at by itself has a message box under it (ui/viewer/).
    import('../messages/ask-about-picture.js').then(({ startAskingAboutPictures }) => startAskingAboutPictures({ document, getActiveConversation, getText: (key) => i18n[getConfig().uiLanguage]?.[key] || key })).catch((error) => logger.warn?.('Nothing can be asked about a picture.', error));
    const getConversations = () => liveConversationsBridge.getConversations();
    // The chart of the dashboard drawn last.
    let modelPieChart = null;

    const resolveUploadUpdateInputState = (...args) => updateInputState(...args);

    const searchUploadSidebarLifecycle = createSearchUploadSidebarLifecycle({
        window,
        document,
        navigator,
        fetch,
        File,
        FileReaderCtor,
        ImageCtor,
        elements: ALL_ELEMENTS,
        getConfig,
        getConversations,
        getUploadedFiles: uploads.getUploadedFiles,
        setUploadedFiles: uploads.setUploadedFiles,
        getSidebarOpen: sidebar.isSidebarOpen,
        setSidebarOpen: sidebar.setSidebarOpen,
        escapeHTML,
        renderUserText,
        renderMarkdownWithFormulas,
        loadChat,
        toggleModal,
        callApiWithSchema,
        resolveUploadUpdateInputState,
        getActiveConversation,
        showNotification,
        i18n,
        randomUUID: () => crypto.randomUUID(),
        scheduleTimeout: (...args) => setTimeout(...args),
        clearScheduledTimeout: (...args) => clearTimeout(...args),
        logger
    });

    const {
        performSearchAndRenderResults,
        generateSearchKeywords,
        calculateRelevanceScores,
        renderFilePreviews,
        removeFile,
        handleFileSelection,
        toggleSidebar
    } = searchUploadSidebarLifecycle;

    const batchImportLifecycle = createBatchImportLifecycle({
        window,
        document,
        navigator,
        URL,
        File,
        loadArchiveVendor,
        elements: ALL_ELEMENTS,
        setupSettingsModal,
        initChatApp,
        runtimeStorageAdapter,
        getConfig,
        getSensitiveApiKeys,
        mutateConfig: (mutator) => {
            if (typeof mutator === 'function') return mutator(getConfig());
            Object.assign(getConfig(), mutator);
            return getConfig();
        },
        mergeSensitiveApiKeys,
        getCurrentUser: session.getCurrentUser,
        setCurrentUser: session.setCurrentUser,
        getConversations,
        getFolders: () => runtimeAppDataStore.getFolders(),
        getAstras: () => runtimeAppDataStore.getAstras(),
        getPersonalMemories: () => runtimeAppDataStore.getPersonalMemories(),
        replaceAllAppData: (nextAppData) => runtimeAppDataStore.replaceAll(nextAppData),
        getSelectedConversationIds: selection.getSelectedConversationIds,
        conversationStateAccess,
        runtimeDialogCoordinator,
        saveAppData,
        saveConfig,
        saveSensitiveConfig,
        toggleSelectionMode,
        toggleModal,
        showNotification,
        showCustomConfirm,
        showCustomPrompt,
        moveConversationToFolder,
        createNewFolder,
        startNewChat,
        processInChunks,
        getBackupUsername,
        createPasswordRecord,
        getUserKey,
        setItem,
        hashString,
        constantTimeEqual,
        requestAnimationFrame,
        applyUiTheme,
        applyLanguage,
        loadChat,
        getOutputMode,
        i18n,
        randomUUID: () => crypto.randomUUID(),
        getGeneratedImageBlob: async descriptor => (await getGeneratedImageRuntime()).assetStore.getBlob(descriptor),
        saveGeneratedImageBlob: async (descriptor, blob) => {
            await (await getGeneratedImageRuntime()).assetStore.put(descriptor, blob);
        },
        scheduleTimeout: (callback, ms) => setTimeout(callback, ms),
        delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        logger
    });

    const {
        handleBatchDelete,
        handleBatchArchive,
        handleBatchMove,
        renderBatchMoveModal,
        batchMoveToFolder,
        handleExport,
        performImport,
        handleImport,
        handleImportOnAuth,
        processAuthImport
    } = batchImportLifecycle;

    // The memory of notes reads the old conversations with the same small-request runner (memory-store/page-rebuild.js).
    setMemoryModelRunner((...args) => runMemoryModel(...args));

    const warnOfMissingKey = createApiKeyWarningBadgeUpdater({
        elements: ALL_ELEMENTS, getActiveConversation, normalizeConversationModel, isCouncilEnabled, getCouncilValidation, getApiKeyForProvider, keysSettled
    });
    // (Called wherever the keys may have changed: the first key of a new person gives the empty chat that is open a model it can use.)
    const updateApiKeyWarningBadge = () => {
        if (takeFirstModel(getActiveConversation(), { config: getConfig(), conversations: getConversations() })) renderModelSwitcher();
        warnOfMissingKey();
    };
    // What the memory of notes learns from a turn (memory-store/page-curator.js), loaded the first time a reply is finished.
    const learnFromTurn = (conversation) => import('../memory-store/page-curator.js').then(({ curateNotesTurn }) => curateNotesTurn({ conversation, getConfig, getMemory: getNotesMemory, runMemoryModel, models: MODELS, getApiKeyForProvider, saveAppData, document }));
    // The dashboard loads the first time it is opened.
    const {
        openDashboard,
        renderDashboardStats,
        renderModelUsageChart
    } = createLazyFunctions(() => import('./dashboard-lifecycle.js').then(({ createDashboardLifecycle }) => createDashboardLifecycle({
        Chart,
        loadChart,
        document,
        elements: ALL_ELEMENTS,
        getConfig,
        getConversations,
        getFolders: () => runtimeAppDataStore.getFolders(),
        getModelPieChart: () => modelPieChart,
        setModelPieChart: (chart) => {
            modelPieChart = chart;
        },
        models: MODELS,
        i18n,
        toggleModal,
        setupTimeAnalysis
    })), ['openDashboard', 'renderDashboardStats', 'renderModelUsageChart']);

    function closeAllPopovers() {
        document.querySelectorAll('.popover.visible').forEach(popover => {
            popover.classList.remove('visible');
        });
        // The model, thinking and attachment buttons stay highlighted while they read as expanded.
        collapseTriggers(document);
    }

    async function copyTextToClipboard(text) {
        if (navigator.clipboard && window.isSecureContext) {
            try {
                await navigator.clipboard.writeText(text);
                return;
            } catch (err) {
                console.warn('Clipboard API failed; falling back to execCommand.', err);
            }
        }
        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.top = '-9999px';
        textArea.style.left = '-9999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
            const successful = document.execCommand('copy');
            if (!successful) {
                throw new Error('Fallback copy command failed.');
            }
        } catch (err) {
            document.body.removeChild(textArea);
            throw err;
        }
        document.body.removeChild(textArea);
    }

    return {
        learnFromTurn,
        updateApiKeyWarningBadge,
        openDashboard,
        renderDashboardStats,
        renderModelUsageChart,
        performSearchAndRenderResults,
        generateSearchKeywords,
        calculateRelevanceScores,
        renderFilePreviews,
        removeFile,
        handleFileSelection,
        toggleSidebar,
        handleBatchDelete,
        handleBatchArchive,
        handleBatchMove,
        renderBatchMoveModal,
        batchMoveToFolder,
        handleExport,
        performImport,
        handleImport,
        handleImportOnAuth,
        processAuthImport,
        closeAllPopovers,
        copyTextToClipboard
    };
}
