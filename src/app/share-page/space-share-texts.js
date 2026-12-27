// The words of the page of a shared space (space-share-page.js), in the five languages of the app.

export const SPACE_SHARE_TEXTS = {
  'zh-TW': {
    by: '{name} 分享的空間', shared: '分享的空間', add: '加到我的空間', openMine: '開啟', stop: '停止分享', stopTitle: '要停止分享嗎？', stopBody: '這個連結會馬上失效，已經加入的人不受影響。', cancel: '取消', stopped: '已停止分享', stoppedBody: '這個連結不再有效。',
    goneTitle: '找不到這個空間', goneBody: '分享可能已經停止，或網址不完整。', failed: '暫時讀不到，請稍後再試', retry: '重試', goToApp: '開啟 Noureon', addFirst: '加到自己的空間後才能用', noFile: '讀不到這個檔案'
  },
  en: {
    by: 'A space shared by {name}', shared: 'Shared space', add: 'Add to my spaces', openMine: 'Open', stop: 'Stop sharing', stopTitle: 'Stop sharing?', stopBody: 'The link stops working at once. People who already added it are not affected.', cancel: 'Cancel', stopped: 'No longer shared', stoppedBody: 'This link does not work any more.',
    goneTitle: 'This space was not found', goneBody: 'It may no longer be shared, or the address is incomplete.', failed: 'It cannot be read right now. Please try again later', retry: 'Try again', goToApp: 'Open Noureon', addFirst: 'This works once it is one of your own spaces', noFile: 'This file cannot be read'
  },
  fr: {
    by: 'Espace partagé par {name}', shared: 'Espace partagé', add: 'Ajouter à mes espaces', openMine: 'Ouvrir', stop: 'Arrêter le partage', stopTitle: 'Arrêter le partage ?', stopBody: 'Le lien cesse de fonctionner tout de suite. Ceux qui l’ont déjà ajouté ne sont pas concernés.', cancel: 'Annuler', stopped: 'Partage arrêté', stoppedBody: 'Ce lien ne fonctionne plus.',
    goneTitle: 'Espace introuvable', goneBody: 'Il n’est peut-être plus partagé, ou l’adresse est incomplète.', failed: 'Lecture impossible pour le moment. Réessayez plus tard', retry: 'Réessayer', goToApp: 'Ouvrir Noureon', addFirst: 'Cela fonctionne une fois l’espace ajouté aux vôtres', noFile: 'Ce fichier est illisible'
  },
  ru: {
    by: 'Пространство от {name}', shared: 'Общее пространство', add: 'Добавить к моим', openMine: 'Открыть', stop: 'Прекратить доступ', stopTitle: 'Прекратить доступ?', stopBody: 'Ссылка сразу перестанет работать. Тех, кто уже добавил, это не коснётся.', cancel: 'Отмена', stopped: 'Доступ закрыт', stoppedBody: 'Эта ссылка больше не работает.',
    goneTitle: 'Пространство не найдено', goneBody: 'Возможно, доступ закрыт или адрес неполный.', failed: 'Сейчас не удаётся прочитать. Попробуйте позже', retry: 'Повторить', goToApp: 'Открыть Noureon', addFirst: 'Это заработает, когда пространство будет вашим', noFile: 'Не удаётся прочитать файл'
  },
  es: {
    by: 'Espacio compartido por {name}', shared: 'Espacio compartido', add: 'Añadir a mis espacios', openMine: 'Abrir', stop: 'Dejar de compartir', stopTitle: '¿Dejar de compartir?', stopBody: 'El enlace deja de funcionar al momento. No afecta a quienes ya lo añadieron.', cancel: 'Cancelar', stopped: 'Ya no se comparte', stoppedBody: 'Este enlace ya no funciona.',
    goneTitle: 'No se encontró este espacio', goneBody: 'Puede que ya no se comparta o que la dirección esté incompleta.', failed: 'Ahora no se puede leer. Inténtalo más tarde', retry: 'Reintentar', goToApp: 'Abrir Noureon', addFirst: 'Funciona cuando el espacio es tuyo', noFile: 'No se puede leer este archivo'
  }
};

export const spaceShareText = (language, key, values = {}) => String((SPACE_SHARE_TEXTS[language] || SPACE_SHARE_TEXTS.en)?.[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
