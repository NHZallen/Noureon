// The tools with which the model of a reply makes and changes spaces (docs/superpowers/specs/2026-12-27-spaces-design.md, §3). They have the shape of the loader of skills (src/data/skill-tool.js), as the
// other tools of the server. While the model writes a page, what is written so far goes to the pages that are watching (`progress`), so that the person sees it grow; when it is made, a page that is watching
// runs it and says what went wrong and how it looks (`check`), and the model is told, in the same reply.

import { randomUUID } from 'node:crypto';

import { partialJsonString } from '../../src/app/runtime/features/tool-call-formats.js';
import { sandboxText, spaceStepLabel } from '../../src/app/runtime/sandbox/sandbox-texts.js';
import { listPictures, pictureData } from '../../src/data/conversation-pictures.js';
import { MAX_RESULT_IMAGE_CHARS } from '../../src/data/tool-result.js';
import { modelSupportsVision } from '../../src/app/runtime/shell/model-registry.js';
import { usageNameOf } from '../../src/shared/spaces/usage-keys.js';
import { spaceGuide, spaceHint } from './guide.js';
import { MAKE_A_SPACE, createSpaceFirst } from './space-first.js';
import { pageProblems } from './check.js';
import { SpaceError } from './service.js';

const ID = { type: 'string', maxLength: 40, description: 'The id of the space; left out: the one of this chat that was changed last.' };
const PARTS = {
  job: { type: 'string', maxLength: 60000, description: 'The background program (see the guide), or left out when nothing has to happen while nobody looks.' },
  job_every_minutes: { type: 'integer', minimum: 5, maximum: 10080, description: 'How often the background program runs: 60 is every hour, on the hour.' },
  job_daily_at: { type: 'string', maxLength: 5, description: 'HH:MM in the time zone of the user, in place of job_every_minutes: once a day.' },
  uses: { type: 'array', items: { type: 'string', enum: ['files', 'storage', 'account', 'usage', 'chats', 'projects', 'memory', 'tasks', 'connectors', 'camera', 'microphone', 'location', 'model', 'search'] }, description: 'What of the user\'s, and which services, it calls.' },
  sites: { type: 'array', items: { type: 'string', maxLength: 200 }, description: 'The hosts it reads.' },
  data_json: { type: 'string', maxLength: 200000, description: 'What it remembers from the start, as one JSON object {"key": value}: everything that belongs to the user.' },
  pictures: {
    type: 'array',
    maxItems: 12,
    description: 'Pictures of this chat to put into the space, to be shown with space.files.picture(name).',
    items: { type: 'object', properties: { name: { type: 'string', maxLength: 80, description: 'A file name of your choice.' }, number: { type: 'integer', description: 'The number of the picture in its message, from 1.' }, round: { type: 'integer', description: 'The round of the chat; left out: the message you are answering.' }, source: { type: 'string', enum: ['user', 'generated'] } }, required: ['name', 'number'] }
  }
};

// The rows of the calls that are shown: what is done, with what.
const KEYS = { space_try: 'spaceLooking', space_create: 'spaceWriting', space_edit: 'spaceChanging', space_undo: 'spaceUndoing', space_delete: 'spaceRemoving' };
/** A text of a call that is still being written, once all of it is there ('' before). */
const wholeString = (raw, key) => { const found = new RegExp(`"${key}"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")`).exec(raw.slice(0, 4000)); try { return found ? JSON.parse(found[1]) : ''; } catch { return ''; } };
const shortly = (text) => { const line = String(text || '').replace(/\s+/g, ' ').trim(); return line.length > 60 ? `${line.slice(0, 58)}…` : line; };
/** The change of a page as lines taken away and put in. */
const diffOf = ({ edits, html, job }) => [
  ...(Array.isArray(edits) ? edits.map((edit) => [...String(edit?.find ?? '').split('\n').map((line) => `- ${line}`), ...(edit?.replace ? String(edit.replace).split('\n').map((line) => `+ ${line}`) : [])].join('\n')) : []),
  ...(html ? [String(html).split('\n').map((line) => `+ ${line}`).join('\n')] : []), ...(job ? [String(job).split('\n').map((line) => `+ ${line}`).join('\n')] : [])
].join('\n\n');

export const SPACE_TOOLS = Object.freeze([
  { name: 'space_guide', description: 'How to make a space (a full page of its own for the user: an app, a dashboard, a tracker, a game, a page made after a picture). Call it once before space_create. It answers at once.', parameters: { type: 'object', properties: { idea: { type: 'string', maxLength: 300, description: 'In a few words, what the space will be.' } } } },
  { name: 'space_try', description: 'Runs a few lines of JavaScript with `space` (every call of the guide, on the real things of this user) and shows you what they give, so that you know the form and the figures before you write the page, or can look why something fails. The body of an async function: end it with `return …`. Example: return await space.storage(). Nothing is kept.', parameters: { type: 'object', properties: { what: { type: 'string', maxLength: 60, description: 'What you look at, in the language of the user, a few words ("雲端儲存空間的用量"). The user sees it.' }, code: { type: 'string', maxLength: 20000, description: 'The lines.' } }, required: ['what', 'code'] } },
  { name: 'space_create', description: 'Makes a new space. Read space_guide first.', parameters: { type: 'object', properties: { name: { type: 'string', maxLength: 60, description: 'A short name in the language of the user, 2 to 6 characters in Chinese.' }, icon: { type: 'string', maxLength: 16, description: 'One emoji that fits.' }, ...PARTS, html: { type: 'string', maxLength: 400000, description: 'The complete HTML document.' } }, required: ['name', 'icon', 'html'] } },
  { name: 'space_edit', description: 'Changes a space: only what is given changes. For the page give `edits` (each `find` is copied exactly from the page and occurs in it once), or `html` with the whole new page when most of it is new.', parameters: { type: 'object', properties: { id: ID, what: { type: 'string', maxLength: 300, description: 'What is changed, in the language of the user, a few words ("數字改大"). The user sees it.' }, name: { type: 'string', maxLength: 60 }, icon: { type: 'string', maxLength: 16 }, ...PARTS, remove_job: { type: 'boolean', description: 'true: it has no background program any more.' }, edits: { type: 'array', maxItems: 60, items: { type: 'object', properties: { find: { type: 'string' }, replace: { type: 'string' } }, required: ['find', 'replace'] } }, html: { type: 'string', maxLength: 400000 } } } },
  { name: 'space_read', description: 'The source of a space as it is now (its page and its background program), what it remembers, and how the background program went.', parameters: { type: 'object', properties: { id: ID, data_key: { type: 'string', maxLength: 120, description: 'To see one thing it remembers in place of the source.' } } } },
  { name: 'space_undo', description: 'Puts the page and the program of a space back to how they were some changes ago.', parameters: { type: 'object', properties: { id: ID, steps: { type: 'integer', minimum: 1, maximum: 12, description: '1: before the last change.' } } } },
  { name: 'space_list', description: 'All the spaces of the user.', parameters: { type: 'object', properties: {} } },
  { name: 'space_delete', description: 'Deletes a space for good. Only when the user asked for exactly that.', parameters: { type: 'object', properties: { id: { type: 'string', maxLength: 40 } }, required: ['id'] } }
]);
const NAMES = new Set(SPACE_TOOLS.map((tool) => tool.name));

const MAX_CALLS = 24;
const CHECK_MS = 14_000;
/** How long between two looks at what is written so far, and how many times in a reply the model is shown its page. */
const DRAFT_MS = 700;
const MOST_LOOKS = 4;
/** So many times in a reply may the model look at real things with a few lines of its own. */
const MOST_TRIES = 8;
const TRY_CHARS = 14_000;

/** What a try gave, for the model: JSON with long texts and long lists cut (and said so), and no bytes of files. */
function shortJson(value) {
  const cut = (one, depth) => {
    if (typeof one === 'string') return one.length > 600 ? `${one.slice(0, 400)}… (${one.length} characters)` : one;
    if (!one || typeof one !== 'object') return one;
    if (depth > 6) return '…';
    if (Array.isArray(one)) return one.length > 12 ? [...one.slice(0, 12).map((item) => cut(item, depth + 1)), `… (${one.length} in all)`] : one.map((item) => cut(item, depth + 1));
    return Object.fromEntries(Object.entries(one).slice(0, 80).map(([key, item]) => [key, key === 'base64' ? '(the bytes)' : cut(item, depth + 1)]));
  };
  const said = JSON.stringify(cut(value, 0), null, 1) ?? 'null';
  return said.length > TRY_CHARS ? `${said.slice(0, TRY_CHARS)}\n… (cut here)` : said;
}

/**
 * `service`: createSpaces(...); `options`: { timeZone, make } (tools.spaces of the request; `make`: the message asks for a space, space-first.js); `capture()`: { model, request, tools, secrets } of the reply; `messages`: { history, current } (for the pictures);
 * `changes`: a list that is told each space that was made or changed ({ id, name, icon, action }), for the cards under the reply; `emit(event)` tells the pages that are watching; `watching()` whether there is
 * one; `inChat`: what service.forChat gave. Returns the loader, with `answer(checkId, report)` for what the page says of a check.
 */
export function createSpaceLoader({ service, userId, conversationId, options, language, capture, messages = {}, changes, emit = (_event) => {}, watching = () => false, inChat = [], files = null, signal = null, now = Date.now, checkMs = CHECK_MS, isNeeded = undefined }) {
  const { timeZone } = options;
  const first = createSpaceFirst({ making: options.make === true, isSpaceTool: (name) => NAMES.has(name), isNeeded });
  let calls = 0;
  // (A message that asks for a space comes with the guide.)
  let guided = options.make === true;
  let looks = 0;
  // What the last call did, for its row in the list of the steps.
  let step = null;
  let wrong = [];
  let tries = 0;
  const checks = new Map();
  // The spaces of this chat, the last changed first: what "the space" means.
  const here = inChat.map(({ row }) => row.id);

  const note = (row, action) => {
    const entry = { id: row.id, name: row.name, icon: row.icon || '', action };
    const at = changes.findIndex((change) => change.id === row.id);
    if (at >= 0) changes[at] = { ...entry, action: changes[at].action === 'create' && action !== 'delete' ? 'create' : action };
    else changes.push(entry);
    const place = here.indexOf(row.id);
    if (place >= 0) here.splice(place, 1);
    if (action !== 'delete') here.unshift(row.id);
  };
  const idOf = async (args) => {
    const given = String(args.id || '').trim().toLowerCase();
    if (/^[0-9a-f-]{36}$/.test(given)) return given;
    if (here.length) return here[0];
    throw new SpaceError('not_found', 'No space was made in this chat: give its id (space_list shows them all).');
  };

  // ----- the row of a call: its label, and what it opens to
  const nameOf = (args) => inChat.find(({ row }) => row.id === String(args?.id || ''))?.row.name || changes.at(-1)?.name || inChat[0]?.row.name || '';
  const titleOf = (name, args) => shortly(name === 'space_create' ? args?.name : name === 'space_undo' || name === 'space_delete' ? nameOf(args) : args?.what);
  const labelOf = (name, args) => spaceStepLabel(language, KEYS[name], { title: titleOf(name, args) });
  function stepOf(name, args, given) {
    const made = { key: KEYS[name], title: titleOf(name, args) };
    if (name === 'space_try') return { ...made, code: String(args.code || ''), lang: 'javascript', ...(options.inProject ? {} : { out: String(given?.content ?? given).split('\n').slice(1).join('\n') }) };
    if (name === 'space_create') return { ...made, code: String(args.html || ''), lang: 'html', out: wrong.join('\n') };
    if (name === 'space_edit') return { ...made, code: diffOf(args), lang: 'diff', out: wrong.join('\n') };
    return made;
  }

  // ----- what is being written, for the pages that are watching
  let draft = null;
  let draftAt = 0;
  let writing = '';
  // What the model is at while it thinks: a page takes it minutes, and "Thinking" alone looks as if nothing went on.
  const aim = (key) => emit({ type: 'aim', label: key ? sandboxText(language, key) : '' });
  // And where the making of it is, for the row in the menu and the page that shows it growing: 'thinking', 'writing', 'checking' (the space is there from then on).
  const stage = (name, more = {}) => emit({ type: 'space', event: 'stage', stage: name, ...more });
  /** The arguments of a call as they come. */
  function progress({ name, arguments: raw }) {
    if (!['space_create', 'space_edit'].includes(name) || typeof raw !== 'string') return;
    // (Writing a page takes a while: the step says so from its first word on.)
    const label = labelOf(name, { name: wholeString(raw, 'name'), what: wholeString(raw, 'what') });
    if (writing !== label) {
      writing = label;
      emit({ type: 'writing', label, kind: 'skill' });
      // (A change says which space it is of: its row in the menu shows it.)
      stage('writing', { id: name === 'space_edit' ? wholeString(raw, 'id') || here[0] || '' : '', name: wholeString(raw, 'name').slice(0, 60), icon: wholeString(raw, 'icon').slice(0, 16) });
    }
    const at = now();
    if (at - draftAt < DRAFT_MS) return;
    draftAt = at;
    const html = partialJsonString(raw, 'html');
    // (A change of a few places has no page to show.)
    if (!html && (draft || name === 'space_edit')) return;
    if (!draft || html.length < draft.sent) draft = { id: randomUUID(), sent: 0 };
    const add = html.slice(draft.sent);
    emit({ type: 'space', event: 'draft', id: draft.id, from: draft.sent, add, name: partialJsonString(raw, 'name').slice(0, 60), icon: partialJsonString(raw, 'icon').slice(0, 16) });
    draft.sent = html.length;
  }

  // ----- the page that is watching runs it
  /** What a page says of the space it has just run: { errors: [{ message, line }], picture: { mimeType, data } or null }, or null when nobody answered. */
  function check(row) {
    if (!watching() || signal?.aborted) return Promise.resolve(null);
    const id = randomUUID();
    return new Promise((resolve) => {
      const finish = (report) => { clearTimeout(timer); checks.delete(id); signal?.removeEventListener?.('abort', stop); resolve(report); };
      const stop = () => finish(null);
      const timer = setTimeout(() => finish(null), checkMs);
      checks.set(id, finish);
      signal?.addEventListener?.('abort', stop, { once: true });
      emit({ type: 'space', event: 'check', id, draft: draft?.id || '', space: { id: row.id, name: row.name, icon: row.icon || '' } });
    });
  }
  function answer(checkId, report) {
    const finish = checks.get(String(checkId));
    if (!finish) return { answered: false };
    const errors = (Array.isArray(report?.errors) ? report.errors : []).slice(0, 8).map((error) => ({ message: String(error?.message || '').slice(0, 300), line: Number(error?.line) || 0 }));
    const picture = report?.picture && /^image\/(?:jpeg|png|webp)$/.test(report.picture.mimeType || '') && typeof report.picture.data === 'string' && /^[A-Za-z0-9+/=]+$/.test(report.picture.data.slice(0, 200)) && report.picture.data.length <= MAX_RESULT_IMAGE_CHARS ? { mimeType: report.picture.mimeType, data: report.picture.data } : null;
    finish({ errors, picture });
    return { answered: true };
  }

  /** Runs what was made and says how it went, for the model: words, with the picture of the page when it can see one. */
  async function report(row, before) {
    const lines = [before];
    const { faults } = pageProblems(row.source);
    wrong = faults;
    if (faults.length) return `${lines.join('\n')}\nThe page has faults and does not work yet:\n- ${faults.join('\n- ')}\nPut them right now with space_edit.`;
    if (row.job) {
      if (row.needs?.includes('usage') || row.needs?.includes('model')) lines.push(`The background program waits for a key of the user (${row.needs.join(', ')}); the page gives it by itself if the user has one, and it runs then.`);
      else {
        const tried = await service.runJobNow(row, { secrets: jobSecrets() });
        await service.settleJob(row, tried);
        const kept = await service.keysOf(row.id);
        lines.push(tried.ok ? `The background program was run once and works. It remembers: ${kept.map((entry) => `${entry.key} (${entry.bytes} bytes)`).join(', ') || 'nothing yet'}.` : `The background program was run once and FAILED: ${tried.error}`);
        if (tried.lines.length) lines.push(`It wrote to the console:\n${tried.lines.join('\n').slice(0, 2000)}`);
      }
      if (row.needs?.includes('search')) lines.push('It searches the web, and the user has no key for a search service: tell them in one plain sentence that a key for Tavily or TinyFish goes in the settings.');
    }
    const seen = await check(row);
    if (!seen) return lines.join('\n');
    wrong = seen.errors.map((error) => `${error.message}${error.line ? ` (${error.line})` : ''}`);
    if (seen.errors.length) lines.push(`The page was run and has errors:\n${seen.errors.map((error) => `- ${error.message}${error.line ? ` (line ${error.line})` : ''}`).join('\n')}\nPut them right with space_edit.`);
    else lines.push('The page was run on the screen of the user and had no errors.');
    const canSee = modelSupportsVision(capture().model.info) && seen.picture && looks < MOST_LOOKS;
    if (!canSee) return lines.join('\n');
    looks += 1;
    lines.push('The picture shows how it looks on a phone (web fonts are not in it). Compare it with what you wanted, and with the picture the user gave if there is one. Put right what is wrong or weak with space_edit; if it is good, answer the user.');
    return { content: lines.join('\n'), images: [{ label: `The space "${row.name}" on a phone`, ...seen.picture }] };
  }
  const jobSecrets = () => {
    const { model, secrets } = capture();
    const mine = usageNameOf(model.provider);
    return { ...secrets, usageKeys: { ...secrets.usageKeys, ...(mine && secrets.providerKey ? { [mine]: secrets.providerKey } : {}) } };
  };

  /** The parts of a call as the service takes them. */
  function partsOf(args) {
    const parts = {};
    for (const name of ['name', 'icon', 'html', 'edits', 'job', 'uses', 'sites']) if (args[name] !== undefined && args[name] !== null) parts[name] = args[name];
    if (args.remove_job === true) parts.job = '';
    if (args.job_daily_at) parts.times = { schedule: { freq: 'daily', time: String(args.job_daily_at).padStart(5, '0') } };
    else if (args.job_every_minutes) parts.times = { minutes: args.job_every_minutes };
    if (args.data_json) {
      let data = args.data_json;
      if (typeof data === 'string') { try { data = JSON.parse(data); } catch { throw new SpaceError('bad_space', 'data_json is not JSON.', ['data_json is not JSON.']); } }
      if (data && typeof data === 'object' && !Array.isArray(data)) parts.data = data;
    }
    return parts;
  }
  /** The pictures of the chat that go into the space. Resolves a line for the model ('' when all went well, or there were none). */
  async function addPictures(row, wanted) {
    if (!Array.isArray(wanted) || !wanted.length) return '';
    const all = listPictures(messages);
    const newest = all.at(-1)?.round;
    const missing = [];
    for (const one of wanted.slice(0, 12)) {
      const name = String(one?.name || '').trim().slice(0, 80);
      const picture = all.find((entry) => entry.number === Number(one?.number) && entry.round === (Number(one?.round) || newest) && entry.source === (one?.source === 'generated' ? 'generated' : 'user'));
      const data = picture && pictureData(picture);
      try {
        const bytes = !data ? null : data.kind === 'base64' ? Buffer.from(data.data, 'base64') : Buffer.from(await files.load({ userId, marker: data.marker }));
        if (!bytes || !name) throw new Error('gone');
        await service.call(userId, row.id, 'files.add', { name, type: data.mimeType || picture.mimeType, base64: bytes.toString('base64') }, {}, signal);
      } catch { missing.push(name || '(no name)'); }
    }
    return missing.length ? `These pictures could not be put into the space: ${missing.join(', ')}.` : '';
  }
  const request = () => { const { model, request: asked, tools } = capture(); return { model, request: asked, tools }; };

  async function act(name, args) {
    if (name === 'space_guide') { const isNew = !guided; guided = true; first.begin(); if (isNew) { aim('spaceThinking'); stage('thinking'); } return isNew ? spaceGuide() : 'You have the guide already: it is above.'; }
    if (name === 'space_try') {
      tries += 1;
      const { model, request: asked } = capture();
      const tried = await service.tryOut({ userId, code: String(args.code || '').slice(0, 20_000), template: { model, language: asked?.language || language }, timeZone, secrets: jobSecrets(), signal });
      return [tried.ok ? `It gave:\n${shortJson(tried.value)}` : `It failed: ${tried.error}`, tried.lines.length ? `The console:\n${tried.lines.join('\n').slice(0, 4000)}` : ''].filter(Boolean).join('\n');
    }
    if (name === 'space_list') {
      const all = await service.list(userId);
      return all.length ? `The spaces of the user:\n${all.map((one) => `- id ${one.id}: "${one.name}" ${one.icon}; last changed ${String(one.updatedAt).slice(0, 16)}${one.job ? `; background program: ${one.job.stopped ? 'stopped after failing' : one.job.lastStatus || 'not run yet'}` : ''}`).join('\n')}` : 'The user has no spaces.';
    }
    if (name === 'space_create') {
      const row = await service.create(userId, partsOf(args), { request: request(), secrets: jobSecrets(), timeZone, conversationId });
      const pictures = await addPictures(row, args.pictures);
      note(row, 'create');
      first.made();
      aim('spaceChecking');
      stage('checking', { id: row.id, name: row.name, icon: row.icon || '' });
      return report(row, [`The space "${row.name}" was made (id ${row.id}).`, pictures].filter(Boolean).join('\n'));
    }
    const id = await idOf(args);
    if (name === 'space_read') {
      const row = await service.whole(userId, id);
      if (args.data_key) { const { data } = await service.dataOf(userId, id); return JSON.stringify(data[args.data_key] ?? null).slice(0, 30_000); }
      const kept = await service.keysOf(id);
      return [
        `The space "${row.name}" ${row.icon} (id ${row.id}). uses: ${row.uses.join(', ') || 'nothing'}. sites: ${row.sites.join(', ') || 'none'}.`,
        `It remembers: ${kept.map((entry) => `${entry.key} (${entry.bytes} bytes, ${String(entry.updated_at).slice(0, 16)})`).join(', ') || 'nothing yet'}.`,
        row.job ? `The background program (${JSON.stringify(row.job_when)}; last run: ${row.last_run_at ? `${String(row.last_run_at).slice(0, 16)}, ${row.last_status}${row.last_error ? `: ${row.last_error}` : ''}` : 'never'}):\n${row.job}` : 'It has no background program.',
        `The page:\n${row.source}`
      ].join('\n\n');
    }
    if (name === 'space_edit') {
      const row = await service.change(userId, id, partsOf(args), { request: request(), secrets: jobSecrets(), timeZone, note: args.what });
      const pictures = await addPictures(row, args.pictures);
      note(row, 'update');
      first.made();
      aim('spaceChecking');
      stage('checking', { id: row.id, name: row.name, icon: row.icon || '' });
      return report(row, ['The space was changed.', pictures].filter(Boolean).join('\n'));
    }
    if (name === 'space_undo') {
      const row = await service.undo(userId, id, args.steps || 1);
      note(row, 'update');
      first.made();
      return report(row, 'The space is as it was.');
    }
    if (name === 'space_delete') {
      const row = await service.get(userId, id);
      await service.remove(userId, id);
      note(row, 'delete');
      return `The space "${row.name}" was deleted.`;
    }
    return 'There is no such tool.';
  }

  return {
    list: [],
    get used() { return calls; },
    instruction: options.make === true ? [spaceHint(inChat), MAKE_A_SPACE, spaceGuide()].join('\n\n') : spaceHint(inChat),
    get tools() { return calls < MAX_CALLS ? SPACE_TOOLS.filter((tool) => (tool.name !== 'space_guide' || !guided) && (tool.name !== 'space_try' || tries < MOST_TRIES)) : []; },
    handles: (name) => NAMES.has(name),
    noteFor: () => null,
    heldBack: (calls_) => first.heldBack(calls_),
    stepEvent: (call) => (KEYS[call?.name] ? { type: 'memory', key: KEYS[call.name], label: labelOf(call.name, call.args) } : null),
    outcome: () => { const done = step; step = null; return done; },
    /** The reply begins: a message that asks for a space says from its first word on what it is at. */
    begin() { if (options.make === true) { aim('spaceThinking'); stage('thinking'); } },
    progress,
    answer,
    async run(call) {
      calls += 1;
      writing = '';
      const args = call?.args && typeof call.args === 'object' ? call.args : {};
      // A page that is longer than the model may write in one go ends in the middle: its call cannot be read.
      if (['space_create', 'space_edit'].includes(call?.name) && !args.html && !args.edits && /"html"\s*:/.test(String(call?.arguments || ''))) {
        return `The page was cut off after ${String(call.arguments).length} characters (the most you can write in one go), and nothing was kept. Make it in steps: space_create with a shorter page that already works, then add the rest with space_edit, a few parts at a time.`;
      }
      try {
        wrong = [];
        const given = await act(call?.name, args);
        step = KEYS[call?.name] ? stepOf(call.name, args, given) : null;
        return given;
      } catch (error) {
        if (error instanceof SpaceError) return `It could not be done, and nothing was changed: ${error.message}`;
        return `It could not be done now: ${String(error?.message || '').slice(0, 200) || 'the spaces cannot be reached'}. Tell the user to try again in a moment.`;
      } finally {
        if (call?.name !== 'space_guide') { draft = null; writing = ''; }
      }
    }
  };
}
