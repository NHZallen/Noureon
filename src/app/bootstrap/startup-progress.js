// The bar under the words of the cover (index.html): how far the start of the app is. It only goes forward. The first part, the files, is counted by public/startup-language.js as they arrive; the rest are
// the steps of main.js. The value is a variable of the cover (`--startup-progress`, 0 to 1).

export const STARTUP_STEPS = Object.freeze({ script: 0.3, identity: 0.45, data: 0.55, app: 0.75, workspace: 0.95 });

export function setStartupProgress(value, documentTarget = globalThis.document) {
  const cover = documentTarget?.querySelector?.('[data-startup-skeleton]');
  if (!cover?.style?.setProperty) return false;
  const now = Number.parseFloat(cover.style.getPropertyValue('--startup-progress')) || 0;
  const next = Math.min(1, Number(value) || 0);
  if (!(next > now)) return false;
  cover.style.setProperty('--startup-progress', String(next));
  return true;
}
