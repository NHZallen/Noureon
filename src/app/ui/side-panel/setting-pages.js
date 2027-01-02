// The settings of the side panel: how much the model may do before it asks, the rules of the automatic mode, the sites that are not asked about or not worked on, the shortcuts and the connection.
import { BROWSER_MODES, modeOf, siteOf, withSite } from '../../../shared/browser/asking.js';
import { card, choices, field, glyph, iconButton, label, make, pageIcon, row } from './panel-parts.js';
import { siteIconUrl } from '../../../shared/run-record/site-icon.js';

const ASKS = [['doLook', 'none', 'none', 'none'], ['doClick', 'asks', 'none', 'none'], ['doSend', 'asks', 'modelDecides', 'none'], ['doAccount', 'asks', 'modelDecides', 'none'], ['doPay', 'asks', 'asks', 'asks'], ['doDelete', 'asks', 'asks', 'asks']];
const RULES = [
  ['rulesAlways', [['card', 'rulePay'], ['trash', 'ruleDelete']]],
  ['rulesFirst', [['hand', 'ruleSend'], ['hand', 'ruleShare'], ['hand', 'ruleAccount'], ['hand', 'ruleApps'], ['hand', 'rulePersonal'], ['hand', 'ruleDownload'], ['hand', 'ruleUndo']]],
  ['rulesFree', [['check', 'ruleLook'], ['check', 'ruleCart'], ['check', 'ruleFill']]],
  ['rulesHow', [['auto', 'ruleEffect'], ['auto', 'rulePageText'], ['auto', 'ruleUnsure'], ['auto', 'ruleTold']]]
];
export const MODE_ICONS = { ask: 'hand', auto: 'auto', all: 'fast' };
const SHORTCUTS = [['shortcutPanel', 'Alt+N'], ['shortcutStop', 'Esc'], ['shortcutLine', 'Shift+Enter']];

export function createSettingPages(ctx) {
  const { document, text, app, link } = ctx;
  const config = () => app.configAccess.getConfig();
  const change = (values) => { app.configAccess.mutateConfig(values); void app.saveConfig(); };
  const options = () => BROWSER_MODES.map((value) => ({ value, title: text(value), note: text(`${value}Note`) }));
  const count = (number) => [make(document, 'span', 'pn-time', String(number)), glyph(document, 'right')];

  function mode({ body, foot, pages }) {
    const now = ctx.mode();
    const table = make(document, 'table', 'pn-table');
    const line = (cells, tag) => {
      const tr = make(document, 'tr');
      cells.forEach((words, at) => { const cell = make(document, tag, at && BROWSER_MODES[at - 1] === ctx.mode() ? 'is-on' : '', words); if (words === '—') cell.classList.add('is-no'); tr.append(cell); });
      return tr;
    };
    const fill = () => table.replaceChildren(line(['', ...BROWSER_MODES.map((value) => text(value))], 'th'), ...ASKS.map(([what, ...cells]) => line([text(what), ...cells.map((cell) => (cell === 'none' ? '—' : text(cell)))], 'td')));
    fill();
    body.append(choices(document, options(), now, (value) => { ctx.setMode(value); fill(); }), label(document, text('whenAsks')), table);
    foot.append(row(document, { lead: 'auto', title: text('rules'), end: [glyph(document, 'right')], onPress: () => pages.show('rules', { over: true }) }));
    return { title: text('modeTitle') };
  }

  function rules({ body }) {
    for (const [title, lines] of RULES) {
      const list = make(document, 'div', 'pn-rules');
      for (const [icon, key] of lines) { const one = make(document, 'div'); one.append(glyph(document, icon), make(document, 'span', '', text(key))); list.append(one); }
      body.append(label(document, text(title)), list);
    }
    return { title: text('rules') };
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
    const button = make(document, 'button', 'pn-bt', text(link.held ? 'connect' : 'disconnect'));
    button.type = 'button';
    button.addEventListener('click', async () => { await link.hold(!link.held); pages.again(); });
    body.append(
      label(document, text('modeNew')), choices(document, options(), modeOf(config().browserMode), (value) => { change({ browserMode: value }); ctx.refresh(); }),
      label(document, text('sites')), card(document, [
        row(document, { lead: 'auto', title: text('allowSites'), end: count(sitesOf('browserAllow').length), onPress: inner('allow') }),
        row(document, { lead: 'off', title: text('blockSites'), end: count(sitesOf('browserBlock').length), onPress: inner('block') })
      ]),
      label(document, text('shortcuts')), card(document, keys),
      label(document, text('account')), card(document, [row(document, { lead: 'screen', title: ctx.computerName(), note: link.held ? text('disconnected') : '', end: [button] })])
    );
    return { title: text('settings') };
  }
  return { mode, rules, allow, block, prefs };
}
