// What the browser and the server agree on. A change that an older browser or server could misread raises PROTOCOL_VERSION; the server
// refuses a request of another version (426) and the browser then runs the reply itself, as it does when the server cannot be reached.

// 2 (2026-10-22): a reply may carry `tools.imageGeneration` and `secrets.imageKey` (a text model that draws pictures by itself); a server of version 1 would refuse them.
// 3 (2026-10-30): `tools.memory` may carry `history` and `vector`, and `secrets` an `embeddingKey` (the reply looks back through the person's past conversations, by meaning when they synced their vectors); a server of version 2 would refuse the key.
// 4 (2026-11-01): `tools.projectFiles` may carry `vector`, and `secrets.embeddingKey` may go with it (the search over the files of a project by meaning); a server of version 3 would refuse the key.
export const PROTOCOL_VERSION = 4;

/** Codes the browser turns into its messages (in all five languages). They are part of the protocol: do not rename them. */
export const ERROR_CODES = Object.freeze({
  unauthorized: 'unauthorized',
  badRequest: 'bad_request',
  invalidRunSpec: 'invalid_run_spec',
  conversationNotFound: 'conversation_not_found',
  tooManyRuns: 'too_many_runs',
  runExists: 'run_exists',
  runsUnavailable: 'runs_unavailable',
  unsupportedMode: 'unsupported_mode',
  rateLimited: 'rate_limited',
  requestTooLarge: 'request_too_large',
  protocolUnsupported: 'protocol_unsupported',
  providerError: 'provider_error',
  serverRestarted: 'server_restarted',
  timeLimit: 'time_limit',
  // The Python sandbox was lost before the reply had an answer, with a page watching: the page makes the reply itself.
  sandboxUnavailable: 'sandbox_unavailable',
  stopped: 'stopped',
  // The image was made but could not be kept in the person's cloud space.
  imageNotSaved: 'image_not_saved',
  // A request to a research run that its stage does not allow (start after it has started, pause when it is paused).
  wrongPhase: 'wrong_phase',
  notFound: 'not_found',
  internal: 'internal_error'
});

export const LIMITS = Object.freeze({
  // How long one reply may run (two hours), and how long a key kept for it lives: that plus a quarter of an hour.
  maxRunMs: 2 * 60 * 60 * 1000,
  keyTtlMs: (2 * 60 + 15) * 60 * 1000,
  // How many replies one person may have running at once.
  maxRunsPerUser: 5,
  // New runs a person may start in a minute.
  createPerMinute: 10,
  maxRequestBytes: 25 * 1024 * 1024,
  // A file of a shared project: the same limit when it is added and when it is read (a file of 25 to 30 MB could be added and never opened).
  maxSharedFileBytes: 30 * 1024 * 1024,
  maxSystemInstructionChars: 400_000,
  // The slip of the memory (the notes and old conversations that bear on a message): at most two notes and two pieces of conversation, a few thousand characters.
  maxMemorySlipChars: 4_000,
  // The messages of the person that a write into the memory is checked against (the last ones of the conversation), and the size of each.
  maxMemoryMessages: 12,
  maxMemoryMessageChars: 6_000,
  maxHistoryMessages: 2000,
  // Tool calls in one reply (the same number the browser uses).
  maxToolCalls: 20,
  // Resumptions of one run after a restart before it is given up.
  maxResumes: 3,
  // A deep research waits for the person and may be paused for a while: it may run this long, and its keys are kept a little longer (three hours at most, Allen's choice).
  maxResearchRunMs: 2.5 * 60 * 60 * 1000,
  researchKeyTtlMs: 3 * 60 * 60 * 1000,
  // An image is one call to the provider (4K can take a minute or two): it may run this long, and its key is kept a little longer.
  maxImageRunMs: 10 * 60 * 1000,
  imageKeyTtlMs: 30 * 60 * 1000,
  // Sanity limits of an image request (what the models take is up to the provider: Nano Banana 14 pictures, FLUX.3 10, GPT Image 16).
  maxImageReferences: 32,
  maxImagePromptChars: 40_000,
  // One call of a council (a member's answer, the synthesis): a model that thinks may take long, and one that hangs must not hold the whole
  // council to the run's limit. The call that runs out of time counts as that model's failure.
  councilCallMs: 30 * 60 * 1000,
  maxCouncilModels: 5
});

export const LANGUAGES = Object.freeze(['zh-TW', 'en', 'fr', 'ru', 'es']);
