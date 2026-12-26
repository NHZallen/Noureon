// The words of the "models a text model may call" tab of the settings, in the app's five languages. {name} placeholders are filled by toolModelText.

export const TOOL_MODEL_TEXTS = Object.freeze({
  'zh-TW': {
    nav: '可呼叫的模型',
    imageTitle: '圖片生成',
    imageDesc: '文字模型想畫圖時使用',
    imageNone: '不使用',
    needsKey: '需要 {provider} 金鑰',
    note: '提示詞與參考圖會送到這個模型'
  },
  en: {
    nav: 'Models it can call',
    imageTitle: 'Image generation',
    imageDesc: 'Used when a text model wants to draw',
    imageNone: 'Not used',
    needsKey: 'Needs a {provider} key',
    note: 'The prompt and reference pictures go to this model'
  },
  fr: {
    nav: 'Modèles appelables',
    imageTitle: 'Génération d’images',
    imageDesc: 'Utilisé quand un modèle de texte veut dessiner',
    imageNone: 'Non utilisé',
    needsKey: 'Nécessite une clé {provider}',
    note: 'La consigne et les images de référence sont envoyées à ce modèle'
  },
  ru: {
    nav: 'Вызываемые модели',
    imageTitle: 'Создание изображений',
    imageDesc: 'Когда текстовая модель хочет нарисовать',
    imageNone: 'Не использовать',
    needsKey: 'Нужен ключ {provider}',
    note: 'Запрос и образцы отправляются этой модели'
  },
  es: {
    nav: 'Modelos que puede llamar',
    imageTitle: 'Generación de imágenes',
    imageDesc: 'Se usa cuando un modelo de texto quiere dibujar',
    imageNone: 'No usar',
    needsKey: 'Necesita una clave de {provider}',
    note: 'La indicación y las imágenes de referencia se envían a este modelo'
  }
});

export function toolModelText(language, key, values = {}) {
  const table = TOOL_MODEL_TEXTS[language] || TOOL_MODEL_TEXTS.en;
  const template = table[key] ?? TOOL_MODEL_TEXTS.en[key] ?? key;
  return String(template).replace(/\{(\w+)\}/g, (match, name) => (values[name] === undefined ? match : String(values[name])));
}
