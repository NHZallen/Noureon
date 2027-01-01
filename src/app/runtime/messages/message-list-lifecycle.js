import { fadeOutPreviousChat } from '../../ui/motion/chat-switch-ghost.js';
import { announceMessageDrawn } from '../../ui/memory-notes/memory-events.js';
import { distanceToEnd, followTop, isReaderScrolling, setScrollTopQuietly } from '../../ui/motion/reader-scroll-guard.js';
import { revealArrival } from '../../ui/motion/arrival-reveal.js';
import { streamInMessage } from '../../ui/motion/stream-in.js';
import { morphChildren } from '../../ui/motion/morph-children.js';
import { createFileSkeleton } from '../../ui/files/file-skeleton.js';
import { takeArrival } from './arriving-messages.js';
import { keepTimeMarksCurrent, timeMarkHTML } from '../../ui/time-mark/time-mark.js';
import { createWaitingMessages } from './waiting-messages.js';
import { loadImageWait } from '../../ui/image-wait/image-wait-markup.js';
import { greetingHtml } from '../../ui/greeting/greeting.js';
import { clipText } from '../utils/clip-text.js';

// How far above the bottom of the chat the newest words are kept while a message is typed in (the message box lies over its end).
const FOLLOW_MARGIN_PX = 160;
// At the end of the chat is within this far of it; a chat moved more than this since the last follow was moved by the reader.
const FOLLOW_NEAR_PX = 24;
const FOLLOW_MOVED_PX = 4;

export function createMessageListLifecycle({
    document,
    elements,
    getActiveConversation,
    getAutoNaming,
    getCurrentUserName,
    getText,
    buildMessageRenderView,
    buildMediaAttachmentView,
    renderUserText,
    renderMarkdownWithFormulas,
    bindMediaPreviewButtons,
    getHistorySourceViews = () => [],
    getHistorySourceTexts = () => ({}),
    // Whether a message (a note of a visual check) offers to check its files again, in its conversation.
    getVisionRetry = () => false,
    openHistorySourceConversation = () => {},
    bindGeneratedImageAssets = async () => {},
    saveAppData,
    renderModelSwitcher,
    renderInputIndicators,
    renderCouncilControls,
    setupMessageIntersectionObserver,
    updateInputState,
    scheduleFrame,
    isAutoScrolling,
    syncComposerLayout = () => {},
    logError = (...args) => console.error(...args)
}) {
    let renderSequence = 0;
    let clearPendingBottomAnchor = () => {};
    let renderedConversationId = null;

    // This intentionally reflects only what can change a message view. Cloud sync assigns
    // storage ids/status fields after a local response, but those fields do not alter the DOM.
    // Keeping the signature here lets a later cloud echo preserve an already-finalized stream.
    const canonicalizeForView = (value) => {
        if (Array.isArray(value)) return value.map(canonicalizeForView);
        if (!value || typeof value !== 'object') return value;
        return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalizeForView(value[key])]));
    };

    const summarizeAssetPayload = (value) => {
        if (typeof value === 'string') {
            return {
                length: value.length,
                prefix: value.slice(0, 48),
                suffix: value.slice(-48)
            };
        }
        if (!value || typeof value !== 'object') return value;
        return {
            cloudPath: value.__astraCloudAsset?.path || value.path || null,
            type: value.__astraCloudAsset?.encoding || value.type || null
        };
    };

    const getMessagePartViewState = (part = {}) => {
        const state = {};
        if (part.text && !part.quoteContext) state.text = part.text;
        if (part.displayText !== undefined) state.displayText = part.displayText;
        if (part.imageGenerationLoading) {
            state.imageGenerationLoading = true;
            state.imageAspectRatio = part.imageAspectRatio || null;
            state.imageStartedAt = part.imageStartedAt || null;
        }
        if (part.inlineData) {
            const { data, ...inlineData } = part.inlineData;
            state.inlineData = { ...inlineData, data: summarizeAssetPayload(data) };
        }
        if (part.generatedImage) {
            const { cloudAsset, _zipRef: _ignoredZipRef, ...generatedImage } = part.generatedImage;
            state.generatedImage = { ...generatedImage, cloudAsset: summarizeAssetPayload(cloudAsset) };
        }
        if (part.sandboxFile) {
            // Redraw once the file's bytes arrive (a synced copy being downloaded).
            const { data, ...sandboxFile } = part.sandboxFile;
            state.sandboxFile = { ...sandboxFile, data: summarizeAssetPayload(data) };
        }
        // A deep research's card is drawn again when its stage moves on, or its report arrives (the live channel keeps the rest of it current).
        if (part.researchPlan) state.researchPlan = [part.researchPlan.phase, part.researchPlan.title, part.researchPlan.paused, part.researchPlan.editing, (part.researchPlan.items || []).filter(item => item.state === 'done').length];
        if (part.researchReport) state.researchReport = (part.researchReport.text || '').length;
        if (part.quoteReference?.text) state.quoteReference = { text: part.quoteReference.text };
        return state;
    };

    const messageViewSignature = (message = {}) => {
        const serialized = JSON.stringify(canonicalizeForView({
            role: message.role || 'model',
            parts: (message.parts || []).map(getMessagePartViewState),
            historySourceConversationIds: message.metadata?.historySourceConversationIds || [],
            ...(message.metadata?.replyNotice?.kind ? { notice: message.metadata.replyNotice.kind } : {})
        }));
        let hash = 2166136261;
        for (let index = 0; index < serialized.length; index += 1) {
            hash ^= serialized.charCodeAt(index);
            hash = Math.imul(hash, 16777619);
        }
        return `${serialized.length}:${(hash >>> 0).toString(36)}`;
    };

    const markMessageElementAsCurrent = (message, index, messageElement) => {
        if (!messageElement?.dataset) return messageElement || null;
        messageElement.dataset.messageIndex = String(index);
        messageElement.dataset.messageSignature = messageViewSignature(message);
        messageElement.__astraRenderedMessage = message;
        return messageElement;
    };

    const bindHistorySourceButtons = (messageElement, historySourceViews) => {
        messageElement?.querySelectorAll?.('[data-history-source-index]').forEach((button) => {
            button.addEventListener('click', () => {
                const source = historySourceViews[Number(button.dataset.historySourceIndex)];
                if (source?.available && source.id) openHistorySourceConversation(source.id);
            });
        });
    };

    // A conversation named in the sources of a reply (ui/citations/source-panel.js) is opened from there.
    document.addEventListener?.('noureon:open-history-source', (event) => {
        if (event.detail?.id) openHistorySourceConversation(event.detail.id);
    });

    const isActiveConversationViewCurrent = () => {
        const conversation = getActiveConversation();
        const messageList = elements.messageList;
        if (!conversation) return messageList.childElementCount === 0;
        if ((conversation.messages || []).length === 0) {
            return Boolean(messageList.querySelector('.chat-greeting-message'));
        }
        const pendingElement = conversation.__astraPendingResponse?.loadingMessageDiv;
        const renderedMessages = [...messageList.children]
            .filter(element => element !== pendingElement && element.dataset?.messageIndex !== undefined);
        if (renderedMessages.length !== conversation.messages.length) return false;
        return conversation.messages.every((message, index) => {
            const element = renderedMessages[index];
            return element?.dataset?.messageIndex === String(index)
                && messageViewSignature(element.__astraRenderedMessage) === messageViewSignature(message);
        });
    };

    // Whether the reader is at the end of the chat: true while they rest at it, and still true when the content grew below them (nothing was
    // scrolled, so nothing took them away); false once they scroll up, until they come back to the end. The chat's own moves down leave it as it
    // was (they are moves down, not up), so words that are kept above the chat's end by a margin do not end the following.
    let atEnd = true;
    let lastTop = 0;
    const watchEnd = () => {
        const chat = elements.chatContainer;
        if (!chat?.addEventListener) return;
        lastTop = chat.scrollTop;
        chat.addEventListener('scroll', () => {
            const top = chat.scrollTop;
            if (distanceToEnd(chat) <= FOLLOW_NEAR_PX) atEnd = true;
            else if (top < lastTop - FOLLOW_MOVED_PX) atEnd = false;
            lastTop = top;
        }, { passive: true });
    };
    watchEnd();
    keepTimeMarksCurrent({ document, getLanguage: () => getText('uiLanguage') });
    // Follows words that grow down the chat by their own bottom edge (not the end of the chat: room that is kept below them would be scrolled into),
    // for a reader who is at the end. A reader who scrolls up to read what is above is let go, and followed again when they come back to the end:
    // the chat is never pulled out of their hands.
    const follow = (typed) => {
        const chat = elements.chatContainer;
        if (!atEnd || isReaderScrolling(chat)) return;
        const view = chat.getBoundingClientRect();
        const box = typed.getBoundingClientRect();
        const over = box.bottom - (view.bottom - FOLLOW_MARGIN_PX);
        if (over > 0) setScrollTopQuietly(chat, Math.min(chat.scrollTop + over, followTop(chat)));
        lastTop = chat.scrollTop;
    };
    // Types the words of a message in below what is on the page, the chat following them down for a reader who is at the end.
    const typeIn = (element, { revealFiles = true } = {}) => {
        const reducedMotion = Boolean(document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
        return streamInMessage(element, { requestFrame: scheduleFrame, reducedMotion, revealFiles, follow });
    };
    const draftOf = (id) => (id ? [...elements.messageList.children].find(element => element.dataset?.arrivalDraft === id) || null : null);

    // The reply the server is making (the visual check's; with `plain`, the result of the browser agent, which has no file), whose words are known before it is saved: drawn below the chat at once as the model writes
    // them (each time the words are told again they are the words so far), with the card of a file being made where the deck will be. It is not one
    // of the conversation's messages (no index): the message that comes in the end takes its place, and when the check ends some other way it goes
    // (arriving-messages.js, appendMissingMessages, discardResultDraft).
    const showResultDraft = ({ conversationId, id, text, label, onDrawn, plain = false }) => {
        const conversation = getActiveConversation();
        if (!id || !text || !conversation || conversation.id !== conversationId) return;
        const existing = draftOf(id);
        if (existing) {
            const slot = existing.querySelector('.result-draft-text');
            if (!slot) return;
            const staging = document.createElement('div');
            staging.innerHTML = renderMarkdownWithFormulas(text);
            morphChildren(slot, staging);
            follow(existing);
            return;
        }
        const drawn = [...elements.messageList.children].filter(element => element.dataset?.messageIndex !== undefined);
        if (drawn.length !== (conversation.messages || []).length) return;
        const element = addMessageToUI({ id, role: 'model', parts: [{ text }], createdAt: new Date().toISOString(), ...(plain ? {} : { metadata: { visionCheck: { free: true } } }) }, drawn.length, false, false, { conversation });
        delete element.dataset.messageIndex;
        element.dataset.arrivalDraft = id;
        const content = element.querySelector('.message-content');
        const root = content?.firstElementChild?.tagName === 'DIV' ? content.firstElementChild : content;
        if (!root) return;
        // The words have a place of their own, so they can grow with the line above them and the card below.
        const slot = document.createElement('div');
        slot.className = 'result-draft-text';
        slot.append(...root.childNodes);
        root.append(slot, ...(plain ? [] : [createFileSkeleton(document, label)]));
        // The top of the words is where the saved panel of the run goes.
        onDrawn?.(root);
        follow(element);
    };
    const discardResultDraft = ({ id }) => draftOf(id)?.remove();
    document.defaultView?.addEventListener?.('astra:result-draft', event => showResultDraft(event.detail || {}));
    document.defaultView?.addEventListener?.('astra:result-draft-discard', event => discardResultDraft(event.detail || {}));

    // The messages the cloud brought in after the last one drawn (the result of a visual check, written by the server while the page was open):
    // drawn below the others, and the rest of the chat is left as it is (a panel the reader opened stays open, the chat does not jump). One the
    // page was told to expect (arriving-messages.js) is typed in; one the page had typed in as a draft takes its place at once. False when the
    // messages drawn are not the first ones of the conversation.
    const appendMissingMessages = () => {
        const conversation = getActiveConversation();
        const messages = conversation?.messages || [];
        const pendingElement = conversation?.__astraPendingResponse?.loadingMessageDiv;
        const drawn = [...elements.messageList.children].filter(element => element !== pendingElement && element.dataset?.messageIndex !== undefined);
        if (!drawn.length || drawn.length > messages.length) return false;
        const changed = drawn.filter((element, index) => messageViewSignature(element.__astraRenderedMessage) !== messageViewSignature(messages[index]));
        // (One that has no name of its own cannot be told from another in its place.)
        const sameStart = drawn.every((element, index) => element.dataset.messageIndex === String(index)
            && (!changed.includes(element) || (messages[index].id && element.__astraRenderedMessage?.id === messages[index].id)));
        if (!sameStart || (!changed.length && drawn.length === messages.length)) return false;
        // A message that says something else now (the work of the browser is over, a reply got its sources) is drawn again in its place, the others stay as they are: drawing the whole chat again took
        // the message just sent off the top, and an iPhone was left standing below the end of the chat (Allen, 2027-01-01).
        changed.forEach((element) => {
            const index = drawn.indexOf(element);
            markMessageElementAsCurrent(messages[index], index, element);
            if (!element.hidden) drawHistory(element);
        });
        if (changed.length) announceChatChanged();
        messages.slice(drawn.length).forEach((message, offset) => {
            const draft = draftOf(message.id);
            const typedIn = !draft && Boolean(message.id) && message.role === 'model' && takeArrival(message.id);
            const element = addMessageToUI(message, drawn.length + offset, false, !(typedIn || draft), { conversation });
            if (draft) {
                // The words are on the page already: the message takes their place in one go (without coming in again: the draft did), and its deck comes in.
                draft.remove();
                element.classList.add('is-history');
                revealArrival(element, 'is-arriving-files');
            } else if (typedIn) void typeIn(element);
        });
        return true;
    };

    const scrollChatToBottom = () => {
        elements.chatContainer.scrollTop = elements.chatContainer.scrollHeight;
    };

    const keepBottomAnchoredWhileMediaLoads = ({ messageList, renderToken }) => {
        const pendingMedia = new Set(Array.from(messageList.querySelectorAll('img, video')).filter(media => (
            media.tagName === 'IMG'
                ? (!media.complete || (media.hasAttribute('data-generated-image-id') && !media.hasAttribute('src')))
                : media.readyState < 1
        )));
        if (pendingMedia.size === 0) return;

        const chatContainer = elements.chatContainer;
        const eventNames = ['load', 'loadedmetadata', 'error'];
        const controller = new AbortController();
        const cancel = () => {
            pendingMedia.clear();
            controller.abort();
        };
        const handleReaderScroll = () => {
            if (distanceToEnd(chatContainer) > 48) cancel();
        };
        const settleMedia = ({ target }) => {
            if (!pendingMedia.delete(target)) return;
            // Not under a finger: setting the position while someone swipes the chat stops the swipe on iPhone.
            if (renderToken === renderSequence && !isReaderScrolling(chatContainer)) scrollChatToBottom();
            if (pendingMedia.size === 0) cancel();
        };
        eventNames.forEach(eventName => messageList.addEventListener(eventName, settleMedia, {
            capture: true,
            signal: controller.signal
        }));
        chatContainer.addEventListener('scroll', handleReaderScroll, { signal: controller.signal });
        clearPendingBottomAnchor = cancel;
    };

    /** Draws a message into its element. */
    const drawMessage = (messageElement, message, conversation) => {
        const historySourceViews = getHistorySourceViews(message);
        const messageView = buildMessageRenderView({
            message,
            renderUserText,
            renderMarkdownWithFormulas,
            buildMediaAttachmentView,
            timeMark: timeMarkHTML({ messages: conversation?.messages, message, language: getText('uiLanguage') }),
            copyTitle: getText('copyContent'),
            uiLanguage: getText('uiLanguage'),
            labels: getText('labels'),
            historySources: historySourceViews,
            historySourceTexts: getHistorySourceTexts(),
            visionRetry: getVisionRetry(conversation, message)
        });
        messageElement.className = messageView.messageClassName;
        messageElement.innerHTML = messageView.messageHTML;
        if (message.parts?.some(part => part.imageGenerationLoading)) void loadImageWait();
        bindHistorySourceButtons(messageElement, historySourceViews);
        bindMediaPreviewButtons(messageElement, messageView.previewMediaParts);
        void bindGeneratedImageAssets(messageElement, messageView.generatedImageAssets || [])
            .catch(error => logError('Failed to bind generated image assets:', error));
        // The line under a reply about what the memory did (ui/memory-notes/memory-reply-line.js) draws itself when it hears this.
        announceMessageDrawn(document, { element: messageElement, message, conversation });
    };

    const addMessageToUI = (message, index, shouldSave = true, shouldScroll = true, options = {}) => {
        const activeConversation = getActiveConversation();
        const conversation = options.conversation || activeConversation;
        if (shouldSave) {
            conversation.messages.push(message);
            if (
                conversation.messages.length === 1
                && message.role === 'user'
                && conversation.isTemporary
                && !conversation.isRenamed
                && getAutoNaming()
            ) {
                const textPart = message.parts.find(part => part.text);
                if (textPart) {
                    conversation.title = clipText(textPart.text, 30) || getText('newChat') || '新對話';
                    elements.headerTitle.textContent = conversation.title;
                }
            }
            void saveAppData().catch(error => logError('Failed to save message state:', error));
        }

        const messageElement = document.createElement('div');
        drawMessage(messageElement, message, conversation);
        if (conversation?.id === activeConversation?.id) {
            if (elements.messageList.querySelector('.text-center')) {
                elements.messageList.innerHTML = '';
            }
            elements.messageList.appendChild(messageElement);
            if (shouldScroll && isAutoScrolling()) {
                elements.chatContainer.scrollTo({
                    top: elements.chatContainer.scrollHeight,
                    behavior: 'smooth'
                });
            }
        }
        return markMessageElementAsCurrent(message, index, messageElement);
    };

    // History sources are known before the answer starts, but a streamed
    // answer already owns this DOM node by the time it completes. Replacing
    // it made the final answer visibly blink, so only add the small disclosure
    // fragment to the existing message.
    const refreshMessageHistorySources = (messageElement, message) => {
        if (!messageElement || !message) return null;
        const historySourceViews = getHistorySourceViews(message);
        const messageView = buildMessageRenderView({
            message,
            renderUserText,
            renderMarkdownWithFormulas,
            buildMediaAttachmentView,
            copyTitle: getText('copyContent'),
            uiLanguage: getText('uiLanguage'),
            labels: getText('labels'),
            historySources: historySourceViews,
            historySourceTexts: getHistorySourceTexts()
        });
        const stagingElement = document.createElement('div');
        stagingElement.innerHTML = messageView.messageHTML;
        const nextReferences = stagingElement.querySelector('.history-source-references');
        const messageStack = messageElement.querySelector('.message-stack');
        messageStack?.querySelector('.history-source-references')?.remove();
        if (nextReferences && messageStack) {
            messageStack.append(nextReferences);
            bindHistorySourceButtons(nextReferences, historySourceViews);
        }
        const messageIndex = Number(messageElement.dataset?.messageIndex);
        return markMessageElementAsCurrent(
            message,
            Number.isInteger(messageIndex) ? messageIndex : 0,
            messageElement
        );
    };

    // The right-hand panel (timeline, sources) draws itself again from the chat that is now on screen.
    const announceChatChanged = () => {
        const view = document.defaultView;
        if (view?.CustomEvent) document.dispatchEvent(new view.CustomEvent('noureon:chat-changed'));
    };

    // The history appears as one piece (the list fades in): each message sliding up on its own made the chat jump when it was opened. New messages added later still slide in.
    const drawHistory = (element) => {
        drawMessage(element, element.__astraRenderedMessage, getActiveConversation());
        element.classList.add('is-history');
    };
    const waiting = createWaitingMessages({
        list: elements.messageList,
        chat: elements.chatContainer,
        draw: drawHistory,
        // (Pictures above that load later: a chat that stands at its end stays there.)
        onDrawn: () => { if (atEnd) { clearPendingBottomAnchor(); keepBottomAnchoredWhileMediaLoads({ messageList: elements.messageList, renderToken: renderSequence }); } }
    });

    const renderChat = ({ animate = true, scrollMode = 'none', renderMessages = true } = {}) => {
        const conversation = getActiveConversation();
        const messageList = elements.messageList;
        const chatContainer = elements.chatContainer;
        const shouldPreserveScroll = scrollMode === 'preserve';
        const previousScrollTop = shouldPreserveScroll ? chatContainer.scrollTop : 0;
        const wasNearBottom = shouldPreserveScroll && distanceToEnd(chatContainer) <= 16;
        const applyChatPosition = () => {
            if (scrollMode === 'bottom' || wasNearBottom) {
                scrollChatToBottom();
                return;
            }
            if (shouldPreserveScroll) chatContainer.scrollTop = previousScrollTop;
        };
        if (!conversation) {
            elements.headerTitle.textContent = getText('newChat');
            elements.modelSwitcherContainer.innerHTML = '';
            renderInputIndicators();
            renderCouncilControls();
            if (!renderMessages) {
                updateInputState();
                syncComposerLayout({ animate: false });
                return;
            }
            renderSequence += 1;
            clearPendingBottomAnchor();
            waiting.drop();
            messageList.classList.remove('chat-view-transition');
            messageList.innerHTML = '';
            syncComposerLayout({ animate: false });
            announceChatChanged();
            return;
        }

        // A chat that has no messages and no name of its own is called "New chat" in the language in use now (its stored title is the one of the day it was made).
        const isUnnamedDraft = !conversation.archived && !conversation.isRenamed && conversation.messages.length === 0;
        elements.headerTitle.textContent = conversation.archived
            ? `(${getText('archived')}) ${conversation.title}`
            : (isUnnamedDraft ? getText('newChat') : conversation.title);
        renderModelSwitcher();
        renderInputIndicators();
        renderCouncilControls();
        if (!renderMessages) {
            updateInputState();
            syncComposerLayout({ animate: false });
            return;
        }
        const renderToken = ++renderSequence;
        clearPendingBottomAnchor();
        // (Drawn again where it stood: what was not drawn yet still is not.)
        const notDrawn = shouldPreserveScroll && !wasNearBottom && renderedConversationId === conversation.id ? waiting.waiting().map(element => element.__astraRenderedMessage) : [];
        waiting.drop();
        // A different chat than the one on screen: let the old one fade out instead of vanishing.
        if (animate && renderedConversationId !== null && renderedConversationId !== conversation.id) {
            fadeOutPreviousChat({ messageList, chatContainer, document });
        }
        renderedConversationId = conversation.id;
        // The same chat drawn again (the cloud brought a change): the list is drawn anew, so it comes back with a short fade rather than a blink.
        const drawnAgain = !animate && messageList.childElementCount > 0;
        messageList.classList.remove('chat-view-transition', 'chat-view-refresh');
        messageList.innerHTML = '';
        if (conversation.messages.length === 0) {
            // The line follows the clock, the day of the week and the holidays of the language (ui/greeting/); the old fixed line when the words are not there.
            const greeting = greetingHtml({ language: getText('uiLanguage'), name: getCurrentUserName(), fallback: getText('howCanIHelp') });
            messageList.innerHTML = `<div class="text-center text-[var(--text-primary)] mt-16 chat-greeting-message"><p class="text-2xl font-semibold">${greeting}</p></div>`;
        } else {
            // Shown at its end, the messages that are seen are drawn now and those around them a moment later, the others as the reader comes near (waiting-messages.js); shown anywhere else, those that were there.
            const drawn = conversation.messages.map((message, index) => markMessageElementAsCurrent(message, index, Object.assign(document.createElement('div'), { className: 'message-item' })));
            messageList.append(...drawn);
            if (scrollMode === 'bottom' || wasNearBottom) waiting.show(drawn);
            else if (notDrawn.length) {
                const ids = new Set(notDrawn.map(message => message?.id).filter(Boolean));
                const same = new Set(notDrawn);
                waiting.show(drawn, { except: drawn.filter(({ __astraRenderedMessage: message }) => same.has(message) || ids.has(message.id)) });
            } else drawn.forEach(drawHistory);
        }
        const pendingElement = conversation.__astraPendingResponse?.loadingMessageDiv;
        if (pendingElement && conversation.messages.at(-1)?.role === 'user') {
            messageList.appendChild(pendingElement);
        }
        syncComposerLayout({ animate: false });
        scheduleFrame(() => {
            if (renderToken !== renderSequence) return;
            setupMessageIntersectionObserver();
            applyChatPosition();
            if (scrollMode === 'bottom' || wasNearBottom) {
                keepBottomAnchoredWhileMediaLoads({ messageList, renderToken });
            }
        });
        if (animate || drawnAgain) {
            void messageList.offsetWidth;
            messageList.classList.add(animate ? 'chat-view-transition' : 'chat-view-refresh');
        }
        updateInputState();
        announceChatChanged();
    };

    return {
        addMessageToUI,
        appendMissingMessages,
        isActiveConversationViewCurrent,
        markMessageElementAsCurrent,
        refreshMessageHistorySources,
        renderChat
    };
}
