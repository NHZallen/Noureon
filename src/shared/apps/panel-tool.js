// The interactive panels as a tool (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §28): a model that can call tools is told in a few lines that it can put a panel in its
// answer, and asks for the whole guide (app-guidance.js, some 12,000 letters) when it is going to make one. With the guide in every request DeepSeek V4.1 Flash thought ten times as long
// before the first word, about a word it was asked to explain as well, and made panels nobody needed. The loader has the shape of the loader of skills (src/data/skill-tool.js), for the
// page and the server.

import { WHEN, getVisualReplyGuidance } from './app-guidance.js';
import { normalizeVisualReplies } from './visual-replies.js';

export const PANEL_GUIDE_TOOL = Object.freeze({
  name: 'panel_guide',
  description: 'How to write an interactive panel (a small working app) in your answer: the format, the building blocks, the photos. Call it once, before the first word of the answer, when the answer will hold a panel. It answers at once.',
  parameters: Object.freeze({
    type: 'object',
    properties: { idea: { type: 'string', maxLength: 200, description: 'In a few words, what the panel will do.' } }
  })
});

const hint = ({ mode, pictures }) => `# Interactive panels
Your answer can hold small working apps, made by you for this one person: a bill to split, a calculator, a quiz, a planner, a timer, a game, a simulation, a comparison to play with, a drawing that moves${pictures ? ', a list of places or things with their photos' : ''}.
${WHEN[mode]}${pictures ? '\nAsked about something that can be seen (places, animals, plants, dishes, works of art, buildings, products), show it with photos from the web: that is a panel too.' : ''}
You do not know yet how a panel is written. When your answer will hold one, call \`panel_guide\` before you write anything: it tells you how. Decide it at once, and leave the working out for after the guide. When it will hold none, just answer, and do not speak of panels.`;

/** `mode`: the setting 「視覺化回覆」; `pictures`: the person has a search key to find photos with. */
export function createPanelLoader({ mode = 'default', pictures = false, today = new Date() } = {}) {
  const chosen = normalizeVisualReplies(mode);
  let given = false;
  return {
    list: [],
    used: 0,
    instruction: [chosen === 'concise' ? getVisualReplyGuidance({ mode: chosen }) : '', hint({ mode: chosen, pictures })].filter(Boolean).join('\n\n'),
    get tools() { return given ? [] : [PANEL_GUIDE_TOOL]; },
    handles: (name) => name === PANEL_GUIDE_TOOL.name,
    // (No row in the step list: it is a look into the model's own handbook, and is over at once.)
    noteFor: () => null,
    stepEvent: () => null,
    async run() {
      if (given) return 'You have the guide already: it is above.';
      given = true;
      return getVisualReplyGuidance({ mode: chosen, useful: true, pictures, today });
    }
  };
}
