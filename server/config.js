// The server's settings, all from the environment (the variables of the Coolify application). Nothing here is read from a file, so a secret is never in the code.

const list = (value, fallback = []) => {
  const items = String(value ?? '').split(',').map((item) => item.trim()).filter(Boolean);
  return items.length ? items : fallback;
};

export const DEFAULT_ALLOWED_ORIGINS = Object.freeze(['https://noureon.com', 'https://www.noureon.com']);

import { readBrowserConfig } from './browser-config.js';

/** Reads and checks the settings; throws a message naming what is missing, so a bad deployment fails at once and says why. */
// The real site: its logo and its terms and privacy pages are public, so a service can read them for the consent screen even when the web host of a test site is behind a login.
export const SITE_URL = 'https://noureon.com';

export function loadConfig(env = process.env) {
  const problems = [];
  const supabaseUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  // The same public key the site uses (VITE_SUPABASE_PUBLISHABLE_KEY on the web side).
  const supabaseAnonKey = String(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || '');
  if (!/^https:\/\/[^\s/]+$/i.test(supabaseUrl)) problems.push('SUPABASE_URL must be the project address, https://…');
  if (!supabaseAnonKey) problems.push('SUPABASE_PUBLISHABLE_KEY is missing');
  const port = Number(env.PORT || 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('PORT must be a port number');
  // Running replies needs the service key (to write the person's messages) and a master key (to seal the keys kept for a reply);
  // without both the server still answers /healthz and /v1/whoami, and says replies are unavailable.
  const serviceKey = String(env.SUPABASE_SERVICE_KEY || '');
  // The master keys: the one that seals, and those that were used before it (the latest first, separated by commas), which only open. How to replace one: server/README.md. The version is a number kept beside
  // what is sealed; it follows from how many there were before, and opening does not depend on it (key-vault.js), so a wrong one locks nothing.
  const currentKey = String(env.KEY_ENCRYPTION_KEY || '').trim();
  const previousKeys = [...new Set(list(env.KEY_ENCRYPTION_KEY_PREVIOUS))].filter((key) => key !== currentKey);
  const encryptionVersion = Number(env.KEY_ENCRYPTION_KEY_VERSION || previousKeys.length + 1);
  const encryptionKeys = currentKey ? [currentKey, ...previousKeys].map((key, age) => ({ version: Math.max(1, encryptionVersion - age), key })) : [];
  if (Boolean(serviceKey) !== (encryptionKeys.length > 0)) problems.push('SUPABASE_SERVICE_KEY and KEY_ENCRYPTION_KEY go together: set both or neither');
  if (!Number.isInteger(encryptionVersion) || encryptionVersion < 1) problems.push('KEY_ENCRYPTION_KEY_VERSION must be a whole number from 1');
  // The sandbox host (sandbox-host/README.md): where Python runs for replies in Advanced mode. Both or neither.
  const sandboxUrl = String(env.SANDBOX_RUNNER_URL || '').replace(/\/+$/, '');
  const sandboxToken = String(env.SANDBOX_RUNNER_TOKEN || '');
  if (Boolean(sandboxUrl) !== Boolean(sandboxToken)) problems.push('SANDBOX_RUNNER_URL and SANDBOX_RUNNER_TOKEN go together: set both or neither');
  if (sandboxUrl && !/^https?:\/\/[^\s/]+(?::\d+)?$/i.test(sandboxUrl)) problems.push('SANDBOX_RUNNER_URL must be an address like http://10.42.0.1:7788');
  if (sandboxToken && sandboxToken.length < 32) problems.push('SANDBOX_RUNNER_TOKEN is too short');
  // The connectors (連接器): where the services send the person back after a login, and the address of our client metadata document (docs/superpowers/specs/2026-10-10-mcp-connectors-design.md).
  const appUrl = String(env.APP_URL || 'https://noureon.com').replace(/\/+$/, '');
  const connectorRedirectUri = String(env.CONNECTOR_REDIRECT_URI || 'https://api.noureon.com/mcp/callback');
  const connectorClientId = String(env.CONNECTOR_CLIENT_ID || `${appUrl}/.well-known/oauth-client.json`);
  // Services that have no registration of their own (GitHub), or that only take clients it has approved (Canva): the client made by hand in the service's portal, one id and one secret for every person; both or neither. The secret only ever lives here.
  const preregistered = {};
  for (const id of ['github', 'canva', 'google']) {
    const key = `CONNECTOR_${id.toUpperCase()}_CLIENT`;
    const clientId = String(env[`${key}_ID`] || '');
    const clientSecret = String(env[`${key}_SECRET`] || '');
    if (Boolean(clientId) !== Boolean(clientSecret)) problems.push(`${key}_ID and ${key}_SECRET go together: set both or neither`);
    if (clientId && clientSecret) preregistered[id] = Object.freeze({ clientId, clientSecret });
  }
  // Connectors that only some accounts may connect for now (the Google application is "in testing": 100 people at most): the emails or account ids (UID) that may, per connector (CONNECTOR_GOOGLE_ALLOWED, separated by commas). Not set: open to everyone.
  const connectorAllowed = {};
  for (const id of ['google']) {
    const entries = String(env[`CONNECTOR_${id.toUpperCase()}_ALLOWED`] || env[`CONNECTOR_${id.toUpperCase()}_ALLOWED_EMAILS`] || '').split(/[\s,;]+/).map((item) => item.trim().toLowerCase()).filter(Boolean);
    // An entry is an email address or the id of an account (the UID in the mail that tells us of a request).
    const bad = entries.find((entry) => !/^[^\s<>,;"]{1,64}@[^\s<>,;"]{1,255}$/.test(entry) && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(entry));
    if (bad) problems.push(`CONNECTOR_${id.toUpperCase()}_ALLOWED has something that is neither an email address nor an account id: ${bad.slice(0, 40)}`);
    else if (entries.length) connectorAllowed[id] = Object.freeze(new Set(entries));
  }
  // The mail that tells us of a request for the waitlist (Resend, https://resend.com): the key, the sender (an address of a domain verified there) and where it goes. Without the key a request cannot be sent, and the page says so.
  const mailKey = String(env.RESEND_API_KEY || '');
  const mailFrom = String(env.MAIL_FROM || 'Noureon <noreply@noureon.com>');
  const waitlistTo = String(env.WAITLIST_TO || 'support@noureon.com');
  // Where the mail about a reported share goes (REPORT_TO; the address of the waitlist when not set).
  const reportTo = String(env.REPORT_TO || waitlistTo);
  if (!/^[^\r\n]{3,160}$/.test(mailFrom) || !mailFrom.includes('@')) problems.push('MAIL_FROM must be an address, or Name <address>');
  if (!/^[^\s<>,;"]{1,64}@[^\s<>,;"]{1,255}$/.test(waitlistTo)) problems.push('WAITLIST_TO must be an email address');
  if (!/^[^\s<>,;"]{1,64}@[^\s<>,;"]{1,255}$/.test(reportTo)) problems.push('REPORT_TO must be an email address');
  for (const [name, value] of [['APP_URL', appUrl], ['CONNECTOR_REDIRECT_URI', connectorRedirectUri], ['CONNECTOR_CLIENT_ID', connectorClientId]]) if (!/^https:\/\/[^\s]+$/i.test(value)) problems.push(`${name} must be an https address`);
  // The numbers of the server (server/metrics.js) are given at /metricsz to whoever holds this token; with none set the address does not exist.
  const metricsToken = String(env.METRICS_TOKEN || '');
  if (metricsToken && metricsToken.length < 24) problems.push('METRICS_TOKEN is too short (at least 24 characters)');
  // The browser agent (server/browser-config.js): off unless its address, its secret and somebody on its list are all set.
  const browser = readBrowserConfig(env, problems);
  if (problems.length) throw new Error(`Server settings are not right: ${problems.join('; ')}`);
  return Object.freeze({
    port,
    supabaseUrl,
    supabaseAnonKey,
    serviceKey,
    encryptionKeys: Object.freeze(encryptionKeys),
    // How long after the start what was sealed with an earlier key is sealed again (key-reseal.js); set by tests.
    keyResealAfterMs: Number(env.KEY_RESEAL_AFTER_MS) || 0,
    runsConfigured: Boolean(serviceKey && encryptionKeys.length),
    sandboxUrl,
    sandboxToken,
    appUrl,
    siteUrl: SITE_URL,
    connectorRedirectUri,
    connectorClientId,
    connectorPreregistered: Object.freeze(preregistered),
    connectorAllowed: Object.freeze(connectorAllowed),
    browser,
    mailKey,
    metricsToken,
    mailFrom,
    waitlistTo,
    reportTo,
    allowedOrigins: Object.freeze(list(env.ALLOWED_ORIGINS, DEFAULT_ALLOWED_ORIGINS)),
    // The version of the server (shown by /healthz): the Git commit when the deployment gives it.
    build: String(env.SOURCE_COMMIT || env.GIT_COMMIT || 'dev').slice(0, 12)
  });
}
