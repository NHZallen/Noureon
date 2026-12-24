// Where the server is: api.noureon.com, or the one of the test site (staging) when its build sets VITE_SERVER_API_URL (docs/superpowers/specs/2026-10-11-staging-design.md).

export const resolveServerApiUrl = (value) => {
  const text = String(value ?? '').trim().replace(/\/+$/, '');
  return /^https:\/\/[^\s/]+$/.test(text) ? text : 'https://api.noureon.com';
};
export const DEFAULT_SERVER_API_URL = resolveServerApiUrl(import.meta.env?.VITE_SERVER_API_URL);
