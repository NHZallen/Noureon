// "+" of the side panel: pictures, files, the camera, a part of the page; the tabs that are open; and the functions of a message.
import { addOnsOf } from '../plus-sheet/add-ons.js';
import { card, glyph, hostOf, label, make, pageIcon, picture, row, tick } from './panel-parts.js';

const TILES = [['image', 'photos', 'upload-image-btn'], ['file', 'files', 'upload-file-btn'], ['cam', 'camera', 'camera-btn']];
const ICONS = { webSearch: 'globe', deepResearch: 'research', learning: 'study' };

export function createAddPage(ctx) {
  const { document, text, link } = ctx;
  return function add({ body, pages }) {
    ctx.refreshMenu();
    const tiles = make(document, 'div', 'pn-tiles');
    const tile = (icon, words, press) => {
      const button = make(document, 'button');
      button.type = 'button';
      button.append(glyph(document, icon), words);
      button.addEventListener('click', press);
      tiles.append(button);
      return button;
    };
    for (const [icon, words, id] of TILES) {
      const source = document.getElementById(id);
      const button = tile(icon, text(words), () => { pages.close(); source.click(); });
      button.disabled = !source || source.style.display === 'none' || source.disabled;
    }
    tile('crop', text('capture'), () => { pages.close(); void ctx.capture(); }).disabled = !link.beside.page?.readable;

    const tabs = card(document, []);
    const held = make(document, 'div');
    held.append(label(document, text('openTabs')), tabs);
    const draw = (list) => {
      const beside = link.beside.page?.tabId;
      const isOn = (tab) => (tab.tabId === beside ? !link.next.without : link.next.more.some((one) => one.tabId === tab.tabId));
      tabs.replaceChildren(...list.map((tab) => row(document, {
        lead: tab.picture ? picture(document, tab.picture, 'pn-mini') : emptyMini(tab), title: tab.title || hostOf(tab.url), note: hostOf(tab.url), on: isOn(tab), end: [tick(document)],
        onPress: () => { ctx.toggleTab(tab, !isOn(tab)); draw(list); }
      })));
      if (!list.length) tabs.append(make(document, 'div', 'pn-none is-small', text('noTabs')));
    };
    const emptyMini = (tab) => { const box = make(document, 'span', 'pn-mini is-empty'); box.append(pageIcon(document, tab)); return box; };
    void link.tabs().then(draw);

    const functions = card(document, addOnsOf(document).map((one) => row(document, {
      lead: ICONS[one.icon] || 'auto', title: one.label, on: one.on, end: [tick(document)], onPress: () => { pages.close(); one.button.click(); ctx.focus(); }
    })));
    body.append(tiles, held, label(document, text('functions')), functions);
    return { title: text('attach') };
  };
}
