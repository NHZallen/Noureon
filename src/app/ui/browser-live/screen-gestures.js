// What fingers do on the picture of the big screen of a phone (Linear NOU-245), the way a photo is looked at: a pull down puts it back (it follows the finger, and returns when let go too early), two quick taps or
// two fingers zoom, and while it is zoomed one finger moves about. The picture is zoomed in the page only: the browser of the model does not change, and what lies in the picture (the circle) goes with it.

const SLOP = 7; // px before a touch is a move
const DOUBLE_TAP_MS = 320;
const TAP_ZOOM = 2.4;
const MAX_ZOOM = 4;
const PULL_FAR = 110; // px
const PULL_FAST = 0.55; // px a ms
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/**
 * `surface`: the picture (it is moved inside `frame`, which cuts it). options: canPull() (false while the person holds the browser: there is a button to leave), onPull(dx, dy), onPullEnd(closes), onZoom(zoom).
 * Returns { zoom, reset(), follow(x, y) (a point of the picture, 0 to 1, is brought into view), detach() }.
 */
export function attachScreenGestures({ surface, frame, canPull = () => true, onPull = () => {}, onPullEnd = () => {}, onZoom = () => {} }) {
  const points = new Map();
  let zoom = 1;
  let x = 0;
  let y = 0;
  let move = null;
  let lastTap = 0;

  const size = () => ({ width: frame.clientWidth || 1, height: frame.clientHeight || 1 });
  const draw = ({ soft = false } = {}) => {
    const { width, height } = size();
    x = clamp(x, 0, width * (zoom - 1));
    y = clamp(y, 0, height * (zoom - 1));
    surface.style.transition = soft ? 'transform 0.3s var(--ease-drawer)' : 'none';
    surface.style.transform = zoom === 1 ? '' : `translate(${-x}px, ${-y}px) scale(${zoom})`;
    onZoom(zoom);
  };
  const local = (point) => { const box = frame.getBoundingClientRect(); return { x: point.x - box.left, y: point.y - box.top }; };
  const pair = () => { const [a, b] = [...points.values()]; return { far: Math.hypot(a.x - b.x, a.y - b.y) || 1, middle: local({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) }; };
  // The same point of the picture stays under the fingers.
  const zoomAt = (next, from, at) => {
    x = ((from.x + from.at.x) * next) / from.zoom - at.x;
    y = ((from.y + from.at.y) * next) / from.zoom - at.y;
    zoom = next;
  };
  const reset = ({ soft = true } = {}) => { if (zoom === 1 && !x && !y) return; zoom = 1; x = 0; y = 0; draw({ soft }); };

  const down = (event) => {
    surface.setPointerCapture?.(event.pointerId);
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (points.size === 1) move = { kind: '', startX: event.clientX, startY: event.clientY, x, y, lastY: event.clientY, lastTime: event.timeStamp, speed: 0 };
    else if (points.size === 2) {
      if (move?.kind === 'pull') onPullEnd(false);
      const { far, middle } = pair();
      move = { kind: 'pinch', far, from: { zoom, x, y, at: middle } };
    }
  };
  const drag = (event) => {
    if (!points.has(event.pointerId) || !move) return;
    points.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (move.kind === 'pinch') {
      if (points.size !== 2) return;
      const { far, middle } = pair();
      zoomAt(clamp((move.from.zoom * far) / move.far, 1, MAX_ZOOM), move.from, middle);
      draw();
      return;
    }
    const dx = event.clientX - move.startX;
    const dy = event.clientY - move.startY;
    if (!move.kind) {
      if (Math.hypot(dx, dy) < SLOP) return;
      move.kind = zoom > 1.02 ? 'pan' : canPull() ? 'pull' : 'none';
    }
    if (move.kind === 'pan') { x = move.x - dx; y = move.y - dy; draw(); }
    if (move.kind === 'pull') {
      const passed = event.timeStamp - move.lastTime;
      if (passed > 0) move.speed = (event.clientY - move.lastY) / passed;
      move.lastY = event.clientY;
      move.lastTime = event.timeStamp;
      onPull(dx, dy > 0 ? dy : dy * 0.18);
    }
  };
  const up = (event) => {
    if (!points.delete(event.pointerId) || !move || points.size) return;
    const was = move;
    move = null;
    if (was.kind === 'pull') { onPullEnd(event.type === 'pointerup' && (event.clientY - was.startY > PULL_FAR || was.speed > PULL_FAST)); return; }
    if (was.kind === 'pinch') { if (zoom < 1.05) reset(); return; }
    if (was.kind || event.type !== 'pointerup') return;
    if (event.timeStamp - lastTap >= DOUBLE_TAP_MS) { lastTap = event.timeStamp; return; }
    lastTap = 0;
    if (zoom > 1.02) { reset(); return; }
    const at = local({ x: event.clientX, y: event.clientY });
    const { width, height } = size();
    zoomAt(TAP_ZOOM, { zoom, x, y, at }, { x: width / 2, y: height / 2 });
    draw({ soft: true });
  };
  const listeners = { pointerdown: down, pointermove: drag, pointerup: up, pointercancel: up };
  for (const [name, listener] of Object.entries(listeners)) surface.addEventListener(name, listener);

  return {
    get zoom() { return zoom; },
    reset,
    follow(pointX, pointY) {
      if (zoom <= 1.02) return;
      const { width, height } = size();
      const margin = 0.18;
      const px = pointX * width * zoom;
      const py = pointY * height * zoom;
      const next = { x: clamp(x, px - width * (1 - margin), px - width * margin), y: clamp(y, py - height * (1 - margin), py - height * margin) };
      if (next.x === x && next.y === y) return;
      x = next.x;
      y = next.y;
      draw();
    },
    detach() { for (const [name, listener] of Object.entries(listeners)) surface.removeEventListener(name, listener); }
  };
}
