// The names of the design templates, in the five languages, and which there are: what the button in the message box says. What each template is stands in design-presets.js and document-presets.js,
// which are large and are loaded with what makes or shows a design.

const t = (zhTW, en, fr, ru, es) => Object.freeze({ 'zh-TW': zhTW, en, fr, ru, es });

/** Slides. */
export const DESIGN_PRESET_NAMES = Object.freeze({
  keynote: t('發表會', 'Launch', 'Lancement', 'Запуск', 'Lanzamiento'),
  whitespace: t('留白', 'Whitespace', 'Épuré', 'Простор', 'Espacio'),
  consulting: t('顧問報告', 'Consulting', 'Conseil', 'Консалтинг', 'Consultoría'),
  swiss: t('瑞士網格', 'Swiss Grid', 'Grille suisse', 'Швейцарская сетка', 'Retícula suiza'),
  editorial: t('雜誌編輯', 'Editorial', 'Éditorial', 'Журнальный', 'Editorial'),
  softlight: t('柔光募資', 'Soft Glow', 'Halo doux', 'Мягкое свечение', 'Brillo suave'),
  ainative: t('AI 原生', 'AI Native', 'IA native', 'ИИ-стиль', 'IA nativa'),
  poster: t('大字海報', 'Poster', 'Affiche', 'Плакат', 'Póster'),
  neon: t('螢光提案', 'Neon', 'Néon', 'Неон', 'Neón'),
  noir: t('黑白極簡', 'Noir', 'Noir et blanc', 'Чёрно-белый', 'Blanco y negro'),
  readout: t('研究筆記', 'Research Notes', 'Carnet de recherche', 'Исследование', 'Cuaderno de investigación'),
  lecture: t('學術講堂', 'Lecture', 'Cours magistral', 'Лекция', 'Clase magistral'),
  material: t('活潑色調', 'Tonal Play', 'Tons vifs', 'Яркие тона', 'Tonos vivos'),
  bauhaus: t('幾何色塊', 'Geometric Blocks', 'Blocs géométriques', 'Геометрия', 'Bloques geométricos'),
  classic: t('文藝典雅', 'Classic', 'Classique', 'Классика', 'Clásico'),
  humane: t('溫暖人文', 'Warm Humanist', 'Chaleureux', 'Тёплый', 'Cálido'),
  playful: t('童趣圓體', 'Playful', 'Ludique', 'Игривый', 'Divertido'),
  carbon: t('科技規格', 'Tech Spec', 'Fiche technique', 'Техспецификация', 'Ficha técnica'),
  brandbook: t('品牌手冊', 'Brand Book', 'Charte de marque', 'Брендбук', 'Manual de marca'),
  office: t('通用相容', 'Compatible', 'Compatible', 'Совместимый', 'Compatible')
});

/** Word and PDF. */
export const DOCUMENT_PRESET_NAMES = Object.freeze({
  standard: t('標準', 'Standard', 'Standard', 'Стандартный', 'Estándar'),
  elegant: t('典雅', 'Elegant', 'Élégant', 'Элегантный', 'Elegante'),
  lines: t('線條', 'Lines', 'Filets', 'Линии', 'Líneas'),
  monochrome: t('黑白', 'Monochrome', 'Noir et blanc', 'Чёрно-белый', 'Blanco y negro'),
  spearmint: t('薄荷', 'Spearmint', 'Menthe', 'Мята', 'Menta'),
  geometric: t('幾何', 'Geometric', 'Géométrique', 'Геометрия', 'Geométrico'),
  swiss: t('瑞士', 'Swiss', 'Suisse', 'Швейцарский', 'Suizo'),
  academic: t('學術', 'Academic', 'Académique', 'Академический', 'Académico'),
  technical: t('技術', 'Technical', 'Technique', 'Технический', 'Técnico')
});

/** The name of a template in the language of the screen (English when it has none for it). */
export const presetName = (names, language) => names?.[language] || names?.en || '';
