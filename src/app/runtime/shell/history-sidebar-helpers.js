import { answerWords } from '../../../shared/apps/app-history.js';
import { sandboxText } from '../sandbox/sandbox-texts.js';
import { liftSandboxRunBlock } from '../../../shared/run-record/sandbox-run-block.js';
import { listableSources, stripCitationMarkers } from '../../../shared/run-record/citation-model.js';
import { fillSourceList } from '../../ui/citations/source-list.js';
import { createSourcePanel } from '../../ui/citations/source-panel.js';
import { latestReplySources, replySourcePanelOptions } from '../features/reply-sources-actions.js';
import { plainMarkdown } from '../../ui/citations/plain-text.js';
import { trackPointedRow } from '../../ui/scroll/pointed-row.js';
import { projectIdOf } from '../projects/project-instructions.js';
import { attachDragDismiss } from '../../ui/motion/drag-dismiss.js';
import { drawWaitingMessages } from '../messages/waiting-messages.js';
import { drawPins, registerPins } from '../../ui/pins/pins.js';

// A message as the timeline names it: the start of what it says. The record of what the model did (and the markers that
// cite sources) are kept in the message's text but are not what it says.
export function timelineSnippet(message, fallback) {
  const raw = (message?.parts || []).filter((part) => part.text).map((part) => part.text).join('\n');
  const { run, text } = liftSandboxRunBlock(raw);
  const said = plainMarkdown(stripCitationMarkers(answerWords(text, message?.metadata?.uiState), run?.sources)
    .replace(/(`{3,})file[^\n]*\n[\s\S]*?(?:\1`*|$)/g, ' '));
  return said ? said.slice(0, 240) : fallback;
}

/** The sources of the latest reply that has any (what the Sources tab shows when it was not opened from a reply). */
export function latestSources(conversation) {
  const messages = conversation?.messages || [];
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== 'model') continue;
    const { run } = liftSandboxRunBlock((message.parts || []).map((part) => part.text || '').join('\n'));
    const sources = listableSources(run?.sources);
    if (sources.length) return sources;
  }
  return [];
}

export function createHistorySidebarHelpers({
  document,
  elements,
  getRequiredElement,
  getActiveConversation,
  getMessageTypeIcon,
  getConfig,
  hexToRgba,
  getTextColorForBackground,
  getConversations,
  createConversationElement,
  getNamingText,
  requestAnimationFrame,
  setTimeout,
  setupMessageIntersectionObserver,
  i18n = {}
}) {
  const win = document.defaultView;
  // Wide enough, the panel takes its place beside the chat (and the chat gives way); narrower, it lies over it.
  const isDocked = () => (win?.innerWidth || 0) >= 1024;
  let activeTab = 'timeline';
  let pinned = null;

  const language = () => getConfig()?.uiLanguage || 'zh-TW';

  // Timeline | Sources: the tab shown, with its content.
  // `sources`: the sources of one reply, asked for by its "Sources" button (kept while its chat is the one on screen);
  // `keep`: the same tab or the same panel drawn again, not opened afresh.
  function setHistoryTab(tab, { sources = null, highlight = null, groups = null, panel = null, keep = false } = {}) {
    const { historySidebar } = elements;
    activeTab = tab === 'sources' ? 'sources' : 'timeline';
    const conversationId = getActiveConversation()?.id ?? null;
    if (sources) pinned = { id: conversationId, sources, highlight, groups, panel };
    else if (!keep) pinned = null;
    if (pinned && pinned.id !== conversationId) pinned = null;
    highlight = pinned?.highlight ?? null;
    sources = pinned?.sources ?? null;
    // A reply that drew on the memory or on past conversations opens its sources as one panel with tabs.
    // Opened without a reply asking for its own, the tab shows the newest reply that has sources, the memory and the conversations among them.
    const latest = pinned ? null : latestReplySources(getActiveConversation());
    const extra = pinned?.groups && ((pinned.groups.notes?.length || 0) + (pinned.groups.conversations?.length || 0) + (pinned.groups.files?.length || 0) > 0)
      ? pinned
      : latest && latest.notes.length + latest.conversations.length + (latest.files?.length || 0) > 0 ? { groups: latest, panel: replySourcePanelOptions({ window: win, document, language: language(), i18n }) } : null;
    const timelineList = historySidebar.querySelector('#history-sidebar-list');
    const sourcesList = historySidebar.querySelector('#history-sources-list');
    const shown = sources ? listableSources(sources) : latest ? latest.web : [];
    const shownCount = extra ? shown.length + extra.groups.notes.length + extra.groups.conversations.length + (extra.groups.files?.length || 0) : shown.length;
    historySidebar.querySelectorAll('[data-history-tab]').forEach((button) => {
      button.setAttribute('aria-selected', String(button.dataset.historyTab === activeTab));
      if (button.dataset.historyTab === 'sources') {
        button.textContent = sandboxText(language(), 'sourcesTab');
        if (shownCount) {
          const count = document.createElement('span');
          count.className = 'history-tab-count';
          count.textContent = String(shownCount);
          button.append(count);
        }
      }
    });
    const closeButton = historySidebar.querySelector('[data-history-close]');
    closeButton?.setAttribute('aria-label', sandboxText(language(), 'closePanel'));
    if (timelineList) timelineList.hidden = activeTab !== 'timeline';
    if (sourcesList) sourcesList.hidden = activeTab !== 'sources';
    if (activeTab === 'timeline') {
      renderHistorySidebarContent();
      return;
    }
    if (!sourcesList) return;
    sourcesList.replaceChildren();
    // The panel with tabs scrolls inside itself, under its tabs; the list of pages alone scrolls as a whole.
    sourcesList.classList.toggle('is-panel', Boolean(extra));
    if (extra) {
      sourcesList.append(createSourcePanel(document, { ...extra.groups, web: shown }, { ...extra.panel }));
      return;
    }
    if (!shown.length) {
      const empty = document.createElement('p');
      empty.className = 'history-sources-empty';
      empty.textContent = sandboxText(language(), 'noSourcesInReply');
      sourcesList.append(empty);
      return;
    }
    const count = document.createElement('div');
    count.className = 'history-sources-count';
    count.textContent = sandboxText(language(), 'sourcesPanelCount', { n: shown.length });
    const list = document.createElement('div');
    fillSourceList(list, shown, { language: language(), detailed: true });
    if (highlight?.size) list.querySelectorAll('.source-item').forEach((item) => item.classList.toggle('is-cited', highlight.has(Number(item.dataset.n))));
    sourcesList.append(count, list);
    list.querySelector('.source-item.is-cited')?.scrollIntoView?.({ block: 'nearest' });
  }

  // The panel follows the chat: a different chat, a reply that has finished, an edit, a deletion. Drawn again once per frame at most.
  let refreshFrame = 0;
  function refreshHistoryPanel() {
    refreshFrame = 0;
    const { historySidebar } = elements;
    if (!historySidebar.classList.contains('visible')) return;
    const lists = ['#history-sidebar-list', '#history-sources-list'].map((selector) => historySidebar.querySelector(selector));
    const tops = lists.map((list) => list?.scrollTop || 0);
    setHistoryTab(activeTab, { keep: true });
    lists.forEach((list, index) => { if (list) list.scrollTop = tops[index]; });
  }
  const scheduleHistoryRefresh = () => {
    if (refreshFrame) return;
    refreshFrame = requestAnimationFrame(refreshHistoryPanel);
  };
  document.addEventListener('noureon:chat-changed', scheduleHistoryRefresh);
  for (const [selector, row] of [['#history-sidebar-list', '.history-sidebar-item'], ['#history-sources-list', '.source-item']]) {
    const list = elements.historySidebar?.querySelector?.(selector);
    if (list) trackPointedRow(list, row);
  }

  // The big screen of the browser agent has the same place at the right of a computer (ui/browser-live/panel-dock.js): it is told when this panel comes and goes, and asks it to go or to come back as it was.
  const tellSide = (open) => { if (win?.CustomEvent && isDocked()) document.dispatchEvent(new win.CustomEvent('noureon:side-panel', { detail: { open } })); };
  document.addEventListener('noureon:side-panel-ask', (event) => {
    const open = event.detail?.open === true;
    if (open !== elements.historySidebar.classList.contains('visible')) toggleHistorySidebar(open, open ? { tab: activeTab, keep: true } : {});
  });

  function toggleHistorySidebar(show, options = {}) {
    const { historySidebar, historySidebarOverlay } = elements;
    const main = historySidebar.closest('main');
    const toggleButton = elements.historyPanelToggleBtn;
    if (toggleButton) {
      toggleButton.classList.toggle('is-active', Boolean(show));
      toggleButton.setAttribute('aria-expanded', String(Boolean(show)));
      const label = sandboxText(language(), 'panelToggle');
      toggleButton.setAttribute('title', label);
      toggleButton.setAttribute('aria-label', label);
    }
    if (show) {
      setHistoryTab(options.tab || 'timeline', options);
      historySidebarOverlay.classList.remove('hidden');
      if (main && isDocked()) main.classList.add('history-docked');
      // (At once: it stands beside the screen already. The veil was not there, and fades in from the next picture.)
      historySidebar.classList.add('visible');
      requestAnimationFrame(() => { historySidebarOverlay.classList.add('visible'); });
      // (Which message is on the screen: looked for when the panel has come.)
      setTimeout(setupMessageIntersectionObserver, 340);
    } else {
      historySidebar.classList.remove('visible');
      main?.classList.remove('history-docked');
      historySidebarOverlay.classList.remove('visible');
      // The veil is taken out of the way once it has faded. It is not left to a transition ending: beside the chat the veil
      // is not drawn, so nothing fades and nothing ends, and it would stay over the chat and take every tap.
      setTimeout(() => {
        if (!historySidebarOverlay.classList.contains('visible')) historySidebarOverlay.classList.add('hidden');
      }, 320);
    }
    tellSide(Boolean(show));
  }

  function renderHistorySidebarContent() {
    const historySidebarList = getRequiredElement('historySidebarList');
    const conv = getActiveConversation();

    historySidebarList.innerHTML = '';
    if (!conv || conv.messages.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'p-4 text-sm text-center text-[var(--text-secondary)]';
      empty.textContent = sandboxText(language(), 'timelineEmpty');
      historySidebarList.appendChild(empty);
      return;
    }

    conv.messages.forEach((msg, index) => {
      const isUser = msg.role === 'user';
      const listItem = document.createElement('div');
      listItem.className = `history-sidebar-item ${isUser ? 'is-user' : 'is-model'}`;
      listItem.dataset.messageIndex = index;
      const role = document.createElement('span');
      role.className = 'history-sidebar-role';
      role.textContent = sandboxText(language(), isUser ? 'timelineYou' : 'timelineReply');
      const words = document.createElement('span');
      words.className = 'history-sidebar-text';
      words.textContent = getMessageTypeIcon(msg) + timelineSnippet(msg, sandboxText(language(), isUser ? 'timelineYourMessage' : 'timelineEmptyReply'));
      const dot = document.createElement('span');
      dot.className = 'history-sidebar-dot';
      listItem.append(dot, role, words);
      historySidebarList.appendChild(listItem);
    });
  }

  function setupHistorySidebarInteractions() {
    const { historySidebarList, messageList } = elements;

    historySidebarList.addEventListener('click', (event) => {
      const item = event.target.closest('.history-sidebar-item');
      if (!item) return;

      const messageIndex = item.dataset.messageIndex;
      if (messageIndex === undefined) return;

      drawWaitingMessages();
      const targetMessageElement = messageList.querySelector(`[data-message-index="${messageIndex}"]`);
      if (!targetMessageElement) return;

      targetMessageElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const bubble = targetMessageElement.querySelector('.message-bubble');
      if (bubble) {
        bubble.classList.add('message-highlight');
        setTimeout(() => {
          bubble.classList.remove('message-highlight');
        }, 1500);
      }
      // Beside the chat it stays; over it, it gives way to the message.
      if (!isDocked()) toggleHistorySidebar(false);
    });

    const { historySidebar } = elements;
    historySidebar.addEventListener('click', (event) => {
      const tab = event.target.closest('[data-history-tab]');
      if (tab) {
        setHistoryTab(tab.dataset.historyTab, { keep: true });
        return;
      }
      if (event.target.closest('[data-history-close]')) toggleHistorySidebar(false);
    });
    // The "Sources" button under a reply asks for its sources in the panel.
    document.addEventListener('noureon:open-sources', (event) => {
      const detail = event.detail || {};
      toggleHistorySidebar(true, { tab: 'sources', sources: detail.sources || null, groups: detail.groups || null, panel: detail.panel || null, highlight: detail.highlight ? new Set(detail.highlight) : null });
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && historySidebar.classList.contains('visible') && !document.documentElement.classList.contains('source-sheet-open')) {
        toggleHistorySidebar(false);
      }
    });
  }

  // A swipe that starts on something that slides sideways itself is that thing's, not the panel's: a wide table, the row of small pictures of a set
  // (it is dragged even when it fits), and any box with more content than room that scrolls across (the pictures and files of a message on a phone).
  function startsOnSidewaysScroller(target, boundary) {
    if (target?.closest?.('.table-scroll-container, [data-generated-image-thumbs]')) return true;
    for (let element = target; element && element !== boundary && element.nodeType === 1; element = element.parentElement) {
      if (element.scrollWidth - element.clientWidth <= 1) continue;
      const overflow = element.ownerDocument?.defaultView?.getComputedStyle?.(element)?.overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
    return false;
  }

  function setupHistorySidebarTriggers() {
    const { chatContainer, historySidebar, historySidebarOverlay, menuToggleBtn, historyPanelToggleBtn } = elements;
    let touchStartX = 0;
    let touchStartY = 0;

    // (The listeners of the swipe are put on once, not at every tap on the veil.)
    historySidebarOverlay.addEventListener('click', () => toggleHistorySidebar(false));
    // The panel follows a finger that pushes it to the right and goes away when pushed far enough or flicked (ui/motion/drag-dismiss.js); the veil beside it is the same thing to push.
    const dismissOptions = { direction: 1, moveTarget: historySidebar, onDismiss: () => toggleHistorySidebar(false) };
    attachDragDismiss(historySidebarOverlay, dismissOptions);

    // Where the panel lies over the chat, opening the left menu puts the panel away (the two would cover each other).
    menuToggleBtn?.addEventListener('click', () => {
      if (!isDocked() && historySidebar.classList.contains('visible')) toggleHistorySidebar(false);
    });

    // The button at the right of the top bar opens the panel on the Timeline, and closes it again. It stays open until it is
    // closed (this button, the panel's own, the Escape key, or a tap on the veil where the panel lies over the chat).
    historyPanelToggleBtn?.addEventListener('click', () => {
      if (historySidebar.classList.contains('visible')) toggleHistorySidebar(false);
      else toggleHistorySidebar(true, { tab: 'timeline' });
    });

    chatContainer.addEventListener('touchstart', (event) => {
      if (startsOnSidewaysScroller(event.target, chatContainer)) {
        touchStartX = null;
        return;
      }
      touchStartX = event.touches[0].clientX;
      touchStartY = event.touches[0].clientY;
    }, { passive: true });

    chatContainer.addEventListener('touchend', (event) => {
      if (touchStartX === null) return;
      const deltaX = event.changedTouches[0].clientX - touchStartX;
      const deltaY = event.changedTouches[0].clientY - touchStartY;
      if (deltaX < -50 && Math.abs(deltaY) < Math.abs(deltaX) / 2 && !historySidebar.classList.contains('visible')) {
        toggleHistorySidebar(true, { tab: 'timeline' });
      }
    }, { passive: true });

    attachDragDismiss(historySidebar, { ...dismissOptions, ignore: (target) => startsOnSidewaysScroller(target, historySidebar) });
  }

  const isVisibleConversation = (conversation) =>
    !conversation.archived
    && !conversation.deletedAt
    && conversation.retentionMode !== 'ephemeral';

  // How many chats of the list are drawn (a page more each time the end is reached) and how many are on the page now.
  const HISTORY_PAGE = 30;
  let historyShown = HISTORY_PAGE;
  let historyDrawn = 0;
  let historyMoreObserver = null;

  const newestFirst = (a, b) => new Date(b.lastUpdatedAt || b.createdAt) - new Date(a.lastUpdatedAt || a.createdAt);
  registerPins('chat', { items: () => getConversations().filter((conversation) => conversation.pinned && !conversation.isTemporary && isVisibleConversation(conversation)).sort(newestFirst), row: (conversation) => createConversationElement(conversation) });

  function renderHistorySidebar(conversations = getConversations()) {
    const historyList = getRequiredElement('historyList');
    historyList.innerHTML = '';
    drawPins(document, { getLanguage: language });
    const sortedConversations = conversations
      .filter(isVisibleConversation)
      // The pinned ones stand with everything else that is pinned (ui/pins/pins.js).
      .filter((conversation) => !conversation.pinned)
      // The chats of a project are listed under that project (ui/projects/sidebar-projects.js), not in the history.
      .filter((conversation) => !projectIdOf(conversation))
      .sort(newestFirst);

    const rows = sortedConversations.filter((conversation) => !conversation.isTemporary);
    const drawRow = (conversation) => {
      if (conversation.isNaming) {
        const thinkingPlaceholder = document.createElement('div');
        thinkingPlaceholder.className = 'sidebar-item p-3 rounded-lg flex items-center gap-3 text-[var(--text-secondary)] italic';
        thinkingPlaceholder.innerHTML = `
          <svg class="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
          <span data-lang-key="naming">${getNamingText()}</span>
        `;
        historyList.appendChild(thinkingPlaceholder);
        return;
      }
      historyList.appendChild(createConversationElement(conversation));
    };

    // The list is drawn a page at a time: the next page comes when the person scrolls to the end of what is drawn (and stays drawn while the list is drawn again).
    // Where the browser cannot tell what is in view, everything is drawn at once.
    historyMoreObserver?.disconnect();
    historyMoreObserver = null;
    if (typeof globalThis.IntersectionObserver !== 'function') {
      rows.forEach(drawRow);
      return;
    }
    rows.slice(0, historyShown).forEach(drawRow);
    historyDrawn = Math.min(historyShown, rows.length);
    const watchEnd = () => {
      if (historyDrawn >= rows.length) return;
      const sentinel = document.createElement('div');
      sentinel.className = 'history-more-sentinel';
      sentinel.setAttribute('aria-hidden', 'true');
      sentinel.style.height = '1px';
      historyList.appendChild(sentinel);
      historyMoreObserver = new globalThis.IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        historyMoreObserver.disconnect();
        sentinel.remove();
        historyShown += HISTORY_PAGE;
        rows.slice(historyDrawn, historyShown).forEach(drawRow);
        historyDrawn = Math.min(historyShown, rows.length);
        watchEnd();
      }, { rootMargin: '600px 0px' });
      historyMoreObserver.observe(sentinel);
    };
    watchEnd();
  }

  return {
    isVisibleConversation,
    renderHistorySidebar,
    renderHistorySidebarContent,
    setupHistorySidebarInteractions,
    setupHistorySidebarTriggers,
    toggleHistorySidebar
  };
}
