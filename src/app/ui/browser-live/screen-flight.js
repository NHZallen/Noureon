// The card in the conversation and the big screen are one picture: it grows from the card to its place and goes back the same way (Linear NOU-245). The big screen is made at once in its final place and only
// the picture is moved there from where the card was (its width, its height and its place are animated, not a scale, so the capsule and the cross on it keep their size); the ground of the panel comes in with
// the chat giving way. The last frame of the picture that was seen lies on the new one until that has drawn a frame of its own: a new <video> is black until then.

export const FLIGHT_MS = 400;
export const FLIGHT_EASE = 'cubic-bezier(0.32, 0.72, 0, 1)'; // --ease-drawer

/** Where an element is on the window, or null when it is not to be seen. */
export function boxOf(element) {
  if (!element?.isConnected || element.hidden) return null;
  const { left, top, width, height } = element.getBoundingClientRect();
  return width > 1 && height > 1 ? { left, top, width, height } : null;
}

export const canMove = (element) => {
  const view = element?.ownerDocument?.defaultView;
  return typeof element?.animate === 'function' && !view?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
};

/** The frame a live view shows now, on a canvas of its own; null when there is none (nothing has come yet, or it cannot be drawn). */
export function grabFrame(element) {
  const kept = element?.querySelector?.('canvas.bl-hold');
  const video = element?.querySelector?.('video');
  const from = video?.videoWidth > 0 ? video : kept;
  const width = from?.videoWidth || from?.width;
  const height = from?.videoHeight || from?.height;
  if (!width || !height) return null;
  try {
    const canvas = element.ownerDocument.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(from, 0, 0, width, height);
    return canvas;
  } catch {
    return null;
  }
}

/** A group of animations that ends as one: `add(element, frames, options)`, `done` (a promise), `stop()` (at once in the final state). */
export function flight() {
  const animations = [];
  return {
    add(element, frames, options = {}) {
      if (typeof element?.animate === 'function') animations.push(element.animate(frames, { duration: FLIGHT_MS, easing: FLIGHT_EASE, fill: 'both', ...options }));
    },
    done: () => Promise.all(animations.map((animation) => animation.finished.catch(() => null))),
    stop() { animations.splice(0).forEach((animation) => { try { animation.cancel(); } catch { /* over already */ } }); }
  };
}

/** The frames that take the picture (which fills `slot`) from one box of the window to another. */
export function pictureFrames({ slot, from, to, radiusFrom = '', radiusTo = '' }) {
  const home = slot.getBoundingClientRect();
  const frame = (box, radius) => ({ transform: `translate(${box.left - home.left}px, ${box.top - home.top}px)`, width: `${box.width}px`, height: `${box.height}px`, ...(radius ? { borderRadius: radius } : {}) });
  return [frame(from, radiusFrom), frame(to, radiusTo)];
}
