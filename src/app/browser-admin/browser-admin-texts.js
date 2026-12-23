// The words of the page where the owner of the service looks after the browser agent (browser-admin-page.js), in the five languages.

export const BROWSER_ADMIN_TEXTS = {
  'zh-TW': {
    title: '瀏覽器代理管理', failed: '操作失敗，請稍後再試。',
    stopTitle: '停止所有瀏覽器', stopDesc: '立即關閉所有人正在跑的瀏覽器並釋放連接埠。', stopAll: '全部停止', sure: '確定？再按一次', stopped: '已停止 {n} 個瀏覽器。',
    codesTitle: '產生邀請碼', codesDesc: '給還沒有名額的人；每組只能用一次。', make: '產生 {n} 組', copy: '複製', copied: '已複製',
    peopleTitle: '使用者與邀請關係', peopleDesc: '誰在使用、由誰邀請。收回後立刻不能使用，還沒送出的邀請碼會失效，也不能用別人的邀請碼再進來。',
    nobody: '還沒有人用邀請碼加入。', noEmail: '沒有信箱的帳號', invitedBy: '由 {who} 邀請', invitedByAdmin: '管理員的邀請碼', invitedCount: '往下邀請了 {n} 人', isRevoked: '已收回', isFixed: '由伺服器設定指定',
    revoke: '收回', revokeSure: '確定收回', revokeOne: '只收回這個人', revokeBranch: '連同往下的 {n} 人', cancel: '取消', revoked: '已收回 {n} 人的權限。', restore: '恢復', restored: '已恢復權限。'
  },
  en: {
    title: 'Browser agent admin', failed: 'That did not work. Please try again later.',
    stopTitle: 'Stop every browser', stopDesc: 'Closes every browser that is running for anyone and frees the ports.', stopAll: 'Stop all', sure: 'Sure? Press again', stopped: '{n} browser(s) stopped.',
    codesTitle: 'Make invite codes', codesDesc: 'For people who have no place yet; each code works once.', make: 'Make {n}', copy: 'Copy', copied: 'Copied',
    peopleTitle: 'People and invitations', peopleDesc: 'Who uses it and who invited them. Taking access back works at once: their unsent codes stop working, and another person’s code does not let them in again.',
    nobody: 'Nobody has joined with a code yet.', noEmail: 'Account without an email', invitedBy: 'Invited by {who}', invitedByAdmin: 'Code from an admin', invitedCount: '{n} came in through them', isRevoked: 'Access taken back', isFixed: 'Named in the server settings',
    revoke: 'Take back', revokeSure: 'Yes, take back', revokeOne: 'Only this person', revokeBranch: 'Also the {n} below', cancel: 'Cancel', revoked: 'Access taken back from {n}.', restore: 'Give back', restored: 'Access given back.'
  },
  fr: {
    title: 'Administration de l’agent navigateur', failed: 'Échec. Réessayez plus tard.',
    stopTitle: 'Arrêter tous les navigateurs', stopDesc: 'Ferme tous les navigateurs en cours pour tout le monde et libère les ports.', stopAll: 'Tout arrêter', sure: 'Sûr ? Appuyez encore', stopped: '{n} navigateur(s) arrêté(s).',
    codesTitle: 'Créer des codes d’invitation', codesDesc: 'Pour les personnes qui n’ont pas encore de place ; chaque code ne sert qu’une fois.', make: 'Créer {n}', copy: 'Copier', copied: 'Copié',
    peopleTitle: 'Personnes et invitations', peopleDesc: 'Qui l’utilise et qui les a invités. Le retrait est immédiat : leurs codes non envoyés ne fonctionnent plus et le code d’une autre personne ne les laisse pas revenir.',
    nobody: 'Personne ne s’est encore inscrit avec un code.', noEmail: 'Compte sans e-mail', invitedBy: 'Invité par {who}', invitedByAdmin: 'Code d’un administrateur', invitedCount: '{n} arrivé(s) par cette personne', isRevoked: 'Accès retiré', isFixed: 'Défini dans les réglages du serveur',
    revoke: 'Retirer', revokeSure: 'Oui, retirer', revokeOne: 'Seulement cette personne', revokeBranch: 'Avec les {n} en dessous', cancel: 'Annuler', revoked: 'Accès retiré à {n} personne(s).', restore: 'Rétablir', restored: 'Accès rétabli.'
  },
  ru: {
    title: 'Управление браузерным агентом', failed: 'Не получилось. Попробуйте позже.',
    stopTitle: 'Остановить все браузеры', stopDesc: 'Закрывает все запущенные у всех браузеры и освобождает порты.', stopAll: 'Остановить все', sure: 'Точно? Нажмите ещё раз', stopped: 'Остановлено браузеров: {n}.',
    codesTitle: 'Создать коды приглашения', codesDesc: 'Для тех, у кого ещё нет места; каждый код работает один раз.', make: 'Создать {n}', copy: 'Копировать', copied: 'Скопировано',
    peopleTitle: 'Люди и приглашения', peopleDesc: 'Кто пользуется и кто их пригласил. Доступ отзывается сразу: неотправленные коды перестают работать, а чужой код не вернёт доступ.',
    nobody: 'По коду ещё никто не присоединился.', noEmail: 'Аккаунт без почты', invitedBy: 'Пригласил(а) {who}', invitedByAdmin: 'Код от администратора', invitedCount: 'Пришло через этого человека: {n}', isRevoked: 'Доступ отозван', isFixed: 'Задано в настройках сервера',
    revoke: 'Отозвать', revokeSure: 'Да, отозвать', revokeOne: 'Только у этого человека', revokeBranch: 'И у приглашённых ниже ({n})', cancel: 'Отмена', revoked: 'Доступ отозван, человек: {n}.', restore: 'Вернуть', restored: 'Доступ возвращён.'
  },
  es: {
    title: 'Administración del agente de navegador', failed: 'No funcionó. Inténtalo más tarde.',
    stopTitle: 'Detener todos los navegadores', stopDesc: 'Cierra todos los navegadores en marcha de cualquier persona y libera los puertos.', stopAll: 'Detener todo', sure: '¿Seguro? Pulsa otra vez', stopped: '{n} navegador(es) detenido(s).',
    codesTitle: 'Crear códigos de invitación', codesDesc: 'Para quien aún no tiene plaza; cada código sirve una vez.', make: 'Crear {n}', copy: 'Copiar', copied: 'Copiado',
    peopleTitle: 'Personas e invitaciones', peopleDesc: 'Quién lo usa y quién lo invitó. Al retirar el acceso deja de funcionar al momento: sus códigos sin enviar se anulan y el código de otra persona no le deja volver a entrar.',
    nobody: 'Nadie se ha unido todavía con un código.', noEmail: 'Cuenta sin correo', invitedBy: 'Con invitación de {who}', invitedByAdmin: 'Código de un administrador', invitedCount: '{n} llegaron a través de esta persona', isRevoked: 'Acceso retirado', isFixed: 'Definido en los ajustes del servidor',
    revoke: 'Retirar', revokeSure: 'Sí, retirar', revokeOne: 'Solo a esta persona', revokeBranch: 'También a los {n} de abajo', cancel: 'Cancelar', revoked: 'Acceso retirado a {n} persona(s).', restore: 'Devolver', restored: 'Acceso devuelto.'
  }
};

export const browserAdminText = (language, key, values = {}) => String((BROWSER_ADMIN_TEXTS[language] || BROWSER_ADMIN_TEXTS.en)[key] ?? BROWSER_ADMIN_TEXTS.en[key] ?? key)
  .replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
