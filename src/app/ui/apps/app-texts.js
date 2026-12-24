// The words the page itself adds to an app in an answer (everything else in it is written by the model, in the language of the answer).

const TEXTS = Object.freeze({
  'zh-TW': {
    making: '互動面板製作中…', failed: '這個互動面板沒有做成功。', stopped: '剛才那一步沒有成功，已回到上一步。', remove: '刪除', move: '移動',
    monthBefore: '上個月', monthAfter: '下個月', typeValue: '點一下可以輸入數字'
  },
  en: {
    making: 'Making an interactive panel…', failed: 'This interactive panel did not work out.', stopped: 'That step did not work, so it was taken back.', remove: 'Remove', move: 'Move',
    monthBefore: 'Previous month', monthAfter: 'Next month', typeValue: 'Tap to type a number'
  },
  fr: {
    making: 'Création du panneau interactif…', failed: 'Ce panneau interactif n’a pas abouti.', stopped: 'Cette action a échoué, elle a été annulée.', remove: 'Supprimer', move: 'Déplacer',
    monthBefore: 'Mois précédent', monthAfter: 'Mois suivant', typeValue: 'Toucher pour saisir un nombre'
  },
  ru: {
    making: 'Создаётся интерактивная панель…', failed: 'Эта интерактивная панель не получилась.', stopped: 'Это действие не удалось и было отменено.', remove: 'Удалить', move: 'Переместить',
    monthBefore: 'Предыдущий месяц', monthAfter: 'Следующий месяц', typeValue: 'Нажмите, чтобы ввести число'
  },
  es: {
    making: 'Creando el panel interactivo…', failed: 'Este panel interactivo no salió bien.', stopped: 'Ese paso falló y se ha deshecho.', remove: 'Eliminar', move: 'Mover',
    monthBefore: 'Mes anterior', monthAfter: 'Mes siguiente', typeValue: 'Toca para escribir un número'
  }
});

export const getAppTexts = (language) => TEXTS[language] || TEXTS['zh-TW'];
