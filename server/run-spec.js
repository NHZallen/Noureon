// The request that starts a reply on the server (see docs/superpowers/specs/2026-10-03-server-runtime-design.md, §4). The browser puts
// together everything the reply needs; this checks its shape and size before anything is done with it. Errors name a place in the
// request and say what is wrong, and never repeat a value: a key must not end up in an error message or a log.

import { USAGE_NAMES } from '../src/shared/spaces/usage-keys.js';
import { normalizeSourceUrl } from '../src/data/project-source-url.js';
import { SPEECH_LANGUAGES, WHISPER_SIZES } from '../src/app/runtime/transcription/whisper-audio.js';
import { GEMINI_STT_MODELS } from '../src/data/speech-settings.js';
import { getCliTool, isCliReady } from '../src/data/cli-catalog.js';
import { NET_MAX_RULES, NET_MODES, NET_RULES, normalizeNetHost, normalizeNetMode, normalizeNetRules } from '../src/data/cli-net.js';
import { IMAGE_ASPECT_RATIOS, IMAGE_RESOLUTIONS } from '../src/app/runtime/images/image-generation-config.js';
import { SKILL_DESCRIPTION_MAX, isSkillName } from '../src/data/skill-format.js';
import { MAX_LISTED_SKILLS, listedSkills } from '../src/data/skill-tool.js';
import { IMAGE_PERMISSIONS } from '../src/data/tool-models.js';
import { VISUAL_REPLIES } from '../src/shared/apps/visual-replies.js';
import { isTimeZone } from '../src/shared/schedule/recurrence.js';
import { BROWSER_MODES, MAX_SITES } from '../src/shared/browser/asking.js';
import { modeFields } from './browser-modes.js';
import { LANGUAGES, LIMITS, PROTOCOL_VERSION } from './protocol.js';
import { custom, integer, listOf, literal, object, optional, reportTo, string } from '../src/app/runtime/utils/schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLES = ['user', 'model', 'system'];
// 'research': the model calls search tools itself; 'grounding': the provider's own search (Gemini); 'briefing': Gemini searches first, then the
// reply with Python gets what it found (it cannot do both at once); 'packet': for a model that cannot search or call tools, the server searches
// first and puts what it found in front of the request (docs/superpowers/specs/2026-10-07-server-search-packet-design.md); 'off': no search.
const WEB_SEARCH = ['off', 'research', 'grounding', 'briefing', 'packet'];
const SEARCH_PROVIDERS = ['tavily', 'tinyfish'];
const SEARCH_DEPTHS = ['basic', 'advanced'];
// `documents`: the reading of files, the translating of documents and the reading of addresses are made here, not by the page (server/document-prep.js). It is a
// field of its own, at the top, so that a server that does not know it refuses the request (and the page makes those steps itself) instead of dropping it.
const TOP_LEVEL = ['protocol', 'clientVersion', 'clientMarks', 'conversationId', 'assistantMessageId', 'sequence', 'model', 'request', 'tools', 'secrets', 'kind', 'research', 'source', 'documents'];
const COUNCIL_TOP_LEVEL = ['protocol', 'clientVersion', 'conversationId', 'assistantMessageId', 'sequence', 'request', 'council', 'tools', 'secrets', 'kind'];
const COUNCIL_MODES = ['consensus', 'deliberation'];
const COUNCIL_PROVIDERS = ['gemini', 'openrouter', 'nvidia', 'opencode-go'];
const IMAGE_PROVIDERS = ['openrouter'];
// The text models of the other providers write an SVG for a chat (images/svg-writer.js); they make no pictures of their own.
const SVG_TEXT_PROVIDERS = ['gemini', 'nvidia', 'opencode-go'];
const IMAGE_TOP_LEVEL = ['protocol', 'clientVersion', 'conversationId', 'assistantMessageId', 'sequence', 'model', 'request', 'image', 'secrets', 'kind'];
// What the page may ask of an image model (the fields of the request to OpenRouter's images endpoint that the app sets).
const IMAGE_CONFIG_FIELDS = ['aspectRatio', 'resolution', 'n', 'size', 'quality', 'outputFormat', 'background', 'outputCompression', 'frameCount', 'frameDuration', 'seed', 'provider', 'reasoningEffort', 'svgWriter'];
const CLOUD_ASSET = '__astraCloudAsset';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
// A model as the page gives it (the council's members, the translator of documents): the provider, the id and what the page knows about it.
const MODEL_OF = object({
  provider: literal(...COUNCIL_PROVIDERS),
  id: string({ min: 1, max: 200, }),
  info: custom((info) => isObject(info) && JSON.stringify(info).length <= 16_384, 'must be an object of at most 16 KB')
});
function checkModelOf(model, path, fail) {
  return reportTo(MODEL_OF, model, path, fail);
}
const text = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max;

const pageOf = ({ title, url }) => ({ title, url });

// The files of the project the model may look into (docs/superpowers/specs/2026-10-31-projects-design.md, §16): at most 20, each with a name and either its text or where it is kept
// (the hash is the name of the file in the person's cloud storage; the server checks that it is the person's own when it reads it).
const PROJECT_FILES_MAX = 20;
const PROJECT_FILE_TEXT_MAX = 100_000;
const PROJECT_FILES_TEXT_TOTAL_MAX = 400_000;
const HASH = /^[0-9a-f]{64}$/;
const PROJECT_MEDIA_MAX = 60;
const STT_PROVIDERS = ['openrouter', 'gemini', 'whisper'];
const PROJECT_MEDIA_KINDS = ['image', 'video', 'audio', 'scan'];
const projectFileEntries = (value) => (isObject(value) && Array.isArray(value.entries) ? value.entries : null);
/** Checks `tools.projectFiles` (the files of the project the model may look into by itself), for a reply and for the members of a council. */
const isMediaEntry = (entry) => !(!isObject(entry) || !text(entry.id, 80) || !text(entry.name, 200) || typeof entry.fileHash !== 'string' || !HASH.test(entry.fileHash) || typeof entry.attached !== 'boolean' || (entry.mimeType !== undefined && typeof entry.mimeType !== 'string') || (entry.kind !== undefined && !PROJECT_MEDIA_KINDS.includes(entry.kind)) || (entry.duration !== undefined && !(Number(entry.duration) >= 0)) || (entry.pages !== undefined && !(Number(entry.pages) >= 0)) || (entry.transcribe !== undefined && typeof entry.transcribe !== 'boolean'));
const mediaEntry = (entry) => ({ id: entry.id, name: entry.name, kind: PROJECT_MEDIA_KINDS.includes(entry.kind) ? entry.kind : 'image', size: Math.max(0, Math.floor(Number(entry.size) || 0)), fileHash: entry.fileHash, ...(entry.mimeType ? { mimeType: String(entry.mimeType).slice(0, 100) } : {}), ...(Number(entry.duration) > 0 ? { duration: Math.min(86_400, Number(entry.duration)) } : {}), ...(Number(entry.pages) > 0 ? { pages: Math.min(100_000, Math.floor(Number(entry.pages))) } : {}), ...(entry.transcribe === true ? { transcribe: true } : {}), attached: entry.attached === true });
/** The pictures and videos of a message that the model may look at more closely, as they are kept (server/steer-message.js); null for a list that is not one. */
export const normalizeProjectMedia = (list) => (Array.isArray(list) && list.length <= PROJECT_MEDIA_MAX && list.every(isMediaEntry) ? list.map(mediaEntry) : null);

function checkProjectFilesTool(tools, fail) {
  const entries = projectFileEntries(tools.projectFiles);
  // A project of pictures, videos and recordings only has no entries: it needs those files.
  const onlyMedia = Array.isArray(tools.projectFiles.media) && tools.projectFiles.media.length > 0;
  if (!entries || (entries.length < 1 && !onlyMedia) || entries.length > PROJECT_FILES_MAX) fail('tools.projectFiles', `must have a list "entries" of one to ${PROJECT_FILES_MAX} files (or pictures, videos and recordings to look into)`);
  else {
    let total = 0;
    entries.forEach((entry, index) => {
      if (!isObject(entry) || !text(entry.id, 80) || !text(entry.name, 200)) fail(`tools.projectFiles.entries[${index}]`, 'must have an id and a name');
      else if (typeof entry.text === 'string') {
        total += entry.text.length;
        if (entry.text.length > PROJECT_FILE_TEXT_MAX) fail(`tools.projectFiles.entries[${index}].text`, `must be at most ${PROJECT_FILE_TEXT_MAX} characters`);
      } else if (typeof entry.url === 'string') {
        // A web address of the project: the page is read when the model asks (with the key of a reading service of this reply).
        if (normalizeSourceUrl(entry.url) !== entry.url) fail(`tools.projectFiles.entries[${index}].url`, 'must be an http or https address');
      } else if (!isObject(entry.file) || typeof entry.file.hash !== 'string' || !HASH.test(entry.file.hash) || (entry.file.mimeType !== undefined && typeof entry.file.mimeType !== 'string') || (entry.file.name !== undefined && typeof entry.file.name !== 'string')) fail(`tools.projectFiles.entries[${index}]`, 'must have a text, an address, or a file with the hash of its bytes');
    });
    if (total > PROJECT_FILES_TEXT_TOTAL_MAX) fail('tools.projectFiles', `the texts must be at most ${PROJECT_FILES_TEXT_TOTAL_MAX} characters together`);
  }
  // `media`: the pictures, videos, recordings and scanned PDFs of the project (no text; the search may name them): [{ id, name, kind, size, fileHash, mimeType, duration, pages, attached }].
  // `canView`: the model can look at pictures, so it gets view_project_file for them (the page decides from the model).
  if (tools.projectFiles.canView !== undefined && typeof tools.projectFiles.canView !== 'boolean') fail('tools.projectFiles.canView', 'must be true or false');
  // `sharedProject`: the files are those of a shared project of someone else; they are read from the owner's cloud folder after the database says the person is in the project (executor.js).
  if (tools.projectFiles.sharedProject !== undefined && !/^[0-9a-f-]{36}$/i.test(String(tools.projectFiles.sharedProject))) fail('tools.projectFiles.sharedProject', 'must be the id of a shared project');
  if (tools.projectFiles.media !== undefined) {
    const media = tools.projectFiles.media;
    if (!Array.isArray(media) || media.length > PROJECT_MEDIA_MAX) fail('tools.projectFiles.media', `must be a list of at most ${PROJECT_MEDIA_MAX} files`);
    else media.forEach((entry, index) => {
      if (!isMediaEntry(entry)) fail(`tools.projectFiles.media[${index}]`, 'must have an id, a name, the hash of the file and whether it came with the message (and, if given, a kind, a duration and a number of pages that fit)');
    });
  }
  // `vector`: the search may also be by meaning, with the key of `secrets.embeddingKey` (the vectors of the files are in the person's cloud only when they synced them).
  if (tools.projectFiles.vector !== undefined && (!isObject(tools.projectFiles.vector) || !['gemini', 'openrouter'].includes(tools.projectFiles.vector.provider))) fail('tools.projectFiles.vector', 'must name the provider of the embedding model (gemini or openrouter)');

}

function normalizeProjectFiles(value) {
  return { ...(value.sharedProject ? { sharedProject: String(value.sharedProject).toLowerCase() } : {}), ...(isObject(value.vector) ? { vector: { provider: value.vector.provider } } : {}), ...(Array.isArray(value.media) && value.media.length ? { media: value.media.map(mediaEntry), ...(value.canView === true ? { canView: true } : {}) } : {}), entries: projectFileEntries(value).map((entry) => ({
    id: entry.id, name: entry.name, size: Math.max(0, Math.floor(Number(entry.size) || 0)),
    ...(typeof entry.text === 'string' ? { text: entry.text } : typeof entry.url === 'string' ? { url: entry.url } : { file: { hash: entry.file.hash, ...(entry.file.mimeType ? { mimeType: entry.file.mimeType } : {}), ...(entry.file.name ? { name: entry.file.name } : {}) } })
  })) };
}

// A text model that draws pictures by itself (src/data/tool-models.js): the picture model (OpenRouter's images endpoint) and whether the person is asked
// before each picture. The key of the picture model is `secrets.imageKey`.
const IMAGE_GENERATION = object({
  model: object({
    provider: literal(...IMAGE_PROVIDERS),
    id: string({ min: 1, max: 200 }),
    info: custom((info) => isObject(info) && JSON.stringify(info).length <= 16_384, 'must be an object of at most 16 KB')
  }),
  permission: literal(...IMAGE_PERMISSIONS)
});
function checkImageGeneration(value, path, fail) {
  return reportTo(IMAGE_GENERATION, value, path, fail);
}

const isInteger = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const isDataImage = (value) => typeof value === 'string' && value.startsWith('data:image/') && value.indexOf(';base64,') > 10;
// A picture the person's cloud space already keeps (the marker the app's sync writes): the server reads it from there.
const isImageMarker = (value) => isObject(value) && isObject(value[CLOUD_ASSET]) && text(value[CLOUD_ASSET].path, 300) && String(value[CLOUD_ASSET].mimeType || '').startsWith('image/');
// A file the person's cloud space keeps (any kind): the server reads it from there.
const isFileMarker = (value) => isObject(value) && isObject(value[CLOUD_ASSET]) && text(value[CLOUD_ASSET].path, 300);

/**
 * The reply a visual check asked for again is about (`kind: 'vision'`, the button of a check that did not finish): its id, its text, the
 * presentations Python made in it, and the files to look at again.
 */
const VISION_FILE_PART = custom((part) => {
  const file = part?.sandboxFile;
  return isObject(file) && text(file.id, 200) && text(file.name, 300) && (typeof file.data === 'string' || isFileMarker(file.data));
}, 'must be a file Python made');
const VISION_SOURCE = object({
  messageId: string({ min: 1, max: 100, }),
  text: string({ max: LIMITS.maxSystemInstructionChars }),
  parts: listOf(VISION_FILE_PART, { max: 40, message: 'must be a list of at most 40 files', perItem: true }),
  fileIds: listOf(string({ min: 1, max: 200 }), { min: 1, max: 20, message: 'must be a list of 1 to 20 file ids' })
});
function checkVisionSource(source, fail) {
  reportTo(VISION_SOURCE, source, 'source', fail);
}

// What the page may ask of an image model, field by field. The page offers 1 to 10 in its Count menu; '' for a size means the model sets its own (it is left out of the request to the provider); a GIF
// (GPT Image 2.6) has the number of frames the page offers (2 to 16) and the time of one in milliseconds (20 to 2000).
const shortText = (max) => string({ min: 1, max, });
const IMAGE_CONFIG = object({
  aspectRatio: custom((value) => IMAGE_ASPECT_RATIOS.includes(value), 'is not a ratio the app offers'),
  resolution: optional(custom((value) => value === '' || IMAGE_RESOLUTIONS.includes(value), 'is not a size the app offers')),
  n: optional(integer({ min: 1, max: 10 })),
  size: optional(shortText(40)),
  quality: optional(shortText(40)),
  outputFormat: optional(shortText(20)),
  background: optional(shortText(20)),
  reasoningEffort: optional(shortText(40)),
  outputCompression: optional(integer({ min: 0, max: 100 })),
  svgWriter: optional(custom((value) => value === true, 'must be true when given')),
  frameCount: optional(integer({ min: 2, max: 16 })),
  frameDuration: optional(integer({ min: 20, max: 2000 })),
  seed: optional(custom((value) => Number.isSafeInteger(value), 'must be a whole number')),
  provider: optional(custom((value) => isObject(value) && JSON.stringify(value).length <= 4096, 'must be an object of at most 4 KB'))
});

/** A request for an image (`kind: 'image'`): the prompt, the size and shape, the pictures to start from, and the key. */
function validateImageSpec(input) {
  const errors = [];
  const fail = (path, message) => errors.push({ path, message });
  for (const name of Object.keys(input)) if (!IMAGE_TOP_LEVEL.includes(name)) fail(name, 'is not a known field');
  if (!text(input.clientVersion, 40)) fail('clientVersion', 'must be a short text');
  if (!UUID.test(String(input.conversationId || ''))) fail('conversationId', 'must be an id');
  if (!UUID.test(String(input.assistantMessageId || ''))) fail('assistantMessageId', 'must be an id');
  if (!Number.isInteger(input.sequence) || input.sequence < 0) fail('sequence', 'must be a whole number from 0');

  const model = input.model;
  if (!isObject(model)) fail('model', 'must be an object');
  else {
    // Image models are OpenRouter's (the images endpoint); a text model of any provider may write an SVG.
    if (![...IMAGE_PROVIDERS, ...SVG_TEXT_PROVIDERS].includes(model.provider)) fail('model.provider', `an image is made with ${IMAGE_PROVIDERS.join(' or ')}, or an SVG is written by a text model`);
    if (!text(model.id, 200)) fail('model.id', 'must be a short text');
    if (!isObject(model.info)) fail('model.info', 'must be an object');
  }

  const request = input.request;
  if (!isObject(request)) fail('request', 'must be an object');
  else {
    if (!LANGUAGES.includes(request.language)) fail('request.language', `must be one of ${LANGUAGES.join(', ')}`);
    if (request.messageMetadata !== undefined && (!isObject(request.messageMetadata) || JSON.stringify(request.messageMetadata).length > 8192)) fail('request.messageMetadata', 'must be an object of at most 8 KB');
    for (const name of Object.keys(request)) if (!['language', 'messageMetadata'].includes(name)) fail(`request.${name}`, 'is not a known field');
  }

  const image = input.image;
  let config = {};
  let references = [];
  let groups = null;
  let gifEdit = null;
  if (!isObject(image)) fail('image', 'must be an object');
  else {
    for (const name of Object.keys(image)) if (!['prompt', 'config', 'references', 'groups', 'safetyId', 'gifEdit'].includes(name)) fail(`image.${name}`, 'is not a known field');
    if (!text(image.prompt, LIMITS.maxImagePromptChars)) fail('image.prompt', `must be a text of at most ${LIMITS.maxImagePromptChars} characters`);
    if (!isObject(image.config)) fail('image.config', 'must be an object');
    else {
      const given = image.config;
      reportTo(IMAGE_CONFIG, given, 'image.config', fail);
      config = Object.fromEntries(IMAGE_CONFIG_FIELDS.filter((name) => given[name] !== undefined && given[name] !== '').map((name) => [name, given[name]]));
      if (SVG_TEXT_PROVIDERS.includes(model?.provider) && !(given.svgWriter === true && given.outputFormat === 'svg')) fail('model.provider', 'is for an SVG written by a text model only');
    }
    if (image.references !== undefined) {
      if (!Array.isArray(image.references) || image.references.length > LIMITS.maxImageReferences) fail('image.references', `must be a list of at most ${LIMITS.maxImageReferences} pictures`);
      else {
        image.references.forEach((reference, index) => {
          if (!isDataImage(reference) && !isImageMarker(reference)) fail(`image.references[${index}]`, 'must be a picture (a data address or a file of the cloud space)');
        });
        references = image.references;
      }
    }
    // Frames of a GIF edited in the editor of a picture (src/app/runtime/images/gif-frame-edit.js): the GIF they came from (a data address or a file of the cloud space), and which frame of how many each of the
    // `references` is, in the same order. The server asks the model for each frame on its own and puts the answers back in the GIF.
    if (image.gifEdit !== undefined) {
      const edit = image.gifEdit;
      if (!isObject(edit)) fail('image.gifEdit', 'must be an object');
      else {
        for (const name of Object.keys(edit)) if (!['source', 'edits', 'all', 'sheet', 'speed'].includes(name)) fail(`image.gifEdit.${name}`, 'is not a known field');
        if (!isDataImage(edit.source) && !isImageMarker(edit.source)) fail('image.gifEdit.source', 'must be a picture (a data address or a file of the cloud space)');
        if (!Array.isArray(edit.edits) || edit.edits.length < 1 || edit.edits.length > 16) fail('image.gifEdit.edits', 'must be a list of 1 to 16 frames');
        else {
          edit.edits.forEach((frame, index) => {
            if (!isObject(frame) || !isInteger(frame.count, 2, 16) || !isInteger(frame.index, 0, 15) || frame.index >= frame.count) fail(`image.gifEdit.edits[${index}]`, 'must say which frame (0 to 15) of how many (2 to 16)');
          });
          if (references.length !== edit.edits.length) fail('image.gifEdit.edits', 'must have one frame for each of the references');
        }
        if (edit.all !== undefined && edit.all !== true) fail('image.gifEdit.all', 'must be true when given');
        if (edit.sheet !== undefined && (edit.sheet !== true || edit.all !== true || edit.edits?.length !== 1)) fail('image.gifEdit.sheet', 'must be true, with all, for one picture (the sheet)');
        if (edit.speed !== undefined && !(typeof edit.speed === 'number' && edit.speed >= 0.25 && edit.speed <= 4)) fail('image.gifEdit.speed', 'must be a number from 0.25 to 4');
        if (!errors.length) gifEdit = { source: edit.source, edits: edit.edits.map((frame) => ({ index: frame.index, count: frame.count })), ...(edit.all ? { all: true } : {}), ...(edit.sheet ? { sheet: true } : {}), ...(edit.speed ? { speed: edit.speed } : {}) };
      }
    }
    // The pictures of an earlier reply, each built on by the picture at its place: one request for each group (server/image-run.js).
    if (image.groups !== undefined) {
      if (!Array.isArray(image.groups) || image.groups.length < 2 || image.groups.length > 10) fail('image.groups', 'must be a list of 2 to 10 groups');
      else {
        groups = image.groups.map((group, groupIndex) => {
          if (!isObject(group)) { fail(`image.groups[${groupIndex}]`, 'must be an object'); return null; }
          for (const name of Object.keys(group)) if (!['references', 'aspectRatio'].includes(name)) fail(`image.groups[${groupIndex}].${name}`, 'is not a known field');
          const list = group.references === undefined ? [] : group.references;
          if (!Array.isArray(list) || list.length > LIMITS.maxImageReferences) fail(`image.groups[${groupIndex}].references`, `must be a list of at most ${LIMITS.maxImageReferences} pictures`);
          else list.forEach((reference, index) => {
            if (!isDataImage(reference) && !isImageMarker(reference)) fail(`image.groups[${groupIndex}].references[${index}]`, 'must be a picture (a data address or a file of the cloud space)');
          });
          if (group.aspectRatio !== undefined && !IMAGE_ASPECT_RATIOS.includes(group.aspectRatio)) fail(`image.groups[${groupIndex}].aspectRatio`, 'is not a ratio the app offers');
          return { references: Array.isArray(list) ? list : [], ...(group.aspectRatio ? { aspectRatio: group.aspectRatio } : {}) };
        });
      }
    }
  }

  const secrets = input.secrets;
  if (!isObject(secrets)) fail('secrets', 'must be an object');
  else {
    if (!text(secrets.providerKey, 600)) fail('secrets.providerKey', 'is needed');
    for (const name of Object.keys(secrets)) if (name !== 'providerKey') fail(`secrets.${name}`, 'is not a known field');
  }

  if (errors.length) return { ok: false, errors: errors.slice(0, 20) };
  return {
    ok: true,
    spec: {
      protocol: input.protocol,
      kind: 'image',
      clientVersion: input.clientVersion,
      conversationId: input.conversationId,
      assistantMessageId: input.assistantMessageId,
      sequence: input.sequence,
      model: { provider: model.provider, id: model.id, info: model.info },
      // What the rest of the server reads of any reply (the language of its error, the metadata of its message); an image has no history.
      request: { history: [], currentMessage: { parts: [] }, systemInstruction: '', language: request.language, ...(request.messageMetadata ? { messageMetadata: request.messageMetadata } : {}) },
      tools: { webSearch: 'off', searchProvider: 'tavily', advanced: false },
      image: { prompt: image.prompt, config, references, ...(groups ? { groups } : {}), ...(gifEdit ? { gifEdit } : {}), ...(image.safetyId === false ? { safetyId: false } : {}) },
      secrets: { providerKey: secrets.providerKey }
    }
  };
}

function checkSkillsAndConnectors(tools, fail) {
  // The skills the model may load by itself (the person's skills, each a name and when it applies): their text is read by the server when one is called for.
  if (tools.skills !== undefined) {
    if (!Array.isArray(tools.skills) || tools.skills.length > MAX_LISTED_SKILLS) fail('tools.skills', `must be a list of at most ${MAX_LISTED_SKILLS} skills`);
    else tools.skills.forEach((entry, index) => {
      if (!isObject(entry) || !isSkillName(entry.name) || !text(entry.description, SKILL_DESCRIPTION_MAX)) fail(`tools.skills[${index}]`, 'must have a skill name and a description');
      // `files`: the skill has files the model may read; `given`: the person asked for it with "/", so its text was given whole.
      else if ((entry.files !== undefined && typeof entry.files !== 'boolean') || (entry.given !== undefined && typeof entry.given !== 'boolean')) fail(`tools.skills[${index}]`, '`files` and `given` must be true or false');
    });
  }
  // The connectors the person has logged in to may be used (not in a temporary chat): the server reads which ones from the person's own connections.
  if (tools.connectors !== undefined && typeof tools.connectors !== 'boolean') fail('tools.connectors', 'must be true or false');
  // The interactive panels as a tool (src/shared/apps/panel-tool.js): how much the person wants to see of them, and whether photos can be looked for.
  if (tools.panels !== undefined && (!isObject(tools.panels) || !VISUAL_REPLIES.includes(tools.panels.mode) || (tools.panels.pictures !== undefined && typeof tools.panels.pictures !== 'boolean'))) fail('tools.panels', 'must have a mode and, if given, whether there are pictures');
  // The scheduled tasks (server/schedules/tool.js): the model may keep tasks for the person. The time zone of the person, and how this model searches the web and whether it has Python when a task runs.
  if (tools.schedules !== undefined && (!isObject(tools.schedules) || !isTimeZone(tools.schedules.timeZone) || !WEB_SEARCH.includes(tools.schedules.webSearch) || typeof tools.schedules.advanced !== 'boolean')) fail('tools.schedules', 'must have a time zone, a way to search and whether Python is there');
  // The spaces (server/spaces/tool.js): the model may make pages of their own for the person.
  if (tools.spaces !== undefined && (!isObject(tools.spaces) || !isTimeZone(tools.spaces.timeZone) || (tools.spaces.open !== undefined && !UUID.test(String(tools.spaces.open))))) fail('tools.spaces', 'must have a time zone, and an open space by its id');
  // The browser (server/browser-tools.js): the conversation has it switched on. Whether the person may use it is decided by the server, not by this field.
  if (tools.browser !== undefined && typeof tools.browser !== 'boolean') fail('tools.browser', 'must be true or false');
  // Asked for in the extension: the browser is the person's own, on this computer (server/computers/), and this is the page they have in front of them.
  const isPage = (page) => isObject(page) && text(page.url, 2000) && typeof page.title === 'string' && page.title.length <= 300;
  if (tools.computer !== undefined && (!isObject(tools.computer) || tools.browser !== true || !UUID.test(String(tools.computer.id)) || (tools.computer.page !== undefined && !isPage(tools.computer.page)) || (tools.computer.more !== undefined && (!Array.isArray(tools.computer.more) || tools.computer.more.length > 8 || !tools.computer.more.every(isPage))))) fail('tools.computer', 'must have the id of a computer and, if given, the page it shows and the tabs that were added');
  // How much the model may do in the browser before the person is asked, and the sites of the settings that are not asked about or not worked on (server/browser-modes.js).
  if (tools.browserMode !== undefined && !BROWSER_MODES.includes(tools.browserMode)) fail('tools.browserMode', `must be one of ${BROWSER_MODES.join(', ')}`);
  for (const field of ['browserAllow', 'browserBlock']) if (tools[field] !== undefined && (!Array.isArray(tools[field]) || tools[field].length > MAX_SITES || !tools[field].every((site) => text(site, 120)))) fail(`tools.${field}`, 'must be a list of sites');
  // The page shows what the model says between its calls among the steps (shared/run-record/narration.js).
  if (tools.narration !== undefined && typeof tools.narration !== 'boolean') fail('tools.narration', 'must be true or false');
  // The message is a task for the browser (the page's judgement): the reply begins with it, not with a web search or code (server/browser-tools.js).
  if (tools.browserFirst !== undefined && typeof tools.browserFirst !== 'boolean') fail('tools.browserFirst', 'must be true or false');
  // The page can show the work of the browser apart from the reply that asked for it: another model does it while the person goes on talking (server/browser-work.js).
  if (tools.browserApart !== undefined && typeof tools.browserApart !== 'boolean') fail('tools.browserApart', 'must be true or false');
  // Whether the login state of the browser is kept after the reply (the setting "keep me logged in"; kept when nothing is said).
  if (tools.browserKeepLogin !== undefined && typeof tools.browserKeepLogin !== 'boolean') fail('tools.browserKeepLogin', 'must be true or false');
}

/**
 * A request for a council (`kind: 'council'`, docs/superpowers/specs/2026-10-08-server-council-design.md): 2 to 5 models answer the same
 * message (twice, in a deliberation), and a synthesizer writes the answer. Each model comes with the information the page has about it, as for
 * any reply; the keys are one for each provider the models use.
 */
function validateCouncilSpec(input) {
  const errors = [];
  const fail = (path, message) => errors.push({ path, message });
  for (const name of Object.keys(input)) if (!COUNCIL_TOP_LEVEL.includes(name)) fail(name, 'is not a known field');
  if (!text(input.clientVersion, 40)) fail('clientVersion', 'must be a short text');
  if (!UUID.test(String(input.conversationId || ''))) fail('conversationId', 'must be an id');
  if (!UUID.test(String(input.assistantMessageId || ''))) fail('assistantMessageId', 'must be an id');
  if (!Number.isInteger(input.sequence) || input.sequence < 0) fail('sequence', 'must be a whole number from 0');

  const checkModel = (model, path) => checkModelOf(model, path, fail);

  const council = input.council;
  let participants = [];
  let synthesizer = null;
  let translator = null;
  if (!isObject(council)) fail('council', 'must be an object');
  else {
    for (const name of Object.keys(council)) if (!['mode', 'showRawResponses', 'showComparisonTable', 'participants', 'synthesizer', 'translator'].includes(name)) fail(`council.${name}`, 'is not a known field');
    if (!COUNCIL_MODES.includes(council.mode)) fail('council.mode', `must be one of ${COUNCIL_MODES.join(', ')}`);
    for (const name of ['showRawResponses', 'showComparisonTable']) if (typeof council[name] !== 'boolean') fail(`council.${name}`, 'must be true or false');
    if (!Array.isArray(council.participants) || council.participants.length < 2 || council.participants.length > LIMITS.maxCouncilModels) fail('council.participants', `must be a list of 2 to ${LIMITS.maxCouncilModels} models`);
    else {
      participants = council.participants.map((model, index) => checkModel(model, `council.participants[${index}]`));
      if (new Set(council.participants.map((model) => model?.id)).size !== council.participants.length) fail('council.participants', 'must name each model once');
    }
    synthesizer = checkModel(council.synthesizer, 'council.synthesizer');
    if (council.translator !== undefined && council.translator !== null) translator = checkModel(council.translator, 'council.translator');
  }

  const request = input.request;
  if (!isObject(request)) fail('request', 'must be an object');
  else {
    if (!Array.isArray(request.history)) fail('request.history', 'must be a list');
    else {
      if (request.history.length > LIMITS.maxHistoryMessages) fail('request.history', `has more than ${LIMITS.maxHistoryMessages} messages`);
      request.history.slice(0, LIMITS.maxHistoryMessages).forEach((message, index) => {
        if (!isObject(message) || !ROLES.includes(message.role) || !Array.isArray(message.parts)) fail(`request.history[${index}]`, 'must have a role and parts');
      });
    }
    if (!isObject(request.currentMessage) || !Array.isArray(request.currentMessage.parts) || request.currentMessage.parts.length === 0) fail('request.currentMessage', 'must have parts');
    // What each kind of call is told (memory, the persona, the learning mode and so on, put together by the page for the three purposes).
    if (!isObject(request.systemInstructions)) fail('request.systemInstructions', 'must be an object');
    else for (const name of ['participant', 'deliberation', 'synthesis']) {
      if (typeof request.systemInstructions[name] !== 'string' || request.systemInstructions[name].length > LIMITS.maxSystemInstructionChars) fail(`request.systemInstructions.${name}`, `must be a text of at most ${LIMITS.maxSystemInstructionChars} characters`);
    }
    if (request.messageMetadata !== undefined && (!isObject(request.messageMetadata) || JSON.stringify(request.messageMetadata).length > 8192)) fail('request.messageMetadata', 'must be an object of at most 8 KB');
    if (!LANGUAGES.includes(request.language)) fail('request.language', `must be one of ${LANGUAGES.join(', ')}`);
    for (const name of Object.keys(request)) if (!['history', 'currentMessage', 'systemInstructions', 'messageMetadata', 'language'].includes(name)) fail(`request.${name}`, 'is not a known field');
  }

  const tools = input.tools;
  if (!isObject(tools)) fail('tools', 'must be an object');
  else {
    if (!['off', 'on'].includes(tools.webSearch)) fail('tools.webSearch', 'must be off or on');
    if (tools.searchProvider !== undefined && !SEARCH_PROVIDERS.includes(tools.searchProvider)) fail('tools.searchProvider', `must be one of ${SEARCH_PROVIDERS.join(', ')}`);
    if (tools.searchDepth !== undefined && !SEARCH_DEPTHS.includes(tools.searchDepth)) fail('tools.searchDepth', `must be one of ${SEARCH_DEPTHS.join(', ')}`);
    // What the members may read by themselves (docs/superpowers/specs/2026-10-19-council-tools-design.md): the person's skills and connectors, as for a reply.
    checkSkillsAndConnectors(tools, fail);
    // The files of the project the chat is in: each member looks into them by itself, read-only (docs/superpowers/specs/2026-11-01-project-files-multimodal-design.md, R9).
    if (tools.projectFiles !== undefined) checkProjectFilesTool(tools, fail);
    for (const name of Object.keys(tools)) if (!['webSearch', 'searchProvider', 'searchDepth', 'openaiWebSearch', 'openaiSafetyId' /* sent by older pages, ignored */, 'skills', 'connectors', 'projectFiles', 'synthesis'].includes(name)) fail(`tools.${name}`, 'is not a known field');
  }
  // What the synthesizer may use besides (§2.2): Python with the Design menu's choices and the files of the message, and the CLI tools with their
  // sites; and the visual check of a presentation it writes. Checked as the tools of a reply are, since the synthesis is made as one.
  let synthesisTools = null;
  if (isObject(tools) && tools.synthesis !== undefined) {
    const given = tools.synthesis;
    if (!isObject(given)) fail('tools.synthesis', 'must be an object');
    else {
      for (const name of Object.keys(given)) if (!['advanced', 'designs', 'inputs', 'cli', 'net', 'visionCheck'].includes(name)) fail(`tools.synthesis.${name}`, 'is not a known field');
      const own = Object.fromEntries(['designs', 'inputs', 'cli', 'net', 'visionCheck'].filter((name) => given[name] !== undefined).map((name) => [name, given[name]]));
      const asReply = validateRunSpec({
        protocol: input.protocol,
        clientVersion: '0',
        conversationId: input.conversationId,
        assistantMessageId: input.assistantMessageId,
        sequence: 0,
        model: { provider: 'synthesis', id: 'synthesis', info: {} },
        request: { history: [], currentMessage: { parts: [{ text: 'synthesis' }] }, systemInstruction: '', language: 'en' },
        tools: { webSearch: 'off', advanced: given.advanced, ...own },
        secrets: { providerKey: 'synthesis' }
      });
      if (!asReply.ok) for (const error of asReply.errors) fail(String(error.path).replace(/^tools\./, 'tools.synthesis.'), error.message);
      else {
        const { webSearch: _off, searchProvider: _provider, searchDepth: _depth, openaiWebSearch: _openaiSearch, openaiSafetyId: _openaiId, ...checked } = asReply.spec.tools;
        synthesisTools = checked;
      }
    }
  }

  const secrets = input.secrets;
  const keys = {};
  if (!isObject(secrets)) fail('secrets', 'must be an object');
  else {
    for (const name of Object.keys(secrets)) if (!['keys', 'searchKey', 'searchKeyAlt', 'embeddingKey'].includes(name)) fail(`secrets.${name}`, 'is not a known field');
    if (!isObject(secrets.keys)) fail('secrets.keys', 'must be an object');
    else {
      for (const [name, key] of Object.entries(secrets.keys)) {
        if (!COUNCIL_PROVIDERS.includes(name)) fail(`secrets.keys.${name}`, 'is not a known provider');
        else if (!text(key, 600)) fail(`secrets.keys.${name}`, 'must be a key');
        else keys[name] = key;
      }
      // Every provider a model of the council is asked at has to have its key.
      for (const model of [...participants, synthesizer, translator]) {
        if (model && COUNCIL_PROVIDERS.includes(model.provider) && !keys[model.provider]) fail(`secrets.keys.${model.provider}`, 'is needed for a model of the council');
      }
    }
    if (secrets.searchKey !== undefined && !text(secrets.searchKey, 600)) fail('secrets.searchKey', 'must be a key or left out');
    if (secrets.searchKeyAlt !== undefined && (!text(secrets.searchKeyAlt, 600) || !text(secrets.searchKey, 600))) fail('secrets.searchKeyAlt', 'must be a key, and only with a searchKey');
    // Each member searches by itself (Gemini with Google, the others with Tavily or TinyFish when a key is given; without one they answer without searching).
    // The key of the embedding model for the question of a search by meaning over the files of the project: kept for this run only.
    const meaning = isObject(tools?.projectFiles?.vector);
    if (secrets.embeddingKey !== undefined && (!text(secrets.embeddingKey, 600) || !meaning)) fail('secrets.embeddingKey', 'must be a key, and only with tools.projectFiles.vector');
    if (meaning && !text(secrets.embeddingKey, 600)) fail('secrets.embeddingKey', 'is needed for a search by meaning');
  }

  if (errors.length) return { ok: false, errors: errors.slice(0, 20) };
  return {
    ok: true,
    spec: {
      protocol: input.protocol,
      kind: 'council',
      clientVersion: input.clientVersion,
      conversationId: input.conversationId,
      assistantMessageId: input.assistantMessageId,
      sequence: input.sequence,
      // What the rest of the server reads of any reply: the model recorded with the run is the synthesizer's.
      model: synthesizer,
      council: {
        mode: council.mode,
        showRawResponses: council.showRawResponses,
        showComparisonTable: council.showComparisonTable,
        participants,
        synthesizer,
        translator
      },
      request: {
        history: request.history,
        currentMessage: request.currentMessage,
        systemInstruction: '',
        systemInstructions: { participant: request.systemInstructions.participant, deliberation: request.systemInstructions.deliberation, synthesis: request.systemInstructions.synthesis },
        language: request.language,
        ...(request.messageMetadata ? { messageMetadata: request.messageMetadata } : {})
      },
      tools: {
        webSearch: tools.webSearch,
        searchProvider: tools.searchProvider || 'tavily',
        searchDepth: tools.searchDepth === 'advanced' ? 'advanced' : 'basic',
        advanced: false,
        ...(Array.isArray(tools.skills) && listedSkills(tools.skills).length ? { skills: listedSkills(tools.skills) } : {}),
        ...(tools.connectors === true ? { connectors: true } : {}),
        ...(tools.browser === true ? { browser: true } : {}),
        ...(tools.browser === true && tools.browserFirst === true ? { browserFirst: true } : {}),
        ...(tools.browser === true && tools.browserKeepLogin === false ? { browserKeepLogin: false } : {}),
        ...(tools.browser === true ? modeFields(tools) : {}),
        ...(projectFileEntries(tools.projectFiles)?.length || tools.projectFiles?.media?.length ? { projectFiles: normalizeProjectFiles(tools.projectFiles) } : {}),
        ...(synthesisTools ? { synthesis: synthesisTools } : {})
      },
      secrets: { keys, ...(secrets.searchKey ? { searchKey: secrets.searchKey } : {}), ...(secrets.searchKeyAlt ? { searchKeyAlt: secrets.searchKeyAlt } : {}), ...(secrets.embeddingKey ? { embeddingKey: secrets.embeddingKey } : {}) }
    }
  };
}

/**
 * Checks a request body. Returns { ok: true, spec } (the checked copy, with only the known fields) or { ok: false, errors: [{ path, message }] }.
 * A request of another protocol version is told apart (`unsupportedProtocol`) so it can be answered with 426.
 */
export function validateRunSpec(input) {
  const errors = [];
  const fail = (path, message) => errors.push({ path, message });
  if (!isObject(input)) return { ok: false, errors: [{ path: '', message: 'must be an object' }] };
  if (input.protocol !== PROTOCOL_VERSION) return { ok: false, unsupportedProtocol: true, errors: [{ path: 'protocol', message: `this server speaks protocol ${PROTOCOL_VERSION}` }] };
  if (input.kind === 'image') return validateImageSpec(input);
  if (input.kind === 'council') return validateCouncilSpec(input);
  for (const name of Object.keys(input)) if (!TOP_LEVEL.includes(name)) fail(name, 'is not a known field');

  if (!text(input.clientVersion, 40)) fail('clientVersion', 'must be a short text');
  // The time each part of sending took on the page, in milliseconds (kept with the run to read a slow start; it changes nothing).
  if (input.clientMarks !== undefined) {
    const marks = input.clientMarks;
    if (!isObject(marks) || Object.keys(marks).length > 8) fail('clientMarks', 'must be an object of at most 8 numbers');
    else for (const [label, ms] of Object.entries(marks)) if (!/^[a-z_]{1,24}$/.test(label) || !Number.isFinite(ms) || ms < 0 || ms > 3_600_000) fail(`clientMarks.${label}`, 'must be a number of milliseconds');
  }
  if (!UUID.test(String(input.conversationId || ''))) fail('conversationId', 'must be an id');
  if (!UUID.test(String(input.assistantMessageId || ''))) fail('assistantMessageId', 'must be an id');
  if (!Number.isInteger(input.sequence) || input.sequence < 0) fail('sequence', 'must be a whole number from 0');

  const model = input.model;
  if (!isObject(model)) fail('model', 'must be an object');
  else {
    if (!text(model.provider, 60)) fail('model.provider', 'must be a short text');
    if (!text(model.id, 200)) fail('model.id', 'must be a short text');
    if (!isObject(model.info)) fail('model.info', 'must be an object');
  }

  const request = input.request;
  if (!isObject(request)) fail('request', 'must be an object');
  else {
    if (!Array.isArray(request.history)) fail('request.history', 'must be a list');
    else {
      if (request.history.length > LIMITS.maxHistoryMessages) fail('request.history', `has more than ${LIMITS.maxHistoryMessages} messages`);
      request.history.slice(0, LIMITS.maxHistoryMessages).forEach((message, index) => {
        if (!isObject(message) || !ROLES.includes(message.role) || !Array.isArray(message.parts)) fail(`request.history[${index}]`, 'must have a role and parts');
      });
    }
    if (!isObject(request.currentMessage) || !Array.isArray(request.currentMessage.parts) || request.currentMessage.parts.length === 0) fail('request.currentMessage', 'must have parts');
    if (typeof request.systemInstruction !== 'string' || request.systemInstruction.length > LIMITS.maxSystemInstructionChars) fail('request.systemInstruction', `must be a text of at most ${LIMITS.maxSystemInstructionChars} characters`);
    // The slip of the memory (what bears on this message): the server puts it after the message, in the copy of the request only.
    if (request.memorySlip !== undefined && (typeof request.memorySlip !== 'string' || request.memorySlip.length > LIMITS.maxMemorySlipChars)) fail('request.memorySlip', `must be a text of at most ${LIMITS.maxMemorySlipChars} characters`);
    if (request.generation !== undefined && !isObject(request.generation)) fail('request.generation', 'must be an object');
    if (request.reasoningEffort !== undefined && request.reasoningEffort !== null && !text(request.reasoningEffort, 40)) fail('request.reasoningEffort', 'must be a short text');
    if (request.messageMetadata !== undefined && (!isObject(request.messageMetadata) || JSON.stringify(request.messageMetadata).length > 8192)) fail('request.messageMetadata', 'must be an object of at most 8 KB');
    if (!LANGUAGES.includes(request.language)) fail('request.language', `must be one of ${LANGUAGES.join(', ')}`);
  }

  const tools = input.tools;
  let imageGeneration = null;
  if (!isObject(tools)) fail('tools', 'must be an object');
  else {
    if (!WEB_SEARCH.includes(tools.webSearch)) fail('tools.webSearch', `must be one of ${WEB_SEARCH.join(', ')}`);
    if (tools.searchProvider !== undefined && !SEARCH_PROVIDERS.includes(tools.searchProvider)) fail('tools.searchProvider', `must be one of ${SEARCH_PROVIDERS.join(', ')}`);
    if (tools.searchDepth !== undefined && !SEARCH_DEPTHS.includes(tools.searchDepth)) fail('tools.searchDepth', `must be one of ${SEARCH_DEPTHS.join(', ')}`);
    if (typeof tools.advanced !== 'boolean') fail('tools.advanced', 'must be true or false');
    if (tools.webSearch === 'packet' && tools.advanced !== false) fail('tools.webSearch', 'a search packet is for replies without Python');
    if (tools.webSearch === 'briefing' && tools.advanced !== true) fail('tools.webSearch', 'briefing is for replies with Python');
    // The Design menu's choices (a template name each, or "auto"), and the files of this message that Python is given.
    if (tools.designs !== undefined) {
      if (!isObject(tools.designs)) fail('tools.designs', 'must be an object');
      else for (const kind of ['deck', 'document']) if (tools.designs[kind] !== undefined && !text(tools.designs[kind], 80)) fail(`tools.designs.${kind}`, 'must be a short text');
    }
    // The visual check of presentations after the reply: asked for by the page (its setting is on, the model can see images, it is not a
    // council); `deckDesign` is the conversation's template choice and `advanced` whether Python may redo a deck it drew.
    if (tools.visionCheck !== undefined && tools.visionCheck !== null) {
      if (!isObject(tools.visionCheck)) fail('tools.visionCheck', 'must be an object');
      else {
        if (tools.visionCheck.deckDesign !== undefined && !text(tools.visionCheck.deckDesign, 80)) fail('tools.visionCheck.deckDesign', 'must be a short text');
        if (tools.visionCheck.advanced !== undefined && typeof tools.visionCheck.advanced !== 'boolean') fail('tools.visionCheck.advanced', 'must be true or false');
      }
    }
    // The memory of notes (docs/superpowers/specs/2026-10-30-memory-redesign-design.md, §5): the reply may look up and write notes. The server reads the notes themselves from the
    // table of the person (so it works on what is there now); the page says whether writing is allowed, and gives the person's own messages of the conversation that a write is checked against.
    if (tools.memory !== undefined) {
      if (!isObject(tools.memory)) fail('tools.memory', 'must be an object');
      else {
        if (typeof tools.memory.canWrite !== 'boolean') fail('tools.memory.canWrite', 'must be true or false');
        // `curator`: the reply's model has no memory tools (or its provider refuses them beside its own search): the server learns from the turn after the reply, with a small model (memory-curator.js).
        if (tools.memory.curator !== undefined && typeof tools.memory.curator !== 'boolean') fail('tools.memory.curator', 'must be true or false');
        // `history`: the reply may also look back through the person's past conversations in the cloud workspace (a cloud account). `vector`: and by meaning, with the key of `secrets.embeddingKey`.
        // `scope`: the project whose notes this chat keeps for itself (memory-notes/scope.js); none for a chat that uses the memory of the account.
        if (tools.memory.scope !== undefined && !text(tools.memory.scope, 80)) fail('tools.memory.scope', 'must be the id of a project');
        if (tools.memory.project !== undefined && !text(tools.memory.project, 80)) fail('tools.memory.project', 'must be the id of a project');
        // `sharedProject`: the chat was made in a shared project of someone else; its notes are the project's (the owner's), and the server checks the person's role in it (server/shared-project-memory.js).
        if (tools.memory.sharedProject !== undefined && !/^[0-9a-f-]{36}$/i.test(String(tools.memory.sharedProject))) fail('tools.memory.sharedProject', 'must be the id of a shared project');
        if (tools.memory.history !== undefined && typeof tools.memory.history !== 'boolean') fail('tools.memory.history', 'must be true or false');
        if (tools.memory.vector !== undefined && (!isObject(tools.memory.vector) || !['gemini', 'openrouter'].includes(tools.memory.vector.provider))) fail('tools.memory.vector', 'must name the provider of the embedding model (gemini or openrouter)');
        if (isObject(tools.memory.vector) && tools.memory.history !== true) fail('tools.memory.vector', 'is only for a reply that may look back through the past conversations');
        if (!Array.isArray(tools.memory.messages) || tools.memory.messages.length > LIMITS.maxMemoryMessages) fail('tools.memory.messages', `must be a list of at most ${LIMITS.maxMemoryMessages} messages`);
        else {
          tools.memory.messages.forEach((message, index) => {
            if (!isObject(message) || !text(message.id, 120) || typeof message.text !== 'string' || message.text.length > LIMITS.maxMemoryMessageChars || (message.at !== undefined && !text(message.at, 40))) fail(`tools.memory.messages[${index}]`, `must have an id and a text of at most ${LIMITS.maxMemoryMessageChars} characters`);
          });
        }
      }
    }
    // The files of the project the model may look into by itself (search_project_files, read_project_file and view_project_file).
    if (tools.projectFiles !== undefined) checkProjectFilesTool(tools, fail);
    // Speech to text for the recordings and videos of the message, made by the server (so that the reply goes on when the page is closed): which way (the key for this reply is `secrets.sttKey`; Whisper runs on the server).
    if (tools.transcription !== undefined && isObject(tools.transcription) && tools.transcription.model !== undefined && (tools.transcription.provider !== 'whisper' || !WHISPER_SIZES.includes(tools.transcription.model))) fail('tools.transcription.model', `is the size of Whisper (${WHISPER_SIZES.join(' or ')}) and only for the way whisper`);
    if (isObject(tools.transcription) && tools.transcription.language !== undefined && !SPEECH_LANGUAGES.includes(tools.transcription.language)) fail('tools.transcription.language', `is the language spoken (${SPEECH_LANGUAGES.join(', ')})`);
    if (tools.transcription !== undefined && (!isObject(tools.transcription) || !STT_PROVIDERS.includes(tools.transcription.provider))) fail('tools.transcription', `must name a way: ${STT_PROVIDERS.join(', ')}`);
    // The CLI tools (命令工具) the person chose with "@" for this message: ids of the store's tools. They run in the sandbox, so this is a reply
    // with Python (`advanced`).
    if (tools.cli !== undefined) {
      if (!Array.isArray(tools.cli) || tools.cli.length > 8) fail('tools.cli', 'must be a list of at most 8 tools');
      else {
        tools.cli.forEach((entry, index) => {
          if (!isObject(entry) || !text(entry.id, 40) || !isCliReady(getCliTool(entry.id))) fail(`tools.cli[${index}]`, 'must name a tool of the store that can be used');
          else if (entry.chosen !== undefined && typeof entry.chosen !== 'boolean') fail(`tools.cli[${index}].chosen`, 'must be true or false');
        });
        if (tools.cli.length && tools.advanced !== true) fail('tools.cli', 'CLI tools run in the sandbox: advanced must be true');
      }
    }
    // The person's rules for the sites the tools may reach (settings: netMode, netRules); the sandbox's proxy is given them.
    if (tools.net !== undefined) {
      if (!isObject(tools.net)) fail('tools.net', 'must be an object');
      else {
        if (tools.net.mode !== undefined && !NET_MODES.includes(tools.net.mode)) fail('tools.net.mode', `must be one of ${NET_MODES.join(', ')}`);
        if (tools.net.rules !== undefined) {
          if (!isObject(tools.net.rules) || Object.keys(tools.net.rules).length > NET_MAX_RULES) fail('tools.net.rules', `must be an object of at most ${NET_MAX_RULES} sites`);
          else for (const [host, rule] of Object.entries(tools.net.rules)) if (!normalizeNetHost(host) || !NET_RULES.includes(rule)) fail('tools.net.rules', 'must name sites with the rules allow, ask or deny');
        }
        if (tools.net.enabled !== undefined && typeof tools.net.enabled !== 'boolean') fail('tools.net.enabled', 'must be true or false');
        for (const name of Object.keys(tools.net)) if (!['mode', 'rules', 'enabled'].includes(name)) fail(`tools.net.${name}`, 'is not a known field');
      }
    }
    checkSkillsAndConnectors(tools, fail);
    // A picture the text model draws by itself (src/data/tool-models.js).
    if (tools.imageGeneration !== undefined) imageGeneration = checkImageGeneration(tools.imageGeneration, 'tools.imageGeneration', fail);
    if (tools.inputs !== undefined) {
      if (!Array.isArray(tools.inputs) || tools.inputs.length > 40) fail('tools.inputs', 'must be a list of at most 40 files');
      else tools.inputs.forEach((file, index) => {
        if (!isObject(file) || !text(file.name, 300) || typeof file.data !== 'string' || (file.mimeType !== undefined && !text(file.mimeType, 120))) fail(`tools.inputs[${index}]`, 'must have a name and data');
      });
    }
  }

  // A deep research (server/research.js): the topic is what the person typed; the model searches for itself (not Gemini's own search, and
  // no Python yet), so the way it searches must be the tool one.
  if (input.kind !== undefined && input.kind !== 'research' && input.kind !== 'vision') fail('kind', 'must be "research", "vision" or left out');
  // A visual check asked for again (server/vision-check.js): no reply is made, only the check of the files named.
  if (input.kind === 'vision') {
    checkVisionSource(input.source, fail);
    if (isObject(tools)) {
      if (!isObject(tools.visionCheck)) fail('tools.visionCheck', 'is needed for a visual check');
      if (tools.webSearch !== 'off') fail('tools.webSearch', 'a visual check does not search');
      if (tools.advanced !== false) fail('tools.advanced', 'a visual check is not a reply with Python');
    }
  } else if (input.source !== undefined) fail('source', 'is only for a visual check');
  if (input.kind === 'research') {
    if (!isObject(input.research) || !text(input.research.topic, 4000)) fail('research.topic', 'must be a text of at most 4000 characters');
    if (isObject(tools)) {
      if (tools.webSearch !== 'research') fail('tools.webSearch', 'a deep research searches with tools');
      if (tools.advanced !== false) fail('tools.advanced', 'a deep research does not run Python yet');
    }
    if (isObject(model) && model.provider === 'gemini') fail('model.provider', 'a deep research is not made with Gemini yet');
    if (isObject(input.research)) for (const name of Object.keys(input.research)) if (name !== 'topic') fail(`research.${name}`, 'is not a known field');
  } else if (input.research !== undefined) fail('research', 'is only for a deep research');

  // The files, documents and addresses of the person's message, made ready here (server/document-prep.js): `translator` is the model that writes a
  // document the reply's model cannot read as text (what Settings chose), `linkedPages` whether the addresses of the message are read first (the page decides).
  let translator = null;
  if (input.documents !== undefined) {
    if (!isObject(input.documents)) fail('documents', 'must be an object');
    else {
      for (const name of Object.keys(input.documents)) if (!['linkedPages', 'translator'].includes(name)) fail(`documents.${name}`, 'is not a known field');
      if (input.documents.linkedPages !== undefined && typeof input.documents.linkedPages !== 'boolean') fail('documents.linkedPages', 'must be true or false');
      if (input.documents.translator !== undefined && input.documents.translator !== null) translator = checkModelOf(input.documents.translator, 'documents.translator', fail);
    }
    if (input.kind === 'research' || input.kind === 'vision') fail('documents', 'is for a reply to a message of the person');
  }

  // Only a reply to a message of the person may draw (not a deep research, not a visual check).
  if (isObject(tools) && tools.imageGeneration !== undefined && (input.kind === 'research' || input.kind === 'vision')) fail('tools.imageGeneration', 'is for a reply to a message of the person');

  const secrets = input.secrets;
  if (!isObject(secrets)) fail('secrets', 'must be an object');
  else {
    if (!text(secrets.providerKey, 600)) fail('secrets.providerKey', 'is needed');
    // The key of the translator model's provider, when that is not the reply's (then the reply's key serves).
    if (secrets.translatorKey !== undefined && (!text(secrets.translatorKey, 600) || !translator)) fail('secrets.translatorKey', 'must be a key, and only with a translator');
    if (translator && isObject(model) && translator.provider !== model.provider && !text(secrets.translatorKey, 600)) fail('secrets.translatorKey', 'is needed for a translator of another provider');
    if (secrets.searchKey !== undefined && !text(secrets.searchKey, 600)) fail('secrets.searchKey', 'must be a key or left out');
    // The other search source's key: when the chosen one finds nothing or fails, the search goes on with it (as the page does).
    if (secrets.searchKeyAlt !== undefined && (!text(secrets.searchKeyAlt, 600) || !text(secrets.searchKey, 600))) fail('secrets.searchKeyAlt', 'must be a key, and only with a searchKey');
    if (isObject(tools) && tools.webSearch === 'packet' && !text(secrets.searchKey, 600)) fail('secrets.searchKey', 'is needed for a search packet');
    // The key of the picture model (OpenRouter's), for a text model that draws.
    if (secrets.imageKey !== undefined && (!text(secrets.imageKey, 600) || !imageGeneration)) fail('secrets.imageKey', 'must be a key, and only with tools.imageGeneration');
    if (imageGeneration && !text(secrets.imageKey, 600)) fail('secrets.imageKey', 'is needed to draw pictures');
    // The key of the embedding model for the question of a search by meaning: kept for this run only, like the others.
    const searchesByMeaning = isObject(tools?.memory?.vector) || isObject(tools?.projectFiles?.vector);
    if (secrets.embeddingKey !== undefined && (!text(secrets.embeddingKey, 600) || !searchesByMeaning)) fail('secrets.embeddingKey', 'must be a key, and only with tools.memory.vector or tools.projectFiles.vector');
    if (searchesByMeaning && !text(secrets.embeddingKey, 600)) fail('secrets.embeddingKey', 'is needed for a search by meaning');
    // The key of the speech to text provider, for this reply only (Whisper on the server needs none).
    const needsSttKey = isObject(tools?.transcription) && tools.transcription.provider !== 'whisper';
    if (secrets.sttKey !== undefined && (!text(secrets.sttKey, 600) || !needsSttKey)) fail('secrets.sttKey', 'must be a key, and only with tools.transcription of a provider');
    if (needsSttKey && !text(secrets.sttKey, 600)) fail('secrets.sttKey', 'is needed for speech to text');
    // The model the person chose for the browser (server/browser-work.js) comes with the key of its provider when that is not the reply's.
    const worker = isObject(tools) && tools.browserModel !== undefined ? checkModelOf(tools.browserModel, 'tools.browserModel', fail) : null;
    if (worker && (tools.browser !== true || tools.browserApart !== true)) fail('tools.browserModel', 'is only for a browser that is worked apart from the reply');
    if (secrets.browserKey !== undefined && (!text(secrets.browserKey, 600) || !worker)) fail('secrets.browserKey', 'must be a key, and only with tools.browserModel');
    if (worker && isObject(model) && worker.provider !== model.provider && !text(secrets.browserKey, 600)) fail('secrets.browserKey', 'is needed for a model of another provider');
    for (const name of Object.keys(secrets)) if (!['providerKey', 'searchKey', 'searchKeyAlt', 'translatorKey', 'imageKey', 'embeddingKey', 'sttKey', 'usageKeys', 'browserKey'].includes(name)) fail(`secrets.${name}`, 'is not a known field');
    // The keys that tell what is left of a credit, for a reply that makes a space (server/spaces/tool.js tries its calls out).
    if (secrets.usageKeys !== undefined && (!isObject(secrets.usageKeys) || Object.entries(secrets.usageKeys).some(([name, key]) => !USAGE_NAMES.includes(name) || !text(key, 600)))) fail('secrets.usageKeys', 'must be keys by their names');
  }

  if (errors.length) return { ok: false, errors: errors.slice(0, 20) };
  return {
    ok: true,
    spec: {
      protocol: input.protocol,
      ...(input.kind === 'research' ? { kind: 'research', research: { topic: input.research.topic.trim() } } : {}),
      ...(input.kind === 'vision' ? { kind: 'vision', source: { messageId: input.source.messageId, text: input.source.text, parts: input.source.parts.map((part) => ({ sandboxFile: { id: part.sandboxFile.id, name: part.sandboxFile.name, data: part.sandboxFile.data } })), fileIds: [...new Set(input.source.fileIds)] } } : {}),
      clientVersion: input.clientVersion,
      ...(isObject(input.clientMarks) && Object.keys(input.clientMarks).length ? { clientMarks: { ...input.clientMarks } } : {}),
      conversationId: input.conversationId,
      assistantMessageId: input.assistantMessageId,
      sequence: input.sequence,
      model: { provider: model.provider, id: model.id, info: model.info },
      request: {
        history: request.history,
        currentMessage: request.currentMessage,
        systemInstruction: request.systemInstruction,
        ...(request.memorySlip ? { memorySlip: request.memorySlip } : {}),
        ...(request.generation ? { generation: request.generation } : {}),
        ...(request.reasoningEffort ? { reasoningEffort: request.reasoningEffort } : {}),
        ...(request.messageMetadata ? { messageMetadata: request.messageMetadata } : {}),
        language: request.language
      },
      tools: {
        webSearch: tools.webSearch,
        searchProvider: tools.searchProvider || 'tavily',
        searchDepth: tools.searchDepth === 'advanced' ? 'advanced' : 'basic',
        advanced: tools.advanced,
        ...(isObject(tools.visionCheck) ? { visionCheck: { deckDesign: tools.visionCheck.deckDesign || 'auto', advanced: tools.visionCheck.advanced === true } } : {}),
        ...(tools.designs ? { designs: { deck: tools.designs.deck || 'auto', document: tools.designs.document || 'auto' } } : {}),
        ...(Array.isArray(tools.cli) && tools.cli.length ? { cli: [...new Set(tools.cli.map((entry) => entry.id))].map((id) => ({ id, chosen: tools.cli.some((entry) => entry.id === id && entry.chosen === true) })) } : {}),
        // The sites the sandbox may reach (Python and the command tools alike); `enabled: false` is the person's switch for no network at all.
        ...(tools.advanced === true && isObject(tools.net) ? { net: { mode: normalizeNetMode(tools.net.mode), rules: normalizeNetRules(tools.net.rules), ...(tools.net.enabled === false ? { enabled: false } : {}) } } : {}),
        ...(Array.isArray(tools.skills) && listedSkills(tools.skills).length ? { skills: listedSkills(tools.skills) } : {}),
        ...(tools.connectors === true ? { connectors: true } : {}),
        ...(tools.narration === true ? { narration: true } : {}),
        ...(tools.panels ? { panels: { mode: tools.panels.mode, pictures: tools.panels.pictures === true } } : {}),
        ...(tools.spaces ? { spaces: { timeZone: tools.spaces.timeZone, ...(tools.spaces.open ? { open: tools.spaces.open, ...(tools.spaces.here === true ? { here: true } : {}) } : {}), ...(tools.spaces.make === true ? { make: true } : {}), ...(tools.spaces.inProject === true ? { inProject: true } : {}) } } : {}),
        ...(tools.schedules ? { schedules: { timeZone: tools.schedules.timeZone, webSearch: tools.schedules.webSearch, advanced: tools.schedules.advanced } } : {}),
        ...(tools.browser === true ? { browser: true } : {}),
        ...(tools.browser === true && tools.computer ? { computer: { id: tools.computer.id.toLowerCase(), ...(tools.computer.page ? { page: pageOf(tools.computer.page) } : {}), ...(tools.computer.more?.length ? { more: tools.computer.more.map(pageOf) } : {}) } } : {}),
        ...(tools.browser === true && tools.browserApart === true && tools.browserModel ? { browserModel: { provider: tools.browserModel.provider, id: tools.browserModel.id, info: tools.browserModel.info } } : {}),
        ...(tools.browser === true && tools.browserApart === true ? { browserApart: true } : {}),
        ...(tools.browser === true && tools.browserFirst === true ? { browserFirst: true } : {}),
        ...(tools.browser === true && tools.browserKeepLogin === false ? { browserKeepLogin: false } : {}),
        ...(tools.browser === true ? modeFields(tools) : {}),
        ...(tools.browser === true && tools.browserApart === true && ['low', 'medium', 'high', 'chat'].includes(tools.browserEffort) ? { browserEffort: tools.browserEffort } : {}),
        ...(projectFileEntries(tools.projectFiles)?.length || tools.projectFiles?.media?.length ? { projectFiles: normalizeProjectFiles(tools.projectFiles) } : {}),
        ...(isObject(tools.memory) ? { memory: { canWrite: tools.memory.canWrite === true, ...(text(tools.memory.scope, 80) ? { scope: tools.memory.scope } : {}), ...(text(tools.memory.project, 80) ? { project: tools.memory.project } : {}), ...(tools.memory.sharedProject ? { sharedProject: String(tools.memory.sharedProject).toLowerCase() } : {}), ...(tools.memory.curator === true ? { curator: true } : {}), ...(tools.memory.history === true ? { history: true } : {}), ...(isObject(tools.memory.vector) ? { vector: { provider: tools.memory.vector.provider } } : {}), messages: tools.memory.messages.map((message) => ({ id: message.id, text: message.text, ...(message.at ? { at: message.at } : {}) })) } } : {}),
        ...(imageGeneration ? { imageGeneration } : {}),
        ...(isObject(tools.transcription) ? { transcription: { provider: tools.transcription.provider, ...(tools.transcription.model ? { model: tools.transcription.model } : {}), ...(GEMINI_STT_MODELS.includes(tools.transcription.geminiModel) ? { geminiModel: tools.transcription.geminiModel } : {}), ...(tools.transcription.language ? { language: tools.transcription.language } : {}) } } : {}),
        ...(tools.inputs?.length ? { inputs: tools.inputs.map((file) => ({ name: file.name, mimeType: file.mimeType || '', data: file.data })) } : {})
      },
      ...(input.documents ? { documents: { linkedPages: input.documents.linkedPages === true, ...(translator ? { translator } : {}) } } : {}),
      secrets: { providerKey: secrets.providerKey, ...(secrets.searchKey ? { searchKey: secrets.searchKey } : {}), ...(secrets.searchKeyAlt ? { searchKeyAlt: secrets.searchKeyAlt } : {}), ...(secrets.browserKey ? { browserKey: secrets.browserKey } : {}), ...(secrets.translatorKey ? { translatorKey: secrets.translatorKey } : {}), ...(secrets.sttKey ? { sttKey: secrets.sttKey } : {}), ...(secrets.imageKey ? { imageKey: secrets.imageKey } : {}), ...(secrets.embeddingKey ? { embeddingKey: secrets.embeddingKey } : {}), ...(tools.spaces && secrets.usageKeys ? { usageKeys: { ...secrets.usageKeys } } : {}) }
    }
  };
}
