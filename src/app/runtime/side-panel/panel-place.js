// The page in the side panel of the extension (docs/superpowers/specs/2027-01-02-browser-extension-design.md §5): noureon.com/panel, framed by the extension and by nothing else (the header of vercel.json
// allows only its address). The extension is the parent window: it says which page is beside the panel, and it is given the ticket with which its background page listens to the server.

// The address of the extension: the one loaded by hand has a fixed key (extension/manifest.json). The one of the Chrome Web Store is added when there is one; vercel.json has the same list.
export const EXTENSION_ORIGINS = Object.freeze(['chrome-extension://nbdmiankplbfhekdedmogfhaljijibme']);

/** The address of the extension this page is framed by, or ''. */
export function panelHost(win = globalThis) {
  if (win.location?.pathname !== '/panel' || win.parent === win) return '';
  const origin = win.location.ancestorOrigins?.[0] || '';
  return EXTENSION_ORIGINS.includes(origin) ? origin : '';
}
export const isSidePanel = (win = globalThis) => Boolean(panelHost(win));
