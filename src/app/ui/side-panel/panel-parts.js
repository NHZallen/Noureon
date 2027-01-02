// Small makers for the side panel: elements with a class and words, an icon button, a row of a list. Nothing of a page or a chat is ever put in as markup.
import { icon } from './panel-icons.js';

export function make(document, tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
export function glyph(document, name) {
  const holder = make(document, 'span', 'pn-icon');
  holder.innerHTML = icon(name);
  return holder;
}
export function iconButton(document, name, label, onPress) {
  const button = make(document, 'button', 'pn-ib');
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.append(glyph(document, name));
  if (onPress) button.addEventListener('click', onPress);
  return button;
}
export function picture(document, src, className) {
  const image = make(document, 'img', className);
  image.alt = '';
  image.decoding = 'async';
  if (src) image.src = src; else image.hidden = true;
  return image;
}
/** The icon of a page, or a plain globe (also when its icon does not load). */
export function pageIcon(document, page) {
  if (!page?.icon) return glyph(document, 'globe');
  const image = picture(document, page.icon, 'pn-fav');
  image.addEventListener('error', () => image.replaceWith(glyph(document, 'globe')), { once: true });
  return image;
}
export const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
/** The address as a person reads it: without the protocol and what follows the question mark. */
export const shortUrl = (url) => { try { const { hostname, pathname } = new URL(url); return `${hostname.replace(/^www\./, '')}${pathname === '/' ? '' : decodeURI(pathname)}`; } catch { return ''; } };

/** A row: { lead (an icon's name or an element), title, note, end: [elements], on, danger, onPress }. Without `onPress` it is not a button. */
export function row(document, { lead = '', title, note = '', end = [], on, danger = false, onPress = null, className = '' }) {
  const node = make(document, onPress ? 'button' : 'div', `pn-li${danger ? ' is-danger' : ''}${on ? ' is-on' : ''}${className ? ` ${className}` : ''}`);
  if (onPress) { node.type = 'button'; node.addEventListener('click', onPress); }
  if (on !== undefined) node.setAttribute('aria-pressed', String(Boolean(on)));
  if (lead) node.append(typeof lead === 'string' ? glyph(document, lead) : lead);
  const words = make(document, 'span', 'pn-x');
  words.append(make(document, 'span', 'pn-el', title));
  if (note) words.append(make(document, 'small', 'pn-el', note));
  node.append(words, ...end);
  return node;
}
export const tick = (document) => { const mark = glyph(document, 'check'); mark.classList.add('pn-tick'); return mark; };
export const label = (document, text) => make(document, 'div', 'pn-lb', text);
export function card(document, rows) { const node = make(document, 'div', 'pn-card'); node.append(...rows); return node; }
/** A field with an icon before it. `onInput(text)`, `onEnter(text)`. */
export function field(document, { lead = 'search', placeholder, onInput, onEnter }) {
  const box = make(document, 'label', 'pn-search');
  const input = make(document, 'input');
  input.type = 'text';
  input.placeholder = placeholder;
  input.setAttribute('aria-label', placeholder);
  input.autocomplete = 'off';
  input.spellcheck = false;
  if (onInput) input.addEventListener('input', () => onInput(input.value.trim()));
  if (onEnter) input.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); if (onEnter(input.value.trim()) !== false) input.value = ''; } });
  box.append(glyph(document, lead), input);
  return { box, input };
}
/** One of several: { value, title, note }[]. `onPick(value)`. */
export function choices(document, options, current, onPick) {
  const box = make(document, 'div', 'pn-card');
  box.setAttribute('role', 'radiogroup');
  for (const { value, title, note } of options) {
    const button = row(document, { lead: make(document, 'span', 'pn-rd'), title, note, onPress: () => {
      box.querySelectorAll('.pn-li').forEach((other) => { const on = other === button; other.classList.toggle('is-on', on); other.setAttribute('aria-checked', String(on)); });
      onPick(value);
    } });
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(value === current));
    button.classList.toggle('is-on', value === current);
    box.append(button);
  }
  return box;
}
