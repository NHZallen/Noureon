// How a picture leaves its place in the page and goes back into it. It is one and the same picture all the way: at the start the large one lies exactly over the small one (its size, its
// crop, its round corners, and only the part of it that can be seen in a box that scrolls), and from there it moves and opens. Nothing is swapped on the way, so nothing jumps.

export const GROW = Object.freeze({ duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
export const SHRINK = Object.freeze({ duration: 320, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
/** Large, where it stands by itself. (`clip-path: none` cannot be moved from or to.) */
export const LARGE = Object.freeze({ transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px 0px 0px round 0px)' });

const box = ({ left, top, right, bottom }) => ({ left, top, right, bottom });
const within = (one, other) => ({ left: Math.max(one.left, other.left), top: Math.max(one.top, other.top), right: Math.min(one.right, other.right), bottom: Math.min(one.bottom, other.bottom) });

/** The part of `place` that is on the screen, or null when there is (nearly) none: it is scrolled away, folded in, or not in the page any more. */
export function seenPart(place, view = globalThis) {
  if (!place?.isConnected) return null;
  let seen = within(box(place.getBoundingClientRect()), { left: 0, top: 0, right: view.innerWidth, bottom: view.innerHeight });
  for (let node = place.parentElement; node && node !== document.body; node = node.parentElement) {
    const { overflowX, overflowY, display } = view.getComputedStyle(node);
    if (display === 'contents' || (overflowX === 'visible' && overflowY === 'visible')) continue;
    seen = within(seen, box(node.getBoundingClientRect()));
  }
  return seen.right - seen.left > 12 && seen.bottom - seen.top > 12 ? seen : null;
}

/** The round corners of a place: its own, or those of a box that it fills. */
const cornersOf = (place, seat, view) => {
  for (let node = place, up = 0; node && up < 4; node = node.parentElement, up += 1) {
    const own = node.getBoundingClientRect();
    if (Math.abs(own.width - seat.width) > 3 || Math.abs(own.height - seat.height) > 3) break;
    const round = parseFloat(view.getComputedStyle(node).borderTopLeftRadius) || 0;
    if (round) return round;
  }
  return 0;
};
const share = (value) => (/%$/.test(value || '') ? parseFloat(value) / 100 : 0.5);

/** The large picture (`large`: where it stands by itself) laid over its `place`, as the styles of a moment. Null when the place is not to be seen. */
export function overPlace(large, place, view = globalThis) {
  const seen = seenPart(place, view);
  if (!seen || !large.width || !large.height) return null;
  const seat = place.getBoundingClientRect();
  const small = view.getComputedStyle(place.querySelector('img, video') || place);
  const [across, down] = String(small.objectPosition || '').split(' ').map(share);
  const scale = Math.max(seat.width / large.width, seat.height / large.height);
  const left = seat.left + (seat.width - large.width * scale) * (across ?? 0.5);
  const top = seat.top + (seat.height - large.height * scale) * (down ?? 0.5);
  const px = (value) => `${(value / scale).toFixed(2)}px`;
  const cut = [seen.top - top, left + large.width * scale - seen.right, top + large.height * scale - seen.bottom, seen.left - left].map((side) => px(Math.max(0, side)));
  const move = [left + (large.width * scale) / 2 - (large.left + large.width / 2), top + (large.height * scale) / 2 - (large.top + large.height / 2)].map((way) => `${way.toFixed(2)}px`);
  return { transform: `translate(${move.join(', ')}) scale(${scale.toFixed(5)})`, clipPath: `inset(${cut.join(' ')} round ${px(cornersOf(place, seat, view))})` };
}

/** How something looks at this very moment, to go on from there: a hand may have pulled it, or it is still on its way. */
export function asItStands(node, view = globalThis) {
  const { transform, clipPath } = view.getComputedStyle(node);
  return { transform: transform === 'none' ? LARGE.transform : transform, clipPath: clipPath === 'none' ? LARGE.clipPath : clipPath };
}
