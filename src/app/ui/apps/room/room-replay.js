// When a room is lost and opened again (a phone stopped the worker), what the person pressed meanwhile is pressed once more in the new one. Only when the new picture is the one that
// was pressed: the callbacks of a picture are numbered in the order they are drawn, so the same number is then the same button.

const isCallback = (value) => Boolean(value) && typeof value === 'object' && 'call' in value && 'turn' in value;
const plain = (tree) => JSON.stringify(tree ?? null, (_name, value) => (isCallback(value) ? { call: value.call } : value));

/** The callback of the first picture of a new room (`after`) that stands where `to` stood in the picture that was pressed (`before`); null when the two are not the same picture. */
export function sameCallback(to, before, after) {
  if (!isCallback(to) || plain(before) !== plain(after)) return null;
  let turn = null;
  JSON.stringify(after, (_name, value) => { if (isCallback(value)) turn ??= value.turn; return value; });
  return turn === null ? null : { call: to.call, turn };
}
