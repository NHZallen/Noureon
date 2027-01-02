// The button under a reply that branches the conversation from it. Nothing is drawn without a title (the page of a shared conversation has no such button).

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="pointer-events-none"><path d="M3 12h7.5c.6 0 1.1-.2 1.5-.6l8.4-8.1"/><path d="M15 3.3h5.7V9"/><path d="m15 15.3 5.4 5.1"/><path d="M20.7 15v5.7H15"/></svg>';

const escapeText = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function branchButtonHTML(title) {
  if (!title) return '';
  return `<button type="button" data-message-action="branch" class="branch-message-btn p-1 rounded-md hover:bg-gray-500/20 text-[var(--action-ink)]" title="${escapeText(title)}" aria-label="${escapeText(title)}">${ICON}</button>`;
}
