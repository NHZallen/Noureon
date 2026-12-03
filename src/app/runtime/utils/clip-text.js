// A cut at a number of characters must not land inside a pair of UTF-16 units that make one character (an emoji, a rare Chinese character): half of a pair is not text. It shows as a broken
// box, and a database or a service that checks its input (a title sent to the cloud) may refuse the whole request because of it.

/** The first `max` units of `value`, one fewer when the cut would split a pair. Not a string: ''. */
export function clipText(value, max) {
  if (typeof value !== 'string') return '';
  if (!(max > 0)) return '';
  if (value.length <= max) return value;
  const last = value.charCodeAt(max - 1);
  const next = value.charCodeAt(max);
  const splitsPair = last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff;
  return value.slice(0, splitsPair ? max - 1 : max);
}
