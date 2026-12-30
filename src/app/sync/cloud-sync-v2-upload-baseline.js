// What the cloud is known to hold: an upload sends only what differs from it. The rows of a conversation are taken when they are asked for (from the records of the copy, cloud-sync-v2-copy.js), those this page
// has uploaded since are kept here; it was every row of the account, held for as long as the page was open (NOU-284).

import { mergeShadowUploadIntoBaseline } from './cloud-sync-v2-delta.js';
import { cloneShadowRows, normalizeVerifiedShadowBaseline } from './cloud-sync-v2-shared.js';

const chatsOf = rows => {
  const chats = new Map(rows.conversations.map(row => [row?.id, { conversations: [row], messages: [] }]));
  for (const row of rows.messages) {
    if (!chats.has(row?.conversation_id)) chats.set(row?.conversation_id, { conversations: [], messages: [] });
    chats.get(row?.conversation_id).messages.push(row);
  }
  return chats;
};

/** `readRows(ids)`: the cloud's rows of these conversations, { conversations, messages }, for those that are only named (`ids`). */
function makeBaseline({ folders, astras, ids, held, readRows, foldersGone = new Set() }) {
  const next = changes => makeBaseline({ folders, astras, ids, held, readRows, foldersGone, ...changes });
  const outOfFolder = row => (foldersGone.has(row?.folder_id) ? { ...row, folder_id: null } : row);
  return {
    /** The conversations the cloud has. */
    ids,
    /** The rows of these conversations (all of them without `wanted`), with every project and Noura. Throws when they cannot be told any more (another tab read further: cloud-sync-v2-copy.js). */
    async rowsFor(wanted = ids) {
      const known = [...new Set(wanted)].filter(id => ids.has(id));
      const toRead = known.filter(id => !held.has(id));
      const read = toRead.length ? await readRows(toRead) : { conversations: [], messages: [] };
      const mine = known.filter(id => held.has(id)).map(id => held.get(id));
      return cloneShadowRows({
        folders, astras,
        conversations: [...read.conversations, ...mine.flatMap(chat => chat.conversations)].map(outOfFolder),
        messages: [...read.messages, ...mine.flatMap(chat => chat.messages)]
      });
    },
    /** After an upload: `rows` (what rowsFor gave for it) with what was sent. */
    withSent(rows, sent) {
      const merged = normalizeVerifiedShadowBaseline(mergeShadowUploadIntoBaseline(rows, sent));
      const touched = new Set([...sent.conversations.map(row => row.id), ...sent.messages.map(row => row.conversation_id)]);
      const chats = [...chatsOf(merged)].filter(([id]) => touched.has(id));
      return next({ folders: merged.folders, astras: merged.astras, ids: new Set([...ids, ...chats.map(([id]) => id)]), held: new Map([...held, ...chats]) });
    },
    withoutConversations(gone) {
      return next({ ids: new Set([...ids].filter(id => !gone.has(String(id)))), held: new Map([...held].filter(([id]) => !gone.has(String(id)))) });
    },
    withoutFolder(id) {
      return next({ folders: folders.filter(row => row?.id !== id), foldersGone: new Set([...foldersGone, id]) });
    }
  };
}

/** From rows that are all there. */
export function uploadBaselineOfRows(rows) {
  const held = chatsOf({ conversations: rows.conversations || [], messages: rows.messages || [] });
  return makeBaseline({ folders: rows.folders || [], astras: rows.astras || [], ids: new Set(held.keys()), held, readRows: null });
}

/** From the copy on this device (`copy` of cloud-sync-v2-remote-state.js). */
export const uploadBaselineOfCopy = ({ conversations, folders, astras, foldersGone, readRows }) => makeBaseline({ folders, astras, foldersGone, ids: new Set(conversations.keys()), held: new Map(), readRows });
