// What the page looked like at each step of the work in the person's browser: the small picture at the end of a step's row, and the page that shows them large, one after the other. The pictures are kept by the
// extension on this computer (extension/src/pictures.js); the message only has their names, so on another computer the rows have none.
import { card, glyph, iconButton, make, picture, row, tick } from './panel-parts.js';

export const STEP_ICONS = { 'own-open': 'globe', 'own-look': 'eye', 'own-click': 'cursor', 'own-type': 'type' };
const ROWS = '#message-list .ledger-row[data-shot]';

export function createStepPages(ctx) {
  const { document, text, link, win } = ctx;
  const known = new Map(); // name -> the picture ('' when this computer does not have it)
  const wordsOf = (node) => node.querySelector('.ledger-label')?.textContent?.trim() || '';

  async function fetchPictures(names) {
    const missing = [...new Set(names)].filter((name) => !known.get(name));
    for (let at = 0; at < missing.length; at += 40) {
      const found = await link.ask('pictures', { names: missing.slice(at, at + 40) }, 5000);
      for (const name of missing.slice(at, at + 40)) known.set(name, /^data:image\/jpeg;base64,/.test(found?.[name]) ? found[name] : '');
    }
  }
  async function fill() {
    const rows = [...document.querySelectorAll(`${ROWS}:not([data-shown])`)];
    if (!rows.length) return;
    rows.forEach((node) => { node.dataset.shown = ''; });
    await fetchPictures(rows.map((node) => node.dataset.shot));
    for (const node of rows) {
      const data = known.get(node.dataset.shot);
      if (!data) continue;
      const button = make(document, 'button', 'pn-shot');
      button.type = 'button';
      button.title = text('openPicture');
      button.setAttribute('aria-label', text('openPicture'));
      button.append(picture(document, data, ''));
      button.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); ctx.pages.show('view', { args: { name: node.dataset.shot } }); });
      node.querySelector('.ledger-row-head')?.append(button);
    }
  }
  // The steps between two lines of words stand open here, each a row with its picture (the website folds them into one line).
  const unfold = () => { for (const group of document.querySelectorAll('#message-list .step-group:not([open])')) group.open = true; };
  let waiting = 0;
  const watch = new win.MutationObserver(() => { unfold(); waiting ||= win.setTimeout(() => { waiting = 0; void fill(); }, 120); });
  watch.observe(document.getElementById('message-list'), { childList: true, subtree: true, attributes: true, attributeFilter: ['data-shot'] });

  function view({ body, pages, args }) {
    const steps = [...document.querySelectorAll(ROWS)].map((node) => ({ name: node.dataset.shot, words: wordsOf(node), icon: STEP_ICONS[node.dataset.kind] || 'eye' }));
    const at = Math.max(0, steps.findIndex((step) => step.name === args.name));
    const step = steps[at];
    const go = (to) => { args.name = steps[to].name; pages.again(); };
    const big = make(document, 'div', 'pn-big');
    const data = known.get(step?.name);
    big.append(data ? picture(document, data, '') : text('noPicture'));
    const line = make(document, 'div', 'pn-vn');
    const before = iconButton(document, 'left', text('previousStep'), () => go(at - 1));
    const after = iconButton(document, 'right', text('nextStep'), () => go(at + 1));
    before.disabled = at <= 0;
    after.disabled = at >= steps.length - 1;
    line.append(before, make(document, 'span', '', step?.words || ''), after);
    const list = card(document, steps.map((one, index) => row(document, { lead: glyph(document, one.icon), title: one.words, on: index === at, end: [tick(document)], onPress: () => go(index) })));
    list.style.marginTop = '0.5rem';
    body.append(big, line, list);
    return { title: text('stepPictures') };
  }
  unfold();
  void fill();
  return { view };
}
