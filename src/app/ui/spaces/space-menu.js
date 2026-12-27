// What can be done with a space (docs/superpowers/specs/2026-12-27-spaces-design.md, §6), and the small questions that go with it. The same things from three places, with what Allen wanted at each: the card in the
// chat (pin, share), the side bar (pin, rename, icon, delete), the open space (share, rename, icon, delete, with its icon and name on top on a phone).

import { buildSpaceMobileContextMenuMarkup } from '../../runtime/features/mobile-context-menu-markup.js';
import { ICONS, isWide, make, openMenu, openSheet } from '../projects/project-parts.js';
import { openContextSheet } from '../sheet/context-sheet.js';
import { openEmojiPicker } from '../schedule/schedule-emoji.js';
import { askQuestion } from '../schedule/schedule-parts.js';
import { createBottomSheet } from '../sheet/bottom-sheet.js';
import { repeatLabel } from '../../../shared/schedule/schedule-words.js';
import { SPACE_MARKS, spaceIcon } from './space-parts.js';
import { spaceText } from './space-texts.js';

/** How a space keeps itself up to date, in a few words; '' when it only does what its page does. */
export function updateLine(space, language) {
  const t = (key, values) => spaceText(language, key, values);
  if (!space.job) return '';
  if (space.job.stopped) return t('stopped');
  if (space.needs?.length) return t('needs');
  const { minutes, schedule } = space.job.times || {};
  if (!minutes) return schedule ? t('at', { when: `${repeatLabel(schedule, language)}${schedule.time ? ` ${schedule.time}` : ''} ` }).trim() : '';
  return minutes % 60 ? t('every', { n: minutes }) : minutes === 60 ? t('everyHour') : t('everyHours', { n: minutes / 60 });
}

const LISTS = { card: ['pin', 'share'], side: ['pin', 'rename', 'icon', 'remove'], open: ['share', 'rename', 'icon', 'remove'] };

/** The things of one place as [{ name, label, mark, danger, action }]. `act(name, space)` does one. */
export function spaceItems(space, place, language, act) {
  const t = (key) => spaceText(language, key);
  const marks = { pin: space.pinned ? ICONS.unpin(18) : ICONS.pin(18), share: SPACE_MARKS.share, rename: ICONS.rename(18), icon: SPACE_MARKS.icon, remove: ICONS.trash(18) };
  return LISTS[place].map((name) => ({ name, label: t(name === 'pin' && space.pinned ? 'unpin' : name), mark: marks[name], danger: name === 'remove', action: () => act(name, space) }));
}

/**
 * Shows them: at the button on a computer and for the card; from below on a phone for the open space (with its icon and name on top) and for one held in the menu (the sheet a chat has). `anchor`: the button, `point`: where it was pressed long or with the right button.
 */
export function openSpaceMenu({ document, language, space, place, anchor = null, point = null, act, onClose = () => {} }) {
  const items = spaceItems(space, place, language, act);
  if (!isWide(document) && place === 'side') {
    // (In the order of a chat's sheet, with the signs the spaces have everywhere.)
    const rows = ['rename', 'pin', 'icon', 'remove'].map((name) => items.find((item) => item.name === name)).filter(Boolean);
    return openContextSheet({ document, markup: buildSpaceMobileContextMenuMarkup({ name: space.name, rows }), run: (name) => rows.find((item) => item.name === name)?.action(), onClose });
  }
  if (isWide(document) || place !== 'open') {
    const menu = openMenu({ document, root: document.body, anchor, point, align: place === 'side' ? 'start' : 'end', items, onClose });
    // (On a computer only what the person has to do something about is said: it stopped, or a key is missing.)
    if (place === 'open' && (space.job?.stopped || space.needs?.length)) menu.element.prepend(make(document, 'div', 'sp-menu-line', updateLine(space, language)));
    return menu;
  }
  const grip = make(document, 'div', 'pj-action-grip');
  const head = make(document, 'div', 'sp-sheet-head');
  head.append(spaceIcon(document, space.icon), make(document, 'div', 'sp-sheet-name', space.name), make(document, 'div', 'sp-sheet-line', updateLine(space, language)));
  const list = make(document, 'div', 'pj-action-list');
  const sheet = createBottomSheet({ document, parts: [grip, head, list], handles: [grip, head], body: list, label: space.name, zIndex: 1300, onClose });
  sheet.card.classList.add('pj-action-sheet', 'sp-sheet');
  for (const item of items) {
    const row = make(document, 'button', `pj-action-item${item.danger ? ' is-danger' : ''}`);
    row.type = 'button';
    const icon = make(document, 'span', 'pj-menu-icon');
    icon.innerHTML = item.mark;
    row.append(icon, make(document, 'span', 'pj-menu-label', item.label));
    row.addEventListener('click', () => { sheet.close(); item.action(); });
    list.append(row);
  }
  sheet.refit();
  return sheet;
}

/** Asks for another name; resolves it, or '' when it stays. */
export function askSpaceName({ document, language, space }) {
  const t = (key) => spaceText(language, key);
  return new Promise((resolve) => {
    let given = '';
    const field = make(document, 'input', 'sp-field');
    Object.assign(field, { type: 'text', value: space.name, maxLength: 60, autocomplete: 'off', enterKeyHint: 'done' });
    field.setAttribute('aria-label', t('name'));
    const save = make(document, 'button', 'pj-button pj-primary', t('save'));
    save.type = 'button';
    let sheet = null;
    const done = () => { given = field.value.replace(/\s+/g, ' ').trim(); if (given) sheet.close(); };
    save.addEventListener('click', done);
    field.addEventListener('input', () => { save.disabled = !field.value.trim(); });
    field.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) { event.preventDefault(); done(); } });
    sheet = openSheet({ document, root: document.body, title: t('rename'), close: t('close'), dialog: true, body: (body) => { const box = make(document, 'div', 'sp-dialog'); box.append(field, save); body.append(box); }, onClose: () => resolve(given === space.name ? '' : given) });
    field.select();
  });
}

/** Asks for another icon; resolves it, or '' when it stays. `anchor`: where the box of a computer stands. */
export function askSpaceIcon({ document, language, space, anchor }) {
  return new Promise((resolve) => {
    let given = '';
    openEmojiPicker({ document, anchor: anchor?.isConnected ? anchor : document.body, current: space.icon || '', label: spaceText(language, 'icon'), onPick: (emoji) => { given = emoji; }, onClose: () => win(document).setTimeout(() => resolve(given === space.icon ? '' : given), 0) });
  });
}
const win = (document) => document.defaultView;

/** Any other question, with the two answers of the spaces. */
export const askSpaceQuestion = ({ document, language, title, body }) => askQuestion({ document, root: document.body, danger: false, title, body, yes: spaceText(language, 'allow'), no: spaceText(language, 'notNow') });
export const askSpaceRemoval = ({ document, language, space }) => askQuestion({ document, root: document.body, title: spaceText(language, 'removeTitle', { name: space.name }), body: spaceText(language, 'removeBody'), yes: spaceText(language, 'remove'), no: spaceText(language, 'cancel') });

/** A space that came from somebody else asks once before it uses what is the person's: what it uses, and where it could send it. */
export function askSpaceAllowance({ document, language, space, personal }) {
  const t = (key, values) => spaceText(language, key, values);
  const list = (names) => new Intl.ListFormat(language, { style: 'long', type: 'conjunction' }).format(names);
  const sites = space.sites.includes('*') ? t('anySite') : space.sites.length ? list(space.sites.slice(0, 12)) : '';
  return askQuestion({
    document, root: document.body, danger: false, title: t('allowTitle', { name: space.name }),
    body: `${t('allowBody', { uses: list(personal.map((name) => t(`uses_${name}`))) })}${sites ? `\n${t('allowSites', { sites })}` : ''}`,
    yes: t('allow'), no: t('notNow')
  });
}
