import { forEachConversationMessages } from '../kernel/on-demand-loading.js';
import { videoRefusal } from '../messages/video-gate.js';
import { highlightText } from '../reply/search-text-formatting.js';
import { normalizeKeywords, countOccurrences } from '../reply/search-keywords.js';
import { html, raw, escapeText } from '../../ui/dom/safe-html.js';
import { createMediaAttachmentRenderer } from '../messages/media-attachment-renderer.js';
import { createMediaPreviewLifecycle } from '../messages/media-preview-lifecycle.js';
import { createUploadedFilePreviewLifecycle } from '../features/uploaded-file-preview-lifecycle.js';
import { attachDragDismiss } from '../../ui/motion/drag-dismiss.js';
import { playExit } from '../../ui/motion/exit-animation.js';
import { answerWords } from '../../../shared/apps/app-history.js';

const CHAT_IMAGE_MAX_SIZE = 1600;
const CHAT_IMAGE_QUALITY = 0.78;
/** What a message says, for the search: of an interactive panel its words, not its program. */
const wordsOf = (message) => (Array.isArray(message?.parts) ? message.parts : []).map((part) => answerWords(part?.text, message.metadata?.uiState)).filter(Boolean);

const requiredDependencies = [
    'document',
    'elements',
    'getConfig',
    'getConversations',
    'getUploadedFiles',
    'setUploadedFiles',
    'getSidebarOpen',
    'setSidebarOpen',
    'escapeHTML',
    'loadChat',
    'toggleModal',
    'callApiWithSchema',
    'resolveUploadUpdateInputState',
    'i18n'
];

function assertRequiredDependencies(dependencies) {
    for (const key of requiredDependencies) {
        if (dependencies[key] == null) {
            throw new TypeError(`createSearchUploadSidebarLifecycle missing dependency: ${key}`);
        }
    }
}

export function createSearchUploadSidebarLifecycle(dependencies = {}) {
    assertRequiredDependencies(dependencies);

    const {
        window,
        document,
        navigator,
        fetch,
        File,
        FileReaderCtor = globalThis.FileReader,
        ImageCtor = globalThis.Image,
        randomUUID = () => globalThis.crypto?.randomUUID?.(),
        elements: ALL_ELEMENTS,
        getConfig,
        getConversations,
        getUploadedFiles,
        setUploadedFiles,
        getSidebarOpen,
        setSidebarOpen,
        escapeHTML,
        loadChat,
        toggleModal,
        callApiWithSchema,
        resolveUploadUpdateInputState,
        getActiveConversation = () => null,
        showNotification = () => {},
        i18n,
        logger = console
    } = dependencies;

    const { getInlineMediaSrc: getSearchInlineMediaSrc } = createMediaAttachmentRenderer({ escapeHTML });

    const { openMediaPreview: openSearchMediaPreview } = createMediaPreviewLifecycle({
        document,
        navigator,
        fetch,
        File,
        escapeHTML,
        getInlineMediaSrc: getSearchInlineMediaSrc,
        getUiLanguage: () => getConfig().uiLanguage,
        getText: (key, fallback) => i18n[getConfig().uiLanguage]?.[key] || fallback
    });

    const getText = (key, fallback = '') => i18n[getConfig().uiLanguage]?.[key] || fallback;
    const conversationIcon = `
        <svg class="conversation-search-chat-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none">
            <path d="M12 4.25c-4.28 0-7.75 3.1-7.75 6.92 0 1.88.84 3.58 2.2 4.82l-.55 2.35 2.48-.88c1.08.41 2.3.63 3.62.63 4.28 0 7.75-3.1 7.75-6.92S16.28 4.25 12 4.25Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path>
        </svg>
    `;
    const isSearchableConversation = (conversation) =>
        Boolean(
            conversation
            && !conversation.deletedAt
            && !conversation.archived
            && !conversation.isTemporary
            && conversation.retentionMode !== 'ephemeral'
        );
    const getSearchableConversations = () => getConversations().filter(isSearchableConversation);

    const generateSearchKeywords = async (naturalQuery) => {
        const prompt = `分析以下自然語言查詢，提取 5-10 個最相關的核心關鍵字。對於每個關鍵字，根據其在查詢中的重要性，給予一個 1 到 10 的權重分數（10為最重要）。請嚴格按照以下 JSON 格式輸出，不要有任何額外的文字或解釋。
範例:
查詢: "去年夏天在巴黎鐵塔附近吃的最好吃的法國可麗餅是什麼？"
輸出: [{"keyword": "可麗餅", "weight": 10}, {"keyword": "巴黎鐵塔", "weight": 9}, {"keyword": "法國", "weight": 7}, {"keyword": "吃", "weight": 5}, {"keyword": "去年夏天", "weight": 4}]
查詢內容：${naturalQuery}`;
        const responseSchema = {
            type: 'ARRAY',
            items: {
                type: 'OBJECT',
                properties: {
                    keyword: { type: 'STRING' },
                    weight: { type: 'INTEGER', minimum: 1, maximum: 10 }
                },
                required: ['keyword', 'weight']
            },
            minItems: 3,
            maxItems: 10
        };
        return await callApiWithSchema(prompt, responseSchema);
    };

    const calculateRelevanceScores = async (weightedKeywords, shouldStop) => {
        const conversations = getSearchableConversations();
        const results = [];
        const processedConvIds = new Set();

        await forEachConversationMessages(conversations, (conv, conversationMessages) => {
                if (processedConvIds.has(conv.id)) return;
                let totalScore = 0;
                let maxPossibleScore = 0;
                const foundKeywords = new Set();
                let bestSnippet = '';
                const totalMessages = Math.max(conversationMessages.length, 1);
                weightedKeywords.forEach(kw => {
                    const keywordLower = kw.keyword.toLowerCase();
                    maxPossibleScore += kw.weight * 10;
                    if (String(conv.title || '').toLowerCase().includes(keywordLower)) {
                        totalScore += kw.weight * 10;
                        foundKeywords.add(keywordLower);
                    }
                    conversationMessages.forEach((msg, msgIndex) => {
                        wordsOf(msg).forEach(text => {
                            if (text.toLowerCase().includes(keywordLower)) {
                                foundKeywords.add(keywordLower);
                                const occurrences = countOccurrences(text.toLowerCase(), keywordLower);
                                totalScore += kw.weight * occurrences * 0.5;
                                const recencyWeight = (msgIndex + 1) / totalMessages;
                                totalScore += kw.weight * recencyWeight * 2;
                                const roleWeight = msg.role === 'user' ? 1.5 : 1;
                                totalScore += kw.weight * roleWeight;
                                if (!bestSnippet) {
                                    const matchIndex = text.toLowerCase().indexOf(keywordLower);
                                    const start = Math.max(0, matchIndex - 40);
                                    const end = Math.min(text.length, matchIndex + kw.keyword.length + 40);
                                    bestSnippet = (start > 0 ? '...' : '') + text.substring(start, end) + (end < text.length ? '...' : '');
                                }
                            }
                        });
                    });
                });
                if (foundKeywords.size > 0) {
                    const coverageRatio = foundKeywords.size / weightedKeywords.length;
                    totalScore *= (1 + coverageRatio);
                    let finalScore = Math.min(100, Math.round((totalScore / maxPossibleScore) * 100 * 3));
                    finalScore = Math.min(99, finalScore);
                    const allKeywordsQuery = weightedKeywords.map(kw => kw.keyword);
                    results.push({
                        conv,
                        titleHTML: highlightText(conv.title, allKeywordsQuery),
                        snippetHTML: highlightText(bestSnippet, allKeywordsQuery),
                        score: finalScore
                    });
                    processedConvIds.add(conv.id);
                }
            }, { shouldStop });
        return results;
    };

    const openSearchResult = (convId) => {
        loadChat(convId);
        toggleSidebar(false);
        toggleModal(ALL_ELEMENTS.searchModal, false);
        ALL_ELEMENTS.openSearchBtn.classList.remove('active');
    };

    const renderEmptySearchState = (container, conversations) => {
        const activeConversations = [...conversations]
            .sort((first, second) => {
                const firstDate = Date.parse(first.lastUpdatedAt || first.createdAt || 0) || 0;
                const secondDate = Date.parse(second.lastUpdatedAt || second.createdAt || 0) || 0;
                return secondDate - firstDate;
            });

        if ((window?.innerWidth || 0) <= 768) {
            container.replaceChildren();
            return;
        }

        container.innerHTML = `<h3 class="conversation-search-recent-title">${getText('recentChats', 'Recent chats')}</h3>`;
        if (activeConversations.length === 0) {
            container.insertAdjacentHTML('beforeend', `<p class="conversation-search-empty">${getText('searchPrompt', 'Please enter a keyword to search.')}</p>`);
            return;
        }

        activeConversations.slice(0, 7).forEach((conversation) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'conversation-search-recent-item';
            item.innerHTML = String(html`
                ${raw(conversationIcon)}
                <span>${conversation.title || getText('newChat', 'New chat')}</span>
            `);
            item.addEventListener('click', () => openSearchResult(conversation.id));
            container.appendChild(item);
        });
    };

    let latestSearch = 0;
    const performSearchAndRenderResults = async () => {
        const searchNumber = ++latestSearch;
        const superseded = () => searchNumber !== latestSearch; // a newer search began: this one stops reading and shows nothing
        const conversations = getSearchableConversations();
        const query = ALL_ELEMENTS.modalSearchInput.value.trim();
        const scope = ALL_ELEMENTS.modalSearchScopeSelect.value;
        const container = ALL_ELEMENTS.searchResultsContainer;
        if (!query) {
            renderEmptySearchState(container, conversations);
            return;
        }
        container.innerHTML = `<p class="conversation-search-loading">${getText('searching', 'Searching...')}</p>`;

        let results = [];
        if (scope === 'natural') {
            try {
                const weightedKeywords = normalizeKeywords(await generateSearchKeywords(query));
                if (weightedKeywords.length === 0) {
                    throw new Error(getText('keywordGenerationFailed', 'Keyword generation failed.'));
                }
                results = await calculateRelevanceScores(weightedKeywords, superseded);
                if (superseded()) return;
            } catch (error) {
                if (superseded()) return;
                container.innerHTML = String(html`<p class="text-center text-red-500">${error.message}</p>`);
                return;
            }
        } else {
            const lowerCaseQuery = query.toLowerCase();
            const searchIn = scope === 'keyword-title' ? ['title'] : ['title', 'content'];
            try {
              const finished = await forEachConversationMessages(conversations, (conv, conversationMessages) => {
                    let matchFound = false;
                    let titleHTML = escapeText(conv.title);
                    let snippetHTML = '';
                    if (searchIn.includes('title') && String(conv.title || '').toLowerCase().includes(lowerCaseQuery)) {
                        matchFound = true;
                        titleHTML = highlightText(conv.title, query);
                    }
                    if (searchIn.includes('content')) {
                        for (const msg of (Array.isArray(conversationMessages) ? conversationMessages : [])) {
                            for (const text of wordsOf(msg)) {
                                if (text.toLowerCase().includes(lowerCaseQuery)) {
                                    matchFound = true;
                                    const matchIndex = text.toLowerCase().indexOf(lowerCaseQuery);
                                    const start = Math.max(0, matchIndex - 40);
                                    const end = Math.min(text.length, matchIndex + query.length + 40);
                                    snippetHTML = (start > 0 ? '...' : '') + highlightText(text.substring(start, end), query) + (end < text.length ? '...' : '');
                                    break;
                                }
                            }
                            if (snippetHTML) break;
                        }
                    }
                    if (matchFound) {
                        results.push({ conv, titleHTML, snippetHTML, score: 0 });
                    }
                }, { shouldStop: superseded });
              if (!finished) return;
            } catch (error) {
                if (superseded()) return;
                container.innerHTML = String(html`<p class="text-center text-red-500">${error.message}</p>`);
                return;
            }
        }

        if (scope === 'natural') {
            results.sort((a, b) => b.score - a.score);
        }
        container.innerHTML = '';
        if (results.length === 0) {
            container.innerHTML = `<p class="text-center text-[var(--text-secondary)]">${getText('noResultsFound', 'No results found')}</p>`;
            return;
        }

        results.forEach(({ conv, titleHTML, snippetHTML }) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'conversation-search-result';
            item.dataset.id = conv.id;
            // titleHTML and snippetHTML were made by highlightText / escapeText (already escaped); the icon is a fixed drawing: all three go in as markup, on purpose.
            item.innerHTML = String(html`
                ${raw(conversationIcon)}
                <div class="conversation-search-result-copy">
                    <div class="conversation-search-result-title">${raw(titleHTML || highlightText(conv.title, query))}</div>
                    ${snippetHTML ? html`<p>${raw(snippetHTML)}</p>` : ''}
                </div>
            `);
            item.addEventListener('click', () => openSearchResult(conv.id));
            container.appendChild(item);
        });
    };

    const normalizeImageForChatUpload = (dataUrl, mimeType, fileName = 'image') => new Promise((resolve) => {
        mimeType = mimeType || '';
        if (!mimeType.startsWith('image/') || mimeType === 'image/gif' || typeof ImageCtor !== 'function') {
            resolve({ base64: dataUrl, type: mimeType });
            return;
        }
        const img = new ImageCtor();
        img.onload = () => {
            const maxEdge = Math.max(img.width, img.height);
            const scale = maxEdge > CHAT_IMAGE_MAX_SIZE ? CHAT_IMAGE_MAX_SIZE / maxEdge : 1;
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                resolve({ base64: dataUrl, type: mimeType });
                return;
            }
            ctx.fillStyle = 'white'; // a JPEG has no transparency: the picture is flattened on white
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve({
                base64: canvas.toDataURL('image/jpeg', CHAT_IMAGE_QUALITY),
                type: 'image/jpeg'
            });
        };
        img.onerror = () => {
            logger.warn?.(`Could not normalize uploaded image for chat: ${fileName}`);
            resolve({ base64: dataUrl, type: mimeType });
        };
        img.src = dataUrl;
    });

    const {
        renderFilePreviews,
        removeFile
    } = createUploadedFilePreviewLifecycle({
        document,
        getFiles: getUploadedFiles,
        setFiles: setUploadedFiles,
        getContainer: () => ALL_ELEMENTS.filePreviewContainer,
        getInputWrapper: () => document.querySelector('.input-wrapper'),
        openMediaPreview: openSearchMediaPreview,
        updateInputState: resolveUploadUpdateInputState,
        getLanguage: () => getConfig().uiLanguage
    });

    const handleFileSelection = (event) => {
        const chosen = event.target.files;
        if (!chosen || typeof FileReaderCtor !== 'function') return;
        // A video for a model that can see neither a video nor a picture is not taken, and the person is told why; the other files are.
        const refusal = videoRefusal(getActiveConversation(), chosen, getConfig().uiLanguage);
        if (refusal) showNotification(refusal, 'warning');
        const files = Array.from(chosen).filter((file) => !refusal || !/^video\//i.test(file.type || ''));
        files.forEach(file => {
            const reader = new FileReaderCtor();
            reader.onload = async (e) => {
                const normalized = await normalizeImageForChatUpload(e.target.result, file.type, file.name);
                setUploadedFiles([
                    ...getUploadedFiles(),
                    {
                        id: randomUUID(),
                        name: file.name,
                        type: normalized.type,
                        originalType: file.type,
                        size: file.size,
                        base64: normalized.base64,
                    }
                ]);
                renderFilePreviews();
            };
            reader.readAsDataURL(file);
        });
        event.target.value = '';
    };

    function toggleSidebar(show) {
        const { sidebar, sidebarOverlay, appContainer } = ALL_ELEMENTS;
        // With the rail of a computer (ui/rail/) a panel that is docked stays where it is when something is chosen in it; the rail itself docks and frees it.
        if (show === false && document.documentElement?.getAttribute?.('data-rail-layout') === 'pinned') return;
        const nextSidebarOpen = typeof show === 'boolean' ? show : !getSidebarOpen();
        const wasOpen = sidebar.classList.contains('open');
        const swiped = sidebarSwiped;
        sidebarSwiped = false;
        const sidebarOpen = setSidebarOpen(nextSidebarOpen);
        sidebar.classList.toggle('open', sidebarOpen);

        if (window.innerWidth >= 1024) {
            appContainer.classList.toggle('sidebar-open', sidebarOpen);
        } else if (sidebarOpen) {
            sidebar.style.transform = 'translateX(0)';
            sidebarOverlay.classList.add('visible');
        } else {
            // A tap on the veil or on a chat shows the way out itself (a swipe has its own: the panel leaves from where the finger let go).
            if (wasOpen && !swiped) {
                playExit(sidebar, [{ transform: 'translateX(0)' }, { transform: 'translateX(-100%)' }]);
                playExit(sidebarOverlay, [{ opacity: 1 }, { opacity: 0 }]);
            }
            sidebar.style.transform = 'translateX(-100%)';
            sidebarOverlay.classList.remove('visible');
        }
    }
    let sidebarSwiped = false;

    // On a phone the left menu follows a finger that pushes it to the left and goes away when pushed far enough or flicked (ui/motion/drag-dismiss.js).
    if (ALL_ELEMENTS.sidebar) {
        attachDragDismiss(ALL_ELEMENTS.sidebar, { direction: -1, enabled: () => window.innerWidth < 1024 && ALL_ELEMENTS.sidebar.classList.contains('open'), onDismiss: () => { sidebarSwiped = true; toggleSidebar(false); } });
    }

    return {
        performSearchAndRenderResults,
        generateSearchKeywords,
        calculateRelevanceScores,
        renderFilePreviews,
        removeFile,
        handleFileSelection,
        toggleSidebar
    };
}
