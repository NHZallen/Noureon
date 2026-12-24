// The words of the picture viewer (picture-viewer.js), in the five languages of the interface.

const WORDS = Object.freeze({
  'zh-TW': { close: '關閉', download: '下載', openPage: '開啟網頁', previous: '上一張', next: '下一張', ask: '想問這張圖片什麼？', add: '加入圖片或影片', camera: '相機', picture: '圖片', video: '影片', send: '送出', remove: '移除' },
  en: { close: 'Close', download: 'Download', openPage: 'Open the page', previous: 'Previous', next: 'Next', ask: 'Ask about this picture', add: 'Add a picture or a video', camera: 'Camera', picture: 'Picture', video: 'Video', send: 'Send', remove: 'Remove' },
  fr: { close: 'Fermer', download: 'Télécharger', openPage: 'Ouvrir la page', previous: 'Précédente', next: 'Suivante', ask: 'Une question sur l’image ?', add: 'Ajouter une image ou une vidéo', camera: 'Appareil photo', picture: 'Image', video: 'Vidéo', send: 'Envoyer', remove: 'Retirer' },
  ru: { close: 'Закрыть', download: 'Скачать', openPage: 'Открыть страницу', previous: 'Назад', next: 'Вперёд', ask: 'Спросить об изображении', add: 'Добавить фото или видео', camera: 'Камера', picture: 'Изображение', video: 'Видео', send: 'Отправить', remove: 'Убрать' },
  es: { close: 'Cerrar', download: 'Descargar', openPage: 'Abrir la página', previous: 'Anterior', next: 'Siguiente', ask: 'Pregunta sobre la imagen', add: 'Añadir una imagen o un vídeo', camera: 'Cámara', picture: 'Imagen', video: 'Vídeo', send: 'Enviar', remove: 'Quitar' }
});

export const getViewerWords = (language) => WORDS[language] || WORDS['zh-TW'];
