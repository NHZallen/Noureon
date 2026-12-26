// How the parts of the page that cannot import the sharing code (it is loaded after the page) reach it: the sidebar draws the tags, the delete of a conversation asks the person first. Nothing set up
// (a test, a page that has not loaded it yet): no tags and nothing to ask.

let shares = null;

export const setShares = (value) => { shares = value || null; return shares; };
export const getShares = () => shares;

const escapeText = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const LINK = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>';

/** The small link before the title of a conversation copied from a share (for good; the sharer's own chat is not marked). `text(key)` gives the words of the language. */
export const shareMarkHtml = (conversation, text) => (conversation?.sharedFrom ? `<span class="cs-from" role="img" data-share-tag="from" aria-label="${escapeText(text('csTagFrom'))}" title="${escapeText(text('csTagFrom'))}">${LINK}</span>` : '');

/** The tag beside the title of a branch. */
export const shareTagsHtml = (conversation, text) => (conversation?.branchedFrom ? `<span class="cs-tag" data-share-tag="branch">${escapeText(text('branchTag'))}</span>` : '');

/** The first message in a shared chat that is being read (shared-view.js): it becomes the person's own first. False: nothing is to be sent. */
export const promoteSharedView = (conversation) => shares?.promote?.(conversation) ?? Promise.resolve(false);

/** Before conversations are moved to the trash: false when the person was warned that their links stop working and said no. */
export const confirmDeleteShared = (ids) => (shares ? shares.confirmDelete(ids) : Promise.resolve(true));

/** The card "Shared items" of the Data tab, once the code is loaded. */
export const ensureSharedItemsCardLater = (args) => shares?.ensureCard?.(args);
