// The browser agent as the settings page and the admin page reach it: through the server's routes (server/browser-account-routes.js, server/browser-login-routes.js). Nothing here ever holds
// a password; the list of logins has names and sites only. Every function resolves { ok, ... } and never throws.

import { serverRequest } from '../cli/cli-server-bridge.js';

const failure = (result) => ({ ok: false, code: result.data?.error?.code || result.code || `http-${result.status}`, message: String(result.data?.error?.message || '').slice(0, 240), reason: String(result.data?.error?.reason || '') });
const json = (body) => ({ body: JSON.stringify(body) });

/** Where this person stands: { ok, allowed, admin, revoked, codes: [{ code, used, usedBy? }] }. */
export async function getAccess() {
  const result = await serverRequest('GET', '/v1/browser/access');
  return result.ok ? { ok: true, allowed: result.data?.allowed === true, admin: result.data?.admin === true, revoked: result.data?.revoked === true, codes: Array.isArray(result.data?.codes) ? result.data.codes : [] } : failure(result);
}

/** Uses an invite code: { ok } or { ok: false, message } (the server says in plain words why the code cannot be used). */
export async function redeemCode(code) {
  const result = await serverRequest('POST', '/v1/browser/redeem', json({ code: String(code || '').trim() }));
  return result.ok ? { ok: true } : failure(result);
}

/** The logins kept in the password vault: { ok, logins: [{ id, name, origins, lastUsedAt }] }. */
export async function listLogins() {
  const result = await serverRequest('GET', '/v1/browser/logins');
  return result.ok ? { ok: true, logins: Array.isArray(result.data?.logins) ? result.data.logins : [] } : failure(result);
}

/** The user name of one login, seen without a new confirmation: { ok, username }. */
export async function getLoginUsername(id) {
  const result = await serverRequest('GET', `/v1/browser/logins/${encodeURIComponent(id)}/username`);
  return result.ok ? { ok: true, username: String(result.data?.username ?? '') } : failure(result);
}

/** The password of one login: the page asks only after the person was confirmed (six digits of the authenticator, or the passkey). { ok, username, password }. */
export async function revealLogin(id) {
  const result = await serverRequest('POST', `/v1/browser/logins/${encodeURIComponent(id)}/reveal`);
  return result.ok ? { ok: true, username: String(result.data?.username ?? ''), password: String(result.data?.password ?? '') } : failure(result);
}

export async function deleteLogin(id) {
  const result = await serverRequest('DELETE', `/v1/browser/logins/${encodeURIComponent(id)}`);
  return result.ok ? { ok: true } : failure(result);
}

/** The facts of the login state kept for the browser: { ok, exists, sizeBytes, lastUsedAt, keepDays (0: kept until the person deletes it) }. */
export async function getProfile() {
  const result = await serverRequest('GET', '/v1/browser/profile');
  return result.ok ? { ok: true, exists: result.data?.exists === true, sizeBytes: Number(result.data?.sizeBytes) || 0, lastUsedAt: result.data?.lastUsedAt || '', keepDays: Number(result.data?.keepDays) || 0 } : failure(result);
}

/** After how many days without use a login goes: 0 (never), 30, 90, 180 or 365. */
export async function setKeepDays(days) {
  const result = await serverRequest('POST', '/v1/browser/profile/keep', json({ days }));
  return result.ok ? { ok: true } : failure(result);
}

/** Logs the browser out of one site (an https address). */
export async function logoutSite(origin) {
  const result = await serverRequest('POST', '/v1/browser/profile/logout', json({ origin }));
  return result.ok ? { ok: true } : failure(result);
}

export async function deleteProfile() {
  const result = await serverRequest('DELETE', '/v1/browser/profile');
  return result.ok ? { ok: true } : failure(result);
}

/** The computers connected with the browser extension: { ok, computers: [{ device, name, lastUsedAt }] }. */
export async function listComputers() {
  const result = await serverRequest('GET', '/v1/computer/list');
  return result.ok ? { ok: true, computers: Array.isArray(result.data?.computers) ? result.data.computers : [] } : failure(result);
}

/** Cuts a computer off: what is done on it ends at once, and it has to be connected again there. */
export async function disconnectComputer(device) {
  const result = await serverRequest('POST', '/v1/computer/disconnect', json({ device }));
  return result.ok ? { ok: true } : failure(result);
}

/** For the people in charge only (the page of the admin): stops every browser, or makes codes that belong to nobody. */
export async function stopAllBrowsers() {
  const result = await serverRequest('POST', '/v1/browser/admin/stop-all');
  return result.ok ? { ok: true, stopped: Number(result.data?.stopped) || 0 } : failure(result);
}

export async function mintCodes(count) {
  const result = await serverRequest('POST', '/v1/browser/admin/codes', json({ count }));
  return result.ok ? { ok: true, codes: Array.isArray(result.data?.codes) ? result.data.codes : [] } : failure(result);
}

/** Everyone who came in with a code: { ok, people: [{ id, email, since, inviter, inviterEmail, fixed, revoked }] }. */
export async function listPeople() {
  const result = await serverRequest('GET', '/v1/browser/admin/people');
  return result.ok ? { ok: true, people: Array.isArray(result.data?.people) ? result.data.people : [] } : failure(result);
}

/** Takes access back from a person, with `branch` also from everyone who came in through them. */
export async function revokePerson(userId, branch = false) {
  const result = await serverRequest('POST', '/v1/browser/admin/revoke', json({ userId, branch }));
  return result.ok ? { ok: true, revoked: Number(result.data?.revoked) || 0 } : failure(result);
}

export async function restorePerson(userId) {
  const result = await serverRequest('POST', '/v1/browser/admin/restore', json({ userId }));
  return result.ok ? { ok: true } : failure(result);
}
