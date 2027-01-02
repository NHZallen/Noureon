// How much the model may do in a browser before it asks (docs/superpowers/specs/2027-01-02-browser-extension-design.md §7): 'ask' before every click and entry, 'auto' by the rules, 'all' never. Payments and
// deletions are asked about in each of them. And the two lists of sites of the settings: not asked about, and not worked on. Shared by the page and the server (server/browser-modes.js).

export const BROWSER_MODES = Object.freeze(['ask', 'auto', 'all']);
export const MAX_SITES = 200;
export const modeOf = (value) => (BROWSER_MODES.includes(value) ? value : 'auto');

/** The site of an address or of what a person typed: 'example.com', or ''. */
export function siteOf(value) {
  const typed = typeof value === 'string' ? value.trim() : '';
  if (!typed || /\s/.test(typed)) return '';
  try {
    const { protocol, hostname } = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
    const site = hostname.replace(/^www\./, '').toLowerCase();
    return /^https?:$/.test(protocol) && site.length <= 120 && /^[^.]+(\.[^.]+)+$/.test(site) ? site : '';
  } catch { return ''; }
}
/** A list of sites as the settings keep it, each once. */
export const sitesOf = (list) => [...new Set((Array.isArray(list) ? list : []).map(siteOf).filter(Boolean))].slice(0, MAX_SITES);

/** The settings with `site` in one of the two lists, and only in that one: what to change. */
export function withSite(config, key, site) {
  const other = key === 'browserAllow' ? 'browserBlock' : 'browserAllow';
  return { [key]: sitesOf([site, ...(config?.[key] || [])]), [other]: sitesOf(config?.[other]).filter((one) => one !== site) };
}
