// The words the page itself adds to an app in an answer (everything else in it is written by the model, in the language of the answer). Loaded with the first app.

import { getAppTexts } from './app-texts.js';

const TEXTS = Object.freeze({
  'zh-TW': {
    close: '關閉', previous: '往前', next: '往後', openPage: '看原網頁', source: '來源',
    again: '重做', stopped: '剛才那一步沒有成功，已回到上一步。', remove: '刪除', move: '移動',
    monthBefore: '上個月', monthAfter: '下個月', typeValue: '點一下可以輸入數字',
    steps: { title: '寫標題', words: '寫文字', drawing: '畫圖', chart: '畫圖表', table: '排表格', slider: '做滑桿', options: '做選項', figures: '放數字', buttons: '放按鈕', board: '排格子', pictures: '放圖片', mend: '修正一個錯誤', check: '檢查一遍' }
  },
  en: {
    close: 'Close', previous: 'Previous', next: 'Next', openPage: 'Open page', source: 'Source',
    again: 'Try again', stopped: 'That step did not work, so it was taken back.', remove: 'Remove', move: 'Move',
    monthBefore: 'Previous month', monthAfter: 'Next month', typeValue: 'Tap to type a number',
    steps: { title: 'Writing the title', words: 'Writing the words', drawing: 'Drawing', chart: 'Drawing the chart', table: 'Laying out the table', slider: 'Adding a slider', options: 'Adding the options', figures: 'Filling in the figures', buttons: 'Adding the buttons', board: 'Laying out the board', pictures: 'Placing the pictures', mend: 'Putting a mistake right', check: 'Checking it over' }
  },
  fr: {
    close: 'Fermer', previous: 'Précédent', next: 'Suivant', openPage: 'Voir la page', source: 'Source',
    again: 'Réessayer', stopped: 'Cette action a échoué, elle a été annulée.', remove: 'Supprimer', move: 'Déplacer',
    monthBefore: 'Mois précédent', monthAfter: 'Mois suivant', typeValue: 'Toucher pour saisir un nombre',
    steps: { title: 'Rédaction du titre', words: 'Rédaction du texte', drawing: 'Dessin en cours', chart: 'Tracé du graphique', table: 'Mise en place du tableau', slider: 'Ajout d’un curseur', options: 'Ajout des options', figures: 'Ajout des chiffres', buttons: 'Ajout des boutons', board: 'Mise en place de la grille', pictures: 'Ajout des images', mend: 'Correction d’une erreur', check: 'Dernière vérification' }
  },
  ru: {
    close: 'Закрыть', previous: 'Назад', next: 'Вперёд', openPage: 'Открыть сайт', source: 'Источник',
    again: 'Повторить', stopped: 'Это действие не удалось и было отменено.', remove: 'Удалить', move: 'Переместить',
    monthBefore: 'Предыдущий месяц', monthAfter: 'Следующий месяц', typeValue: 'Нажмите, чтобы ввести число',
    steps: { title: 'Заголовок', words: 'Текст', drawing: 'Рисунок', chart: 'Диаграмма', table: 'Таблица', slider: 'Ползунок', options: 'Варианты выбора', figures: 'Цифры', buttons: 'Кнопки', board: 'Поле', pictures: 'Изображения', mend: 'Исправление ошибки', check: 'Последняя проверка' }
  },
  es: {
    close: 'Cerrar', previous: 'Anterior', next: 'Siguiente', openPage: 'Ver la página', source: 'Fuente',
    again: 'Reintentar', stopped: 'Ese paso falló y se ha deshecho.', remove: 'Eliminar', move: 'Mover',
    monthBefore: 'Mes anterior', monthAfter: 'Mes siguiente', typeValue: 'Toca para escribir un número',
    steps: { title: 'Escribiendo el título', words: 'Escribiendo el texto', drawing: 'Dibujando', chart: 'Trazando el gráfico', table: 'Montando la tabla', slider: 'Añadiendo un control deslizante', options: 'Añadiendo las opciones', figures: 'Poniendo las cifras', buttons: 'Añadiendo los botones', board: 'Montando el tablero', pictures: 'Colocando las imágenes', mend: 'Corrigiendo un error', check: 'Última revisión' }
  }
});

/** What a model is doing when it is at an element, by the name of the element. One that only holds others says nothing new. */
const STEP_OF = Object.freeze({
  Title: 'title', Heading: 'title', Text: 'words', Badge: 'words', Points: 'words', Timeline: 'words', Icon: 'words', Compare: 'table', Table: 'table',
  Draw: 'drawing', Group: 'drawing', Circle: 'drawing', Ellipse: 'drawing', Rect: 'drawing', Line: 'drawing', Path: 'drawing', Poly: 'drawing', Polyline: 'drawing', Label: 'drawing', Chart: 'chart',
  Slider: 'slider', Stepper: 'options', Choice: 'options', Select: 'options', Field: 'options', Check: 'options', Calendar: 'options', Order: 'options',
  Big: 'figures', Item: 'figures', Bar: 'figures', Ring: 'figures', Share: 'figures', Steps: 'figures', Button: 'buttons', Tile: 'buttons', Grid: 'board', Cell: 'board',
  Photo: 'pictures', Media: 'pictures', Gallery: 'pictures'
});
export const stepAt = (name) => (Object.hasOwn(STEP_OF, name) ? STEP_OF[name] : '');

/** All of them, those of app-texts.js too. */
export const getPageWords = (language) => { const more = TEXTS[language] || TEXTS['zh-TW']; const first = getAppTexts(language); return { ...first, ...more, steps: { plan: first.plan, ...more.steps } }; };
