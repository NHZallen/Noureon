// HTML that is safe because of how it is made, not because every author remembered to escape: a template written with `html` escapes every value put into it, unless the value was itself made by `html`
// (or marked `raw` on purpose). `<p>${title}</p>` is safe whatever `title` holds; the only way to put markup in is to say so.
//
//   container.innerHTML = String(html`<button title="${label}">${name}</button>`);
//
// The values are escaped for the text between tags and for an attribute written IN QUOTES (`title="${x}"`). An attribute with no quotes, a value placed in a URL (`href="${x}"` takes
// `javascript:`), in a style or in a script is not made safe by escaping: use a fixed value there or check it first. No browser globals.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

export class SafeHtml {
  /** @param {string} text */
  constructor(text) {
    this.text = text;
  }

  toString() {
    return this.text;
  }
}

/** Text as it is put between tags or in a quoted attribute. @param {unknown} value @returns {string} */
export const escapeText = (value) => String(value ?? '').replace(/[&<>"'`]/g, (char) => ESCAPES[char]);

/** Markup that is trusted as it is: what `html` made, or text the caller has already made safe (the result of an escaping function). @param {unknown} text @returns {SafeHtml} */
export const raw = (text) => new SafeHtml(String(text ?? ''));

/** One value of a template: markup stays, a list is each of its items one after the other, nothing (`null`, `undefined`, `false`) is nothing, anything else is text. @param {unknown} value @returns {string} */
const render = (value) => {
  if (value instanceof SafeHtml) return value.text;
  if (Array.isArray(value)) return value.map(render).join('');
  if (value === null || value === undefined || value === false) return '';
  return escapeText(value);
};

/** @param {TemplateStringsArray} strings @param {...unknown} values @returns {SafeHtml} */
export function html(strings, ...values) {
  let out = strings[0];
  for (let index = 0; index < values.length; index += 1) out += render(values[index]) + strings[index + 1];
  return new SafeHtml(out);
}
