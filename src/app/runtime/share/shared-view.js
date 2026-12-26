// A conversation someone shared, read in the person's own app (docs/superpowers/specs/2026-10-31-conversation-share-design.md, §6): with their side menu and the panel at the right, and their box under it.
// It is held as a temporary chat (never saved, not in the history, gone when another chat is opened) until a first message is written: then it becomes a conversation of their own, marked as
// copied from a share. Loaded when a link is opened.

import { importSharedConversation, snapshotFileBytes, withoutFiles } from './share-import.js';
import { shareUrl } from './share-client.js';
import { sharePageText } from '../../share-page/share-texts.js';
import { createShareMenu, openReportDialog } from '../../share-page/share-menu.js';

const NARROW = '(max-width: 768px)';
const loadStyles = () => Promise.all([import('../../../styles/share-menu.css'), import('../../../styles/shared-view.css')]).catch(() => {});

export function createSharedViews({ document, window, dataStore, saveAppData, showNotification, renderSidebar, openConversation, getLanguage, getTexts, defaults, database, listMine, quota, fetchImpl, baseUrl, now = () => new Date().toISOString() }) {
  const text = (key, values) => sharePageText(getLanguage(), key, values);
  let worn = null; // { conversation, parts: the elements added, menu, watch }

  const el = (tag, className, words) => {
    const node = document.createElement(tag);
    node.className = className;
    if (words != null) node.textContent = words;
    return node;
  };
  const workspace = () => document.getElementById('chat-workspace');

  function undress() {
    if (!worn) return;
    document.removeEventListener('noureon:chat-changed', worn.watch);
    worn.menu.remove();
    for (const node of worn.parts) node.remove();
    workspace()?.classList.remove('is-shared-view', 'is-shared-readonly');
    worn = null;
  }

  // The chat on the screen is another one (or a new one): what was added goes.
  const stillShown = (ids) => ids.has(document.querySelector('#message-list .message-item')?.__astraRenderedMessage?.id);

  function dress(conversation) {
    undress();
    const view = conversation.sharedView;
    const room = workspace();
    if (!room) return;
    room.classList.add('is-shared-view');
    const date = new Date(view.at);
    const when = Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(getLanguage(), { ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }), month: 'long', day: 'numeric' });
    const head = el('div', 'sv-head');
    head.append(el('span', 'sv-title', conversation.title), el('span', 'sv-meta', view.ownerName ? text('sharedByOn', { name: view.ownerName, date: when }) : text('sharedOn', { date: when })));
    document.getElementById('header-title')?.before(head);
    const report = async (reason) => { const { error } = await database.rpc('report_shared_conversation', { p_code: view.code, p_reason: reason }); if (error) throw error; };
    const menu = createShareMenu({
      document, label: text('more'), note: text('disclaimer'),
      items: [
        { id: 'copy', label: text('copyLink'), run: () => { void window.navigator.clipboard.writeText(shareUrl(view.code, window.location.origin)).then(() => showNotification(text('copied'), 'success')).catch(() => {}); } },
        { id: 'report', label: text('report'), run: () => openReportDialog({ document, text, send: report }) }
      ]
    });
    document.getElementById('header-actions')?.prepend(menu.button);
    const parts = [head];
    if (view.mode !== 'continue') {
      room.classList.add('is-shared-readonly');
      const line = el('p', 'sv-readonly', text('readOnly'));
      document.getElementById('input-bar-container')?.appendChild(line);
      parts.push(line);
    }
    const ids = new Set(conversation.messages.map((message) => message.id));
    const watch = () => { if (!stillShown(ids)) undress(); };
    worn = { conversation, parts, menu, watch };
    document.addEventListener('noureon:chat-changed', watch);
  }

  const FAILURES = { suspended: 'underReviewTitle', removed: 'removedTitle' };

  /** Opens the share of `code`: the person's own chat when it is theirs, the shared copy otherwise. */
  async function open(code) {
    const mine = (await listMine().catch(() => []))?.find((item) => item.code === code);
    if (mine && (dataStore.getConversations() || []).some((entry) => entry.id === mine.conversationId && !entry.deletedAt)) {
      await openConversation(mine.conversationId);
      return { ok: true, own: true };
    }
    let share;
    try {
      const { data, error } = await database.rpc('get_shared_conversation', { p_code: code });
      if (error) throw error;
      share = data;
    } catch {
      showNotification(text('failed'), 'error');
      return { ok: false };
    }
    if (!share?.snapshot) {
      showNotification(text(FAILURES[share?.status] || 'notFoundTitle'), 'error');
      return { ok: false };
    }
    await loadStyles();
    const made = await importSharedConversation({ code, read: async () => share, fetchImpl, baseUrl, defaults: defaults() });
    if (!made.ok) {
      showNotification(text('failed'), 'error');
      return { ok: false };
    }
    const conversation = made.conversation;
    delete conversation.sharedFrom;
    Object.assign(conversation, {
      retentionMode: 'ephemeral', isTemporary: true, memoryAccessEnabled: false,
      sharedView: {
        code, mode: share.mode, ownerName: String(share.ownerName || ''), at: share.updatedAt || share.createdAt || '',
        fileBytes: snapshotFileBytes(share.snapshot.messages || []),
        // The words in the empty box (settings-update-input-state-helper.js).
        hint: text(window.matchMedia?.(NARROW).matches ? 'continueBar' : 'continueHint')
      }
    });
    dataStore.getConversations().unshift(conversation);
    await openConversation(conversation.id);
    dress(conversation);
    return { ok: true };
  }

  /** The first message of a reader: the chat becomes theirs before it is sent. False when the share is only to be read. */
  async function promote(conversation) {
    const view = conversation?.sharedView;
    if (!view) return true;
    if (view.mode !== 'continue') {
      showNotification(text('readOnly'), 'warning');
      return false;
    }
    if (view.promoting) return false; // (send pressed twice: the first one is on its way)
    view.promoting = true;
    // Files the person's cloud has no room for are left out of what is kept; the words stay.
    let textOnly = false;
    if (view.fileBytes > 0) {
      try {
        const space = await quota();
        textOnly = Boolean(space && space.usedBytes !== null && space.usedBytes + view.fileBytes > space.quotaBytes);
      } catch { textOnly = false; }
    }
    if (textOnly) {
      for (const message of conversation.messages) message.parts = withoutFiles(message.parts);
      for (let index = conversation.messages.length - 1; index >= 0; index -= 1) if (!conversation.messages[index].parts.length) conversation.messages.splice(index, 1);
    }
    const at = now();
    Object.assign(conversation, {
      isTemporary: false, createdAt: at, lastUpdatedAt: at, stateUpdatedAt: at,
      sharedFrom: { at, name: view.ownerName.slice(0, 100) },
      // What someone else wrote is not learned as the person's own (the memory reads from here on).
      memoryCaptureStartIndex: conversation.messages.length
    });
    delete conversation.retentionMode;
    delete conversation.memoryAccessEnabled;
    delete conversation.sharedView;
    undress();
    renderSidebar();
    void Promise.resolve(saveAppData()).catch(() => {});
    if (textOnly) showNotification(getTexts('csImportTextOnly'), 'error');
    return true;
  }

  return { open, promote };
}
