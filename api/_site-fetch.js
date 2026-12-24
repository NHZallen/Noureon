// The guarded fetch of site-icon.js and site-info.js lives with the shared code, since the server uses it too (server/pictures.js).
// A file whose name starts with an underscore is not a function of its own.

export * from '../src/shared/net/public-fetch.js';
