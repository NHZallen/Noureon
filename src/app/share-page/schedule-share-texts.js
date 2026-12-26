// The words of the page of a shared scheduled task (schedule-share-page.js), in the five languages of the app.

export const SCHEDULE_SHARE_TEXTS = {
  'zh-TW': {
    shared: '有人跟你分享了一個排程', sharedBy: '{name} 跟你分享了一個排程', by: '{name} 分享', owned: '無法添加已擁有的排程', add: '加入我的排程', addHint: '加入前還能改內容和時間，會用你自己的模型和帳號執行', signInHint: '登入後就能加入，會用你自己的模型和帳號執行',
    openMine: '開啟任務', stop: '停止分享', stopTitle: '要停止分享嗎？', stopBody: '這個連結會馬上失效，已經加入的人不受影響。', cancel: '取消', stopped: '已停止分享', stoppedBody: '這個連結不再有效。',
    goneTitle: '找不到這個排程', goneBody: '分享可能已經停止，或網址不完整。', failed: '暫時讀不到，請稍後再試', retry: '重試', goToApp: '開啟 Noureon', title: '分享的排程'
  },
  en: {
    shared: 'Someone shared a scheduled task with you', sharedBy: '{name} shared a scheduled task with you', by: 'Shared by {name}', owned: 'You already have this task, so it cannot be added again', add: 'Add to my schedule', addHint: 'You can change the words and the time first. It runs with your own model and accounts', signInHint: 'Sign in to add it. It runs with your own model and accounts',
    openMine: 'Open task', stop: 'Stop sharing', stopTitle: 'Stop sharing?', stopBody: 'The link stops working at once. People who already added it are not affected.', cancel: 'Cancel', stopped: 'No longer shared', stoppedBody: 'This link does not work any more.',
    goneTitle: 'This task was not found', goneBody: 'It may no longer be shared, or the address is incomplete.', failed: 'It cannot be read right now. Please try again later', retry: 'Try again', goToApp: 'Open Noureon', title: 'Shared task'
  },
  fr: {
    shared: 'Quelqu’un a partagé une tâche programmée avec vous', sharedBy: '{name} a partagé une tâche programmée avec vous', by: 'Partagé par {name}', owned: 'Vous avez déjà cette tâche, elle ne peut pas être ajoutée', add: 'Ajouter à mes tâches', addHint: 'Vous pourrez d’abord changer le contenu et l’heure. Elle utilisera votre modèle et vos comptes', signInHint: 'Connectez-vous pour l’ajouter. Elle utilisera votre modèle et vos comptes',
    openMine: 'Ouvrir la tâche', stop: 'Arrêter le partage', stopTitle: 'Arrêter le partage ?', stopBody: 'Le lien cesse aussitôt de fonctionner. Ceux qui l’ont déjà ajoutée ne sont pas concernés.', cancel: 'Annuler', stopped: 'Partage arrêté', stoppedBody: 'Ce lien ne fonctionne plus.',
    goneTitle: 'Tâche introuvable', goneBody: 'Elle n’est peut-être plus partagée, ou l’adresse est incomplète.', failed: 'Lecture impossible pour le moment. Réessayez plus tard', retry: 'Réessayer', goToApp: 'Ouvrir Noureon', title: 'Tâche partagée'
  },
  ru: {
    shared: 'С вами поделились запланированной задачей', sharedBy: 'С вами поделились запланированной задачей: {name}', by: 'Поделился(-ась): {name}', owned: 'Эта задача у вас уже есть, добавить её нельзя', add: 'Добавить к моим задачам', addHint: 'Сначала можно изменить текст и время. Она будет работать с вашей моделью и аккаунтами', signInHint: 'Войдите, чтобы добавить. Она будет работать с вашей моделью и аккаунтами',
    openMine: 'Открыть задачу', stop: 'Прекратить доступ', stopTitle: 'Прекратить доступ?', stopBody: 'Ссылка сразу перестанет работать. Тех, кто уже добавил задачу, это не затронет.', cancel: 'Отмена', stopped: 'Доступ прекращён', stoppedBody: 'Эта ссылка больше не работает.',
    goneTitle: 'Задача не найдена', goneBody: 'Возможно, доступ прекращён или адрес неполный.', failed: 'Сейчас не удаётся прочитать. Попробуйте позже', retry: 'Повторить', goToApp: 'Открыть Noureon', title: 'Общая задача'
  },
  es: {
    shared: 'Alguien compartió una tarea programada contigo', sharedBy: '{name} compartió una tarea programada contigo', by: 'Compartido por {name}', owned: 'Ya tienes esta tarea, no se puede añadir', add: 'Añadir a mis tareas', addHint: 'Antes puedes cambiar el contenido y la hora. Usará tu modelo y tus cuentas', signInHint: 'Inicia sesión para añadirla. Usará tu modelo y tus cuentas',
    openMine: 'Abrir la tarea', stop: 'Dejar de compartir', stopTitle: '¿Dejar de compartir?', stopBody: 'El enlace deja de funcionar al momento. A quienes ya la añadieron no les afecta.', cancel: 'Cancelar', stopped: 'Ya no se comparte', stoppedBody: 'Este enlace ya no funciona.',
    goneTitle: 'No se encontró la tarea', goneBody: 'Puede que ya no se comparta o que la dirección esté incompleta.', failed: 'Ahora no se puede leer. Inténtalo más tarde', retry: 'Reintentar', goToApp: 'Abrir Noureon', title: 'Tarea compartida'
  }
};

/** @param {string} language @param {string} key @param {Record<string, string>} [values] */
export const scheduleShareText = (language, key, values = {}) => String((SCHEDULE_SHARE_TEXTS[language] || SCHEDULE_SHARE_TEXTS.en)?.[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
