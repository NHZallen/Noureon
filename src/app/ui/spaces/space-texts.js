// The words of the spaces (docs/superpowers/specs/2026-12-27-spaces-design.md), in the five languages: the section of the side bar, the card in a chat, the page of a space, its menu, the sheet that shares one.

export const SPACE_TEXTS = {
  'zh-TW': {
    kind: '空間', prefill: '我想打造一個空間，主題是 ', open: '打開 {name}', more: '更多', menu: '選單', chat: '對話', hideChat: '收起對話', close: '關閉', resize: '調整寬度', letGo: '放開就關閉',
    pin: '釘選', unpin: '取消釘選', share: '分享', rename: '重新命名', icon: '更換圖示', remove: '刪除', save: '儲存', cancel: '取消', name: '空間名稱',
    removeTitle: '要刪除「{name}」嗎？', removeBody: '裡面的內容會一起刪除，無法復原。',
    making: '正在製作', again: '再試一次', broken: '打不開這個空間',
    every: '每 {n} 分鐘更新', everyHour: '每小時更新', everyHours: '每 {n} 小時更新', at: '{when}更新', needs: '缺少金鑰，還不能自動更新', stopped: '自動更新停了，在對話裡說一聲就能修',
    allowTitle: '允許「{name}」使用你的資料嗎？', allowBody: '這是別人分享給你的空間。它會用到：{uses}。', allowSites: '它會連到：{sites}。', anySite: '任何網站', allow: '允許', notNow: '不要',
    uses_files: '你的檔案與照片', uses_storage: '雲端空間用量', uses_account: '帳號資料、設定、Nouras 和技能', uses_usage: '用量與額度', uses_chats: '你的對話', uses_projects: '專案', uses_memory: '記憶', uses_tasks: '已排程的任務', uses_connectors: '連接的服務', uses_camera: '相機', uses_microphone: '麥克風', uses_location: '你的位置', uses_model: '你的模型額度', uses_search: '搜尋額度',
    shareTitle: '分享空間', shareFrame: '對方會拿到這個空間的畫面和功能，裡面沒有你的內容。', shareAll: '對方會拿到這個空間的畫面和功能，還有裡面的內容。', shareWith: '附上裡面的內容', shareWhat: '我同意分享{what}。對方拿到的是現在這一刻的樣子，之後的變更不會同步。', whatFiles: ' {n} 個檔案', whatData: '紀錄的內容', and: '和',
    shareName: '拿到連結的人會看到你的帳號名「{name}」。', shareLink: '分享連結', sharePreparing: '正在準備連結', shareReady: '連結好了，再按一次', copied: '已複製連結', shareStop: '停止分享', shareStopped: '已停止分享，之前的連結打不開了', shareLeft: '檔案太多，有 {n} 個沒有附上', shareFull: '你的雲端空間不夠放要附上的檔案。可以取消勾選，只分享空間本身',
    newSpace: '新空間', notMade: '這次沒有做成，回對話看看',
    failed: '沒有成功，請再試一次', offline: '連不到伺服器，請再試一次', gone: '這個空間已經刪除', needAccount: '空間要登入雲端帳號，並讓回答在伺服器執行', tooMany: '空間已經太多了，先刪掉幾個', owned: '你已經有這個空間了'
  },
  en: {
    kind: 'Space', prefill: 'I want to build a space about ', open: 'Open {name}', more: 'More', menu: 'Menu', chat: 'Chat', hideChat: 'Hide chat', close: 'Close', resize: 'Change the width', letGo: 'Let go to close',
    pin: 'Pin', unpin: 'Unpin', share: 'Share', rename: 'Rename', icon: 'Change icon', remove: 'Delete', save: 'Save', cancel: 'Cancel', name: 'Name of the space',
    removeTitle: 'Delete “{name}”?', removeBody: 'What is in it is deleted too. This cannot be undone.',
    making: 'Making it', again: 'Try again', broken: 'This space cannot be opened',
    every: 'Updates every {n} minutes', everyHour: 'Updates every hour', everyHours: 'Updates every {n} hours', at: 'Updates {when}', needs: 'A key is missing, so it cannot update by itself yet', stopped: 'Updating stopped. Say so in the chat to have it fixed',
    allowTitle: 'Let “{name}” use your data?', allowBody: 'Someone shared this space with you. It uses {uses}.', allowSites: 'It connects to {sites}.', anySite: 'any website', allow: 'Allow', notNow: 'Not now',
    uses_files: 'your files and photos', uses_storage: 'how full your storage is', uses_account: 'your account, settings, Nouras and skills', uses_usage: 'your usage and credit', uses_chats: 'your chats', uses_projects: 'your projects', uses_memory: 'your memory', uses_tasks: 'your scheduled tasks', uses_connectors: 'the services you connected', uses_camera: 'the camera', uses_microphone: 'the microphone', uses_location: 'where you are', uses_model: 'your model credit', uses_search: 'your search credit',
    shareTitle: 'Share space', shareFrame: 'They get how this space looks and works, without anything of yours in it.', shareAll: 'They get how this space looks and works, and what is in it.', shareWith: 'Include what is in it', shareWhat: 'I agree to share {what}. They get it as it is right now; later changes are not sent.', whatFiles: '{n} files', whatData: 'what it has recorded', and: ' and ',
    shareName: 'Whoever has the link sees your account name, “{name}”.', shareLink: 'Share link', sharePreparing: 'Preparing the link', shareReady: 'The link is ready. Press once more', copied: 'Link copied', shareStop: 'Stop sharing', shareStopped: 'Sharing stopped. Earlier links no longer open', shareLeft: 'Too many files: {n} were left out', shareFull: 'Your cloud storage has no room for the files. Clear the check mark to share only the space itself',
    newSpace: 'New space', notMade: 'It was not made this time. See the chat',
    failed: 'That did not work. Please try again', offline: 'The server cannot be reached. Please try again', gone: 'This space was deleted', needAccount: 'Spaces need a cloud account and replies that run on the server', tooMany: 'You have too many spaces. Delete a few first', owned: 'You already have this space'
  },
  fr: {
    kind: 'Espace', prefill: 'Je veux créer un espace sur le thème ', open: 'Ouvrir {name}', more: 'Plus', menu: 'Menu', chat: 'Discussion', hideChat: 'Masquer la discussion', close: 'Fermer', resize: 'Modifier la largeur', letGo: 'Relâchez pour fermer',
    pin: 'Épingler', unpin: 'Désépingler', share: 'Partager', rename: 'Renommer', icon: 'Changer l’icône', remove: 'Supprimer', save: 'Enregistrer', cancel: 'Annuler', name: 'Nom de l’espace',
    removeTitle: 'Supprimer « {name} » ?', removeBody: 'Son contenu est supprimé aussi. Cette action est irréversible.',
    making: 'En cours de création', again: 'Réessayer', broken: 'Impossible d’ouvrir cet espace',
    every: 'Mis à jour toutes les {n} minutes', everyHour: 'Mis à jour toutes les heures', everyHours: 'Mis à jour toutes les {n} heures', at: 'Mis à jour {when}', needs: 'Il manque une clé : pas encore de mise à jour automatique', stopped: 'La mise à jour s’est arrêtée. Dites-le dans la discussion pour la réparer',
    allowTitle: 'Autoriser « {name} » à utiliser vos données ?', allowBody: 'Quelqu’un a partagé cet espace avec vous. Il utilise : {uses}.', allowSites: 'Il se connecte à : {sites}.', anySite: 'n’importe quel site', allow: 'Autoriser', notNow: 'Non',
    uses_files: 'vos fichiers et photos', uses_storage: 'l’occupation de votre stockage', uses_account: 'votre compte, vos réglages, Nouras et compétences', uses_usage: 'votre consommation et votre crédit', uses_chats: 'vos discussions', uses_projects: 'vos projets', uses_memory: 'votre mémoire', uses_tasks: 'vos tâches programmées', uses_connectors: 'les services connectés', uses_camera: 'la caméra', uses_microphone: 'le micro', uses_location: 'votre position', uses_model: 'votre crédit de modèle', uses_search: 'votre crédit de recherche',
    shareTitle: 'Partager l’espace', shareFrame: 'La personne reçoit l’apparence et les fonctions de cet espace, sans rien qui vous appartienne.', shareAll: 'La personne reçoit l’apparence et les fonctions de cet espace, avec son contenu.', shareWith: 'Inclure son contenu', shareWhat: 'J’accepte de partager {what}. La personne reçoit l’état de cet instant ; les changements suivants ne sont pas envoyés.', whatFiles: '{n} fichiers', whatData: 'ce qui y est enregistré', and: ' et ',
    shareName: 'Toute personne ayant le lien voit votre nom de compte, « {name} ».', shareLink: 'Partager le lien', sharePreparing: 'Préparation du lien', shareReady: 'Le lien est prêt. Appuyez encore une fois', copied: 'Lien copié', shareStop: 'Arrêter le partage', shareStopped: 'Partage arrêté. Les anciens liens ne s’ouvrent plus', shareLeft: 'Trop de fichiers : {n} n’ont pas été inclus', shareFull: 'Votre stockage cloud n’a pas assez de place pour ces fichiers. Décochez la case pour ne partager que l’espace',
    newSpace: 'Nouvel espace', notMade: 'Il n’a pas été créé cette fois. Voir la discussion',
    failed: 'Cela n’a pas fonctionné. Réessayez', offline: 'Serveur injoignable. Réessayez', gone: 'Cet espace a été supprimé', needAccount: 'Les espaces demandent un compte cloud et des réponses exécutées sur le serveur', tooMany: 'Vous avez trop d’espaces. Supprimez-en d’abord', owned: 'Vous avez déjà cet espace'
  },
  ru: {
    kind: 'Пространство', prefill: 'Хочу создать пространство на тему ', open: 'Открыть «{name}»', more: 'Ещё', menu: 'Меню', chat: 'Чат', hideChat: 'Скрыть чат', close: 'Закрыть', resize: 'Изменить ширину', letGo: 'Отпустите, чтобы закрыть',
    pin: 'Закрепить', unpin: 'Открепить', share: 'Поделиться', rename: 'Переименовать', icon: 'Сменить значок', remove: 'Удалить', save: 'Сохранить', cancel: 'Отмена', name: 'Название пространства',
    removeTitle: 'Удалить «{name}»?', removeBody: 'Содержимое тоже будет удалено. Это нельзя отменить.',
    making: 'Создаётся', again: 'Повторить', broken: 'Не удалось открыть пространство',
    every: 'Обновляется каждые {n} мин', everyHour: 'Обновляется каждый час', everyHours: 'Обновляется каждые {n} ч', at: 'Обновляется {when}', needs: 'Не хватает ключа, автообновление пока не работает', stopped: 'Обновление остановилось. Напишите об этом в чате, чтобы исправить',
    allowTitle: 'Разрешить «{name}» использовать ваши данные?', allowBody: 'Этим пространством с вами поделились. Оно использует: {uses}.', allowSites: 'Оно подключается к: {sites}.', anySite: 'любым сайтам', allow: 'Разрешить', notNow: 'Не сейчас',
    uses_files: 'ваши файлы и фото', uses_storage: 'заполненность вашего хранилища', uses_account: 'ваш аккаунт, настройки, Nouras и навыки', uses_usage: 'расход и баланс', uses_chats: 'ваши чаты', uses_projects: 'ваши проекты', uses_memory: 'вашу память', uses_tasks: 'ваши запланированные задачи', uses_connectors: 'подключённые сервисы', uses_camera: 'камеру', uses_microphone: 'микрофон', uses_location: 'ваше местоположение', uses_model: 'ваш лимит модели', uses_search: 'ваш лимит поиска',
    shareTitle: 'Поделиться пространством', shareFrame: 'Человек получит вид и функции пространства, без ваших данных.', shareAll: 'Человек получит вид и функции пространства вместе с содержимым.', shareWith: 'Приложить содержимое', shareWhat: 'Я согласен(на) поделиться: {what}. Передаётся состояние на этот момент; дальнейшие изменения не отправляются.', whatFiles: 'файлы ({n})', whatData: 'записанные данные', and: ' и ',
    shareName: 'Все, у кого есть ссылка, увидят имя вашего аккаунта: «{name}».', shareLink: 'Поделиться ссылкой', sharePreparing: 'Ссылка готовится', shareReady: 'Ссылка готова. Нажмите ещё раз', copied: 'Ссылка скопирована', shareStop: 'Прекратить доступ', shareStopped: 'Доступ закрыт. Прежние ссылки больше не открываются', shareLeft: 'Слишком много файлов: не приложено {n}', shareFull: 'В облачном хранилище нет места для этих файлов. Снимите галочку, чтобы поделиться только самим пространством',
    newSpace: 'Новое пространство', notMade: 'На этот раз не получилось. Загляните в чат',
    failed: 'Не получилось. Попробуйте ещё раз', offline: 'Сервер недоступен. Попробуйте ещё раз', gone: 'Это пространство удалено', needAccount: 'Для пространств нужен облачный аккаунт и ответы на сервере', tooMany: 'Слишком много пространств. Сначала удалите несколько', owned: 'У вас уже есть это пространство'
  },
  es: {
    kind: 'Espacio', prefill: 'Quiero crear un espacio sobre ', open: 'Abrir {name}', more: 'Más', menu: 'Menú', chat: 'Chat', hideChat: 'Ocultar chat', close: 'Cerrar', resize: 'Cambiar el ancho', letGo: 'Suelta para cerrar',
    pin: 'Fijar', unpin: 'Dejar de fijar', share: 'Compartir', rename: 'Cambiar nombre', icon: 'Cambiar icono', remove: 'Eliminar', save: 'Guardar', cancel: 'Cancelar', name: 'Nombre del espacio',
    removeTitle: '¿Eliminar «{name}»?', removeBody: 'Su contenido también se elimina. No se puede deshacer.',
    making: 'Creándolo', again: 'Reintentar', broken: 'No se puede abrir este espacio',
    every: 'Se actualiza cada {n} minutos', everyHour: 'Se actualiza cada hora', everyHours: 'Se actualiza cada {n} horas', at: 'Se actualiza {when}', needs: 'Falta una clave: aún no puede actualizarse solo', stopped: 'La actualización se detuvo. Dilo en el chat para arreglarla',
    allowTitle: '¿Permitir que «{name}» use tus datos?', allowBody: 'Alguien compartió este espacio contigo. Usa: {uses}.', allowSites: 'Se conecta a: {sites}.', anySite: 'cualquier sitio web', allow: 'Permitir', notNow: 'Ahora no',
    uses_files: 'tus archivos y fotos', uses_storage: 'el uso de tu almacenamiento', uses_account: 'tu cuenta, ajustes, Nouras y habilidades', uses_usage: 'tu consumo y saldo', uses_chats: 'tus chats', uses_projects: 'tus proyectos', uses_memory: 'tu memoria', uses_tasks: 'tus tareas programadas', uses_connectors: 'los servicios conectados', uses_camera: 'la cámara', uses_microphone: 'el micrófono', uses_location: 'tu ubicación', uses_model: 'tu saldo del modelo', uses_search: 'tu saldo de búsqueda',
    shareTitle: 'Compartir espacio', shareFrame: 'La otra persona recibe el aspecto y las funciones de este espacio, sin nada tuyo.', shareAll: 'La otra persona recibe el aspecto y las funciones de este espacio, con su contenido.', shareWith: 'Incluir su contenido', shareWhat: 'Acepto compartir {what}. Recibe el estado de este momento; los cambios posteriores no se envían.', whatFiles: '{n} archivos', whatData: 'lo que tiene registrado', and: ' y ',
    shareName: 'Quien tenga el enlace verá el nombre de tu cuenta, «{name}».', shareLink: 'Compartir enlace', sharePreparing: 'Preparando el enlace', shareReady: 'El enlace está listo. Pulsa otra vez', copied: 'Enlace copiado', shareStop: 'Dejar de compartir', shareStopped: 'Ya no se comparte. Los enlaces anteriores no se abren', shareLeft: 'Demasiados archivos: {n} no se incluyeron', shareFull: 'No hay sitio en tu almacenamiento en la nube para los archivos. Desmarca la casilla para compartir solo el espacio',
    newSpace: 'Espacio nuevo', notMade: 'Esta vez no se creó. Mira el chat',
    failed: 'No funcionó. Inténtalo de nuevo', offline: 'No se puede conectar con el servidor. Inténtalo de nuevo', gone: 'Este espacio se eliminó', needAccount: 'Los espacios necesitan una cuenta en la nube y respuestas en el servidor', tooMany: 'Tienes demasiados espacios. Elimina algunos primero', owned: 'Ya tienes este espacio'
  }
};

export const SPACE_TEXT_KEYS = Object.freeze(Object.keys(SPACE_TEXTS['zh-TW']));
export const spaceText = (language, key, values = {}) => String((SPACE_TEXTS[language] || SPACE_TEXTS.en)?.[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
