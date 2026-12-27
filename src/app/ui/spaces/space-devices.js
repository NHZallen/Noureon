// The camera, the microphone and the place of the person for a space (docs/superpowers/specs/2026-12-27-spaces-design.md, §5). The closed frame has none of them, by its own policy: the app opens them, with the
// permission the browser asks the person for, and hands what they give to that one frame as messages (pictures of the camera, pieces of sound, places). In the frame space-devices-bridge.js makes the calls every
// browser has out of them, so the page of a space is written as any other page.
//
// What the frame asks (`call`): open { video: { id, want }, audio: { id, want } }, set { id, want }, list, state { name }, place { options }, watch { id, options }; an answer that is a refusal is { failed, message }.
// What it says (`hear`): { took: id } (a picture was drawn: the next one may come) and { stop: id }. What it is given (`push`): { id, frame }, { id, sound }, { id, place }, { id, wrong }, { id, over: true }.

const WORKLET_URL = '/voice-capture-worklet.js';
const IN_FLIGHT = 2;
const STUCK_MS = 1000;
const LONGEST = 1920;
const VIDEO = ['facingMode', 'deviceId', 'groupId', 'width', 'height', 'frameRate', 'aspectRatio', 'zoom', 'torch', 'focusMode'];
const AUDIO = ['deviceId', 'groupId', 'echoCancellation', 'noiseSuppression', 'autoGainControl', 'channelCount', 'sampleRate'];
const NAMES = { camera: 'camera', microphone: 'microphone', geolocation: 'location' };

const plain = (value) => { try { return JSON.parse(JSON.stringify(value ?? {})); } catch { return {}; } };
const refusal = (error) => ({ failed: String(error?.name || 'NotReadableError'), message: String(error?.message || '').slice(0, 200) });
const fault = (name, message) => Object.assign(new Error(message), { name });

/** What a page asked for, only with what is meant for a camera or a microphone. The side of a phone is a wish (a computer has only one), and a picture is never larger than a screen can show. */
export function wanted(want, kind) {
  if (!want || typeof want !== 'object') return Boolean(want);
  const of = (from) => Object.fromEntries((kind === 'video' ? VIDEO : AUDIO).filter((name) => Object.hasOwn(from, name)).map((name) => [name, from[name]]));
  const kept = of(want);
  if (Array.isArray(want.advanced)) kept.advanced = want.advanced.slice(0, 8).filter((one) => one && typeof one === 'object').map(of);
  if (kept.facingMode?.exact) kept.facingMode = { ideal: kept.facingMode.exact };
  for (const side of ['width', 'height']) {
    const asked = kept[side];
    if (typeof asked === 'number') kept[side] = Math.min(asked, LONGEST);
    else if (asked && typeof asked === 'object') kept[side] = Object.fromEntries(Object.entries(asked).map(([name, value]) => [name, Math.min(Number(value) || LONGEST, LONGEST)]));
  }
  return Object.keys(kept).length ? kept : true;
}

/** `may(name)`: whether the space may use 'camera', 'microphone' or 'location'; `push(message, moved)`: to its frame. Returns { call(name, args), hear(message), pause(), resume(), stop(), busy }. */
export function createSpaceDevices({ window, may = () => true, push }) {
  const { document, navigator } = window;
  const media = navigator.mediaDevices;
  const open = new Map();
  let paused = false;
  let ended = false;

  const noted = (track) => ({ label: track.label || '', settings: plain(track.getSettings?.()), can: plain(track.getCapabilities?.()) });
  const over = (id) => { const one = open.get(id); if (!one) return; open.delete(id); one.end(); push({ id, over: true }); };

  /** A camera: a picture of it whenever there is a new one, as long as the frame has drawn the ones before. */
  function camera(id, want) {
    let track = null;
    let video = null;
    let run = 0;
    let flying = 0;
    let sent = 0;
    const end = () => { run += 1; track?.stop(); track = null; video?.remove(); if (video) video.srcObject = null; video = null; };
    async function begin(given = null) {
      const mine = ++run;
      const got = given || (await media.getUserMedia({ video: wanted(want, 'video') })).getVideoTracks()[0];
      if (mine !== run) { got.stop(); return null; }
      track = got;
      track.addEventListener('ended', () => { if (mine === run) over(id); });
      // (A phone plays only what stands in the page.)
      video = document.createElement('video');
      Object.assign(video, { muted: true, autoplay: true, playsInline: true });
      video.setAttribute('playsinline', '');
      video.setAttribute('aria-hidden', 'true');
      video.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
      video.srcObject = new window.MediaStream([track]);
      document.body.append(video);
      const showing = video;
      const sized = new Promise((resolve) => { showing.addEventListener('loadeddata', resolve, { once: true }); window.setTimeout(resolve, 4000); });
      await showing.play().catch(() => {});
      if (!showing.videoWidth) await sized;
      if (mine !== run) return null;
      flying = 0;
      const next = () => { if (showing.requestVideoFrameCallback) showing.requestVideoFrameCallback(take); else window.requestAnimationFrame(take); };
      let shown = -1;
      const take = async () => {
        if (mine !== run) return;
        next();
        if (flying >= IN_FLIGHT && Date.now() - sent > STUCK_MS) flying = 0;
        if (flying >= IN_FLIGHT || !showing.videoWidth || (!showing.requestVideoFrameCallback && showing.currentTime === shown)) return;
        shown = showing.currentTime;
        flying += 1;
        sent = Date.now();
        try {
          const frame = await window.createImageBitmap(showing);
          if (mine !== run) { frame.close(); return; }
          push({ id, frame }, [frame]);
        } catch { flying = Math.max(0, flying - 1); }
      };
      next();
      return { ...noted(track), width: showing.videoWidth || 640, height: showing.videoHeight || 480 };
    }
    return { begin, end, took: () => { flying = Math.max(0, flying - 1); }, set: (change) => track?.applyConstraints(change), wake: () => { video?.play().catch(() => {}); } };
  }

  /** A microphone: its sound in small pieces of one channel, as it comes. */
  function microphone(id, want) {
    let track = null;
    let context = null;
    let run = 0;
    const end = () => { run += 1; track?.stop(); track = null; context?.close?.()?.catch?.(() => {}); context = null; };
    async function begin(given = null) {
      const mine = ++run;
      const got = given || (await media.getUserMedia({ audio: wanted(want, 'audio') })).getAudioTracks()[0];
      if (mine !== run) { got.stop(); return null; }
      track = got;
      track.addEventListener('ended', () => { if (mine === run) over(id); });
      const Context = window.AudioContext || window.webkitAudioContext;
      const here = context = new Context();
      void here.resume?.()?.catch?.(() => {});
      await here.audioWorklet.addModule(WORKLET_URL);
      if (mine !== run) return null;
      const source = here.createMediaStreamSource(new window.MediaStream([track]));
      const node = new window.AudioWorkletNode(here, 'voice-capture');
      // (A node whose sound goes nowhere is not run by every browser: it goes to the speaker, silenced.)
      const silent = here.createGain();
      silent.gain.value = 0;
      node.port.onmessage = ({ data }) => { if (mine === run) push({ id, sound: data }, [data.buffer]); };
      source.connect(node);
      node.connect(silent);
      silent.connect(here.destination);
      return { ...noted(track), rate: here.sampleRate };
    }
    return { begin, end, set: (change) => track?.applyConstraints(change), wake: () => { if (context && context.state !== 'running') void context.resume?.()?.catch?.(() => {}); } };
  }

  const placed = ({ coords, timestamp }) => ({ coords: Object.fromEntries(['latitude', 'longitude', 'accuracy', 'altitude', 'altitudeAccuracy', 'heading', 'speed'].map((name) => [name, coords[name] ?? null])), timestamp });
  const missed = (error) => ({ code: Number(error?.code) || 2, message: String(error?.message || '').slice(0, 200) });
  const options = (given) => ({ enableHighAccuracy: given?.enableHighAccuracy === true, ...(Number(given?.timeout) > 0 ? { timeout: Number(given.timeout) } : {}), ...(Number(given?.maximumAge) > 0 ? { maximumAge: Number(given.maximumAge) } : {}) });
  function walk(id, given) {
    let watch = null;
    return {
      begin: async () => { watch ??= navigator.geolocation.watchPosition((position) => push({ id, place: placed(position) }), (error) => push({ id, wrong: missed(error) }), options(given)); return {}; },
      end: () => { if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; }
    };
  }

  const refuseOf = (names) => names.find((name) => !may(name));
  const calls = {
    async open({ video = null, audio = null }) {
      const refused = refuseOf([...(video ? ['camera'] : []), ...(audio ? ['microphone'] : [])]);
      if (refused) throw fault('NotAllowedError', `This space may not use the ${refused}.`);
      if (!media?.getUserMedia) throw fault('NotFoundError', 'This browser has no camera and no microphone to give.');
      // (Both at once: the person is asked one time.)
      const stream = await media.getUserMedia({ video: video ? wanted(video.want, 'video') : false, audio: audio ? wanted(audio.want, 'audio') : false });
      const stop = () => { for (const track of stream.getTracks()) track.stop(); };
      if (ended) { stop(); throw fault('AbortError', 'The space was closed.'); }
      const made = [...(video ? [['video', video.id, camera(video.id, video.want), stream.getVideoTracks()[0]]] : []), ...(audio ? [['audio', audio.id, microphone(audio.id, audio.want), stream.getAudioTracks()[0]]] : [])];
      for (const [, id, device] of made) open.set(id, device);
      try {
        const answer = {};
        for (const [kind, id, device, track] of made) { const info = await device.begin(track); if (!info) throw fault('AbortError', 'It was stopped.'); answer[kind] = { id, ...info }; }
        // (Left while the person was being asked: it waits like the others.)
        if (paused) for (const [, , device] of made) device.end();
        return answer;
      } catch (error) {
        for (const [, id, device] of made) { open.delete(id); device.end(); }
        stop();
        throw error;
      }
    },
    async set({ id, want }) { const change = wanted(want, Object.hasOwn(want || {}, 'echoCancellation') ? 'audio' : 'video'); await open.get(id)?.set?.(change === true ? {} : change); return true; },
    async list() {
      const found = await media?.enumerateDevices?.() || [];
      return found.filter((one) => (one.kind === 'videoinput' ? may('camera') : one.kind === 'audioinput' && may('microphone'))).map(({ deviceId, groupId, kind, label }) => ({ deviceId, groupId, kind, label }));
    },
    async state({ name }) {
      if (!NAMES[name] || !may(NAMES[name])) return 'denied';
      try { return (await navigator.permissions.query({ name })).state; } catch { return 'prompt'; }
    },
    place({ options: given }) {
      if (!may('location') || !navigator.geolocation) return { wrong: { code: may('location') ? 2 : 1, message: 'This space may not know where you are.' } };
      return new Promise((resolve) => { navigator.geolocation.getCurrentPosition((position) => resolve({ place: placed(position) }), (error) => resolve({ wrong: missed(error) }), options(given)); });
    },
    async watch({ id, options: given }) {
      if (!may('location') || !navigator.geolocation) return { wrong: { code: may('location') ? 2 : 1, message: 'This space may not know where you are.' } };
      const one = walk(id, given);
      open.set(id, one);
      if (!paused) await one.begin();
      return true;
    }
  };

  // A phone stops the camera and the sound while the page is out of sight.
  const wake = () => { if (document.visibilityState === 'visible') for (const one of open.values()) one.wake?.(); };
  document.addEventListener('visibilitychange', wake);
  const close = (id) => { const one = open.get(id); open.delete(id); one?.end(); };

  return {
    get busy() { return open.size > 0; },
    async call(name, args) {
      try { return Object.hasOwn(calls, name) && !ended ? await calls[name](args) : { failed: 'NotSupportedError', message: '' }; } catch (error) { return refusal(error); }
    },
    hear(message) { if (message.took) open.get(message.took)?.took?.(); if (message.stop) close(message.stop); },
    /** The space is left: nothing of it sees or hears any more. What was on goes on when it is opened again, unless the person took the permission back. */
    pause() { paused = true; for (const one of open.values()) one.end(); },
    resume() {
      if (!paused) return;
      paused = false;
      for (const [id, one] of open) one.begin().catch(() => over(id));
    },
    stop() { ended = true; for (const id of [...open.keys()]) close(id); document.removeEventListener('visibilitychange', wake); }
  };
}
