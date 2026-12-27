// The menus that slide up from the bottom on a phone when a conversation, a folder or a Noura in the sidebar is held: one sheet with its
// overlay, closed by a tap outside or by pulling it down, whose item runs its action once the sheet has slid away.

import { buildConversationMobileContextMenuMarkup, buildFolderMobileContextMenuMarkup, buildAstraMobileContextMenuMarkup } from './mobile-context-menu-markup.js';
import { askPinNoura } from '../../ui/pins/pins.js';
import { openContextSheet } from '../../ui/sheet/context-sheet.js';

export function createMobileContextMenus({
    document, elements: ALL_ELEMENTS, i18n, getUiLanguage, getConversations, getFolders, getAstras, requestAnimationFrame, setTimeout,
    showRenameModal, togglePinChat, archiveChat, deleteChat, moveConversationToFolder, renderBatchMoveModal,
    showFolderSettingsModal, deleteFolder, deleteAstras, openAvatarEditor, editAstras, toggleModal
}) {
    const openSheet = (markup, run) => openContextSheet({ document, markup, run, requestAnimationFrame, setTimeout });
    const text = () => i18n[getUiLanguage()];

    const showMobileContextMenu = (convId) => {
        const conv = getConversations().find(c => c.id === convId);
        if (!conv) {
            document.getElementById('mobile-context-menu-wrapper')?.remove();
            return;
        }
        openSheet(buildConversationMobileContextMenuMarkup({ title: conv.title, folderId: conv.folderId, pinned: conv.pinned, text: text() }), (action, e) => {
            switch (action) {
                case 'rename': showRenameModal(convId, 'conversation', e); break;
                case 'pin': togglePinChat(convId, e); break;
                case 'share': document.defaultView.dispatchEvent(new document.defaultView.CustomEvent('astra:share-conversation', { detail: { id: convId } })); break;
                case 'archive': archiveChat(convId, e); break;
                case 'delete': deleteChat(convId, e); break;
                case 'move-out': moveConversationToFolder(convId, null); break;
                case 'move-to':
                    renderBatchMoveModal(convId);
                    toggleModal(ALL_ELEMENTS.batchMoveModal, true);
                    break;
            }
        });
    };
    const showMobileContextMenuForFolder = (folderId) => {
        const folder = getFolders().find(f => f.id === folderId);
        if (!folder) {
            document.getElementById('mobile-context-menu-wrapper')?.remove();
            return;
        }
        openSheet(buildFolderMobileContextMenuMarkup({ name: folder.name, text: text() }), (action, e) => {
            switch (action) {
                case 'rename-folder': showRenameModal(folderId, 'folder', e); break;
                case 'customize-folder': showFolderSettingsModal(folderId, e); break;
                case 'delete-folder': deleteFolder(folderId, e); break;
            }
        });
    };
    const showMobileContextMenuForAstras = (astrasId) => {
        const astra = getAstras().find(a => a.id === astrasId);
        if (!astra) {
            document.getElementById('mobile-context-menu-wrapper')?.remove();
            return;
        }
        openSheet(buildAstraMobileContextMenuMarkup({ name: astra.name, officialId: astra.officialId, pinned: astra.pinned, text: text() }), (action) => {
            switch (action) {
                case 'pin-astras': askPinNoura(document, astrasId); break;
                case 'edit-astras': editAstras(astrasId); break;
                case 'edit-avatar': openAvatarEditor(astrasId); break;
                case 'delete-astras': deleteAstras(astrasId); break;
            }
        });
    };
    return { showMobileContextMenu, showMobileContextMenuForFolder, showMobileContextMenuForAstras };
}
