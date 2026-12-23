// With no connection a message is not sent at all (Allen, 2026-12-23): it stays in the box, with its files, and the chat is not changed. A message that was put into the chat offline used to be overwritten by
// what another device had written meanwhile.

import { getRuntimeText } from '../i18n/runtime-texts.js';

/** True when there is no connection: the person is told (`notify(text, kind)`) and nothing else is to happen. */
export function heldOffline(notify, { online = globalThis.navigator?.onLine, language = globalThis.document?.documentElement?.lang } = {}) {
  if (online !== false) return false;
  notify(getRuntimeText(language, 'offlineNotSent'), 'warning');
  return true;
}
