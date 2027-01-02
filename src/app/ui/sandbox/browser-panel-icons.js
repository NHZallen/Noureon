// The signs of the ways to sign in and to pay in the panels of the browser agent (browser-panels.js). The marks of Google and Apple are theirs; the others are drawn like the rest of the page.
const LINES = {
  password: '<circle cx="8" cy="15.5" r="4"></circle><path d="M11 12.5 19.5 4M16 7.5l2.5 2.5"></path>',
  passkey: '<circle cx="9.5" cy="8" r="3.5"></circle><path d="M3.5 19.5c0-3.3 2.7-5.5 6-5.5 1 0 2 .2 2.8.6"></path><circle cx="17" cy="13.5" r="2.5"></circle><path d="M17 16v5l1.8-1.6"></path>',
  sms: '<path d="M4 5.5h16v11H10l-4 3.5v-3.5H4z"></path><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"></path>',
  takeover: '<path d="M5 4l6 15 2.2-6.3L19.5 10.5z"></path>',
  card: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"></rect><path d="M3 10h18M7 15h3"></path>',
  other: '<circle cx="12" cy="12" r="9"></circle><path d="M8 12h.01M12 12h.01M16 12h.01"></path>'
};
const APPLE = 'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701';

/** The sign of a way (`password`, `google`, `apple`, `applepay`, …) as an element, or null when it has none. */
export function methodIcon(document, method) {
  if (method === 'google') {
    const mark = document.createElement('img');
    Object.assign(mark, { src: '/google-g-logo-small.png', alt: '', className: 'bpanel-method-icon' });
    return mark;
  }
  const apple = method === 'apple' || method === 'applepay';
  if (!apple && !LINES[method]) return null;
  const sign = document.createElement('span');
  sign.className = 'bpanel-method-icon';
  sign.setAttribute('aria-hidden', 'true');
  sign.innerHTML = apple ? `<svg viewBox="0 0 24 24" fill="currentColor"><path d="${APPLE}"></path></svg>` : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${LINES[method]}</svg>`;
  return sign;
}
