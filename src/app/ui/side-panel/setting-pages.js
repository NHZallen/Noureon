// The settings of the side panel: how much the model may do before it asks, the sites that are not asked about or not worked on, the shortcuts and the connection.
import { BROWSER_MODES, modeOf, siteOf, withSite } from '../../../shared/browser/asking.js';
import { card, choices, field, glyph, iconButton, label, make, pageIcon, row } from './panel-parts.js';
import { siteIconUrl } from '../../../shared/run-record/site-icon.js';

export const MODE_ICONS = { ask: 'hand', auto: 'auto', all: 'fast' };
const SHORTCUTS = [['shortcutPanel', 'Alt+N'], ['shortcutStop', 'Esc'], ['shortcutLine', 'Shift+Enter']];

export function createSettingPages(ctx) {
  const { document, text, app, link } = ctx;
  const config = () => app.configAccess.getConfig();
  const change = (values) => { app.configAccess.mutateConfig(values); void app.saveConfig(); };
  const options = () => BROWSER_MODES.map((value) => ({ value, title: text(value) }));
  const count = (number) => [make(document, 'span', 'pn-time', String(number)), glyph(document, 'right')];

  function mode({ body }) {
    body.append(choices(document, options(), ctx.mode(), (value) => ctx.setMode(value)));
    return { title: text('modeTitle') };
  }

  const sitesOf = (key) => (Array.isArray(config()[key]) ? config()[key] : []);
  const putSite = (key, site) => change(withSite(config(), key, site));
  const siteRow = (key, site, draw) => {
    const icon = pageIcon(document, { icon: siteIconUrl(site) });
    const remove = iconButton(document, 'x', text('removeSite', { site }), () => { change({ [key]: sitesOf(key).filter((one) => one !== site) }); draw(); });
    return row(document, { lead: icon, title: site, end: [remove] });
  };
  function allow({ body }) {
    const list = make(document, 'div');
    let query = '';
    const draw = () => {
      const found = sitesOf('browserAllow').filter((site) => site.includes(query));
      list.replaceChildren(...(found.length ? [card(document, found.map((site) => siteRow('browserAllow', site, draw)))] : [make(document, 'div', 'pn-none', text(query ? 'noMatch' : 'noSites'))]));
    };
    draw();
    const search = field(document, { placeholder: text('searchSites'), onInput: (words) => { query = words.toLowerCase(); draw(); } });
    body.append(search.box, make(document, 'p', 'pn-hint', text('allowNote')), list);
    return { title: text('allowSites') };
  }
  function block({ body }) {
    const list = make(document, 'div', 'pn-gap');
    const here = link.beside.page?.readable ? siteOf(link.beside.page.url) : '';
    const draw = () => {
      const sites = sitesOf('browserBlock');
      list.replaceChildren(
        ...(here && !sites.includes(here) ? [row(document, { lead: pageIcon(document, { icon: siteIconUrl(here) }), title: text('addThisSite', { site: here }), end: [glyph(document, 'plus')], onPress: () => { putSite('browserBlock', here); draw(); } })] : []),
        sites.length ? card(document, sites.map((site) => siteRow('browserBlock', site, draw))) : make(document, 'div', 'pn-none', text('noSites'))
      );
    };
    draw();
    const enter = field(document, { lead: 'plus', placeholder: text('addSite'), onEnter: (words) => {
      const site = siteOf(words);
      if (!site) { app.showNotification(text('badSite'), 'warning'); return false; }
      putSite('browserBlock', site);
      draw();
      return true;
    } });
    enter.input.dataset.first = '';
    body.append(enter.box, list);
    return { title: text('blockSites') };
  }

  function prefs({ body, pages }) {
    const inner = (name) => () => pages.show(name, { over: true });
    const keys = SHORTCUTS.map(([key, press]) => row(document, { title: text(key), end: [make(document, 'kbd', '', press)] }));
    const button = make(document, 'button', 'pn-bt', text('disconnect'));
    button.type = 'button';
    button.addEventListener('click', () => { button.disabled = true; void link.disconnect().finally(() => { button.disabled = false; }); });
    body.append(
      label(document, text('modeNew')), choices(document, options(), modeOf(config().browserMode), (value) => { change({ browserMode: value }); ctx.refresh(); }),
      label(document, text('sites')), card(document, [
        row(document, { lead: 'auto', title: text('allowSites'), end: count(sitesOf('browserAllow').length), onPress: inner('allow') }),
        row(document, { lead: 'off', title: text('blockSites'), end: count(sitesOf('browserBlock').length), onPress: inner('block') })
      ]),
      label(document, text('shortcuts')), card(document, keys),
      label(document, text('account')), card(document, [row(document, { lead: 'screen', title: ctx.computerName(), end: [button] })])
    );
    return { title: text('settings') };
  }
  return { mode, allow, block, prefs };
}
