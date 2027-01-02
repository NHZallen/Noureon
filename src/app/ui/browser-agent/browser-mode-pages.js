// The part of the "Browser agent" tab about asking: how much the model may do before it asks, and the two lists of sites (not asked about, not worked on), each a page of its own. The same settings as in the
// side panel of the extension (ui/side-panel/setting-pages.js), and the same words.
import { BROWSER_MODES, modeOf, siteOf, sitesOf, withSite } from '../../../shared/browser/asking.js';
import { panelText } from '../side-panel/panel-texts.js';

const SHIELD = '<path d="M12 3.5 5.5 6v5.5c0 4.3 2.7 7.3 6.5 9 3.8-1.7 6.5-4.7 6.5-9V6z"></path><path d="M9 12l2.2 2.2L15.2 10"></path>';
const TICK = '<path d="M20 6L9 17l-5-5"></path>';
const STOP = '<circle cx="12" cy="12" r="9"></circle><path d="M5.7 5.7l12.6 12.6"></path>';
const CROSS = '<path d="M18 6L6 18M6 6l12 12"></path>';
const LISTS = { allow: { key: 'browserAllow', title: 'allowSites', paths: TICK }, block: { key: 'browserBlock', title: 'blockSites', paths: STOP } };

/** `make`: the makers of the tab ({ el, row, body, mark, iconButton, entry, pageOf }); `goTo(view)` opens a page of it, `repaint()` draws the one that is open again. */
export function createBrowserModePages({ make, configAccess, saveConfig, language, goTo, repaint }) {
  const { el, row, body, mark, iconButton, entry, pageOf } = make;
  const text = (key, values) => panelText(language(), key, values);
  const config = () => configAccess?.getConfig?.() || {};
  const change = async (values) => {
    configAccess?.mutateConfig?.(values);
    try { await saveConfig(); } catch { /* the choice stays on this device until the next save */ }
  };

  function block() {
    const section = el('section', 'ba-sec');
    const card = el('div', 'ba-card');
    const select = el('select', 'ba-select');
    select.setAttribute('aria-label', text('modeTitle'));
    for (const mode of BROWSER_MODES) { const option = el('option', '', text(mode)); option.value = mode; select.append(option); }
    select.value = modeOf(config().browserMode);
    const words = body(text('modeTitle'), text(`${select.value}Note`));
    select.addEventListener('change', () => { words.querySelector('.ba-desc').textContent = text(`${select.value}Note`); void change({ browserMode: select.value }); });
    card.append(row(mark(SHIELD), words, select));
    for (const [view, { key, title, paths }] of Object.entries(LISTS)) card.append(entry({ paths, title: text(title), note: String(sitesOf(config()[key]).length), onPress: () => goTo(view) }));
    section.append(card);
    return section;
  }

  function page(view) {
    const { key, title } = LISTS[view];
    const card = el('div', 'ba-card');
    const input = el('input', 'ba-site-input');
    input.type = 'text';
    input.placeholder = text('addSite');
    input.setAttribute('aria-label', text('addSite'));
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      const site = siteOf(input.value);
      if (!site) { input.setAttribute('aria-invalid', 'true'); return; }
      void change(withSite(config(), key, site));
      repaint();
    });
    card.append(row(input));
    for (const site of sitesOf(config()[key])) {
      const remove = iconButton(CROSS, text('removeSite', { site }));
      remove.addEventListener('click', () => { void change({ [key]: sitesOf(config()[key]).filter((one) => one !== site) }); repaint(); });
      card.append(row(el('span', 'ba-text', site), remove));
    }
    return pageOf(text(title), card, ...(view === 'allow' ? [el('p', 'ba-note', text('allowNote'))] : []));
  }
  return { block, page, has: (view) => Object.hasOwn(LISTS, view) };
}
