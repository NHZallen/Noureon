// How the page asks a model, loaded when it is first needed (model-request-runtime.js): the streamed call with the person's memory and
// Noura, the provider support around it (search packets, linked pages, translated attachments), the council, the calls that must
// answer in a JSON shape, and naming a conversation from its first messages.

import { setPageReader } from '../projects/page-reader-ref.js';
import {
    buildTavilySearchQuery,
    formatTavilySearchPacket,
    getSearchCurrentDate,
    normalizePageReads,
    normalizeTinyfishSearch,
    withSearchContext
} from '../reply/model-request-formatting.js';
import { createStreamApiCall } from '../reply/stream-api-call.js';
import { getNotesMemory } from '../memory-store/memory-ref.js';
import { createCouncilResponseLifecycle } from '../council/council-response-lifecycle.js';
import { createProviderRequestSupport } from '../reply/provider-request-support.js';
import { createSettingsProviderStructuredHelpers } from '../settings/settings-provider-structured-helpers.js';
import { createSettingsTitleSummaryHelpers } from '../settings/settings-title-summary-helpers.js';
import { createMemoryModelRunner } from './memory-model-runner.js';
import { getModelReasoningConfig, isCouncilEnabled, modelSupportsToolCalling, normalizeReasoningEffort } from './model-registry.js';
import { createCurrentModelJson } from './current-model-json.js';
import { opencodeModelReadsOfficeViaPdf } from './opencode-models.js';
import { DEFAULT_SERVER_API_URL } from '../server-reply/server-reply.js';
import { createRelayFetch } from '../../../shared/run-record/relay.js';
import { createGifReader } from '../../../shared/pictures/gif-look.js';
import { createPageCouncilMembers } from '../council/council-members-page.js';

export function createModelRequestEngine({
    fetch, console, elements: ALL_ELEMENTS, models: MODELS, i18n, config, astras,
    cheapModelId: CHEAP_MODEL_ID, councilResponseCharLimit: COUNCIL_RESPONSE_CHAR_LIMIT, councilRetryDelayMs: COUNCIL_RETRY_DELAY_MS,
    councilMaxModels: COUNCIL_MAX_MODELS, getActiveConversation, normalizeConversationModel, getModelApiId, getApiKeyForProvider,
    getDefaultGenConfig, modelSupportsUploadedFile, modelSupportsVision, modelSupportsDocumentUpload, modelUsesTavilySearch,
    modelUsesNativeWebSearch, getErrorMessage, readErrorBody, getSingleDocumentTranslatorModel, getCouncilSelectedModels, getCouncilTexts,
    getCouncilRuntimeTexts, getCouncilAttachmentTranslationNeed, getCouncilTranslatorModel, renderHistorySidebar, conversationStateAccess,
    saveAppData, showNotification
}) {
    const streamApiCall = createStreamApiCall({
        getActiveConversation,
        normalizeConversationModel,
        getModelApiId,
        getApiKeyForProvider,
        getDefaultGenConfig,
        getConfig: () => config,
        getAstras: () => astras,
        getNotesMemory,
        modelSupportsUploadedFile,
        modelSupportsVision,
        getModelReasoningConfig,
        normalizeReasoningEffort,
        gifReader: createGifReader({ getKit: async () => (await import('../projects/project-media-view.js')).pageLookKit() }),
        getText: (key) => i18n[config.uiLanguage]?.[key] || '',
        // OpenCode Go and NVIDIA do not answer a browser: their requests go through our server.
        fetchImpl: createRelayFetch({ serverUrl: DEFAULT_SERVER_API_URL, fetchImpl: (...args) => fetch(...args) })
    });
    const runMemoryModel = createMemoryModelRunner({ streamApiCall, models: MODELS });
    const providerRequestSupport = createProviderRequestSupport({
        buildTavilySearchQuery,
        formatTavilySearchPacket,
        normalizeTinyfishSearch,
        normalizePageReads,
        withSearchContext,
        getErrorMessage,
        readErrorBody,
        getApiKeyForProvider,
        getConfig: () => config,
        streamApiCall,
        getSingleDocumentTranslatorModel,
        modelReadsOfficeViaPdf: opencodeModelReadsOfficeViaPdf,
        modelUsesTavilySearch,
        modelSupportsUploadedFile,
        modelSupportsVision,
        councilResponseCharLimit: COUNCIL_RESPONSE_CHAR_LIMIT,
        councilRetryDelayMs: COUNCIL_RETRY_DELAY_MS
    });
    // The web addresses that are sources of a project are read with the same reader (projects/project-files-access.js).
    setPageReader(providerRequestSupport.fetchPageContents);
    const {
        buildSingleModelTranslatedRequestParts,
        extractTextFromParts,
        fetchTavilySearchPacket,
        filterPartsForModelCapability,
        readLinkedPages,
        readsLinkedPages,
        streamCouncilApiCallWithRetry,
        truncateCouncilText
    } = providerRequestSupport;
    const councilResponseLifecycle = createCouncilResponseLifecycle({
        getSearchCurrentDate,
        getConfig: () => config,
        getActiveConversation,
        getCouncilSelectedModels,
        getCouncilTexts,
        getCouncilRuntimeTexts,
        getCouncilAttachmentTranslationNeed,
        getCouncilTranslatorModel,
        models: MODELS,
        councilMaxModels: COUNCIL_MAX_MODELS,
        extractTextFromParts,
        truncateCouncilText,
        filterPartsForModelCapability,
        readLinkedPages,
        readsLinkedPages,
        streamCouncilApiCallWithRetry,
        createMembers: createPageCouncilMembers({ streamApiCall, support: providerRequestSupport, getConfig: () => config, modelSupportsToolCalling, modelUsesNativeWebSearch, modelSupportsVision, retryDelayMs: COUNCIL_RETRY_DELAY_MS }),
        modelSupportsVision,
        modelSupportsDocumentUpload
    });
    const runModelCouncil = (...args) => councilResponseLifecycle.runModelCouncil(...args);
    const structuredHelpers = createSettingsProviderStructuredHelpers({
        fetchImpl: fetch,
        getApiKeyForProvider,
        readErrorBody,
        cheapModelId: CHEAP_MODEL_ID,
        logger: console
    });
    // The title of a conversation and the keywords of a search are asked of the model the person chose (a council: its synthesizer); the small Gemini model is the fallback.
    const callApiWithSchema = createCurrentModelJson({
        runMemoryModel,
        getActiveConversation,
        modelFor: (conv) => (conv ? (isCouncilEnabled(conv) ? getCouncilSelectedModels(conv)?.synthesizer : normalizeConversationModel(conv)) : null),
        fallback: structuredHelpers.callApiWithSchema,
        logger: console
    });
    const titleSummaryHelpers = createSettingsTitleSummaryHelpers({
        callApiWithSchema
    });
    const {
        requestTitleSummary
    } = titleSummaryHelpers;
    const generateTitleAndSummary = async (conv) => {
        const data = await requestTitleSummary(conv, undefined, {
            language: config.aiDefaultLanguage || config.uiLanguage
        });
        if (data && data.title) {
            conv.title = data.title;
            delete conv.summary;
            conv.isNaming = false;
            await saveAppData();
            renderHistorySidebar();
            if (conv.id === conversationStateAccess.getCurrentConversationId()) { ALL_ELEMENTS.headerTitle.textContent = conv.title; }
            showNotification(i18n[config.uiLanguage].autoNamed || '對話已自動命名', 'success');
        } else {
            conv.isNaming = false;
            await saveAppData();
            renderHistorySidebar();
            console.error("Auto-naming failed: No valid JSON found in the response.");
        }
    };
    return {
        streamApiCall,
        runMemoryModel,
        buildSingleModelTranslatedRequestParts,
        fetchTavilySearchPacket,
        streamCouncilApiCallWithRetry,
        runModelCouncil,
        callApiWithSchema,
        generateTitleAndSummary
    };
}
