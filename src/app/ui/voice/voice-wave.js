// The sound of a recording as it goes (voice input): a bar for each moment comes in from the right and moves left; where nothing was said, and before the start, a dot.
// Drawn on a canvas in the colour of its `color`.

const BAR = 2;
const STEP = 5;
const EVERY_MS = 80;

export function createWave(canvas, window) {
  const levels = [];
  let loudest = 0;
  let since = 0;
  let frame = 0;
  const still = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

  const draw = (now) => {
    since ||= now;
    // (A page that was out of sight comes back long after: the time it missed is not drawn bar by bar.)
    if (now - since > EVERY_MS * 20) since = now - EVERY_MS;
    while (now - since >= EVERY_MS) {
      levels.push(loudest);
      loudest = 0;
      since += EVERY_MS;
    }
    if (levels.length > 600) levels.splice(0, levels.length - 600);
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const context = canvas.getContext?.('2d');
    if (!context || !width || !height) return;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = window.getComputedStyle(canvas).color;
    const moved = still ? 0 : ((now - since) / EVERY_MS) * STEP;
    for (let index = 0; index * STEP < width; index += 1) {
      const level = levels[levels.length - 1 - index] || 0;
      const quiet = level < 0.12;
      const size = quiet ? BAR : Math.max(BAR * 2, level * height);
      context.globalAlpha = quiet ? 0.35 : 1;
      context.fillRect(width - BAR - index * STEP - moved, (height - size) / 2, BAR, size);
    }
    context.globalAlpha = 1;
  };

  const run = (now) => {
    draw(now);
    frame = window.requestAnimationFrame(run);
  };

  return {
    /** A loudness from 0 to 1, as the sound comes. */
    push(level) { loudest = Math.max(loudest, level); },
    start() { if (!frame) frame = window.requestAnimationFrame(run); },
    /** The picture stays as it is. */
    stop() {
      window.cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}
