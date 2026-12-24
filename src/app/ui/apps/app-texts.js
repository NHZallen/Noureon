// The words the page itself adds to an app in an answer (everything else in it is written by the model, in the language of the answer).

const TEXTS = Object.freeze({
  'zh-TW': {
    making: '互動內容製作中…', failed: '這段互動內容沒有做成功。', stopped: '剛才那一步出了問題，畫面停在出錯之前。', remove: '刪除', move: '移動',
    monthBefore: '上個月', monthAfter: '下個月', typeValue: '點一下可以輸入數字'
  },
  en: {
    making: 'Making something interactive…', failed: 'This interactive part did not work out.', stopped: 'That last step went wrong. This is how it was just before.', remove: 'Remove', move: 'Move',
    monthBefore: 'Previous month', monthAfter: 'Next month', typeValue: 'Tap to type a number'
  },
  fr: {
    making: 'Création du contenu interactif…', failed: 'Cette partie interactive n’a pas abouti.', stopped: 'La dernière action a échoué. Voici l’état juste avant.', remove: 'Supprimer', move: 'Déplacer',
    monthBefore: 'Mois précédent', monthAfter: 'Mois suivant', typeValue: 'Toucher pour saisir un nombre'
  },
  ru: {
    making: 'Создаётся интерактивный блок…', failed: 'Этот интерактивный блок не получился.', stopped: 'Последнее действие не удалось. Показано состояние до ошибки.', remove: 'Удалить', move: 'Переместить',
    monthBefore: 'Предыдущий месяц', monthAfter: 'Следующий месяц', typeValue: 'Нажмите, чтобы ввести число'
  },
  es: {
    making: 'Creando contenido interactivo…', failed: 'Esta parte interactiva no salió bien.', stopped: 'El último paso falló. Así estaba justo antes.', remove: 'Eliminar', move: 'Mover',
    monthBefore: 'Mes anterior', monthAfter: 'Mes siguiente', typeValue: 'Toca para escribir un número'
  }
});

export const getAppTexts = (language) => TEXTS[language] || TEXTS['zh-TW'];
