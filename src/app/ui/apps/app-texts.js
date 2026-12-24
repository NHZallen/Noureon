// What the page says where an interactive panel is being made, before the panels themselves are loaded. Everything else the page adds to one: app-words-of-page.js.

const TEXTS = Object.freeze({
  'zh-TW': { making: '互動面板製作中', plan: '先寫計算', failed: '這個互動面板沒有做成功。' },
  en: { making: 'Making an interactive panel', plan: 'Working out the numbers', failed: 'This interactive panel did not work out.' },
  fr: { making: 'Création du panneau interactif', plan: 'Préparation des calculs', failed: 'Ce panneau interactif n’a pas abouti.' },
  ru: { making: 'Создаётся интерактивная панель', plan: 'Подготовка расчётов', failed: 'Эта интерактивная панель не получилась.' },
  es: { making: 'Creando el panel interactivo', plan: 'Preparando los cálculos', failed: 'Este panel interactivo no salió bien.' }
});

export const getAppTexts = (language) => TEXTS[language] || TEXTS['zh-TW'];
