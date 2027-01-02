import { normalizeSpeech } from '../../../data/speech-settings.js';
import { normalizeColorScheme } from '../../../data/color-scheme-choices.js';
import { normalizeCliIds, normalizeCliVersions } from '../../../data/cli-catalog.js';
import { normalizeNetHost, normalizeNetMode, normalizeNetRules } from '../../../data/cli-net.js';
import { normalizePermissions, normalizeToolModels } from '../../../data/tool-models.js';
import { normalizeStamps } from '../../../data/cli-settings-merge.js';
import { normalizeSkillIds, normalizeSkillStamps } from '../../../data/skill-settings-merge.js';
import { normalizeSettingsStamps } from '../../../data/settings-merge.js';
import { normalizeCouncilGroups, normalizeRecentModelIds } from '../../../shared/model-picker/model-groups.js';
import { normalizeSearchProvider } from './search-provider.js';
import { modeOf, sitesOf } from '../../../shared/browser/asking.js';
import { normalizeLocalKeyPolicy } from '../security/local-key-policy.js';
import { normalizeDecisionModel } from '../decisions/decision-models.js';
import { normalizeVisualReplies } from '../../../shared/apps/visual-replies.js';
import { normalizePins } from '../../../shared/pins/pin-order.js';

// The keyboard shortcuts the person changed: { id: { combo?: string, enabled?: false } }. Only the shape is checked here (the server shares this file and knows no shortcut);
// ui/shortcuts/shortcut-config.js checks the ids and the combinations when the shortcuts read them.
function normalizeKeyboardShortcutItems(value) {
  const clean = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return clean;
  for (const [id, item] of Object.entries(value).slice(0, 60)) {
    if (!/^[A-Za-z][A-Za-z0-9]{0,39}$/.test(id) || !item || typeof item !== 'object' || Array.isArray(item)) continue;
    const entry = {};
    if (typeof item.combo === 'string' && item.combo.length <= 40) entry.combo = item.combo;
    if (item.enabled === false) entry.enabled = false;
    if (Object.keys(entry).length) clean[id] = entry;
  }
  return clean;
}

export function normalizeApiKeyValue(value) {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (value && typeof value === 'object') {
    const key = Object.values(value).find(v => typeof v === 'string' && v.trim());
    return key ? key.trim() : '';
  }
  return '';
}

const SUPPORTED_LANGUAGE_CODES = new Set(['zh-TW', 'en', 'fr', 'ru', 'es']);
const normalizeLanguageCode = (value) => SUPPORTED_LANGUAGE_CODES.has(value) ? value : 'en';

export function createModelIdCanonicalizer({ models = [] } = {}) {
  return function getCanonicalModelId(modelId) {
    if (!modelId) return modelId;
    if (models.some(model => model.id === modelId)) return modelId;
    const renamedModel = models.find(model => Array.isArray(model.legacyIds) && model.legacyIds.includes(modelId));
    if (renamedModel) return renamedModel.id;
    const legacyNvidiaModel = models.find(model => model.provider === 'nvidia' && model.apiId === modelId);
    return legacyNvidiaModel?.id || modelId;
  };
}

export function createDefaultCouncilConfig() {
  return {
    enabled: false,
    mode: 'consensus',
    participantModelIds: [],
    synthesizerModelId: null,
    showRawResponses: true,
    showComparisonTable: true
  };
}

export function normalizeCouncilConfig(value = {}, {
  models = [],
  maxCouncilModels = 5,
  canonicalizeModelId = createModelIdCanonicalizer({ models })
} = {}) {
  const validModelIds = new Set(models.map(model => model.id));
  const normalized = { ...createDefaultCouncilConfig(), ...(value || {}) };
  const participantModelIds = Array.isArray(normalized.participantModelIds)
    ? normalized.participantModelIds
      .map(canonicalizeModelId)
      .filter((modelId, index, arr) => validModelIds.has(modelId) && arr.indexOf(modelId) === index)
      .slice(0, maxCouncilModels)
    : [];
  const canonicalSynthesizerModelId = canonicalizeModelId(normalized.synthesizerModelId);
  const synthesizerModelId = validModelIds.has(canonicalSynthesizerModelId) ? canonicalSynthesizerModelId : null;

  return {
    enabled: Boolean(normalized.enabled),
    mode: normalized.mode === 'deliberation' ? 'deliberation' : 'consensus',
    participantModelIds,
    synthesizerModelId,
    showRawResponses: normalized.showRawResponses !== false,
    showComparisonTable: normalized.showComparisonTable !== false
  };
}

export function cloneCouncilConfig(value = {}, options = {}) {
  return normalizeCouncilConfig(JSON.parse(JSON.stringify(value || {})), options);
}

export function normalizeLoadedLegacyConfig({
  currentConfig,
  savedConfig = null,
  models = [],
  maxCouncilModels = 5,
  councilTranslatorCandidates = [],
  singleTranslatorCandidates = []
} = {}) {
  const canonicalizeModelId = createModelIdCanonicalizer({ models });
  let normalizedConfig = currentConfig;

  if (savedConfig) {
    const { apiKeys: _retiredApiKeys, theme: _retiredTheme, ...normalSavedConfig } = savedConfig;
    normalizedConfig = {
      ...currentConfig,
      ...normalSavedConfig,
      apiKeys: { ...(currentConfig?.apiKeys || {}) },
      uiTheme: { ...currentConfig.uiTheme, ...(normalSavedConfig.uiTheme || {}) }
    };
    normalizedConfig.outputMode = 'realtime';
    normalizedConfig.searchProvider = normalizeSearchProvider(normalizedConfig.searchProvider);
    normalizedConfig.tavilySearchDepth = normalizedConfig.tavilySearchDepth === 'advanced' ? 'advanced' : 'basic';
  } else {
    normalizedConfig = {
      ...currentConfig,
      apiKeys: { ...(currentConfig?.apiKeys || {}) },
      uiTheme: { ...(currentConfig?.uiTheme || {}) }
    };
  }
  delete normalizedConfig.theme;
  // The custom wallpaper, the colours taken from it and the AI bubble colour (only shown over a wallpaper) were removed; drop what an older config or sync still carries.
  delete normalizedConfig.customWallpaper;
  delete normalizedConfig.wallpaperBrightness;
  delete normalizedConfig.aiBubbleColor;
  // The colour of a message bubble is no longer a setting: it follows the accent.
  delete normalizedConfig.userBubbleColor;
  normalizedConfig.uiTheme = {
    mode: normalizedConfig.uiTheme?.mode === 'custom' ? 'custom' : 'default',
    customColor: normalizedConfig.uiTheme?.customColor || '#3b82f6'
  };
  normalizedConfig.uiLanguage = normalizeLanguageCode(normalizedConfig.uiLanguage);
  normalizedConfig.visionCheckEnabled = normalizedConfig.visionCheckEnabled !== false;
  normalizedConfig.colorScheme = normalizeColorScheme(normalizedConfig.colorScheme);
  normalizedConfig.processOpen = normalizedConfig.processOpen === true;
  normalizedConfig.fileModeDefault = normalizedConfig.fileModeDefault === 'standard' ? 'standard' : 'advanced';
  normalizedConfig.replyRunLocation = normalizedConfig.replyRunLocation === 'local' ? 'local' : 'server';
  normalizedConfig.aiDefaultLanguage = normalizeLanguageCode(normalizedConfig.aiDefaultLanguage);
  normalizedConfig.acknowledgedStealthModelTerms = Array.isArray(normalizedConfig.acknowledgedStealthModelTerms)
    ? normalizedConfig.acknowledgedStealthModelTerms
      .filter((modelId, index, values) => typeof modelId === 'string' && modelId && values.indexOf(modelId) === index)
    : [];

  const allModelIds = new Set(models.map(m => m.id));
  const savedModelSettings = [];
  (normalizedConfig.modelSettings || []).forEach(setting => {
    const id = canonicalizeModelId(setting.id);
    if (allModelIds.has(id) && !savedModelSettings.some(item => item.id === id)) {
      savedModelSettings.push({ ...setting, id });
    }
  });
  const savedSettingIds = new Set(savedModelSettings.map(s => s.id));
  models.forEach((model) => {
    if (!savedSettingIds.has(model.id)) {
      savedModelSettings.push({ id: model.id, hidden: false, order: savedModelSettings.length });
    }
  });
  normalizedConfig.modelSettings = savedModelSettings.filter(s => allModelIds.has(s.id));
  normalizedConfig.modelSettings.sort((a, b) => a.order - b.order);
  normalizedConfig.modelSettings.forEach((s, index) => { s.order = index; });
  normalizedConfig.defaultModel = canonicalizeModelId(normalizedConfig.defaultModel);
  normalizedConfig.lastUsedModel = canonicalizeModelId(normalizedConfig.lastUsedModel);
  normalizedConfig.memoryModelId = canonicalizeModelId(normalizedConfig.memoryModelId);
  if (!allModelIds.has(normalizedConfig.defaultModel)) {
    normalizedConfig.defaultModel = models[0]?.id;
  }
  if (!allModelIds.has(normalizedConfig.lastUsedModel)) {
    normalizedConfig.lastUsedModel = models[0]?.id;
  }
  const memoryModelIds = new Set(models
    .filter(model => model?.category !== 'image_generation' && model?.outputModality !== 'image')
    .map(model => model.id));
  if (!memoryModelIds.has(normalizedConfig.memoryModelId)) {
    normalizedConfig.memoryModelId = memoryModelIds.has('gemini-helium')
      ? 'gemini-helium'
      : models.find(model => memoryModelIds.has(model.id))?.id || null;
  }
  normalizedConfig.lastCouncilConfig = normalizeCouncilConfig(normalizedConfig.lastCouncilConfig, {
    models,
    maxCouncilModels,
    canonicalizeModelId
  });
  normalizedConfig.councilGroups = normalizeCouncilGroups(normalizedConfig.councilGroups, {
    isKnownModel: (id) => allModelIds.has(id),
    canonicalizeModelId,
    maxMembers: maxCouncilModels
  });
  normalizedConfig.recentModelIds = normalizeRecentModelIds(normalizedConfig.recentModelIds, {
    isKnownModel: (id) => allModelIds.has(id),
    canonicalizeModelId
  });
  // The CLI tools the person added, and the ones the model may use without being asked for (the "@" is what asks).
  normalizedConfig.cliEnabledIds = normalizeCliIds(normalizedConfig.cliEnabledIds);
  normalizedConfig.cliModelUseIds = normalizeCliIds(normalizedConfig.cliModelUseIds).filter((id) => normalizedConfig.cliEnabledIds.includes(id));
  // The version of each tool when it was added or last updated (the store lists the ones whose version has moved on).
  normalizedConfig.cliVersions = normalizeCliVersions(normalizedConfig.cliVersions);
  // The network of those tools: whether every site is asked about, and the person's rules for sites.
  normalizedConfig.netMode = normalizeNetMode(normalizedConfig.netMode);
  normalizedConfig.sandboxNetwork = normalizedConfig.sandboxNetwork === 'off' ? 'off' : 'on';
  normalizedConfig.keyboardShortcuts = normalizeKeyboardShortcutItems(normalizedConfig.keyboardShortcuts);
  normalizedConfig.sidebarPins = normalizePins(normalizedConfig.sidebarPins);
  normalizedConfig.visualReplies = normalizeVisualReplies(normalizedConfig.visualReplies);
  normalizedConfig.browserKeepLogin = normalizedConfig.browserKeepLogin !== false;
  normalizedConfig.browserEffort = ['low', 'medium', 'high', 'chat'].includes(normalizedConfig.browserEffort) ? normalizedConfig.browserEffort : 'low';
  normalizedConfig.browserMode = modeOf(normalizedConfig.browserMode);
  for (const key of ['browserAllow', 'browserBlock']) normalizedConfig[key] = sitesOf(normalizedConfig[key]);
  normalizedConfig.browserModel = typeof normalizedConfig.browserModel === 'string' ? normalizedConfig.browserModel.slice(0, 200) : '';
  normalizedConfig.localKeyProtection = normalizeLocalKeyPolicy(normalizedConfig.localKeyProtection);
  normalizedConfig.decisionModel = normalizeDecisionModel(normalizedConfig.decisionModel);
  normalizedConfig.reduceMotion = normalizedConfig.reduceMotion === 'on' ? 'on' : 'system';
  normalizedConfig.replyInputMode = ['steer', 'queue', 'send-now'].includes(normalizedConfig.replyInputMode) ? normalizedConfig.replyInputMode : 'steer';
  // The settings of OpenAI's own API (taken out on 2026-11-23) are not kept.
  delete normalizedConfig.openaiWebSearch;
  delete normalizedConfig.openaiSafetyIdentifier;
  normalizedConfig.netRules = normalizeNetRules(normalizedConfig.netRules);
  // The picture model a text model draws with, and whether the person is asked before each picture.
  normalizedConfig.toolModels = normalizeToolModels(normalizedConfig.toolModels);
  normalizedConfig.permissions = normalizePermissions(normalizedConfig.permissions);
  normalizedConfig.speechToText = normalizeSpeech(normalizedConfig.speechToText);
  // When each item of those lists last changed: what lets devices merge them item by item.
  normalizedConfig.cliStamps = normalizeStamps(normalizedConfig.cliStamps, (key) => (/^[a-z][a-z0-9-]{1,39}$/.test(String(key)) ? String(key) : ''));
  normalizedConfig.cliUseStamps = normalizeStamps(normalizedConfig.cliUseStamps, (key) => (/^[a-z][a-z0-9-]{1,39}$/.test(String(key)) ? String(key) : ''));
  normalizedConfig.netStamps = normalizeStamps(normalizedConfig.netStamps, normalizeNetHost);
  // The skills the person added, the ones the model may use by itself (always among the added), and when each changed.
  normalizedConfig.skillEnabledIds = normalizeSkillIds(normalizedConfig.skillEnabledIds);
  normalizedConfig.skillModelUseIds = normalizeSkillIds(normalizedConfig.skillModelUseIds).filter((name) => normalizedConfig.skillEnabledIds.includes(name));
  normalizedConfig.skillStamps = normalizeSkillStamps(normalizedConfig.skillStamps);
  normalizedConfig.skillUseStamps = normalizeSkillStamps(normalizedConfig.skillUseStamps);
  normalizedConfig.settingsStamps = normalizeSettingsStamps(normalizedConfig.settingsStamps);
  // A translator saved under a name the model had before (Gemini 3.1 Pro Preview, now Gemini 4 Argon) is the same model: it is not replaced by the first of the list.
  normalizedConfig.councilTranslatorModelId = canonicalizeModelId(normalizedConfig.councilTranslatorModelId);
  normalizedConfig.singleDocumentTranslatorModelId = canonicalizeModelId(normalizedConfig.singleDocumentTranslatorModelId);
  if (!councilTranslatorCandidates.some(model => model.id === normalizedConfig.councilTranslatorModelId)) {
    normalizedConfig.councilTranslatorModelId = councilTranslatorCandidates[0]?.id || null;
  }
  if (!singleTranslatorCandidates.some(model => model.id === normalizedConfig.singleDocumentTranslatorModelId)) {
    normalizedConfig.singleDocumentTranslatorModelId = singleTranslatorCandidates[0]?.id || null;
  }

  return normalizedConfig;
}
