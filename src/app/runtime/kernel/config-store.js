import { getStartupLanguage } from '../../i18n/language-packs.js';

export function createRuntimeConfigStore({ defaultModelId } = {}) {
  let config = {
    apiKeys: { gemini: '', openrouter: '', nvidia: '', 'opencode-go': '', tavily: '', tinyfish: '' },
    defaultModel: defaultModelId,
    modelSettings: [],
    enableAutoWebSearch: false,
    visionCheckEnabled: true,
    // "light", "dark" or "system" (follow the device): src/app/runtime/features/color-scheme.js
    colorScheme: 'light',
    // Whether the steps of a reply being made start open (otherwise they are folded into one line).
    processOpen: false,
    fileModeDefault: 'advanced',
    // Where replies are made: the server (they go on when the page is closed) or this device. See runtime/server-reply/.
    replyRunLocation: 'server',
    searchProvider: 'tavily',
    tavilySearchDepth: 'basic',
    // Replies are always shown as they are written (there is no other mode).
    outputMode: 'realtime',
    autoNaming: true,
    lastUsedModel: null,
    acknowledgedStealthModelTerms: [],
    // Memory work deliberately has its own model. It must never inherit the active chat model.
    memoryModelId: 'gemini-helium',
    uiTheme: {
      mode: 'default',
      customColor: '#3b82f6'
    },
    uiLanguage: getStartupLanguage() || 'zh-TW',
    aiDefaultLanguage: 'zh-TW',
    enableUpdateNotifications: true,
    lastSeenVersion: '',
    isLearningMode: false,
    lastCouncilConfig: {
      enabled: false,
      mode: 'consensus',
      participantModelIds: [],
      synthesizerModelId: null,
      showRawResponses: true,
      showComparisonTable: true
    },
    // Up to five named sets of council members (and who combines them), and the models used lately.
    councilGroups: [],
    recentModelIds: [],
    // The CLI tools (命令工具) the person added, and those the model may use by itself.
    cliEnabledIds: [],
    cliModelUseIds: [],
    cliVersions: {},
    // The network of the CLI tools: ask about a site with no rule ('new') or about every site ('always'), and the person's rules for sites.
    netMode: 'new',
    // Whether what runs in the server's sandbox (Python and the command tools) may reach the web at all ('on': sites the person has not allowed are asked about; 'off': none).
    sandboxNetwork: 'on',
    // The keyboard shortcuts the person turned off or gave other keys: { id: { combo?, enabled? } } (ui/shortcuts/); goes to the cloud with the other settings.
    keyboardShortcuts: {},
    // The order of the pinned things in the left menu (ui/pins/pins.js): { kinds: [...], order: { chat: [ids], … } }; goes to the cloud with the other settings.
    sidebarPins: {},
    // How much an answer shows besides text (charts, cards, small apps): 'default', the model decides, or 'concise', text first (Settings → Personalization, shared/apps/); goes to the cloud with the other settings.
    visualReplies: 'default',
    // Whether the browser agent keeps the login state of its browser between replies (Settings → Browser agent); goes to the cloud with the other settings.
    browserKeepLogin: true,
    // The model that works the browser ('': the one of the chat): runtime/browser-agent/browser-model.js.
    browserModel: '',
    // How long that model thinks before each step: 'low', 'medium', 'high', or 'chat' (the chat's own depth).
    browserEffort: 'low',
    // How much the model may do in a browser before it asks ('ask' every step, 'auto' by its rules, 'all' never; paying and deleting are always asked about), and the sites that are not asked about in the
    // first of them or not worked on at all (runtime/side-panel/chat-modes.js).
    browserMode: 'auto',
    browserAllow: [],
    browserBlock: [],
    // What the person chose for the protection of the keys on their devices, { on, days }, or null before any choice (security/local-key-policy.js); goes to the cloud with the other settings, and each device follows it.
    localKeyProtection: null,
    // The small model that answers the questions put while a message is sent (decisions/decision-models.js); chosen in Settings → Privacy, goes to the cloud with the other settings.
    decisionModel: 'typesafe/jev-1.16',
    // Reduce motion: 'system' follows the device, 'on' cuts every transition and animation (ui/motion/motion-preference.js); goes to the cloud with the other settings.
    reduceMotion: 'system',
    // What Send does while a reply is running: 'steer', 'queue' or 'send-now' (features/reply-steering.js).
    replyInputMode: 'steer',
    netRules: {},
    // The models a text model may call by itself (the picture model it draws with) and the permission for it: data/tool-models.js.
    toolModels: { image: null },
    permissions: { imageGeneration: 'ask' },
    // Speech to text for the recordings and videos that are attached (data/speech-settings.js): off until the person agrees.
    speechToText: { enabled: false, consentAt: null, provider: '', whisperSize: 'small' },
    // When each item of those settings last changed (so devices merge them item by item: see sync/cloud-cli-settings-merge.js).
    cliStamps: {},
    cliUseStamps: {},
    netStamps: {},
    // The skills (技能) the person added, those the model may use by itself, and when each item changed.
    skillEnabledIds: [],
    skillModelUseIds: [],
    skillStamps: {},
    skillUseStamps: {},
    // When each of the other settings last changed on a device (what lets devices merge them key by key: see data/settings-merge.js).
    settingsStamps: {},
    councilTranslatorModelId: null,
    singleDocumentTranslatorModelId: null
  };

  const getConfig = () => config;
  const replaceConfig = (nextConfig) => {
    config = nextConfig;
    return nextConfig;
  };

  return {
    getConfig,
    replaceConfig
  };
}
