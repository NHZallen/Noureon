// The sign-in of the browser extension (docs/superpowers/specs/2027-01-02-browser-extension-design.md): a tab of its own, noureon.com/panel-login, that the side panel opens and hears from when it is done.
// A browser that is signed in to the website is not signed in to the extension: that page asks for the password (or the Google account) again.
export const PANEL_LOGIN_ROUTE = '/panel-login';
export const PANEL_LOGIN_CHANNEL = 'noureon-panel-login';
const GOING_KEY = 'noureon_panel_login'; // (session storage of the tab) the computer it is for, while the person is at Google
const GOING_MS = 10 * 60_000;
const DEVICE = /^[0-9a-f-]{36}$/i;

const storeOf = (window) => { try { return window.sessionStorage; } catch { return null; } };

/** Goes to Google and back: the answer comes to the front page of the website, which is where the sign-in service sends everybody. */
export const leaveForGoogle = (window, device, now = Date.now) => storeOf(window)?.setItem(GOING_KEY, JSON.stringify({ device, at: now() }));

/** The computer a sign-in is for when this address is the page of it (or the answer of Google to it), else ''. */
export function panelLoginDevice(window, now = Date.now) {
  const { pathname, search, hash } = window.location;
  if (pathname === PANEL_LOGIN_ROUTE) { const device = new URLSearchParams(search).get('device') || ''; return DEVICE.test(device) ? device : ''; }
  if (pathname !== '/' || !/[#&?](access_token|error)=/.test(search + hash)) return '';
  try {
    const going = JSON.parse(storeOf(window)?.getItem(GOING_KEY) || 'null');
    return DEVICE.test(going?.device) && now() - going.at < GOING_MS ? going.device : '';
  } catch { return ''; }
}
export const arrivedFromGoogle = (window) => storeOf(window)?.removeItem(GOING_KEY);

/** Once the website is signed in to, in a tab, the panel takes that sign-in for its own: only when it was the panel that sent the person there. */
const OWN_KEY = 'noureon_panel_signs_in';
export const waitForOwnSignIn = (window, now = Date.now) => storeOf(window)?.setItem(OWN_KEY, String(now()));
export function takeOwnSignIn(window, now = Date.now) {
  const at = Number(storeOf(window)?.getItem(OWN_KEY)) || 0;
  storeOf(window)?.removeItem(OWN_KEY);
  return at > 0 && now() - at < GOING_MS;
}
