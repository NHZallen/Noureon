// The words of the scheduled tasks (docs/superpowers/specs/2026-12-26-scheduled-tasks-design.md), in the five languages: the page, the editor, the sheet that shares one, the marks in a chat. How a time is
// said ("every day", "tomorrow, 8:00") is in src/shared/schedule/schedule-words.js.

export const SCHEDULE_TEXTS = {
  'zh-TW': {
    entry: '已排程', title: '已排程', back: '返回', close: '關閉', more: '更多', add: '新增任務',
    tabActive: '啟用中', tabPaused: '暫停', tabDone: '已完成', suggested: '推薦', search: '搜尋任務', noMatch: '找不到符合的任務',
    emptyActive: '還沒有任務', emptyPaused: '沒有已暫停的任務', emptyDone: '沒有已完成的任務',
    runNow: '立即執行', openChat: '開啟聊天', share: '分享', pause: '暫停', resume: '繼續', remove: '刪除',
    running: '執行中', creating: '建立中', paused: '已暫停', gaveUp: '連續幾次沒有完成，已暫停', lastFailed: '上次沒有完成', doneAt: '{when} 完成',
    removeTitle: '確定要刪除這項任務嗎？', removeBody: '這項操作無法復原。', cancel: '取消',
    editTitle: '編輯任務', newTitle: '新增任務', emoji: '圖示', name: '任務名稱', prompt: '要做什麼？例如：查今天的天氣，整理成三句話給我。',
    repeat: '重複', date: '日期', time: '時間', save: '儲存', create: '建立',
    never: '永不', hourly: '每小時', daily: '每日', weekdays: '平日', weekly: '每週', monthly: '每月', custom: '自訂',
    customTitle: '自訂', frequency: '頻率', every: '每', onDays: '星期', onDay: '日期', done: '完成', happens: '會執行的時間：{repeat}',
    discardTitle: '要放棄變更嗎？', discardBody: '你改的內容還沒有儲存。', discard: '放棄', keep: '繼續編輯',
    shareTitle: '分享任務', shareBody: '之後的變更、自訂指示和記憶不會分享。', shareName: '拿到連結的人會看到你的帳號名「{name}」。', shareLink: '分享連結', copied: '已複製連結',
    sharedNote: '看過內容再建立，會用你的模型和帳號執行。', sharedNoteBy: '{name} 分享的任務。看過內容再建立，會用你的模型和帳號執行。', owned: '無法添加已擁有的排程',
    started: '開始執行，完成後結果會放進對話', saved: '已儲存', created: '已建立任務', createdNoSearch: '已建立。這個任務看起來要上網查，但還沒有搜尋金鑰，請到設定加入 Tavily 或 TinyFish 的金鑰', needsSearch: '這個任務看起來要上網查，但還沒有搜尋金鑰，請到設定加入 Tavily 或 TinyFish 的金鑰', noSearch: '要讀網址需要搜尋金鑰，請先到設定加入 Tavily 或 TinyFish 的金鑰', pausedNow: '已暫停', resumedNow: '已繼續', removed: '已刪除任務',
    failed: '沒有成功，請再試一次', offline: '連不到伺服器，請再試一次', needAccount: '定時任務要登入雲端帳號，並讓回答在伺服器執行', pausedNoKey: '沒有可以用的金鑰，定時任務已暫停', noKey: '還沒有可以用的模型金鑰，請先到設定加入', past: '這個時間已經過了，請選晚一點的時間',
    needPrompt: '請寫下要做什麼', busy: '正在執行中', noChat: '第一次執行後才會有對話', chatGone: '原對話已刪除', gone: '這個任務已經刪除',
    runAt: '{day} 於 {time}', cardCreate: '已建立', cardUpdate: '已更新', cardPause: '已暫停', cardResume: '已繼續', cardDelete: '已刪除', open: '開啟',
    addShort: '新增', searchShort: '搜尋', filter: '篩選與排序', filterBy: '篩選依據', status: '狀態', all: '全部', sortBy: '排序依據', sortDefault: '預設', sortNext: '下次執行時間', sortUpdated: '最近更新', sortName: '名稱', heroTitle: '排程任務',
    heroText: '時間到了自動執行，關掉頁面也會跑', advanced: '進階', newChat: '每次執行都開新對話', model: '模型', effort: '思考程度', recent: '最近使用', beta: '測試版模型', noModelKey: '這個模型沒有可用的金鑰，請加入金鑰或換一個模型'
  },
  en: {
    entry: 'Scheduled', title: 'Scheduled', back: 'Back', close: 'Close', more: 'More', add: 'New task',
    tabActive: 'Active', tabPaused: 'Paused', tabDone: 'Done', suggested: 'Suggested', search: 'Search tasks', noMatch: 'No task matches',
    emptyActive: 'No tasks yet', emptyPaused: 'No paused tasks', emptyDone: 'No finished tasks',
    runNow: 'Run now', openChat: 'Open chat', share: 'Share', pause: 'Pause', resume: 'Resume', remove: 'Delete',
    running: 'Running', creating: 'Creating', paused: 'Paused', gaveUp: 'Failed several times in a row, paused', lastFailed: 'Last run was not finished', doneAt: 'Done {when}',
    removeTitle: 'Delete this task?', removeBody: 'This cannot be undone.', cancel: 'Cancel',
    editTitle: 'Edit task', newTitle: 'New task', emoji: 'Icon', name: 'Name of the task', prompt: 'What should be done? For example: look up today’s weather and sum it up in three sentences.',
    repeat: 'Repeat', date: 'Date', time: 'Time', save: 'Save', create: 'Create',
    never: 'Never', hourly: 'Hourly', daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly', monthly: 'Monthly', custom: 'Custom',
    customTitle: 'Custom', frequency: 'Frequency', every: 'Every', onDays: 'Days', onDay: 'Day', done: 'Done', happens: 'Runs: {repeat}',
    discardTitle: 'Discard changes?', discardBody: 'What you changed is not saved yet.', discard: 'Discard', keep: 'Keep editing',
    shareTitle: 'Share task', shareBody: 'Later changes, custom instructions and memory are not shared.', shareName: 'Whoever has the link sees your account name, “{name}”.', shareLink: 'Share link', copied: 'Link copied',
    sharedNote: 'Read it before you create it. It runs with your model and account.', sharedNoteBy: 'Shared by {name}. Read it before you create it. It runs with your model and account.', owned: 'You already have this task, so it cannot be added again',
    started: 'Started. The result will be in the chat', saved: 'Saved', created: 'Task created', createdNoSearch: 'Created. This task seems to need the web, but there is no search key yet: add one for Tavily or TinyFish in the settings', needsSearch: 'This task seems to need the web, but there is no search key yet: add one for Tavily or TinyFish in the settings', noSearch: 'Reading an address needs a search key: add one for Tavily or TinyFish in the settings first', pausedNow: 'Paused', resumedNow: 'Resumed', removed: 'Task deleted',
    failed: 'That did not work. Please try again', offline: 'The server could not be reached. Please try again', needAccount: 'Scheduled tasks need a cloud account, with replies made on the server', pausedNoKey: 'No key is left for them, so the scheduled tasks were paused', noKey: 'There is no model key yet. Add one in Settings first', past: 'That time is already past. Choose a later one',
    needPrompt: 'Write down what should be done', busy: 'It is running already', noChat: 'The chat is there after the first run', chatGone: 'The original chat was deleted', gone: 'This task was deleted',
    runAt: '{day} at {time}', cardCreate: 'Created', cardUpdate: 'Updated', cardPause: 'Paused', cardResume: 'Resumed', cardDelete: 'Deleted', open: 'Open',
    addShort: 'New', searchShort: 'Search', filter: 'Filter and sort', filterBy: 'Filter by', status: 'Status', all: 'All', sortBy: 'Sort by', sortDefault: 'Default', sortNext: 'Next run', sortUpdated: 'Last updated', sortName: 'Name', heroTitle: 'Scheduled tasks',
    heroText: 'They run on time, also with the page closed', advanced: 'Advanced', newChat: 'Open a new chat for each run', model: 'Model', effort: 'Thinking', recent: 'Recent', beta: 'Beta models', noModelKey: 'There is no key for this model. Add one or choose another model'
  },
  fr: {
    entry: 'Programmées', title: 'Tâches programmées', back: 'Retour', close: 'Fermer', more: 'Plus', add: 'Nouvelle tâche',
    tabActive: 'Actives', tabPaused: 'En pause', tabDone: 'Terminées', suggested: 'Suggestions', search: 'Rechercher une tâche', noMatch: 'Aucune tâche ne correspond',
    emptyActive: 'Aucune tâche', emptyPaused: 'Aucune tâche en pause', emptyDone: 'Aucune tâche terminée',
    runNow: 'Exécuter maintenant', openChat: 'Ouvrir la conversation', share: 'Partager', pause: 'Mettre en pause', resume: 'Reprendre', remove: 'Supprimer',
    running: 'En cours', creating: 'Création', paused: 'En pause', gaveUp: 'Plusieurs échecs de suite, mise en pause', lastFailed: 'La dernière exécution n’a pas abouti', doneAt: 'Terminée {when}',
    removeTitle: 'Supprimer cette tâche ?', removeBody: 'Cette action est irréversible.', cancel: 'Annuler',
    editTitle: 'Modifier la tâche', newTitle: 'Nouvelle tâche', emoji: 'Icône', name: 'Nom de la tâche', prompt: 'Que faut-il faire ? Par exemple : cherche la météo du jour et résume-la en trois phrases.',
    repeat: 'Répéter', date: 'Date', time: 'Heure', save: 'Enregistrer', create: 'Créer',
    never: 'Jamais', hourly: 'Toutes les heures', daily: 'Chaque jour', weekdays: 'En semaine', weekly: 'Chaque semaine', monthly: 'Chaque mois', custom: 'Personnalisé',
    customTitle: 'Personnalisé', frequency: 'Fréquence', every: 'Intervalle', onDays: 'Jours', onDay: 'Jour du mois', done: 'OK', happens: 'Exécution : {repeat}',
    discardTitle: 'Abandonner les modifications ?', discardBody: 'Vos modifications ne sont pas encore enregistrées.', discard: 'Abandonner', keep: 'Continuer',
    shareTitle: 'Partager la tâche', shareBody: 'Les changements ultérieurs, vos instructions et la mémoire ne sont pas partagés.', shareName: 'Les personnes qui ont le lien voient votre nom de compte, « {name} ».', shareLink: 'Partager le lien', copied: 'Lien copié',
    sharedNote: 'Lisez-la avant de la créer. Elle s’exécute avec votre modèle et votre compte.', sharedNoteBy: 'Partagée par {name}. Lisez-la avant de la créer. Elle s’exécute avec votre modèle et votre compte.', owned: 'Vous avez déjà cette tâche, elle ne peut pas être ajoutée',
    started: 'Lancée. Le résultat sera dans la conversation', saved: 'Enregistré', created: 'Tâche créée', createdNoSearch: 'Créée. Cette tâche semble avoir besoin du web, mais il n’y a pas encore de clé de recherche : ajoutez-en une (Tavily ou TinyFish) dans les réglages', needsSearch: 'Cette tâche semble avoir besoin du web, mais il n’y a pas encore de clé de recherche : ajoutez-en une (Tavily ou TinyFish) dans les réglages', noSearch: 'Lire une adresse demande une clé de recherche : ajoutez-en d’abord une (Tavily ou TinyFish) dans les réglages', pausedNow: 'En pause', resumedNow: 'Reprise', removed: 'Tâche supprimée',
    failed: 'Échec, veuillez réessayer', offline: 'Serveur injoignable, veuillez réessayer', needAccount: 'Les tâches programmées nécessitent un compte cloud et des réponses faites sur le serveur', pausedNoKey: 'Plus aucune clé utilisable : les tâches programmées ont été mises en pause', noKey: 'Aucune clé de modèle pour l’instant. Ajoutez-en une dans les réglages', past: 'Cette heure est déjà passée, choisissez-en une plus tardive',
    needPrompt: 'Indiquez ce qu’il faut faire', busy: 'Déjà en cours', noChat: 'La conversation apparaît après la première exécution', chatGone: 'La conversation d’origine a été supprimée', gone: 'Cette tâche a été supprimée',
    runAt: '{day} à {time}', cardCreate: 'Créée', cardUpdate: 'Modifiée', cardPause: 'En pause', cardResume: 'Reprise', cardDelete: 'Supprimée', open: 'Ouvrir',
    addShort: 'Nouvelle', searchShort: 'Rechercher', filter: 'Filtrer et trier', filterBy: 'Filtrer par', status: 'État', all: 'Toutes', sortBy: 'Trier par', sortDefault: 'Par défaut', sortNext: 'Prochaine exécution', sortUpdated: 'Dernière modification', sortName: 'Nom', heroTitle: 'Tâches programmées',
    heroText: 'Exécutées à l’heure, même page fermée', advanced: 'Avancé', newChat: 'Nouvelle discussion à chaque exécution', model: 'Modèle', effort: 'Réflexion', recent: 'Récents', beta: 'Modèles bêta', noModelKey: 'Aucune clé pour ce modèle. Ajoutez-en une ou choisissez un autre modèle'
  },
  ru: {
    entry: 'Запланированные', title: 'Запланированные', back: 'Назад', close: 'Закрыть', more: 'Ещё', add: 'Новая задача',
    tabActive: 'Активные', tabPaused: 'На паузе', tabDone: 'Готово', suggested: 'Предложения', search: 'Поиск задач', noMatch: 'Ничего не найдено',
    emptyActive: 'Задач пока нет', emptyPaused: 'Нет задач на паузе', emptyDone: 'Нет выполненных задач',
    runNow: 'Запустить сейчас', openChat: 'Открыть чат', share: 'Поделиться', pause: 'Приостановить', resume: 'Возобновить', remove: 'Удалить',
    running: 'Выполняется', creating: 'Создаётся', paused: 'На паузе', gaveUp: 'Несколько неудач подряд, на паузе', lastFailed: 'Последний запуск не завершён', doneAt: 'Выполнено: {when}',
    removeTitle: 'Удалить эту задачу?', removeBody: 'Это нельзя отменить.', cancel: 'Отмена',
    editTitle: 'Изменить задачу', newTitle: 'Новая задача', emoji: 'Значок', name: 'Название задачи', prompt: 'Что нужно сделать? Например: найди погоду на сегодня и изложи её в трёх предложениях.',
    repeat: 'Повтор', date: 'Дата', time: 'Время', save: 'Сохранить', create: 'Создать',
    never: 'Никогда', hourly: 'Каждый час', daily: 'Каждый день', weekdays: 'По будням', weekly: 'Каждую неделю', monthly: 'Каждый месяц', custom: 'Другое',
    customTitle: 'Свой график', frequency: 'Частота', every: 'Интервал', onDays: 'Дни', onDay: 'Число', done: 'Готово', happens: 'Запуск: {repeat}',
    discardTitle: 'Отменить изменения?', discardBody: 'Изменения ещё не сохранены.', discard: 'Отменить', keep: 'Продолжить',
    shareTitle: 'Поделиться задачей', shareBody: 'Дальнейшие изменения, инструкции и память не передаются.', shareName: 'Все, у кого есть ссылка, видят имя вашего аккаунта: «{name}».', shareLink: 'Поделиться ссылкой', copied: 'Ссылка скопирована',
    sharedNote: 'Прочитайте перед созданием. Выполняется с вашей моделью и аккаунтом.', sharedNoteBy: 'Задача от {name}. Прочитайте перед созданием. Выполняется с вашей моделью и аккаунтом.', owned: 'Эта задача у вас уже есть, добавить её нельзя',
    started: 'Запущено. Результат появится в чате', saved: 'Сохранено', created: 'Задача создана', createdNoSearch: 'Создано. Похоже, этой задаче нужен интернет, но ключа для поиска ещё нет: добавьте ключ Tavily или TinyFish в настройках', needsSearch: 'Похоже, этой задаче нужен интернет, но ключа для поиска ещё нет: добавьте ключ Tavily или TinyFish в настройках', noSearch: 'Чтобы читать адреса, нужен ключ поиска: сначала добавьте ключ Tavily или TinyFish в настройках', pausedNow: 'Приостановлено', resumedNow: 'Возобновлено', removed: 'Задача удалена',
    failed: 'Не получилось, попробуйте ещё раз', offline: 'Сервер недоступен, попробуйте ещё раз', needAccount: 'Для запланированных задач нужен облачный аккаунт и ответы на сервере', pausedNoKey: 'Подходящих ключей больше нет, запланированные задачи приостановлены', noKey: 'Ключа модели пока нет. Добавьте его в настройках', past: 'Это время уже прошло, выберите более позднее',
    needPrompt: 'Напишите, что нужно сделать', busy: 'Уже выполняется', noChat: 'Чат появится после первого запуска', chatGone: 'Исходный чат удалён', gone: 'Эта задача удалена',
    runAt: '{day} в {time}', cardCreate: 'Создано', cardUpdate: 'Изменено', cardPause: 'На паузе', cardResume: 'Возобновлено', cardDelete: 'Удалено', open: 'Открыть',
    addShort: 'Новая', searchShort: 'Поиск', filter: 'Фильтр и сортировка', filterBy: 'Фильтр', status: 'Состояние', all: 'Все', sortBy: 'Сортировка', sortDefault: 'По умолчанию', sortNext: 'Следующий запуск', sortUpdated: 'Последнее изменение', sortName: 'Название', heroTitle: 'Задачи по расписанию',
    heroText: 'Выполняются вовремя, даже если страница закрыта', advanced: 'Дополнительно', newChat: 'Новый чат для каждого запуска', model: 'Модель', effort: 'Размышление', recent: 'Недавние', beta: 'Бета-модели', noModelKey: 'Для этой модели нет ключа. Добавьте ключ или выберите другую модель'
  },
  es: {
    entry: 'Programadas', title: 'Tareas programadas', back: 'Atrás', close: 'Cerrar', more: 'Más', add: 'Nueva tarea',
    tabActive: 'Activas', tabPaused: 'En pausa', tabDone: 'Terminadas', suggested: 'Sugerencias', search: 'Buscar tareas', noMatch: 'Ninguna tarea coincide',
    emptyActive: 'Aún no hay tareas', emptyPaused: 'No hay tareas en pausa', emptyDone: 'No hay tareas terminadas',
    runNow: 'Ejecutar ahora', openChat: 'Abrir el chat', share: 'Compartir', pause: 'Pausar', resume: 'Reanudar', remove: 'Eliminar',
    running: 'En curso', creating: 'Creando', paused: 'En pausa', gaveUp: 'Falló varias veces seguidas, en pausa', lastFailed: 'La última vez no se completó', doneAt: 'Terminada: {when}',
    removeTitle: '¿Eliminar esta tarea?', removeBody: 'No se puede deshacer.', cancel: 'Cancelar',
    editTitle: 'Editar tarea', newTitle: 'Nueva tarea', emoji: 'Icono', name: 'Nombre de la tarea', prompt: '¿Qué hay que hacer? Por ejemplo: busca el tiempo de hoy y resúmelo en tres frases.',
    repeat: 'Repetir', date: 'Fecha', time: 'Hora', save: 'Guardar', create: 'Crear',
    never: 'Nunca', hourly: 'Cada hora', daily: 'Cada día', weekdays: 'Entre semana', weekly: 'Cada semana', monthly: 'Cada mes', custom: 'Personalizado',
    customTitle: 'Personalizado', frequency: 'Frecuencia', every: 'Cada', onDays: 'Días', onDay: 'Día del mes', done: 'Listo', happens: 'Se ejecuta: {repeat}',
    discardTitle: '¿Descartar los cambios?', discardBody: 'Lo que cambiaste aún no está guardado.', discard: 'Descartar', keep: 'Seguir editando',
    shareTitle: 'Compartir tarea', shareBody: 'Los cambios posteriores, tus instrucciones y la memoria no se comparten.', shareName: 'Quien tenga el enlace verá el nombre de tu cuenta: «{name}».', shareLink: 'Compartir enlace', copied: 'Enlace copiado',
    sharedNote: 'Léela antes de crearla. Se ejecuta con tu modelo y tu cuenta.', sharedNoteBy: 'Compartida por {name}. Léela antes de crearla. Se ejecuta con tu modelo y tu cuenta.', owned: 'Ya tienes esta tarea, no se puede añadir',
    started: 'En marcha. El resultado estará en el chat', saved: 'Guardado', created: 'Tarea creada', createdNoSearch: 'Creada. Parece que esta tarea necesita la web, pero aún no hay clave de búsqueda: añade una de Tavily o TinyFish en los ajustes', needsSearch: 'Parece que esta tarea necesita la web, pero aún no hay clave de búsqueda: añade una de Tavily o TinyFish en los ajustes', noSearch: 'Leer una dirección necesita una clave de búsqueda: añade antes una de Tavily o TinyFish en los ajustes', pausedNow: 'En pausa', resumedNow: 'Reanudada', removed: 'Tarea eliminada',
    failed: 'No funcionó, inténtalo de nuevo', offline: 'No se pudo conectar con el servidor, inténtalo de nuevo', needAccount: 'Las tareas programadas necesitan una cuenta en la nube y respuestas hechas en el servidor', pausedNoKey: 'Ya no hay ninguna clave para ellas, así que las tareas programadas se han pausado', noKey: 'Aún no hay clave de modelo. Añade una en Ajustes', past: 'Esa hora ya pasó, elige una posterior',
    needPrompt: 'Escribe qué hay que hacer', busy: 'Ya está en curso', noChat: 'El chat aparece tras la primera ejecución', chatGone: 'El chat original se eliminó', gone: 'Esta tarea se eliminó',
    runAt: '{day} a las {time}', cardCreate: 'Creada', cardUpdate: 'Actualizada', cardPause: 'En pausa', cardResume: 'Reanudada', cardDelete: 'Eliminada', open: 'Abrir',
    addShort: 'Nueva', searchShort: 'Buscar', filter: 'Filtrar y ordenar', filterBy: 'Filtrar por', status: 'Estado', all: 'Todas', sortBy: 'Ordenar por', sortDefault: 'Predeterminado', sortNext: 'Próxima ejecución', sortUpdated: 'Última modificación', sortName: 'Nombre', heroTitle: 'Tareas programadas',
    heroText: 'Se ejecutan a su hora, aunque cierres la página', advanced: 'Avanzado', newChat: 'Abrir un chat nuevo en cada ejecución', model: 'Modelo', effort: 'Razonamiento', recent: 'Recientes', beta: 'Modelos beta', noModelKey: 'No hay clave para este modelo. Añade una o elige otro modelo'
  }
};

export const SCHEDULE_TEXT_KEYS = Object.freeze(Object.keys(SCHEDULE_TEXTS.en));

/** The words for `key` in a language, with {names} filled in. @param {string} language @param {string} key @param {Record<string, unknown>} [values] */
export function scheduleText(language, key, values = {}) {
  const table = SCHEDULE_TEXTS[language] || SCHEDULE_TEXTS.en;
  return String(table?.[key] ?? key).replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole));
}
