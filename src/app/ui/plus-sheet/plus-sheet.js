// The "+" sheet on a phone. It rises from the bottom instead of the small menu above the button, and holds what that menu had:
// camera, photos and files as three tiles (grey when the model cannot take them, so they keep their place), Google Drive, the tools
// (search, council, deep research, learning) and, for a picture model, the picture settings; "Design" and each of those settings open as
// a page inside the same sheet, with the button on the left going back to the first page.
//
// The sheet owns no state. The buttons and controls of the old menu stay in the page (hidden on a phone) and are the truth: a row asks
// whether its button is shown and active, and pressing it presses that button, so what the menu did still does (the same handlers,
// the same saving). It is loaded when the "+" is first touched (runtime/features/plus-sheet-entry.js).

import { typeInComposer } from '../composer/type-again.js';
import { dropKeyboard, isTouched } from '../motion/phone-slide.js';
import { createBottomSheet } from '../sheet/bottom-sheet.js';
import { renderComposerToolIcon } from '../../composer-tool-icons.js';
import { getFileText } from '../files/file-texts.js';
import { normalizeDeckDesign, normalizeDocumentChoice, DECK_DESIGN_AUTO } from '../../runtime/features/deck-design-control.js';
import { plusSheetText } from './plus-sheet-texts.js';
import { buildDesignPage } from './plus-sheet-design.js';
import { buildAdvancedPage, buildRatioPage, buildResolutionPage, labelOfControl } from './plus-sheet-images.js';
import { element, icon } from './plus-sheet-dom.js';
import { typeAfterPicking } from './type-after-files.js';

const TOOLS = Object.freeze([
  ['web-search-popover-btn', 'webSearch'],
  ['model-council-menu-btn', 'modelCouncil'],
  ['research-mode-menu-btn', 'deepResearch'],
  ['browser-agent-menu-btn', 'browserAgent'],
  ['learning-mode-btn', 'learning']
]);
const PAGE_SIZES = Object.freeze({ home: 'medium', design: 'large', ratio: 'medium', resolution: 'medium', advanced: 'large' });

const shown = (button) => Boolean(button) && button.style.display !== 'none';
const labelOf = (button) => button?.querySelector('.composer-menu-label, .composer-menu-copy > span:first-child')?.textContent?.trim() || button?.textContent?.trim() || '';

/**
 * Opens the sheet. `ctx`: { document, window, getActiveConversation, getConfig, saveAppData, refresh, closeAllPopovers,
 * normalizeConversationModel, isCouncilEnabled }. Returns { close, element, go }; a sheet that is open is closed first.
 */
export function openPlusSheet(ctx) {
  const { document, window } = ctx;
  const language = ctx.getConfig?.().uiLanguage || 'zh-TW';
  const text = (key) => plusSheetText(language, key);
  ctx.closeAllPopovers?.();
  ctx.refresh?.();

  // The box yields to the sheet and is typed in again after it, but not on a touched screen: the keyboard it raised there came while the sheet still went, and carried it up with the page.
  const editor = document.getElementById('message-input');
  const wasFocused = Boolean(editor) && (document.activeElement === editor || editor.contains(document.activeElement)) && !isTouched(window);
  dropKeyboard(window);
  const opener = document.getElementById('add-file-btn');
  opener?.setAttribute('aria-expanded', 'true');

  const grip = element(document, 'div', 'ps-grip');
  const lead = element(document, 'button', 'ps-lead');
  lead.type = 'button';
  const title = element(document, 'h2', 'ps-title');
  const head = element(document, 'div', 'ps-head');
  head.append(grip, lead, title);
  const body = element(document, 'div', 'ps-body');
  let restoreFocus = true;
  const sheet = createBottomSheet({
    document, parts: [head, body], handles: [head], body, label: text('title'), expandable: true,
    onClose: () => {
      opener?.setAttribute('aria-expanded', 'false');
      if (restoreFocus && wasFocused) {
        try { editor.focus?.({ preventScroll: true }); } catch { /* the editor is gone */ }
      }
    }
  });
  sheet.card.classList.add('ps-sheet');

  let page = 'home';
  let pulled = false;
  let building = 0;

  // (What a press opens is not closed by the same press: on its way up the page it is one beside every panel that is open, and the list of the council was taken for closed as soon as it was there.)
  const pressed = (button, act) => button.addEventListener('click', (event) => { event.stopPropagation(); act(); });

  // What was chosen is followed by writing: the box is typed in again within the press (an iPhone raises its keyboard for nothing else) and the sheet gets out of the way of the page, which slides up
  // with the keyboard. `writes`: 'now' for a tool that is turned on, 'after' for what opens the phone's chooser of files.
  const press = (button, { keepFocus = false, writes = '' } = {}) => {
    const touched = Boolean(writes) && isTouched(window);
    if (touched && writes === 'after') typeAfterPicking(document, ['image-video-input', 'file-upload-input'].map((id) => document.getElementById(id)).filter(Boolean));
    else if (touched) typeInComposer(document);
    // Pressed inside this click, so a file chooser, the camera or Google's window still counts as opened by the person.
    button.click();
    restoreFocus = keepFocus;
    if (touched) sheet.leave();
    else sheet.close();
  };

  const tile = (id, iconName, label) => {
    const button = element(document, 'button', 'ps-tile');
    button.type = 'button';
    button.disabled = !shown(document.getElementById(id));
    button.innerHTML = renderComposerToolIcon(iconName, 'ps-icon');
    button.append(label);
    pressed(button, () => press(document.getElementById(id), { writes: 'after' }));
    return button;
  };

  // `chevron`: the row opens a page (with `summary`, what is chosen there, before the arrow); a tool row only shows a tick while it is on.
  const row = (iconMarkup, label, { onClick, on = false, disabled = false, summary = '', chevron = false } = {}) => {
    const button = element(document, 'button', `ps-row${on ? ' is-on' : ''}`);
    button.type = 'button';
    button.disabled = disabled;
    button.innerHTML = iconMarkup;
    button.append(element(document, 'span', 'ps-row-name', label));
    if (onClick) pressed(button, onClick);
    if (summary || chevron) {
      const end = element(document, 'span', 'ps-row-end');
      if (summary) end.append(summary);
      if (chevron) end.insertAdjacentHTML('beforeend', icon('right', 18));
      button.append(end);
    }
    return button;
  };

  const designSummary = () => {
    const conversation = ctx.getActiveConversation?.();
    const auto = normalizeDeckDesign(conversation?.deckDesign) === DECK_DESIGN_AUTO && normalizeDocumentChoice(conversation?.documentDesign) === DECK_DESIGN_AUTO;
    return auto ? getFileText(language, 'deckDesignAuto') : text('designTemplate');
  };

  const buildHome = () => {
    const fragment = document.createDocumentFragment();
    const tiles = element(document, 'div', 'ps-tiles');
    tiles.append(tile('camera-btn', 'camera', text('camera')), tile('upload-image-btn', 'media', text('photos')), tile('upload-file-btn', 'file', text('files')));
    const list = element(document, 'div', 'ps-list');
    const drive = document.getElementById('upload-drive-btn');
    list.append(row(renderComposerToolIcon('drive', 'ps-icon'), labelOf(drive) || 'Google Drive', { disabled: !shown(drive), onClick: () => press(drive) }));

    const ratio = document.getElementById('image-aspect-ratio-control');
    const resolution = document.getElementById('image-resolution-control');
    const advanced = document.getElementById('image-advanced-control');
    const imageMode = advanced?.style.display === 'block';
    if (imageMode) {
      const value = (id) => document.getElementById(id)?.value || '';
      if (shown(ratio)) {
        const v = value('image-aspect-ratio-select');
        list.append(row(icon('ratio'), labelOfControl(ratio) || 'Aspect ratio', { onClick: () => go('ratio'), chevron: true, summary: v === 'auto' ? text('auto') : v }));
      }
      if (shown(resolution)) list.append(row(icon('resolution'), labelOfControl(resolution) || 'Resolution', { onClick: () => go('resolution'), chevron: true, summary: value('image-resolution-select') }));
      list.append(row(icon('sliders'), labelOfControl(advanced) || 'Advanced', { onClick: () => go('advanced'), chevron: true }));
    } else {
      for (const [id, iconName] of TOOLS) {
        const button = document.getElementById(id);
        if (!shown(button)) continue;
        const on = button.classList.contains('is-active');
        // (The council opens the list of models, where its members are chosen: the keyboard comes after that, council-controls-phone.js.)
        list.append(row(renderComposerToolIcon(iconName, 'ps-icon'), labelOf(button), { on, onClick: () => press(button, { keepFocus: true, writes: on || iconName === 'modelCouncil' ? '' : 'now' }) }));
      }
      const design = document.getElementById('deck-design-control');
      if (design && design.style.display !== 'none') {
        const designButton = document.getElementById('deck-design-btn');
        list.append(row(icon('design'), getFileText(language, 'design'), { disabled: Boolean(designButton?.disabled), onClick: () => go('design'), chevron: true, summary: designSummary() }));
      }
    }
    fragment.append(tiles, list);
    return fragment;
  };

  const TITLES = {
    home: () => text('title'),
    design: () => getFileText(language, 'design'),
    ratio: () => labelOfControl(document.getElementById('image-aspect-ratio-control')) || 'Aspect ratio',
    resolution: () => labelOfControl(document.getElementById('image-resolution-control')) || 'Resolution',
    advanced: () => labelOfControl(document.getElementById('image-advanced-control')) || 'Advanced'
  };

  const buildPage = (name, pageElement) => {
    const run = ++building;
    const pageContext = { ...ctx, document, window, language, text, rebuild: () => { if (page === name && run === building) paint(name, null); } };
    if (name === 'home') pageElement.append(buildHome());
    else if (name === 'design') void buildDesignPage(pageContext, pageElement);
    else if (name === 'ratio') buildRatioPage(pageContext, pageElement);
    else if (name === 'resolution') buildResolutionPage(pageContext, pageElement);
    else if (name === 'advanced') buildAdvancedPage(pageContext, pageElement);
  };

  // Shows a page: the title and the button on the left change at once, the new page slides in from the side it belongs to, and the
  // card goes to the height that page has (the first pages are as tall as they are, the design page and the advanced one open large).
  function paint(name, direction) {
    const pageElement = element(document, 'div', `ps-page${direction ? ` is-in-${direction}` : ''}`);
    pageElement.dataset.page = name;
    if (name === 'design') pageElement.classList.add('ps-design');
    const top = body.scrollTop;
    const previous = page;
    page = name;
    sheet.card.dataset.page = name;
    title.textContent = TITLES[name]();
    lead.innerHTML = icon(name === 'home' ? 'close' : 'back', 20);
    lead.setAttribute('aria-label', text(name === 'home' ? 'close' : 'back'));
    sheet.card.setAttribute('aria-label', title.textContent);
    buildPage(name, pageElement);
    body.replaceChildren(pageElement);
    body.scrollTop = direction ? 0 : top;
    // The height a page has by itself is where it starts; what the person has pulled up stays up: pulled up on a page that is medium by
    // itself, it stays large on the pages after it (back to the first page too), until it is pulled down again.
    pulled = sheet.state() === 'large' && (PAGE_SIZES[previous] === 'medium' || pulled);
    sheet.refit(PAGE_SIZES[name] === 'large' || pulled ? 'large' : 'medium');
  }

  function go(name) {
    if (name === page) return;
    paint(name, name === 'home' ? 'l' : 'r');
  }

  lead.addEventListener('click', () => (page === 'home' ? sheet.close() : go('home')));
  paint('home', null);
  return { close: sheet.close, element: sheet.element, go };
}
