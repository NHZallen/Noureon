// What stands before the chat of the side panel: the page that asks the person to connect this computer (once, and again after it was cut off), what to do when the extension is older than the panel, and the way to
// sign in. Each is a page of its own over everything, its words in the middle.
import { glyph, make, picture } from './panel-parts.js';

const CONNECT = [['eye', 'connectRead'], ['cursor', 'connectAct'], ['clock', 'connectSave']];
const OLD = ['oldStep1', 'oldStep2', 'oldStep3'];

export function createEntryPages({ document, win, text, link, computerName }) {
  const button = (words, primary, press) => {
    const node = make(document, 'button', `pn-bt${primary ? ' is-primary' : ''}`, words);
    node.type = 'button';
    node.addEventListener('click', press);
    return node;
  };
  const marks = (...parts) => { const node = make(document, 'div', 'pn-marks'); node.append(...parts); return node; };
  const logo = () => picture(document, '/logo-mark.webp', 'pn-logo');

  function connect({ body, pages }) {
    const rules = make(document, 'div', 'pn-rules');
    for (const [icon, key] of CONNECT) { const line = make(document, 'div'); line.append(glyph(document, icon), make(document, 'span', '', text(key))); rules.append(line); }
    const go = button(text('connect'), true, async () => {
      go.disabled = true;
      const done = await link.hold(false);
      go.disabled = false;
      if (done) pages.close();
    });
    go.dataset.first = '';
    const buttons = make(document, 'div', 'pn-two');
    buttons.append(button(text('cancel'), false, () => pages.close()), go);
    const middle = make(document, 'div', 'pn-middle');
    middle.append(marks(logo(), glyph(document, 'right'), glyph(document, 'screen')), make(document, 'p', 'pn-sub', computerName()), rules, buttons);
    body.append(middle);
    return { title: text('connectTitle') };
  }

  function old({ body }) {
    const steps = make(document, 'ol', 'pn-steps');
    steps.append(...OLD.map((key) => make(document, 'li', '', text(key))));
    body.append(steps);
    return { title: text('oldTitle') };
  }

  /** The website's own sign-in is for a whole window (Google opens one of its own, which a panel may not): signed in there, this page has it too and is loaded again. */
  function watchSignIn() {
    const site = document.getElementById('auth-container');
    if (!site) return;
    let sheet = null;
    const draw = () => {
      const out = site.classList.contains('visible');
      if (out === Boolean(sheet)) return;
      sheet?.remove();
      sheet = null;
      if (!out) return;
      sheet = make(document, 'section', 'pn-sheet is-still pn-signin');
      const middle = make(document, 'div', 'pn-middle');
      middle.append(logo(), make(document, 'div', 'pn-hi', text('signInTitle')), button(text('signIn'), true, () => win.open(`${win.location.origin}/#login-section`, '_blank', 'noopener')));
      sheet.append(middle);
      document.body.append(sheet);
    };
    let soon = 0;
    win.addEventListener('storage', () => { if (!sheet) return; win.clearTimeout(soon); soon = win.setTimeout(() => win.location.reload(), 800); });
    new win.MutationObserver(draw).observe(site, { attributes: true, attributeFilter: ['class'] });
    draw();
  }
  return { connect, old, watchSignIn };
}
