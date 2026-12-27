import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';

import { usesIn } from '../../server/spaces/check.js';
import { spaceDocument } from '../../src/app/ui/spaces/space-bridge.js';
import { createSpaceDevices, wanted } from '../../src/app/ui/spaces/space-devices.js';
import { createSpacePage } from '../../src/app/ui/spaces/space-page.js';

// The camera, the microphone and the place of the person for a space (docs/superpowers/specs/2026-12-27-spaces-design.md, §5): opened by the app, handed to one frame. With real tracks they are tried in a
// browser with a made-up camera (tests/browser/spaces.e2e.js); here it is who may have what, and that everything is let go.

const track = (kind) => { const ears = []; return { kind, label: `the ${kind}`, readyState: 'live', getSettings: () => ({ width: 640 }), stop() { this.readyState = 'ended'; }, addEventListener: (_name, ear) => ears.push(ear), end: () => ears.forEach((ear) => ear()) }; };
const world = ({ refuse = '' } = {}) => {
  const window = new Window();
  const given = [];
  const asked = [];
  const watches = new Map();
  const node = { port: {}, connect() {}, disconnect() {} };
  Object.assign(window, {
    MediaStream: class { constructor(tracks) { this.tracks = tracks; } getTracks() { return this.tracks; } },
    AudioContext: class { constructor() { this.sampleRate = 48000; this.state = 'running'; this.audioWorklet = { addModule: async () => {} }; this.destination = {}; } resume() { return Promise.resolve(); } close() { this.state = 'closed'; return Promise.resolve(); } createMediaStreamSource() { return node; } createGain() { return { gain: {}, connect() {} }; } },
    AudioWorkletNode: class { constructor() { return node; } }
  });
  window.HTMLMediaElement.prototype.play = async () => {};
  Object.defineProperty(window.HTMLVideoElement.prototype, 'videoWidth', { get: () => 640, configurable: true });
  Object.defineProperty(window.HTMLVideoElement.prototype, 'videoHeight', { get: () => 480, configurable: true });
  Object.defineProperty(window.HTMLMediaElement.prototype, 'srcObject', { writable: true, value: null, configurable: true });
  let frame = null;
  window.HTMLVideoElement.prototype.requestVideoFrameCallback = (run) => { frame = run; };
  window.createImageBitmap = async () => ({ width: 640, height: 480, close() {} });
  Object.defineProperty(window.navigator, 'mediaDevices', { configurable: true, value: {
    getUserMedia: async (want) => {
      asked.push(want);
      if (refuse) throw Object.assign(new Error('no'), { name: refuse });
      const tracks = [...(want.audio ? [track('audio')] : []), ...(want.video ? [track('video')] : [])];
      given.push(...tracks);
      return { getTracks: () => tracks, getVideoTracks: () => tracks.filter((one) => one.kind === 'video'), getAudioTracks: () => tracks.filter((one) => one.kind === 'audio') };
    },
    enumerateDevices: async () => [{ kind: 'videoinput', deviceId: 'a', label: 'front' }, { kind: 'audioinput', deviceId: 'b', label: 'mic' }, { kind: 'audiooutput', deviceId: 'c' }]
  } });
  Object.defineProperty(window.navigator, 'geolocation', { configurable: true, value: {
    getCurrentPosition: (ok) => ok({ coords: { latitude: 25, longitude: 121, accuracy: 9 }, timestamp: 1 }), watchPosition: (ok) => { watches.set(watches.size + 1, ok); return watches.size; }, clearWatch: (id) => watches.delete(id)
  } });
  return { window, given, asked, watches, next: async () => { const run = frame; frame = null; await run?.(); await new Promise((resolve) => setImmediate(resolve)); } };
};

test('a space has only the devices it may have, and is told of a refusal by its real name', async () => {
  const { window, asked } = world();
  const devices = createSpaceDevices({ window, may: (name) => name === 'microphone', push: () => {} });
  assert.equal((await devices.call('open', { video: { id: 1, want: true } })).failed, 'NotAllowedError');
  assert.equal((await devices.call('open', { video: { id: 1, want: true }, audio: { id: 2, want: true } })).failed, 'NotAllowedError', 'nor the camera along with the microphone');
  assert.equal((await devices.call('place', {})).wrong.code, 1);
  assert.equal((await devices.call('watch', { id: 3 })).wrong.code, 1);
  assert.equal(await devices.call('state', { name: 'camera' }), 'denied');
  assert.deepEqual((await devices.call('list')).map((one) => one.kind), ['audioinput'], 'it does not learn of the others');
  assert.deepEqual(asked, [], 'the person was not even asked');
  assert.equal((await devices.call('constructor', {})).failed, 'NotSupportedError');
  const other = world({ refuse: 'NotFoundError' });
  assert.equal((await createSpaceDevices({ window: other.window, push: () => {} }).call('open', { video: { id: 1, want: true } })).failed, 'NotFoundError');
});

test('the camera goes to its frame picture by picture as they are drawn, rests while the space is left, and is let go when it is closed', async () => {
  const { window, given, asked, watches, next } = world();
  const pushed = [];
  const devices = createSpaceDevices({ window, push: (message) => pushed.push(message) });
  const answer = await devices.call('open', { video: { id: 1, want: { facingMode: { exact: 'environment' }, width: 4000, mediaSource: 'screen' } }, audio: { id: 2, want: true } });
  assert.deepEqual([answer.video.id, answer.video.width, answer.audio.rate], [1, 640, 48000]);
  assert.deepEqual(asked, [{ video: { facingMode: { ideal: 'environment' }, width: 1920 }, audio: true }], 'asked once for both; only what is meant for a camera');
  for (let index = 0; index < 5; index += 1) await next();
  assert.equal(pushed.filter((one) => one.frame).length, 2, 'no more than two pictures are under way');
  devices.hear({ took: 1 });
  await next();
  assert.equal(pushed.filter((one) => one.frame).length, 3);
  await devices.call('watch', { id: 4 });
  assert.equal(watches.size, 1);

  devices.pause();
  assert.deepEqual(given.map((one) => one.readyState), ['ended', 'ended'], 'the light of the camera is out');
  assert.equal(watches.size, 0);
  assert.equal(window.document.querySelectorAll('video').length, 0);
  devices.resume();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(given.map((one) => one.readyState), ['ended', 'ended', 'live', 'live']);
  assert.equal(watches.size, 1);
  devices.hear({ stop: 2 });
  assert.equal(given.filter((one) => one.kind === 'audio' && one.readyState === 'live').length, 0);
  given.find((one) => one.kind === 'video' && one.readyState === 'live').end();
  assert.ok(pushed.some((one) => one.id === 1 && one.over), 'the phone took it away: the page is told');
  devices.stop();
  assert.equal(watches.size, 0);
  assert.equal(devices.busy, false);
  assert.equal((await devices.call('open', { audio: { id: 9, want: true } })).failed, 'NotSupportedError', 'nothing is opened for a frame that is gone');
});

test('what a page plainly uses is seen in it, and the bridge gives it the calls every browser has', () => {
  const uses = (code) => usesIn(code).filter((name) => ['camera', 'microphone', 'location'].includes(name));
  assert.deepEqual(uses('navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } })'), ['camera']);
  assert.deepEqual(uses('getUserMedia({audio:true, video:false})'), ['microphone']);
  assert.deepEqual(uses('const c = { video: true, audio: true }; navigator.mediaDevices.getUserMedia(c)'), ['camera', 'microphone']);
  assert.deepEqual(uses('navigator.mediaDevices.getUserMedia(wanted)'), ['camera', 'microphone'], 'not said: it may be both');
  assert.deepEqual(uses('await space.transcribe(blob)'), ['microphone']);
  assert.deepEqual(uses('navigator.geolocation.watchPosition(show)'), ['location']);
  assert.deepEqual(uses('<video src="x"></video> { video: 1 }'), []);
  assert.equal(wanted(false, 'video'), false);
  assert.equal(wanted({}, 'audio'), true);
  const page = spaceDocument('<body></body>', { token: 't', data: {}, edges: {} });
  for (const call of ['getUserMedia', 'enumerateDevices', 'getCurrentPosition', 'watchPosition', 'space.transcribe']) assert.ok(page.includes(call), call);
  assert.doesNotThrow(() => new Function(page.slice(page.indexOf('<script>') + 8, page.indexOf('</script>'))));
});

test('a space whose page was changed is opened anew, not as it was kept (Allen, 2026-12-27); one that was not is there at once', async () => {
  const window = new Window({ url: 'https://noureon.test/' });
  window.matchMedia = () => ({ matches: false, addEventListener() {} });
  window.HTMLElement.prototype.animate = () => ({ cancel() {}, finished: Promise.resolve() });
  const asked = [];
  let space = { id: 's', name: 'Sky', icon: '', uses: [], sites: [], granted: true, updatedAt: '1' };
  const client = {
    open: async (id, { fresh = false } = {}) => { asked.push(fresh ? 'fresh' : 'open'); return { ok: true, opened: { space, source: `<body>${space.updatedAt}</body>`, data: {} } }; },
    refresh: async () => ({ ok: true, data: {}, space, changed: false, other: false })
  };
  const page = createSpacePage({ document: window.document, language: () => 'en', client, serve: async () => null, menu() {}, toChat() {} });
  const settled = () => new Promise((resolve) => setTimeout(resolve, 20));
  page.open(space, { still: true });
  await settled();
  page.close();
  page.open(space, { still: true });
  await settled();
  assert.deepEqual(asked, ['open'], 'kept: nothing is loaded again');
  page.close();
  space = { ...space, updatedAt: '2' };
  page.open(space, { still: true });
  await settled();
  assert.deepEqual(asked, ['open', 'open']);
  assert.equal(window.document.querySelectorAll('.sp-frame').length, 1, 'the old one is gone');
  // Changed while it is on the screen: seen at the next look.
  page.close();
  const known = space;
  space = { ...space, updatedAt: '3' };
  page.open(known, { still: true });
  await settled();
  assert.deepEqual(asked, ['open', 'open', 'fresh']);
  page.close();
  window.close();
});
