// The worker the closed rooms live in: a program that never ends holds up this worker, never the page. Loaded with the first app of the page (app-host.js).

import variant from '@jitl/quickjs-wasmfile-release-sync';
import wasmUrl from '@jitl/quickjs-wasmfile-release-sync/wasm?url';
import { newVariant } from 'quickjs-emscripten-core';
import { createAppEngine } from './app-engine.js';
import { createRoomService } from './room-service.js';

const service = createRoomService({
  loadEngine: () => createAppEngine({ variant: newVariant(variant.default || variant, { wasmLocation: new URL(wasmUrl, self.location.href).href }) }),
  post: (message) => self.postMessage(message)
});

self.onmessage = (event) => { void service.take(event.data); };
