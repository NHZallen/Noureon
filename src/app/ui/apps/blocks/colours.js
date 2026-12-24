// The colours an app can name. The quiet ones belong to the page and follow its theme; the others are for things that have a colour of their own (water, wood, a red card) and
// are the same in both themes.

const TONES = Object.freeze({ ink: 'var(--aa-ink)', muted: 'var(--aa-muted)', soft: 'var(--aa-soft)', line: 'var(--aa-off)', shade: 'var(--aa-off)', accent: 'var(--aa-accent)', page: 'var(--aa-card)' });
const HUES = Object.freeze({
  white: '#ffffff', black: '#16181d', gray: '#8b8f98', grey: '#8b8f98', red: '#e5484d', orange: '#f0883e', yellow: '#f2c230', green: '#3fa66b', teal: '#2fa4a0', blue: '#3f7fe0',
  purple: '#8a63d2', pink: '#e0699f', brown: '#8f6247', sky: '#8fc7ef', water: '#4a9fd8', leaf: '#5da652', grass: '#7dbb5c', sand: '#ead9b0', wood: '#a9764a', brick: '#b5553c',
  stone: '#a7a9ad', skin: '#f1c7a3', night: '#1d2440', fire: '#f0672f'
});
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const [DARK_INK, LIGHT_INK] = ['#14171c', '#ffffff'];

/** The colour for a name (or #rrggbb), or `other`. Nothing else a model writes becomes a style. */
export const tone = (name, other = '') => TONES[name] || HUES[name] || (HEX.test(name || '') ? name : other);
/** Whether it is a colour of its own, not one of the page. */
export const isOwnColour = (name) => !TONES[name] && Boolean(tone(name));

const light = (hex) => {
  const full = hex.length === 4 ? [...hex.slice(1)].map((digit) => digit + digit).join('') : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((at) => {
    const value = parseInt(full.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The colour of words that lie on a colour: dark or light, whichever can be read. Empty: the words keep theirs. */
export function inkOn(name) {
  if (name === 'accent') return 'var(--aa-on-accent)';
  if (name === 'ink') return 'var(--aa-card)';
  if (!isOwnColour(name)) return '';
  return light(tone(name)) > 0.36 ? DARK_INK : LIGHT_INK;
}
