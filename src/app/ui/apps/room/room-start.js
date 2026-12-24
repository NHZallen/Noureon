// The rooms with their engine, wherever they are: in the worker (room-worker.js) or, when a phone has stopped that, in the page (room-in-page.js).

import variant from '@jitl/quickjs-wasmfile-release-sync';
import wasmUrl from '@jitl/quickjs-wasmfile-release-sync/wasm?url';
import { newVariant } from 'quickjs-emscripten-core';
import { createAppEngine } from './app-engine.js';
import { createRoomService } from './room-service.js';

export const startRooms = (post) => createRoomService({
  loadEngine: () => createAppEngine({ variant: newVariant(variant.default || variant, { wasmLocation: new URL(wasmUrl, self.location.href).href }) }),
  post
});
