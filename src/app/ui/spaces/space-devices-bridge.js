// The camera, the microphone and the place of the person in the page of a space, by the calls every browser has: navigator.mediaDevices.getUserMedia, enumerateDevices, navigator.geolocation, permissions.query
// (docs/superpowers/specs/2026-12-27-spaces-design.md, §5). The frame itself has none of them; the app opens them (space-devices.js) and sends pictures, sound and places, and here real tracks are made of them: the
// pictures are drawn on a canvas whose stream is the camera, the sound is played into the stream of an audio context. So <video>, MediaRecorder, an analyser and the libraries that read codes work as they always do.
// Kept as text and put into space-bridge.js, whose `ask`, `post`, `held` and `never` it uses.

export const SPACE_DEVICES = String.raw`
var devices = {}, contexts = [], nav = navigator;
var simple = function (value) { return value === undefined ? undefined : JSON.parse(JSON.stringify(value)); };
var fault = function (name, message) { return new DOMException(message || name, name); };
var device = function (name, args) {
  if (held) return never();
  return ask('device.' + name, args || {}).then(function (got) { if (got && got.failed) throw fault(got.failed, got.message); return got; }, function (error) { throw fault('NotAllowedError', error.message); });
};
var put = function (one, name, value) { try { Object.defineProperty(one, name, { value: value, configurable: true, writable: true }); } catch (error) {} };
var dressed = function (track, got, done) {
  var stop = track.stop.bind(track), over = false;
  var finish = function (mine) {
    if (over) return;
    over = true;
    stop();
    done();
    delete devices[got.id];
    if (mine) post({ say: 'device', stop: got.id }); else track.dispatchEvent(new Event('ended'));
  };
  devices[got.id].over = function () { finish(false); };
  put(track, 'stop', function () { finish(true); });
  put(track, 'label', got.label);
  put(track, 'getSettings', function () { return Object.assign({}, got.settings, got.width ? { width: got.width, height: got.height } : {}); });
  put(track, 'getCapabilities', function () { return simple(got.can); });
  put(track, 'applyConstraints', function (want) { return device('set', { id: got.id, want: simple(want) || {} }).then(function () {}); });
  return track;
};
var pictures = function (got) {
  var canvas = document.createElement('canvas'), pen = canvas.getContext('2d', { alpha: false }), begun;
  canvas.width = got.width;
  canvas.height = got.height;
  pen.fillRect(0, 0, got.width, got.height);
  var first = new Promise(function (done) { begun = done; setTimeout(done, 2500); });
  devices[got.id] = {
    hear: function (said) {
      var frame = said.frame;
      if (!frame) return;
      if (canvas.width !== frame.width || canvas.height !== frame.height) { got.width = canvas.width = frame.width; got.height = canvas.height = frame.height; }
      pen.drawImage(frame, 0, 0);
      frame.close();
      post({ say: 'device', took: got.id });
      begun();
    }
  };
  var track = dressed(canvas.captureStream().getVideoTracks()[0], got, function () {});
  return first.then(function () { return track; });
};
// (Made in the press itself: a phone lets sound run only from one.)
var ears = function () {
  var Context = window.AudioContext || window.webkitAudioContext, context = new Context(), out = context.createMediaStreamDestination(), at = 0;
  contexts.push(context);
  context.resume().catch(function () {});
  var close = function () { contexts.splice(contexts.indexOf(context), 1); context.close().catch(function () {}); };
  return {
    close: close,
    track: function (got) {
      devices[got.id] = {
        hear: function (said) {
          if (!said.sound || context.state !== 'running') return;
          var piece = context.createBuffer(1, said.sound.length, got.rate), source = context.createBufferSource();
          piece.copyToChannel(said.sound, 0);
          source.buffer = piece;
          source.connect(out);
          if (at < context.currentTime || at > context.currentTime + 1) at = context.currentTime + 0.1;
          source.start(at);
          at += piece.duration;
        }
      };
      return dressed(out.stream.getAudioTracks()[0], got, close);
    }
  };
};
addEventListener('pointerdown', function () { contexts.forEach(function (context) { if (context.state === 'suspended') context.resume().catch(function () {}); }); }, true);
var getUserMedia = function (want) {
  want = want || {};
  if (!want.video && !want.audio) return Promise.reject(new TypeError('At least one of audio and video must be requested'));
  var sound = want.audio && !held ? ears() : null;
  return device('open', { video: want.video ? { id: ++count, want: simple(want.video) } : null, audio: want.audio ? { id: ++count, want: simple(want.audio) } : null }).then(function (got) {
    var heard = got.audio ? [sound.track(got.audio)] : [];
    return (got.video ? pictures(got.video) : Promise.resolve(null)).then(function (seen) { return new MediaStream(heard.concat(seen ? [seen] : [])); });
  }).catch(function (error) { if (sound) sound.close(); throw error; });
};
var media = nav.mediaDevices || new EventTarget();
if (!nav.mediaDevices) put(nav, 'mediaDevices', media);
put(media, 'getUserMedia', getUserMedia);
put(media, 'enumerateDevices', function () { return device('list').then(function (all) { return all.map(function (one) { one.toJSON = function () { return simple(one); }; return one; }); }); });

var notThere = function (wrong) { return { code: wrong.code, message: wrong.message, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }; };
var told = function (ok, no) { return function (got) { if (got && got.place) ok(got.place); else if (got && got.wrong && no) no(notThere(got.wrong)); }; };
put(nav, 'geolocation', {
  getCurrentPosition: function (ok, no, options) { device('place', { options: simple(options) }).then(told(ok, no), function (error) { if (no) no(notThere({ code: 1, message: error.message })); }); },
  watchPosition: function (ok, no, options) {
    var id = ++count, tell = told(ok, no);
    devices[id] = { hear: tell };
    device('watch', { id: id, options: simple(options) }).then(tell, function (error) { if (no) no(notThere({ code: 1, message: error.message })); });
    return id;
  },
  clearWatch: function (id) { if (!devices[id]) return; delete devices[id]; post({ say: 'device', stop: id }); }
});
if (nav.permissions) {
  var query = nav.permissions.query.bind(nav.permissions);
  put(nav.permissions, 'query', function (what) {
    if (!what || !/^(?:camera|microphone|geolocation)$/.test(what.name)) return query(what);
    return (held ? Promise.resolve('prompt') : device('state', { name: what.name }).catch(function () { return 'denied'; })).then(function (state) { var status = new EventTarget(); status.name = what.name; status.state = state; status.onchange = null; return status; });
  });
}
// (The speech recognition of a browser asks for a microphone the frame does not have: a page that looks for it must not find it. space.transcribe does it.)
put(window, 'SpeechRecognition', undefined);
put(window, 'webkitSpeechRecognition', undefined);
var onDevice = function (said) { var one = devices[said.id]; if (!one) { if (said.frame) said.frame.close(); return; } if (said.over) { if (one.over) one.over(); return; } one.hear(said); };
`;
