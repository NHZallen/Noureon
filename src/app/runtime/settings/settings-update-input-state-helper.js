import { getSearchProvider } from '../kernel/search-provider.js';
import { chatsUnderVisionCheck } from '../features/vision-check-lock.js';
import { visionText } from '../../../shared/files/vision/vision-texts.js';
import { getResearchMode } from '../research/research-bridge.js';
import { projectPlaceholder } from '../projects/project-placeholder.js';
import { replySteering } from '../features/reply-steering.js';
import { replyUnderWay } from '../features/reply-stop.js';
import { browserWorkShown } from '../browser-agent/browser-running.js';
import { syncSvgEditGate } from '../images/svg-edit-gate.js';
import { keysSettled } from '../security/keys-settled.js';

export function createSettingsUpdateInputStateHelper({
    elements,
    // The quoted text and the reply being made (shell/shell-state.js).
    getQuoteReference,
    getAbortController,
    getConfig,
    getUploadedFiles,
    i18n,
    getActiveConversation,
    normalizeConversationModel,
    getApiKeyForProvider,
    conversationNeedsTavilySearch,
    getCouncilValidation,
    isCouncilEnabled,
    notify = () => {}
}) {
    // What the box of the message says when its model has no API key: a tap on the shut box tells it again (the box alone only shakes).
    let blockedNotice = '';
    let noticeAt = 0;
    const tellBlocked = () => {
        const now = Date.now();
        if (!blockedNotice || now - noticeAt < 2500) return;
        noticeAt = now;
        notify(blockedNotice, 'warning');
    };
    try { elements.messageInput?.addEventListener?.('pointerdown', tellBlocked); } catch { /* the box is not there yet: it only shakes */ }
    const updateInputState = () => {
        const config = getConfig();
        const uploadedFiles = getUploadedFiles();
        const hasQuoteInquiry = String(getQuoteReference()?.text || '').trim() !== '';
        const hasContent = elements.messageInput.value.trim() !== '' || uploadedFiles.length > 0 || hasQuoteInquiry;
        const { submitButton, submitButtonIcon } = elements;
        // What the button does is its tip (ui/tooltips/icon-tooltips.js): it sends, or stops the reply while one is made and the box is empty.
        const tipTexts = i18n[config.uiLanguage] || {};
        const setSubmitLabel = (key) => { const label = tipTexts[key]; if (label && submitButton.getAttribute('aria-label') !== label) submitButton.setAttribute('aria-label', label); };
        // The browser agent works beside the talk: with an empty box and no reply under way, the button stops that work.
        const browserWork = !replyUnderWay(getAbortController()) && !hasContent ? browserWorkShown(getActiveConversation()?.id) : null;
        const browsing = Boolean(browserWork);
        // (The run the button stops is written on it, for the click: composer-input-bindings.js.)
        if (browsing) submitButton.setAttribute?.('data-stops-browser', browserWork.runId);
        else submitButton.removeAttribute?.('data-stops-browser');
        setSubmitLabel((replyUnderWay(getAbortController()) || browsing) && !hasContent ? 'stopReply' : 'sendMessage');
        // Nothing to send and nothing to say why: where there is a microphone it stands alone (ui/voice/voice-input.css hides the button then).
        const idle = (on) => submitButton.toggleAttribute?.('data-idle', on);
        idle(false);
        // The send button while a reply is made follows the box: something in it is sent (see features/reply-steering.js), nothing stops the reply.
        replySteering.setDraft(hasContent);
        const sendIconHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"></path><path d="m5 12 7-7 7 7"></path></svg>`;
        const disabledIconHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="m5.7 5.7 12.6 12.6"></path></svg>`;
        const stopIconHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect></svg>`;
        if (replyUnderWay(getAbortController()) || browsing) {
            submitButton.disabled = false;
            submitButtonIcon.innerHTML = hasContent ? sendIconHTML : stopIconHTML;
            return;
        }
        const conv = getActiveConversation();
        if (!conv) {
            idle(!hasContent);
            submitButton.disabled = true;
            submitButtonIcon.innerHTML = disabledIconHTML;
            return;
        }
        if (conv.archived) {
            elements.messageInput.disabled = true;
            submitButton.disabled = true;
            elements.messageInput.placeholder = i18n[config.uiLanguage].viewingArchived || '正在檢視封存的對話，無法傳送訊息。';
            return;
        }
        const modelInfo = normalizeConversationModel(conv);
        syncSvgEditGate(globalThis.document?.documentElement, modelInfo);
        const provider = modelInfo?.provider;
        const councilValidation = getCouncilValidation(conv);
        const hasTavilyKey = !conversationNeedsTavilySearch(conv) || !!getApiKeyForProvider(getSearchProvider(config));
        const hasModelApiKey = isCouncilEnabled(conv)
            ? councilValidation.reason !== 'missingApiKey'
            : !!getApiKeyForProvider(provider);
        // While the keys may still arrive (the sync, the unlock of the vault: security/keys-settled.js) the box is shown as it is with a key, not shut and asking for one;
        // the button still follows the keys that are there.
        const boxHasKey = hasModelApiKey || !keysSettled();
        const canSubmitWithSearch = hasTavilyKey;
        const hasApiKey = hasModelApiKey && canSubmitWithSearch;
        const texts = i18n[config.uiLanguage] || {};
        blockedNotice = boxHasKey || isCouncilEnabled(conv) ? '' : String(texts.modelNeedsKeyNotice || texts.enterApiKeyPlaceholder || '').replace('{model}', modelInfo?.name || modelInfo?.id || '');
        elements.messageInput.disabled = !boxHasKey;
        elements.messageInput.placeholder = boxHasKey
            ? (isCouncilEnabled(conv) && !councilValidation.ok ? councilValidation.message : i18n[config.uiLanguage].enterMessagePlaceholder)
            : i18n[config.uiLanguage].enterApiKeyPlaceholder;
        // A deep research is being done in this chat: what is written is an instruction for it.
        const researchHint = boxHasKey ? getResearchMode()?.placeholder?.() : null;
        if (researchHint) elements.messageInput.placeholder = researchHint;
        // A chat of a project says whom it writes to (runtime/projects/project-placeholder.js).
        else if (boxHasKey && !(isCouncilEnabled(conv) && !councilValidation.ok)) { const projectHint = conv.sharedView?.hint || projectPlaceholder(conv); if (projectHint) elements.messageInput.placeholder = projectHint; } // (a shared chat being read says it will be saved as the reader's own)
        // The visual check of the last message is still running: nothing can be sent until it is done or stopped.
        if (chatsUnderVisionCheck.has(conv.id)) {
            elements.messageInput.placeholder = visionText(config.uiLanguage, 'sendLocked');
            submitButton.disabled = true;
            submitButtonIcon.innerHTML = disabledIconHTML;
            return;
        }
        if (!hasApiKey || !hasContent || (isCouncilEnabled(conv) && !councilValidation.ok)) {
            // (Nor is anything said while the keys may still arrive: the button showed itself shut for a moment at each loading of the page.)
            idle(!hasContent && (!keysSettled() || (hasApiKey && !(isCouncilEnabled(conv) && !councilValidation.ok))));
            submitButton.disabled = true;
            submitButtonIcon.innerHTML = disabledIconHTML;
        } else {
            submitButton.disabled = false;
            submitButtonIcon.innerHTML = sendIconHTML;
        }
    };

    return {
        updateInputState
    };
}
