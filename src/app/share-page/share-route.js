// The address of a shared conversation: noureon.com/s/<code> (docs/superpowers/specs/2026-10-31-conversation-share-design.md). The same page of the site serves it (vercel.json), and the
// start of the page (src/main.js) shows the viewer instead of the app, as it does for the password recovery.

const ROUTE = /^\/s\/([^/]+)\/?$/;
const CODE = /^[A-Za-z0-9]{24,64}$/;

/** A shared conversation that is to be read in the app: its code waits here until the app is up with a signed-in cloud account (start-shares.js). */
export const PENDING_SHARE_KEY = 'noureon:pending-share';

export const isShareRoute = (pathname) => ROUTE.test(String(pathname || ''));

/** The code in the address, or '' when it cannot be one (the page then says the share was not found). */
export const shareCodeOf = (pathname) => {
  const code = ROUTE.exec(String(pathname || ''))?.[1] || '';
  return CODE.test(code) ? code : '';
};

/** noureon.com/admin: the one page where the owner of the service looks after the service (the reports of shared conversations, the browser agent). */
export const ADMIN_ROUTE = '/admin';
export const isAdminRoute = (pathname) => String(pathname || '').replace(/\/+$/, '') === ADMIN_ROUTE;

/** `?review=1` on the address of a share: the owner of the service reads it whatever its status. */
export const isReviewRequest = (search) => new URLSearchParams(String(search || '')).get('review') === '1';

/**
 * Someone signed in to a cloud account reads a share in their own app, with their side menu: the code waits for it and the address becomes the app's.
 * False when the page for visitors is the one to show (nobody signed in, an address that is no share, the owner of the service reviewing).
 */
export async function handShareToApp(window, { resolveIdentity, now = Date.now } = {}) {
  const code = shareCodeOf(window.location.pathname);
  if (!code || isReviewRequest(window.location.search)) return false;
  try {
    const { mode } = await resolveIdentity();
    if (mode !== 'cloud' && mode !== 'cloud-pending') return false;
    window.localStorage.setItem(PENDING_SHARE_KEY, JSON.stringify({ code, at: now() }));
    window.history.replaceState(null, '', '/');
    return true;
  } catch {
    return false; // (no storage, or the sign-in cannot be told: the page for visitors reads the share all the same)
  }
}
