// What the page looked like at each step of the work in the person's browser. The steps between two lines of words are one line with the last pictures of them at its end ("+5" and three small ones); open, each step
// has its own. A press shows it large, the others beside it (ui/viewer/). The pictures are kept by the extension on this computer (extension/src/pictures.js); the message only has their names, so on another
// computer the lines have none.
import { make, picture } from './panel-parts.js';

const ROWS = '#message-list .ledger-row[data-shot]';
const PICTURE = /^data:image\/(jpeg|webp);base64,/;
const MOST = 3;
// The lines that stand for several steps, and where their pictures go.
const LINES = [
  ['#message-list .step-group', (line) => line.querySelector(':scope > .ledger-row-head')],
  // (Under way: the row that is seen.)
  ['#message-list .step-group-live', (line) => line.querySelector(':scope > .ledger-row:not(.is-earlier) > .ledger-row-head')],
  ['#message-list .sandbox-run-details', (line) => line.querySelector(':scope > .sandbox-run-summary')]
];

export function createStepPictures(ctx) {
  const { document, text, link, win } = ctx;
  const known = new Map(); // name -> the picture ('' when this computer does not have it)
  const strips = new WeakMap(); // line -> { key, node }
  const wordsOf = (node) => node.querySelector('.ledger-label')?.textContent?.trim() || '';

  async function fetchPictures(names) {
    const missing = [...new Set(names)].filter((name) => !known.has(name));
    for (let at = 0; at < missing.length; at += 40) {
      const found = await link.ask('pictures', { names: missing.slice(at, at + 40) }, 5000);
      // (No answer at all: asked again the next time.)
      if (found) for (const name of missing.slice(at, at + 40)) known.set(name, PICTURE.test(found[name]) ? found[name] : '');
    }
  }

  async function show(name) {
    const rows = [...document.querySelectorAll(ROWS)].filter((node) => known.get(node.dataset.shot));
    const at = rows.findIndex((node) => node.dataset.shot === name);
    if (at < 0) return;
    const [{ openPictures }] = await Promise.all([import('../viewer/picture-viewer.js'), import('../viewer/picture-viewer.css').catch(() => {})]);
    // (The small one it grows out of: the one that is seen now, if there is one.)
    const placeOf = (shot) => [...document.querySelectorAll(`.pn-shot[data-name="${shot}"]`)].find((node) => node.offsetParent) || null;
    await openPictures({
      at, language: ctx.language(),
      pictures: rows.map((node, index) => ({ src: known.get(node.dataset.shot), place: placeOf(node.dataset.shot), type: 'image/webp', name: `noureon-${index + 1}.webp`, title: `${index + 1} / ${rows.length} · ${wordsOf(node)}` }))
    });
  }
  function small(name) {
    const button = make(document, 'button', 'pn-shot');
    button.type = 'button';
    button.dataset.name = name;
    button.title = text('openPicture');
    button.setAttribute('aria-label', text('openPicture'));
    button.append(picture(document, known.get(name), ''));
    button.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); void show(name); });
    return button;
  }
  function draw() {
    // A row by itself, or in an open line.
    for (const node of document.querySelectorAll(`${ROWS}:not([data-shown])`)) {
      if (!known.get(node.dataset.shot)) continue;
      node.dataset.shown = '';
      const one = small(node.dataset.shot);
      one.classList.add('is-own');
      node.querySelector('.ledger-row-head')?.append(one);
    }
    for (const [selector, headOf] of LINES) {
      for (const line of document.querySelectorAll(selector)) {
        const head = headOf(line);
        const names = [...line.querySelectorAll('.ledger-row[data-shot]')].map((node) => node.dataset.shot).filter((name) => known.get(name));
        if (!head || !names.length) continue;
        const key = names.join();
        let strip = strips.get(line);
        if (strip?.key !== key) {
          const node = make(document, 'span', 'pn-strip');
          if (names.length > MOST) node.append(make(document, 'span', 'pn-more', `+${names.length - MOST}`));
          node.append(...names.slice(-MOST).map(small));
          strip?.node.remove();
          strip = { key, node };
          strips.set(line, strip);
        }
        if (strip.node.parentNode !== head) head.append(strip.node);
      }
    }
  }
  let asking = false;
  async function fill() {
    const names = [...document.querySelectorAll(ROWS)].map((node) => node.dataset.shot);
    if (!names.length) return;
    draw();
    if (asking || names.every((name) => known.has(name))) return;
    asking = true;
    await fetchPictures(names).catch(() => {});
    asking = false;
    draw();
  }
  let waiting = 0;
  const changed = () => { waiting ||= win.requestAnimationFrame(() => { waiting = 0; void fill(); }); };
  const watch = new win.MutationObserver(() => { changed(); ctx.stepsChanged?.(); });
  watch.observe(document.getElementById('message-list'), { childList: true, subtree: true, attributes: true, attributeFilter: ['data-shot', 'class'] });
  changed();
}
