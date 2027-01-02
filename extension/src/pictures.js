// Small pictures of pages for the panel: the one beside it, the tabs that were in front, and what the page looked like at each step of the work. They stay on this computer, in the storage of the extension:
// the message in the cloud only has their names. The oldest go when there are too many.

// (Large enough to be read when the picture is opened.)
const WIDE = 1280;
const SMALL = 200;
const MOST = 200;
const LIST = 'pictures';

/** The picture of the tab in front of a window. Chrome gives two a second and refuses the next: that one is asked for again a little later. */
export async function pictureOfFront(chrome, windowId, options) {
  for (let tries = 0; ; tries += 1) {
    try { return await chrome.tabs.captureVisibleTab(windowId, options); } catch (error) {
      if (tries >= 3 || !/PER_SECOND/.test(String(error?.message))) throw error;
      await new Promise((resolve) => setTimeout(resolve, 550));
    }
  }
}
const shrink = async (blob, width, quality, type = 'image/jpeg') => addressOf(await drawn(blob, (image) => Math.min(1, width / image.width), { type, quality }));
/** A picture (base64) at another size, as base64. */
export async function resize(base64, { type, scale, quality, covers = [], across = 0 }) {
  // `covers`: places of the page (in its own measure, `across` wide) that are not to be seen in the picture: dots on a plain ground, as a field with a password has.
  const cover = (context, { width }) => {
    const by = across ? width / across : 1;
    for (const [x, y, wide, high] of covers) {
      context.fillStyle = '#e5e5e5';
      context.fillRect(x * by, y * by, wide * by, high * by);
      context.fillStyle = '#444';
      const size = Math.min(high * 0.14, 4) * by;
      for (let at = 0; at < 8 && (at + 1) * size * 4 < wide * by; at += 1) { context.beginPath(); context.arc((x + 6) * by + (at * 4 + 1) * size, (y + high / 2) * by, size, 0, 7); context.fill(); }
    }
  };
  const address = await addressOf(await drawn(await (await fetch(`data:${type};base64,${base64}`)).blob(), () => scale, { type, quality }, cover));
  return address.slice(address.indexOf(',') + 1);
}
async function drawn(blob, scaleOf, options, after = null) {
  const image = await createImageBitmap(blob);
  const scale = scaleOf(image);
  const canvas = new OffscreenCanvas(Math.round(image.width * scale), Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  after?.(context, canvas);
  return canvas.convertToBlob(options);
}
async function addressOf(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return `data:${blob.type};base64,${btoa(text)}`;
}

export function createPictures({ chrome }) {
  const fronts = new Map(); // tab -> { url, data }: what it looked like when it was last in front
  const icons = new Map(); // site -> its icon
  let writing = Promise.resolve();

  return {
    /** What a tab looks like, when it is the one in front of its window; else what it looked like then ('' when it never was). */
    async ofTab(tab) {
      if (!tab) return '';
      if (tab.active && /^https?:/.test(tab.url || '')) {
        try {
          const shot = await pictureOfFront(chrome, tab.windowId, { format: 'jpeg', quality: 70 });
          const data = await shrink(await (await fetch(shot)).blob(), SMALL, 0.7);
          const now = await chrome.tabs.get(tab.id).catch(() => null);
          if (now?.active) fronts.set(tab.id, { url: tab.url, data });
        } catch { /* a page that gives none */ }
      }
      const kept = fronts.get(tab.id);
      return kept?.url === tab.url ? kept.data : '';
    },
    forget: (tabId) => fronts.delete(tabId),
    /** The icon of a page as Chrome has it. */
    async icon(url) {
      let site = '';
      try { site = new URL(url).origin; } catch { return ''; }
      if (!icons.has(site)) {
        if (icons.size > 300) icons.clear();
        icons.set(site, (async () => addressOf(await (await fetch(chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`))).blob()))().catch(() => ''));
      }
      return icons.get(site);
    },
    /** Keeps the picture of a step; its name. */
    keep(mime, base64) {
      const name = crypto.randomUUID();
      writing = writing.then(async () => {
        const data = await shrink(await (await fetch(`data:${mime};base64,${base64}`)).blob(), WIDE, 0.72, 'image/webp');
        const { [LIST]: list = [] } = await chrome.storage.local.get(LIST);
        list.push(name);
        const old = list.splice(0, Math.max(0, list.length - MOST));
        await chrome.storage.local.set({ [LIST]: list, [`picture:${name}`]: data });
        if (old.length) await chrome.storage.local.remove(old.map((one) => `picture:${one}`));
      }).catch(() => {});
      return name;
    },
    async kept(names) {
      await writing;
      const wanted = names.slice(0, 80).filter((name) => /^[0-9a-f-]{36}$/.test(name));
      const found = await chrome.storage.local.get(wanted.map((name) => `picture:${name}`));
      return Object.fromEntries(wanted.map((name) => [name, found[`picture:${name}`] || '']));
    }
  };
}
