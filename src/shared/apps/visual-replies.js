// How much an answer shows besides text (Settings → Personalization, 「視覺化回覆」): 'default', the model decides, or 'concise', text first.
export const VISUAL_REPLIES = Object.freeze(['default', 'concise']);
export const normalizeVisualReplies = (value) => (value === 'concise' ? 'concise' : 'default');
