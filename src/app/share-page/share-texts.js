// The words of the page of a shared conversation (share-page.js), in the five languages of the app. {x} is filled in by the code.

export const SHARE_PAGE_TEXTS = {
  'zh-TW': {
    removedTitle: '此分享經審查後已下架', removedBody: '這個分享的內容經 Noureon 審查後已下架，連結不再有效。',
    underReviewTitle: '此對話正在審查中', underReviewBody: '多位讀者檢舉了這個分享，連結暫時失效，等審查後才會決定是否恢復。', reviewFailed: '審查檢視失敗：{reason}',
    reviewNote: '審查檢視（只有管理員看得到）：目前{status}。', reviewActive: '有效', reviewSuspended: '已暫停',
    copied: '已複製', title: '分享的對話', loading: '載入中…', goToApp: '開啟 Noureon',
    sharedByOn: '{name} 分享 · {date}', sharedOn: '分享於 {date}', copyLink: '複製連結', more: '更多',
    notFoundTitle: '找不到這個分享', notFoundBody: '連結可能已被撤銷、對話已被刪除，或網址不完整。',
    failed: '暫時讀不到這個分享，請稍後再試。', retry: '重試',
    continueBar: '接著聊…', continueHint: '接著聊，會存成你自己的對話', readOnly: '唯讀分享', fileGone: '檔案已不可用',
    disclaimer: '內容由使用者分享，未經 Noureon 審核。這是分享當時的內容。', report: '檢舉', reportTitle: '檢舉這個分享', reportPlaceholder: '簡單說明原因（選填，最多 500 字）',
    reportSend: '送出', reportCancel: '取消', reportThanks: '已收到檢舉，謝謝。', reportFailed: '送出失敗，請稍後再試。'
  },
  en: {
    removedTitle: 'This share was taken down after review', removedBody: 'The content of this share was taken down by Noureon after review, and the link no longer works.',
    underReviewTitle: 'This conversation is under review', underReviewBody: 'Several readers reported this share, so its link is paused until it has been reviewed.', reviewFailed: 'The review view failed: {reason}',
    reviewNote: 'Review view (only the administrator sees this): {status} now.', reviewActive: 'active', reviewSuspended: 'paused',
    copied: 'Copied', title: 'Shared conversation', loading: 'Loading…', goToApp: 'Open Noureon',
    sharedByOn: 'Shared by {name} · {date}', sharedOn: 'Shared on {date}', copyLink: 'Copy link', more: 'More',
    notFoundTitle: 'This share was not found', notFoundBody: 'The link may have been revoked, the conversation deleted, or the address is incomplete.',
    failed: 'This share cannot be read right now. Please try again later.', retry: 'Try again',
    continueBar: 'Continue the chat…', continueHint: 'Continue: it is saved as your own chat', readOnly: 'Read-only share', fileGone: 'File no longer available',
    disclaimer: 'Shared by a user and not reviewed by Noureon. This is the conversation as it was when shared.', report: 'Report', reportTitle: 'Report this share', reportPlaceholder: 'Say briefly why (optional, up to 500 characters)',
    reportSend: 'Send', reportCancel: 'Cancel', reportThanks: 'Report received, thank you.', reportFailed: 'Could not send. Please try again later.'
  },
  fr: {
    removedTitle: 'Ce partage a été retiré après examen', removedBody: 'Le contenu de ce partage a été retiré par Noureon après examen ; le lien ne fonctionne plus.',
    underReviewTitle: 'Cette conversation est en cours d’examen', underReviewBody: 'Plusieurs lecteurs ont signalé ce partage : son lien est suspendu jusqu’à l’examen.', reviewFailed: 'La vue d’examen a échoué : {reason}',
    reviewNote: 'Vue d’examen (seul l’administrateur la voit) : {status} actuellement.', reviewActive: 'actif', reviewSuspended: 'suspendu',
    copied: 'Copié', title: 'Conversation partagée', loading: 'Chargement…', goToApp: 'Ouvrir Noureon',
    sharedByOn: 'Partagé par {name} · {date}', sharedOn: 'Partagé le {date}', copyLink: 'Copier le lien', more: 'Plus',
    notFoundTitle: 'Ce partage est introuvable', notFoundBody: 'Le lien a peut-être été révoqué, la conversation supprimée, ou l’adresse est incomplète.',
    failed: 'Impossible de lire ce partage pour le moment. Réessayez plus tard.', retry: 'Réessayer',
    continueBar: 'Poursuivre la conversation…', continueHint: 'Poursuivez : la conversation devient la vôtre', readOnly: 'Partage en lecture seule', fileGone: 'Fichier plus disponible',
    disclaimer: 'Contenu partagé par un utilisateur, non vérifié par Noureon. Voici la conversation telle qu’elle était au moment du partage.', report: 'Signaler', reportTitle: 'Signaler ce partage', reportPlaceholder: 'Dites brièvement pourquoi (facultatif, 500 caractères au plus)',
    reportSend: 'Envoyer', reportCancel: 'Annuler', reportThanks: 'Signalement reçu, merci.', reportFailed: 'Envoi impossible. Réessayez plus tard.'
  },
  ru: {
    removedTitle: 'Эта ссылка удалена после проверки', removedBody: 'Содержимое этой ссылки было удалено Noureon после проверки, ссылка больше не работает.',
    underReviewTitle: 'Эта беседа на проверке', underReviewBody: 'На эту ссылку пожаловались несколько читателей, поэтому она приостановлена до проверки.', reviewFailed: 'Не удалось открыть режим проверки: {reason}',
    reviewNote: 'Режим проверки (его видит только администратор): сейчас {status}.', reviewActive: 'действует', reviewSuspended: 'приостановлена',
    copied: 'Скопировано', title: 'Беседа по ссылке', loading: 'Загрузка…', goToApp: 'Открыть Noureon',
    sharedByOn: 'Поделился(-ась): {name} · {date}', sharedOn: 'Дата: {date}', copyLink: 'Копировать ссылку', more: 'Ещё',
    notFoundTitle: 'Ссылка не найдена', notFoundBody: 'Возможно, ссылка отозвана, беседа удалена или адрес неполный.',
    failed: 'Сейчас не удаётся прочитать эту ссылку. Повторите попытку позже.', retry: 'Повторить',
    continueBar: 'Продолжить беседу…', continueHint: 'Продолжите: беседа сохранится у вас', readOnly: 'Только чтение', fileGone: 'Файл больше недоступен',
    disclaimer: 'Этим поделился пользователь, Noureon не проверяла содержимое. Это беседа в том виде, в каком ею поделились.', report: 'Пожаловаться', reportTitle: 'Пожаловаться на эту ссылку', reportPlaceholder: 'Коротко опишите причину (по желанию, до 500 символов)',
    reportSend: 'Отправить', reportCancel: 'Отмена', reportThanks: 'Жалоба получена, спасибо.', reportFailed: 'Не удалось отправить. Повторите попытку позже.'
  },
  es: {
    removedTitle: 'Este enlace se retiró tras la revisión', removedBody: 'Noureon retiró el contenido de este enlace tras revisarlo y el enlace ya no funciona.',
    underReviewTitle: 'Esta conversación está en revisión', underReviewBody: 'Varios lectores denunciaron este enlace, así que está en pausa hasta que se revise.', reviewFailed: 'La vista de revisión falló: {reason}',
    reviewNote: 'Vista de revisión (solo la ve el administrador): ahora {status}.', reviewActive: 'activo', reviewSuspended: 'en pausa',
    copied: 'Copiado', title: 'Conversación compartida', loading: 'Cargando…', goToApp: 'Abrir Noureon',
    sharedByOn: 'Compartido por {name} · {date}', sharedOn: 'Compartido el {date}', copyLink: 'Copiar enlace', more: 'Más',
    notFoundTitle: 'No se encuentra este enlace', notFoundBody: 'Puede que el enlace se haya revocado, la conversación se haya eliminado o la dirección esté incompleta.',
    failed: 'Ahora mismo no se puede leer este enlace. Inténtalo más tarde.', retry: 'Reintentar',
    continueBar: 'Continuar la conversación…', continueHint: 'Continúa: se guardará como tu conversación', readOnly: 'Enlace de solo lectura', fileGone: 'Archivo ya no disponible',
    disclaimer: 'Contenido compartido por un usuario y no revisado por Noureon. Esta es la conversación tal como estaba al compartirla.', report: 'Denunciar', reportTitle: 'Denunciar este enlace', reportPlaceholder: 'Di brevemente el motivo (opcional, hasta 500 caracteres)',
    reportSend: 'Enviar', reportCancel: 'Cancelar', reportThanks: 'Denuncia recibida, gracias.', reportFailed: 'No se pudo enviar. Inténtalo más tarde.'
  }
};

export const sharePageText = (language, key, values = {}) => String((SHARE_PAGE_TEXTS[language] || SHARE_PAGE_TEXTS.en)[key] ?? SHARE_PAGE_TEXTS.en[key] ?? key)
  .replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
