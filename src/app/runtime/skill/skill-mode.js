// The skills as the composer sees them (docs/superpowers/specs/2026-10-09-skills-design.md, §5): "/" in the message box opens a list of the skills the person
// has, choosing one puts a chip in the box (the next message asks for that skill: its text goes to the model with that message), the way "@" does
// for the CLI tools (runtime/cli/cli-mode.js). The two lists look alike on purpose. The words are the CLI part's table (cli-texts.js, the `slash*`
// keys): the skills' own table is loaded only with the page.

import { MAX_INVOKED_SKILLS, skillIndicatorId } from '../../../data/skill-prompt.js';
import { skillDescription, skillTitle } from '../../../data/skill-catalog.js';
import { skillIcon, skillMark } from '../../ui/cli/cli-icons.js';
import { createMentionList } from '../../ui/composer/mention-list.js';
import { cliText } from '../cli/cli-texts.js';
import { registerSkillMode } from './skill-bridge.js';
import { activeSkills, canModelUseSkill, resolveSkillBodies } from './skill-state.js';

const escapeHTML = (value = '') => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
// "/" and what is typed after it, at the end of the text before the caret, at the start or after a space.
const SLASH = /(^|[\s\u200b])\/([^\s/]{0,40})$/u;

/**
 * `skillStore` (skill-store.js) holds the skills the person pasted; `openStore(kind)` opens the Extensions page; `getConfig` the settings;
 * `refresh()` redraws the chips of the box.
 */
export function createSkillMode({ document, messageInput, getConfig, getUiLanguage, refresh, skillStore = null, openStore = () => {}, isTemporary = () => false, logger = console }) {
  const language = () => getUiLanguage();
  const t = (key, values) => cliText(language(), key, values);
  let selected = [];

  const own = () => (skillStore ? skillStore.cached() : []);
  // In a temporary chat a skill of the person's with a script is neither listed nor can be asked for (the owner's decision: a temporary chat runs no code
  // a person added). An official one is the app's own code, and runs in the browser's Python there.
  const hasScript = (skill) => Boolean(skill.files?.some((file) => file.kind === 'script'));
  const skills = () => activeSkills(getConfig(), own()).filter((skill) => !hasScript(skill) || skill.source === 'official' || !isTemporary());
  const byName = (name) => skills().find((skill) => skill.name === name) || null;
  const titleOf = (skill) => skillTitle(skill, language());

  // ----- the chips of the chosen skills
  const selection = () => selected.map((name) => byName(name)).filter(Boolean).map((skill) => ({ name: skill.name, indicatorId: skillIndicatorId(skill.name), label: titleOf(skill) }));
  const remove = (name) => {
    selected = selected.filter((entry) => entry !== name);
    refresh();
  };
  const indicators = (map, closeButton) => {
    for (const { name, indicatorId, label } of selection()) {
      map.set(indicatorId, {
        id: indicatorId,
        html: `<span class="input-indicator-content flex items-center gap-2"><span class="input-indicator-leading">${skillMark(name, label, 18, 'input-indicator-mode-icon')}</span><span>${escapeHTML(label)}</span></span>${closeButton(`close-skill-btn-input-${name}`, escapeHTML(t('chipClose', { name: label })))}`,
        eventListener: (element) => element.querySelector(`#close-skill-btn-input-${name}`)?.addEventListener('click', () => remove(name))
      });
    }
  };
  const clear = () => {
    if (!selected.length) return;
    selected = [];
    refresh();
  };

  // ----- the "/" list
  const choose = (name) => {
    if (!selected.includes(name) && selected.length < MAX_INVOKED_SKILLS) selected = [...selected, name];
    refresh();
  };
  const list = createMentionList({
    document, messageInput, id: 'skill-slash-menu', sign: SLASH, mark: '/', header: () => t('slashHeader'),
    find: (query) => {
      // The skills the person pasted come from the cloud: asked for when the list opens, and it is drawn again when they are here. (Not at each drawing: without an account of the cloud the answer comes at once
      // and nothing is ever loaded, and the list was drawn for ever.)
      if (skillStore && !skillStore.loaded && !list.isOpen()) void skillStore.list().then(() => { if (list.isOpen()) list.evaluate(); }).catch(() => {});
      const all = skills();
      const needle = query.trim().toLowerCase();
      const rows = all.filter((skill) => `${skill.name} ${titleOf(skill)}`.toLowerCase().includes(needle))
        .map((skill) => ({ key: skill.name, icon: skillMark(skill.name, titleOf(skill), 22), name: titleOf(skill), note: skillDescription(skill, language()), kind: t('slashLabel'), choose: () => choose(skill.name) }));
      if (rows.length) return { rows };
      return { rows, none: all.length ? { text: t('slashNoMatch') } : { text: t('slashEmpty'), link: { icon: skillIcon(16), text: t('slashOpenStore'), open: () => { void openStore('skills'); } } } };
    }
  });

  /** A skill chosen and then removed (on another device, in the page) is not kept chosen. */
  const sync = () => {
    const known = new Set(skills().map((skill) => skill.name));
    const next = selected.filter((name) => known.has(name));
    if (next.length !== selected.length) {
      selected = next;
      refresh();
    }
  };

  /**
   * The text of the named skills the person has now: [{ name, body }]. The pasted ones are looked up in the cloud first (the account may have changed, or
   * the page just started); a failure leaves what is held.
   */
  const readOwn = async () => {
    if (!skillStore) return;
    try {
      await skillStore.ensure();
      if (!skillStore.loaded) await skillStore.list();
    } catch (error) {
      logger?.warn?.('Reading the skills failed.', error);
    }
  };
  const resolve = async (names) => {
    await readOwn();
    const found = resolveSkillBodies(getConfig(), own(), names).filter((skill) => !hasScript(skill) || !isTemporary());
    // The text of an official skill is in a file of its own, loaded when a skill is used.
    if (found.some((skill) => !skill.body)) {
      const { loadOfficialSkillBody } = await import('../../../data/skill-catalog.js');
      for (const skill of found) if (!skill.body) skill.body = await loadOfficialSkillBody(skill.name);
    }
    return found;
  };
  /**
   * The skills the model may load by itself in this reply: [{ name, description, files?, given? }], without the ones asked for with "/" (they are given
   * whole already), except those with files: the model may read those files, so they stay in the list marked `given` (loaded from the start), whether or
   * not the person lets the model use that skill by itself (they asked for it).
   */
  const available = async (exclude = []) => {
    await readOwn();
    const skip = new Set(exclude);
    return skills()
      .filter((skill) => (canModelUseSkill(getConfig(), skill.name) && !skip.has(skill.name)) || (skip.has(skill.name) && skill.files?.length))
      .map((skill) => ({ name: skill.name, description: skill.description, ...(skill.files?.length ? { files: true } : {}), ...(skip.has(skill.name) ? { given: true } : {}) }));
  };
  /** The text of one skill the person has: { name, body, files? } or null. */
  const lookup = async (name) => (await resolve([name]))[0] || null;
  /** The text of one text file of a skill that came as a zip or of an official skill: { ok: true, text, cut } or { ok: false, reason } ('not_found', 'binary', 'failed'). Never rejects. */
  /** All the files of a skill the person has, with their bytes: [{ path, size, kind, bytes }] or null (an official skill's from the app, a person's from their zip). */
  const openFiles = async (name) => {
    await readOwn();
    const skill = byName(name);
    if (!skill?.files?.length) return null;
    if (skill.source === 'official') return import('./official-skill-files.js').then(({ loadOfficialSkillFiles }) => loadOfficialSkillFiles(name));
    const opened = skillStore ? await skillStore.openBundle(name) : { ok: false };
    return opened.ok ? opened.files : null;
  };
  const readFile = async (name, path) => {
    try {
      await readOwn();
      const skill = byName(name);
      if (!skill?.files?.some((file) => file.path === path)) return { ok: false, reason: 'not_found' };
      const files = await openFiles(name);
      const opened = files ? { ok: true, files } : { ok: false };
      if (!opened.ok) return { ok: false, reason: 'failed' };
      const { bundleFileText, SKILL_BUNDLE_LIMITS } = await import('../../../data/skill-bundle.js');
      const text = bundleFileText(opened.files, path, SKILL_BUNDLE_LIMITS.readChars);
      return text ? { ok: true, text: text.text, cut: text.cut } : { ok: false, reason: 'binary' };
    } catch (error) {
      logger?.warn?.('Reading a file of a skill failed.', error);
      return { ok: false, reason: 'failed' };
    }
  };

  const mode = { sync, indicators, selection, clear, closeMenu: list.close, resolve, available, lookup, readFile, openFiles, evaluate: list.evaluate };
  registerSkillMode(mode);
  return mode;
}
