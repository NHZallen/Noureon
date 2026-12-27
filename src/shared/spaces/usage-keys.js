// The providers that tell what is left of a credit, by the name a space knows them by (space.usage()), with the name their key is kept under in Noureon. Pure: shared by the page and the server.

export const USAGE_PROVIDERS = Object.freeze({ opencode: 'opencode-go', openrouter: 'openrouter' });
export const USAGE_NAMES = Object.freeze(Object.keys(USAGE_PROVIDERS));

/** 'opencode' or 'openrouter' for the provider of a model that has one, else ''. */
export const usageNameOf = (provider) => USAGE_NAMES.find((name) => USAGE_PROVIDERS[name] === provider) || '';
