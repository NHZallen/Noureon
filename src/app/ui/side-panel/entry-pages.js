// What stands before the chat of the side panel: the sign-in to the extension (docs/superpowers/specs/2027-01-02-browser-extension-design.md), and what to do when the extension is older than the panel.
import { PANEL_LOGIN_ROUTE, waitForOwnSignIn } from '../../auth/panel-login-route.js';
import { glyph, make, picture } from './panel-parts.js';

const DOES = [['eye', 'connectRead'], ['cursor', 'connectAct'], ['clock', 'connectSave']];
const OLD = ['oldStep1', 'oldStep2', 'oldStep3'];
// The session of the website, as supabase-js keeps it.
const SESSION_KEY = /^sb-.+-auth-token$/;

export function createEntryPages({ document, win, text, link }) {
  function old({ body }) {
    const steps = make(document, 'ol', 'pn-steps');
    steps.append(...OLD.map((key) => make(document, 'li', '', text(key))));
    body.append(steps);
    return { title: text('oldTitle') };
  }

  /**
   * The sign-in covers everything until there is one. It is done in a tab (Google opens a window of its own, which a panel may not): where the website is signed in to, on the page of the extension
   * (auth/panel-login-page.js); where it is not, on the website, and that one counts for both.
   */
  function watchSignIn() {
    const site = document.getElementById('auth-container');
    const app = document.getElementById('app-container');
    const signedOut = () => Boolean(site?.classList.contains('visible'));
    let sheet = null;
    const go = () => {
      if (signedOut()) { waitForOwnSignIn(win); win.open(`${win.location.origin}/#login-section`, '_blank', 'noopener'); } else win.open(`${win.location.origin}${PANEL_LOGIN_ROUTE}?device=${link.device}`, '_blank', 'noopener');
    };
    const draw = () => {
      const out = signedOut() || link.held;
      if (app) app.inert = out;
      document.documentElement.classList.toggle('pn-locked', out);
      if (out === Boolean(sheet)) return;
      sheet?.remove();
      sheet = null;
      if (!out) return;
      sheet = make(document, 'section', 'pn-sheet is-still pn-signin');
      const middle = make(document, 'div', 'pn-middle');
      const does = make(document, 'div', 'pn-rules');
      for (const [icon, key] of DOES) { const line = make(document, 'div'); line.append(glyph(document, icon), make(document, 'span', '', text(key))); does.append(line); }
      const button = make(document, 'button', 'pn-bt is-primary', text('signIn'));
      button.type = 'button';
      button.addEventListener('click', go);
      middle.append(picture(document, '/logo-mark.webp', 'pn-logo'), make(document, 'div', 'pn-hi', text('signInTitle')), does, button);
      sheet.append(middle);
      document.body.append(sheet);
    };
    // Signed in to the website, or out of it, in another tab: this page is loaded again with what is so now.
    let soon = 0;
    win.addEventListener('storage', (event) => {
      if (!(signedOut() || (SESSION_KEY.test(event.key || '') && !event.newValue))) return;
      win.clearTimeout(soon);
      soon = win.setTimeout(() => win.location.reload(), 800);
    });
    if (site) new win.MutationObserver(draw).observe(site, { attributes: true, attributeFilter: ['class'] });
    link.watch(draw);
  }
  return { old, watchSignIn };
}
