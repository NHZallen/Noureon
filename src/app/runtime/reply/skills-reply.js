// A reply that may load skills by itself (docs/superpowers/specs/2026-10-09-skills-design.md, §4): the model is shown the list of the person's skills and is given
// one tool, load_skill (and read_skill_file for a skill that has files); when it calls it the skill's text is handed back and it goes on, up to the limit of skills for a reply. This is the loop for a
// plain reply (no web research and no Python), which has no loop of its own; the other two kinds of reply carry the same tool in their own loops.
// Every word the model writes as text streams as it comes and is the answer, but for what it says before a call when the page shows that between the steps (`narrate`, shared/run-record/narration.js).

import { loaderInstruction } from '../../../data/skill-tool.js';
import { createRoundCalls, keepToolResult, letGoOfOldPictures } from '../../../data/tool-result.js';
import { loaderEndEvent, loaderStepEvent } from '../sandbox/sandbox-texts.js';
import { steerTurnFields } from './steer-queue.js';
import { NARRATION_GUIDANCE, narrationOf, unsaid, withSay } from '../../../shared/run-record/narration.js';
import { noop } from '../utils/noop.js';

/**
 * `loader` is createSkillLoader(...) (skill-tool.js). `onEvent({ type: 'skill', name, label })` is told when a skill is being loaded (the label says so in
 * `language`). Resolves { text, calls }.
 */
export async function runSkillsReply({ streamApiCall, requestParts, onChunk = noop, signal, requestOptions = {}, loader, language = 'zh-TW', onEvent = noop, steer = null, narrate = false }) {
  const toolTurns = [];
  let text = '';
  // The last words that became a line of the steps (given back to the answer when nothing comes after).
  let said = null;
  const guidance = [loaderInstruction(loader), narrate ? NARRATION_GUIDANCE : ''].filter(Boolean).join('\n\n');
  const roundCalls = createRoundCalls();

  for (;;) {
    const offered = roundCalls.givenUp ? [] : loader.tools;
    const tools = narrate ? offered.map(withSay) : offered;
    const canCall = tools.length > 0;
    let response = null;
    let roundStarted = false;
    const roundStart = text.length;
    // The words of a round show as they come; the words after a round of calls start a new paragraph.
    const emit = (chunk) => {
      if (!chunk) return;
      const lead = !roundStarted && text && !text.endsWith('\n') ? '\n\n' : '';
      roundStarted = true;
      text += lead + chunk;
      onChunk(lead + chunk);
    };
    try {
      await streamApiCall(requestParts, emit, signal, false, {
        ...requestOptions,
        tools,
        toolTurns,
        additionalSystemInstruction: [requestOptions.additionalSystemInstruction, guidance].filter(Boolean).join('\n\n'),
        onResponseComplete: (value) => { response = value; }
      });
    } catch (error) {
      // A stop keeps what was written; anything else is the caller's to handle.
      if (!signal?.aborted) throw error;
    }
    const calls = roundCalls.take(response?.toolCalls, { knows: (name) => loader.handles(name), wrote: roundStarted });
    if (signal?.aborted || !canCall || calls.length === 0) {
      if (said && !signal?.aborted && !text.trim()) { onEvent({ type: 'note-back' }); text = said.text; onChunk(said.text); }
      break;
    }
    const note = narrate ? narrationOf({ words: text.slice(roundStart), chars: text.length - roundStart, calls }) : null;
    if (note) { said = note.chars ? note : null; text = text.slice(0, roundStart); onEvent(note); }

    // (What one of the loaders does not want done now is answered with why: server/spaces/space-first.js.)
    const heldBack = loader.heldBack?.(calls) || new Map();
    loader.startRound?.(calls);
    const results = [];
    for (const call of calls) {
      if (heldBack.has(call)) {
        results.push(keepToolResult(call, heldBack.get(call)));
        continue;
      }
      if (!loader.handles(call.name)) {
        results.push(roundCalls.answer(call, tools));
        continue;
      }
      const step = loaderStepEvent(loader, call, language);
      if (step) onEvent(step);
      results.push(keepToolResult(call, await loader.run(unsaid(call, offered))));
      if (step) onEvent(loaderEndEvent(loader, call, language));
      if (signal?.aborted) break;
    }
    toolTurns.push({ assistant: response, results, ...steerTurnFields(steer) });
    letGoOfOldPictures(toolTurns);
    if (signal?.aborted) break;
  }
  return { text, calls: loader.used };
}
