export function getCouncilRuntimeTexts(uiLanguage) {
  if (uiLanguage === 'en') {
    return {
      visualOnly: 'visual participants',
      skipped: 'skipped',
      noVisionParticipants: 'At least one participant model must support images for this council request',
      skippedVisualReason: 'Skipped because this model does not support the attached image/video',
      sharedSearch: 'Shared search packet',
      searchRunning: 'Searching once for shared council context',
      searchDone: 'Shared search packet ready',
      searchFailed: 'Shared search failed; continuing without it',
      firstRound: 'Council members are thinking',
      deliberation: 'Council members are revising',
      synthesis: 'Synthesizer is combining the council',
      completed: 'Council completed',
      pending: 'Waiting',
      running: 'Thinking',
      done: 'Done',
      failed: 'Failed',
      skippedStatus: 'Skipped', exitModel: 'Leave', exited: 'Left',
      activeVisionNote: 'Only image-capable members will answer this image request.',
      comparisonToggle: 'Summarize agreements and differences', comparisonTitle: 'Agreements and differences', synthesisFailed: 'The members of the council answered, but the synthesizer {model} could not finish: {reason}\n\nHere is what each of them said.',
      retrying: 'Retrying once',
      councilLocked: 'Council is running; settings are locked until this reply finishes.',
      searchManualNotice: 'Council doesn\'t search the web on its own.',
      searchManualAction: 'Turn on Search',
      searchEnabledNote: 'Search is on: the council will use one shared search packet.'
    };
  }
  if (uiLanguage === 'fr') {
    return {
      visualOnly: 'participants visuels',
      skipped: 'ignoré',
      noVisionParticipants: 'Au moins un modèle participant doit prendre en charge les images pour cette demande du conseil',
      skippedVisualReason: 'Ignoré car ce modèle ne prend pas en charge l’image ou la vidéo jointe',
      sharedSearch: 'Paquet de recherche partagé',
      searchRunning: 'Recherche unique pour le contexte commun du conseil',
      searchDone: 'Paquet de recherche partagé prêt',
      searchFailed: 'La recherche partagée a échoué ; poursuite sans celle-ci',
      firstRound: 'Les membres du conseil réfléchissent',
      deliberation: 'Les membres du conseil révisent',
      synthesis: 'Le modèle de synthèse combine le conseil',
      completed: 'Conseil terminé',
      pending: 'En attente',
      running: 'Réflexion',
      done: 'Terminé',
      failed: 'Échec',
      skippedStatus: 'Ignoré', exitModel: 'Quitter', exited: 'Parti',
      activeVisionNote: 'Seuls les membres compatibles avec les images répondront à cette demande.',
      comparisonToggle: 'Résumer les accords et les différences',
      comparisonTitle: 'Accords et différences',
      synthesisFailed: 'Les membres du conseil ont répondu, mais le modèle de synthèse {model} n’a pas pu conclure : {reason}\n\nVoici leurs avis.',
      retrying: 'Nouvelle tentative',
      councilLocked: 'Le conseil est en cours ; les réglages sont verrouillés jusqu’à la fin de cette réponse.',
      searchManualNotice: 'Le conseil n’active pas la recherche seul.',
      searchManualAction: 'Activer',
      searchEnabledNote: 'La recherche est activée : le conseil utilisera un paquet de recherche partagé.'
    };
  }
  if (uiLanguage === 'ru') {
    return {
      visualOnly: 'участники с поддержкой изображений', skipped: 'пропущено',
      noVisionParticipants: 'Для этого запроса хотя бы одна модель-участник должна поддерживать изображения',
      skippedVisualReason: 'Пропущено: модель не поддерживает прикреплённое изображение или видео',
      sharedSearch: 'Общие результаты поиска', searchRunning: 'Выполняется общий поиск для совета',
      searchDone: 'Общие результаты поиска готовы', searchFailed: 'Общий поиск не удался; продолжаем без него',
      firstRound: 'Участники совета обдумывают ответ', deliberation: 'Участники совета уточняют ответы',
      synthesis: 'Итоговая модель объединяет ответы', completed: 'Работа совета завершена',
      pending: 'Ожидание', running: 'Обдумывание', done: 'Готово', failed: 'Ошибка', skippedStatus: 'Пропущено', exitModel: 'Выйти', exited: 'Вышел',
      activeVisionNote: 'На запрос с изображением ответят только модели, которые поддерживают изображения.',
      comparisonToggle: 'Обобщить совпадения и различия', comparisonTitle: 'Совпадения и различия', synthesisFailed: 'Участники совета ответили, но итоговая модель {model} не смогла подвести итог: {reason}\n\nНиже ответы участников.', retrying: 'Повторная попытка',
      councilLocked: 'Совет работает; настройки будут доступны после завершения ответа.',
      searchManualNotice: 'Совет не ищет в интернете сам.',
      searchManualAction: 'Включить поиск',
      searchEnabledNote: 'Поиск включён: совет будет использовать общие результаты поиска.'
    };
  }
  if (uiLanguage === 'es') {
    return {
      visualOnly: 'participantes con visión', skipped: 'omitido',
      noVisionParticipants: 'Al menos un modelo participante debe admitir imágenes para esta solicitud',
      skippedVisualReason: 'Omitido porque este modelo no admite la imagen o el vídeo adjuntos',
      sharedSearch: 'Resultados de búsqueda compartidos', searchRunning: 'Buscando contexto compartido para el consejo',
      searchDone: 'Los resultados de búsqueda compartidos están listos', searchFailed: 'La búsqueda compartida falló; se continuará sin ella',
      firstRound: 'Los miembros del consejo están reflexionando', deliberation: 'Los miembros del consejo están revisando',
      synthesis: 'El modelo de síntesis está combinando las respuestas', completed: 'Consejo completado',
      pending: 'En espera', running: 'Reflexionando', done: 'Listo', failed: 'Error', skippedStatus: 'Omitido', exitModel: 'Salir', exited: 'Salió',
      activeVisionNote: 'Solo los miembros compatibles con imágenes responderán a esta solicitud.',
      comparisonToggle: 'Resumir coincidencias y diferencias', comparisonTitle: 'Coincidencias y diferencias', synthesisFailed: 'Los miembros del consejo respondieron, pero el modelo de síntesis {model} no pudo terminar: {reason}\n\nEstas son sus respuestas.', retrying: 'Reintentando',
      councilLocked: 'El consejo está trabajando; la configuración se desbloqueará al terminar la respuesta.',
      searchManualNotice: 'El consejo no busca en la web por sí solo.',
      searchManualAction: 'Activar búsqueda',
      searchEnabledNote: 'La búsqueda está activada: el consejo utilizará resultados compartidos.'
    };
  }
  return {
    visualOnly: '支援圖片的成員',
    skipped: '已略過',
    noVisionParticipants: '這次理事會請求至少需要一個支援圖片的參與模型',
    skippedVisualReason: '此模型不支援目前附加的圖片或影片，已略過',
    sharedSearch: '理事會共用搜尋資料包',
    searchRunning: '正在為理事會建立共用搜尋資料',
    searchDone: '理事會共用搜尋資料已就緒',
    searchFailed: '共用搜尋失敗，將不使用搜尋資料繼續',
    firstRound: '理事會成員正在思考',
    deliberation: '理事會成員正在修正',
    synthesis: '統整模型正在整合理事會結果',
    completed: '理事會已完成',
    pending: '等待中',
    running: '思考中',
    done: '完成',
    failed: '失敗',
    skippedStatus: '已略過', exitModel: '退出', exited: '已退出',
    activeVisionNote: '只有支援圖片的成員會回覆這次圖片請求。',
    comparisonToggle: '整理共識與差異', comparisonTitle: '共識與差異整理', synthesisFailed: '理事會成員都回答了，但統整模型 {model} 沒能完成統整：{reason}\n\n以下是各成員的看法。',
    retrying: '正在重試一次',
    councilLocked: '理事會正在執行，這次回覆完成前設定會暫時鎖定。',
    searchManualNotice: '理事會不會自動搜尋網路。',
    searchManualAction: '開啟搜尋',
    searchEnabledNote: '搜尋已開啟：理事會會使用一份共用搜尋資料包。'
  };
}
