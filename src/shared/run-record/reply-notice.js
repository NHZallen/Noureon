// Why a reply is not whole, kept with its message (`metadata.replyNotice`: { kind, detail? }) and shown as one line under it (src/app/ui/reply-notice/reply-notice.js):
//   'interrupted'  the service or the connection broke off while the reply was being written: what was written stays
//   'length'       the model reached the most it may write in one reply
//   'blocked'      the safety check of the service stopped the reply
//   'time_limit'   the server stopped a reply that went on too long
//   'failed'       there is no reply at all (`detail`: what the service said): the message is this notice
// Shared by the page and the server: no window, no document, no browser storage.

export const NOTICE_KINDS = Object.freeze(['interrupted', 'length', 'blocked', 'time_limit', 'failed']);
const MAX_DETAIL_CHARS = 600;

const TEXTS = Object.freeze({
  'zh-TW': {
    interrupted: '連線中斷，這則回覆沒有寫完。',
    length: '已達模型的長度上限，回覆在這裡停下。',
    blocked: '供應商的安全機制停止了這則回覆。',
    time_limit: '這則回覆花的時間太久，已在這裡停下。',
    failed: '請求失敗'
  },
  en: {
    interrupted: 'The connection was lost, so this reply is not finished.',
    length: 'The model reached its length limit, so the reply stops here.',
    blocked: 'The provider’s safety system stopped this reply.',
    time_limit: 'This reply took too long and was stopped here.',
    failed: 'Request failed'
  },
  fr: {
    interrupted: 'La connexion a été coupée : cette réponse n’est pas terminée.',
    length: 'Le modèle a atteint sa limite de longueur : la réponse s’arrête ici.',
    blocked: 'Le système de sécurité du fournisseur a arrêté cette réponse.',
    time_limit: 'Cette réponse a pris trop de temps et a été arrêtée ici.',
    failed: 'Échec de la requête'
  },
  ru: {
    interrupted: 'Соединение прервалось, ответ не дописан.',
    length: 'Модель достигла предела длины, ответ обрывается здесь.',
    blocked: 'Система безопасности поставщика остановила этот ответ.',
    time_limit: 'Ответ шёл слишком долго и был остановлен здесь.',
    failed: 'Запрос не выполнен'
  },
  es: {
    interrupted: 'Se cortó la conexión: esta respuesta no está terminada.',
    length: 'El modelo llegó a su límite de longitud: la respuesta se detiene aquí.',
    blocked: 'El sistema de seguridad del proveedor detuvo esta respuesta.',
    time_limit: 'Esta respuesta tardó demasiado y se detuvo aquí.',
    failed: 'La solicitud falló'
  }
});

/** The words of a notice, in the language of the interface (English for one that is not known). */
export const noticeText = (language, kind) => (Object.hasOwn(TEXTS, language) ? TEXTS[language] : TEXTS.en)[NOTICE_KINDS.includes(kind) ? kind : 'failed'];

/** A notice as it is kept, or null for anything that is not one. */
export function normalizeNotice(raw) {
  if (!raw || typeof raw !== 'object' || !NOTICE_KINDS.includes(raw.kind)) return null;
  const detail = typeof raw.detail === 'string' ? raw.detail.replace(/\s+/g, ' ').trim().slice(0, MAX_DETAIL_CHARS) : '';
  return { kind: raw.kind, ...(detail ? { detail } : {}) };
}

/** What the text of a message that is an error begins with, in each language (server/error-texts.js writes them, as the page does). */
export const ERROR_PREFIX = Object.freeze({
  'zh-TW': '抱歉，發生錯誤：',
  en: 'Sorry, an error occurred: ',
  fr: 'Désolé, une erreur est survenue : ',
  ru: 'Извините, произошла ошибка: ',
  es: 'Lo sentimos, ocurrió un error: '
});
const ERROR_PREFIXES = Object.values(ERROR_PREFIX);

const LENGTH = /^(length|max_tokens|max_output_tokens|max_completion_tokens|model_context_window_exceeded)$/i;
const BLOCKED = /^(content_filter|content_filtered|safety|image_safety|prohibited_content|image_prohibited_content|blocklist|spii|recitation|refusal|sensitive)$/i;

/** What the reason a service gives for the end of an answer means for the person: 'length', 'blocked', or '' for an ordinary end (or one that is not known). */
export function finishKindOf(reason) {
  const text = String(reason || '').trim();
  return LENGTH.test(text) ? 'length' : BLOCKED.test(text) ? 'blocked' : '';
}

/**
 * The notice of a message: the one kept with it, else one made for a reply the server could not make (`metadata.serverError`, of a message whose text is the error: "Sorry, an error occurred: ...").
 */
export function noticeOfMessage(message) {
  const kept = normalizeNotice(message?.metadata?.replyNotice);
  if (kept) return kept;
  if (!message?.metadata?.serverError || (message.parts || []).length !== 1 || typeof message.parts[0]?.text !== 'string') return null;
  const words = message.parts[0].text;
  const start = ERROR_PREFIXES.find((prefix) => words.startsWith(prefix));
  return start ? normalizeNotice({ kind: 'failed', detail: words.slice(start.length) }) : null;
}
