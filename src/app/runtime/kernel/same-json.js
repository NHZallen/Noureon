// What JSON does not write: such a field is as good as not there, and in a list it stands as null.
const isLeftOut = value => value === undefined || typeof value === 'function' || typeof value === 'symbol';
const inList = value => (isLeftOut(value) ? null : value);
const plain = value => (typeof value === 'number' && !Number.isFinite(value) ? null : value);

function sameData(left, right) {
  if (left === right) return true;
  const isObject = left !== null && typeof left === 'object';
  if (isObject !== (right !== null && typeof right === 'object')) return false;
  if (!isObject) return plain(left) === plain(right);
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left)) {
    if (left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) if (!sameData(inList(left[index]), inList(right[index]))) return false;
    return true;
  }
  let fields = 0;
  for (const key of Object.keys(left)) {
    if (isLeftOut(left[key])) continue;
    if (!Object.hasOwn(right, key) || isLeftOut(right[key]) || !sameData(left[key], right[key])) return false;
    fields += 1;
  }
  for (const key of Object.keys(right)) if (!isLeftOut(right[key])) fields -= 1;
  return fields === 0;
}

/** Whether both would be stored as the same JSON, whatever the order of their fields. (Walked together and left at the first difference: the whole workspace is compared at every start and every sync, and writing
 * both of them out as text first took longer than all the rest of it, NOU-283.) */
export function sameJson(left, right) {
  return isLeftOut(left) || isLeftOut(right) ? isLeftOut(left) && isLeftOut(right) : sameData(left, right);
}
