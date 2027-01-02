// The person cuts a part out of the page beside the panel: they drag over it (the box is drawn in the page, for that moment only), and the part is cut out of the picture of the tab.

import { pictureOfFront } from './pictures.js';

/** Runs in the page. Resolves { x, y, width, height, wide } in the pixels of the page, or null when it was given up. */
function choose(hint) {
  return new Promise((resolve) => {
    document.querySelector('noureon-capture')?.remove();
    const host = document.createElement('noureon-capture');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;cursor:crosshair';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = '<style>:host{display:block}.b{position:absolute;outline:200vmax solid rgba(0,0,0,.35);border:1.5px solid #fff;border-radius:2px;box-sizing:border-box}.v{position:absolute;inset:0;background:rgba(0,0,0,.35)}.h{position:absolute;left:50%;top:20px;transform:translateX(-50%);background:#171717;color:#fff;font:14px/20px system-ui,sans-serif;padding:8px 16px;border-radius:999px;white-space:nowrap;pointer-events:none}</style><div class="v"></div><div class="b" hidden></div><div class="h"></div>';
    const [veil, box, note] = ['.v', '.b', '.h'].map((name) => root.querySelector(name));
    note.textContent = hint;
    let from = null;
    const end = (value) => { host.remove(); removeEventListener('keydown', key, true); requestAnimationFrame(() => requestAnimationFrame(() => resolve(value))); };
    const at = (event) => ({ x: Math.min(from.x, event.clientX), y: Math.min(from.y, event.clientY), width: Math.abs(event.clientX - from.x), height: Math.abs(event.clientY - from.y) });
    const key = (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); end(null); } };
    host.addEventListener('pointerdown', (event) => { event.preventDefault(); host.setPointerCapture(event.pointerId); from = { x: event.clientX, y: event.clientY }; note.hidden = true; });
    host.addEventListener('pointermove', (event) => {
      if (!from) return;
      const { x, y, width, height } = at(event);
      veil.hidden = true; box.hidden = false;
      box.style.cssText = `left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
    });
    host.addEventListener('pointerup', (event) => { if (from) { const part = at(event); end(part.width < 6 || part.height < 6 ? null : { ...part, wide: innerWidth }); } });
    addEventListener('keydown', key, true);
    (document.body || document.documentElement).append(host);
    window.focus();
  });
}

const addressOf = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return `data:${blob.type};base64,${btoa(text)}`;
};

/** { picture } (a PNG), { cancelled } or null (a page that gives none). */
export async function captureOf(chrome, tab, hint) {
  try {
    const [{ result: part } = {}] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: choose, args: [String(hint || '').slice(0, 120)] });
    if (!part) return { cancelled: true };
    const image = await createImageBitmap(await (await fetch(await pictureOfFront(chrome, tab.windowId, { format: 'png' }))).blob());
    const scale = image.width / part.wide;
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(part.width * scale)), Math.max(1, Math.round(part.height * scale)));
    canvas.getContext('2d').drawImage(image, -Math.round(part.x * scale), -Math.round(part.y * scale));
    image.close();
    return { picture: await addressOf(await canvas.convertToBlob({ type: 'image/png' })) };
  } catch { return null; }
}
