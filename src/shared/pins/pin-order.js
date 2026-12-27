// The order of the pinned things of the left menu (pins.js), as it is kept in the settings (`sidebarPins`). Pure.

export const PIN_KINDS = Object.freeze(['noura', 'project', 'chat', 'space']);

const isList = (value) => Array.isArray(value);
/** The order as it is kept: { kinds: [...], order: { chat: [ids], … } }; what is not one of these is dropped. */
export function normalizePins(value) {
  const given = value && typeof value === 'object' ? value : {};
  const first = (isList(given.kinds) ? given.kinds : []).filter((kind, index, all) => PIN_KINDS.includes(kind) && all.indexOf(kind) === index);
  const order = Object.fromEntries(PIN_KINDS.map((kind) => [kind, (isList(given.order?.[kind]) ? given.order[kind] : []).map(String).filter((id) => id.length <= 80).slice(0, 200)]).filter(([, ids]) => ids.length));
  return { kinds: [...first, ...PIN_KINDS.filter((kind) => !first.includes(kind))], order };
}
/** `items` ([{ id }], in the order of their own list) as the person put them; one that was pinned since comes first. */
export function orderPins(items, ids = []) {
  const place = new Map(ids.map((id, index) => [id, index]));
  return items.map((item, index) => ({ item, index, at: place.has(item.id) ? place.get(item.id) : -1 })).sort((left, right) => left.at - right.at || left.index - right.index).map(({ item }) => item);
}
