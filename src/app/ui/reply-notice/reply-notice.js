// The line under a reply that is not whole, and what stands in the place of a reply that failed (src/shared/run-record/reply-notice.js): an icon and a line of small text, yellow for a reply that
// was cut short, red for one that is not there, with what the service said below it. No box (the owner's choice of 2026-12-23). Styles in styles/reply-notice.css.

import { html, raw } from '../dom/safe-html.js';
import { normalizeNotice, noticeText } from '../../../shared/run-record/reply-notice.js';

const ICONS = {
  warning: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17h.01"/></svg>',
  error: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>'
};

/** The markup of a notice ('' for none). */
export function replyNoticeHTML(notice, language) {
  const known = normalizeNotice(notice);
  if (!known) return '';
  const tone = known.kind === 'failed' ? 'error' : 'warning';
  // What the service said is shown where there is nothing else to read; under a reply that was cut short the line says enough.
  const detail = known.kind === 'failed' && known.detail ? html`<span class="reply-notice-detail">${known.detail}</span>` : '';
  return String(html`<div class="reply-notice is-${tone}" role="${tone === 'error' ? 'alert' : 'status'}">${raw(ICONS[tone])}<span>${noticeText(language, known.kind)}${detail}</span></div>`);
}

/** Puts the notice of a reply that has just ended under its words (a message drawn again has it in its markup). */
export function showReplyNotice(contentElement, notice, language) {
  const markup = replyNoticeHTML(notice, language);
  if (!markup || !contentElement?.insertAdjacentHTML) return;
  contentElement.querySelector?.(':scope > .reply-notice')?.remove();
  contentElement.insertAdjacentHTML('beforeend', markup);
}
