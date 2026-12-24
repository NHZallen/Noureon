// The worker the closed rooms live in: a program that never ends holds up this worker, never the page. Loaded with the first app of the page (app-host.js).

import { startRooms } from './room-start.js';

const service = startRooms((message) => self.postMessage(message));

self.onmessage = (event) => { void service.take(event.data); };
