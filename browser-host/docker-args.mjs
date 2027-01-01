// The exact `docker` command lines of browser-host, as pure functions (no Docker is run here). Every value that can come from outside (session id, user id,
// screen size) is checked before it is put into a command line, and the lines are lists of arguments for execFile (no shell), so nothing a caller sends can become
// an extra flag. The tests pin every safety flag. Design doc §4.1 and §10; the privileges are the ones round nine proved enough (§3.4).

export const IMAGE = 'ghcr.io/m1k1o/neko/chromium:latest';          // P1 pins a digest in host.env (BROWSER_IMAGE)
export const HELPER_IMAGE = 'alpine:3.20';                          // unpacks and packs the profile
export const SIDECAR_IMAGE = 'node:22-alpine';                      // runs the DevTools actions inside the browser's network
export const BROWSER_UID = 1000;                                    // the user "neko" of the image
// What the image's start-up (supervisord, running as root for a moment) needs; the browser itself runs without any of them (round nine).
export const BROWSER_CAPS = ['SETUID', 'SETGID', 'CHOWN', 'DAC_OVERRIDE', 'FOWNER', 'KILL'];
export const PROFILE_MOUNT = '/home/neko/.config/chromium';          // --user-data-dir of the Chromium conf
// The three Singleton* files are Chromium's lock of a profile that is in use (a link to "host-pid", a socket, a cookie). They are never kept: a saved copy that carries them makes every
// later browser answer that the profile is used by another computer, and the person's browser cannot be started any more (found 2026-11-19: a save taken while the browser ran, and a
// close whose save failed, left such a copy). They are left out when the profile is packed and, to heal a copy that was kept with them before, when it is unpacked (busybox tar
// compares the whole name of a member when it unpacks, which is `./SingletonLock`, so both spellings are given; checked on the real host 2026-11-20).
// What the browser writes of the tabs and of the forms, which holds what was typed in them, a card's security code too (seen 2027-01-01): never kept. Which pages were open is kept as addresses only (TABS_FILE).
export const PROFILE_TYPED = ['Sessions', 'Sessions_Encrypted', 'Web Data', 'Web Data-journal', 'Account Web Data', 'Account Web Data-journal'];
export const PROFILE_EXCLUDES = ['Cache', 'BrowserMetrics', 'Code Cache', 'GPUCache', 'Service Worker/CacheStorage', 'ShaderCache', 'GrShaderCache', 'DawnCache', 'SingletonLock', 'SingletonSocket', 'SingletonCookie', ...PROFILE_TYPED];
export const TABS_FILE = '/data/noureon-tabs.json';
export const PROFILE_LOCKS = ['SingletonLock', 'SingletonSocket', 'SingletonCookie'];

// How often the virtual screen is drawn, per second. The browser paints at this pace, whatever the stream sends (LIVE_PIPELINES): at 20 a click was seen up to 50 ms later than it had to be, and often one
// more picture waited inside the browser (measured 2026-12-24: from the paint to the picture leaving this machine 94 ms on average at 20, 57 ms at 60). It costs CPU only while a page moves.
export const SCREEN_HZ = 60;

const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$/;
// Must not start with '-': the image is a free argument at the end of the line, and a value like '--privileged' there would be read as a flag.
const SAFE_TEXT = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]*$/;

export function checkSessionId(id) {
  if (typeof id !== 'string' || !SESSION_ID.test(id)) throw new Error('bad session id');
  return id;
}
export function checkScreen(screen = {}) {
  const w = Number(screen.w ?? 1024); const h = Number(screen.h ?? 768);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 320 || h < 320 || w > 1920 || h > 1920) throw new Error('bad screen size');
  return { w, h };
}
// The live screen (design section 6, 12.2). Two H.264 pipelines the viewer chooses between, and only the one somebody watches is run (neko destroys the
// others): `hq` for the focus mode (the size of the screen, 20 fps, 4 Mbps) and `lq` for the preview card (about 640 wide, 15 fps, 1.2 Mbps). `lq` gives only its
// width and square pixels, so the height follows the ratio (640x480, 640x360, 640x853; checked on the real host 2026-11-17). Without pixel-aspect-ratio=1/1 videoscale keeps
// the height and squeezes the pixels instead (640x768). It is only right when the source has square pixels too: see screenMmArgs.
// A whole picture (key frame) comes every two seconds, and no picture may be larger than `vbv-buf-capacity` milliseconds of the bitrate: a still page sent a whole picture of about 200 KB every
// second, and whoever looks had to hold everything back until the largest one could be there (measured 2026-12-24 on a line like the one from Taiwan: 40% less traffic on a still page, and the
// answer to a click steady instead of now and then a quarter later). neko does not answer a page that asks for a whole picture after a loss, so two seconds is also the longest a broken picture stays.
export const LIVE_PIPELINES = Object.freeze({
  hq: { fps: '20', gst_prefix: '! video/x-raw,format=I420', gst_encoder: 'x264enc', gst_params: { threads: '2', bitrate: '4000', 'vbv-buf-capacity': '200', 'key-int-max': '40', 'byte-stream': 'true', tune: 'zerolatency', 'speed-preset': 'veryfast' }, gst_suffix: '! video/x-h264,stream-format=byte-stream' },
  lq: { fps: '15', gst_prefix: '! videoscale ! video/x-raw,width=640,pixel-aspect-ratio=1/1,format=I420', gst_encoder: 'x264enc', gst_params: { threads: '2', bitrate: '1200', 'vbv-buf-capacity': '300', 'key-int-max': '30', 'byte-stream': 'true', tune: 'zerolatency', 'speed-preset': 'ultrafast' }, gst_suffix: '! video/x-h264,stream-format=byte-stream' }
});
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
/** What the live screen needs of one browser: `apiToken` (random, kept on this machine only), `udpPort` (one port for UDP and TCP, one per browser), `publicIp`, `bindIp` (where the port is published). */
export function checkLive(live) {
  if (!live || typeof live !== 'object') throw new Error('bad live settings');
  const { apiToken, udpPort, publicIp } = live;
  const bindIp = live.bindIp ?? publicIp;
  if (typeof apiToken !== 'string' || !/^[0-9a-f]{32,64}$/.test(apiToken)) throw new Error('bad live api token');
  if (!Number.isInteger(udpPort) || udpPort < 1024 || udpPort > 65535) throw new Error('bad live port');
  if (typeof publicIp !== 'string' || !IPV4.test(publicIp)) throw new Error('bad live public ip');
  if (typeof bindIp !== 'string' || !IPV4.test(bindIp)) throw new Error('bad live bind ip');
  return { apiToken, udpPort, publicIp, bindIp };
}

const checkText = (value, what) => { if (typeof value !== 'string' || !value || !SAFE_TEXT.test(value)) throw new Error(`bad ${what}`); return value; };

export const containerName = (sessionId) => `noureon-browser-${checkSessionId(sessionId)}`;
export const volumeName = (sessionId) => `noureon-profile-${checkSessionId(sessionId)}`;

/** The profile lives in memory (tmpfs): nothing of it reaches the disk of this machine, and removing the volume removes it. */
const volumeSize = (sizeMb) => Math.max(16, Math.min(1024, Math.floor(Number(sizeMb)) || 512));
export function volumeCreateArgs({ sessionId, sizeMb = 512 }) {
  const size = volumeSize(sizeMb);
  return ['volume', 'create', '--driver', 'local', '--opt', 'type=tmpfs', '--opt', 'device=tmpfs', '--opt', `o=size=${size}m,uid=${BROWSER_UID},gid=${BROWSER_UID},mode=0700`,
    '--label', 'noureon.browser=1', '--label', `noureon.session=${checkSessionId(sessionId)}`, volumeName(sessionId)];
}

export const holderName = (sessionId) => `noureon-hold-${checkSessionId(sessionId)}`;

/**
 * A volume of type tmpfs exists only while some container has it mounted: when the last one stops, its contents are gone (seen on the real machine: the login state
 * unpacked by the helper vanished before the browser started, and the pack after the browser stopped was empty). This small container keeps the volume mounted from before the
 * login state is unpacked until the volume is removed, and the login state is unpacked and packed in it (profileLoadArgs, profileSaveArgs): a container of its own for each of the two cost
 * about 2.4 seconds on the real host. No network, no capabilities, nothing but that volume. What it unpacks into the volume (memory) counts as its own memory, so it may have as much as the volume.
 */
export function holderRunArgs({ sessionId, sizeMb = 512 }) {
  return ['run', '-d', '--name', holderName(sessionId), '--network', 'none', '--cap-drop=ALL', '--security-opt', 'no-new-privileges', '--read-only', '--user', `${BROWSER_UID}:${BROWSER_UID}`,
    '--memory', `${volumeSize(sizeMb) + 64}m`, '--pids-limit', '16', '--label', 'noureon.browser=1', '--label', `noureon.session=${checkSessionId(sessionId)}`, '--label', 'noureon.role=holder',
    '-v', `${volumeName(sessionId)}:/data`, HELPER_IMAGE, 'sleep', '2147483647'];
}
export const holderRemoveArgs = (sessionId) => ['rm', '-f', holderName(sessionId)];

// Runs in the holder: with its limits, as its user, and with nothing to see but the volume.
const inHolder = (sessionId, ...flags) => ['exec', ...flags, holderName(sessionId)];

/** Unpacks a profile archive (tar.gz on stdin) into the volume. */
export function profileLoadArgs({ sessionId }) {
  // (A copy kept before 2027-01-01 still holds the records of the tabs and forms: they are left behind here, so the next save is without them. Unpacking, busybox matches whole paths.)
  const dropped = [...PROFILE_LOCKS, ...PROFILE_TYPED.map((name) => `Default/${name}`)];
  return [...inHolder(sessionId, '-i'), 'tar', 'xzf', '-', ...dropped.flatMap((name) => ['--exclude', name, '--exclude', `./${name}`]), '-C', '/data'];
}
/** The addresses of the pages that were open (stdin), and reading and removing them: they travel with the login state. */
export const keepTabsArgs = ({ sessionId }) => [...inHolder(sessionId, '-i'), 'sh', '-c', `cat > ${TABS_FILE}`];
export const keptTabsArgs = ({ sessionId }) => [...inHolder(sessionId), 'cat', TABS_FILE];
export const forgetTabsArgs = ({ sessionId }) => [...inHolder(sessionId), 'rm', '-f', TABS_FILE];
/** Packs the volume (tar.gz on stdout), without the caches. */
export function profileSaveArgs({ sessionId }) {
  return [...inHolder(sessionId), 'tar', 'czf', '-', ...PROFILE_EXCLUDES.flatMap((name) => ['--exclude', name]), '-C', '/data', '.'];
}

/**
 * options: sessionId, screen {w,h}, userPassword, adminPassword (random, per session), confPath, policiesPath, seccompPath (absolute, on this machine),
 * network, image, memory, shmSize, pidsLimit, cgroupParent (optional), live (optional: see checkLive; without it nothing is published and the members are the two passwords)
 */
export function browserRunArgs(options) {
  const { sessionId, confPath, policiesPath, seccompPath } = options;
  const live = options.live ? checkLive(options.live) : null;
  const userPassword = live ? null : options.userPassword;
  const adminPassword = live ? null : options.adminPassword;
  const screen = checkScreen(options.screen);
  const network = checkText(options.network ?? 'noureon-browser', 'network');
  const image = checkText(options.image ?? IMAGE, 'image');
  const memory = checkText(options.memory ?? '2g', 'memory');
  const shm = checkText(options.shmSize ?? '1g', 'shm size');
  const pids = Math.max(64, Math.min(4096, Math.floor(Number(options.pidsLimit)) || 1024));
  for (const [what, value] of [['conf path', confPath], ['policies path', policiesPath], ['seccomp path', seccompPath]]) {
    if (typeof value !== 'string' || !value.startsWith('/') || /[\s,:=]/.test(value)) throw new Error(`bad ${what}`);
  }
  if (!live) {
    for (const [what, value] of [['user password', userPassword], ['admin password', adminPassword]]) {
      if (typeof value !== 'string' || !/^[0-9a-f]{24,64}$/.test(value)) throw new Error(`bad ${what}`);
    }
  }
  const args = ['run', '-d', '--name', containerName(sessionId), '--network', network, '--restart', 'no',
    '--label', 'noureon.browser=1', '--label', `noureon.session=${sessionId}`,
    '--cap-drop=ALL', ...BROWSER_CAPS.flatMap((cap) => [`--cap-add=${cap}`]),
    '--security-opt', 'no-new-privileges', '--security-opt', `seccomp=${seccompPath}`,
    '--memory', memory, '--memory-swap', '-1', // (no swap all the same unless the slice allows it: setup-parking.sh, which makes the swap an encrypted one first)
    '--shm-size', shm, '--pids-limit', String(pids),
    // No health check of Docker: it starts a program in the container each time, for as long as the browser lives. The host asks neko itself while it starts (docker-adapter.mjs, waitReady).
    '--no-healthcheck'];
  if (options.cgroupParent) args.push('--cgroup-parent', checkText(options.cgroupParent, 'cgroup parent'));
  args.push('--mount', `type=volume,src=${volumeName(sessionId)},dst=${PROFILE_MOUNT}`,
    '-v', `${confPath}:/etc/neko/supervisord/chromium.conf:ro`, '-v', `${policiesPath}:/etc/chromium/policies/managed/policies.json:ro`,
    '-e', `NEKO_DESKTOP_SCREEN=${screen.w}x${screen.h}@${SCREEN_HZ}`);
  if (live) {
    // Members are made and removed from this machine with the api token (one for each person who looks, gone when they leave); nobody can control until they are given it.
    // One port (UDP and TCP) for all of this browser's WebRTC, shown to the viewer as the public address; no third-party STUN (the browser cannot reach one, and the
    // viewer's address is not told to anyone else).
    args.push('-p', `${live.bindIp}:${live.udpPort}:${live.udpPort}/udp`, '-p', `${live.bindIp}:${live.udpPort}:${live.udpPort}/tcp`);
    for (const [name, value] of [
      ['NEKO_MEMBER_PROVIDER', 'file'], ['NEKO_MEMBER_FILE_PATH', '/tmp/neko-members.json'], ['NEKO_SESSION_API_TOKEN', live.apiToken], ['NEKO_SESSION_LOCKED_CONTROLS', 'true'],
      ['NEKO_WEBRTC_UDPMUX', String(live.udpPort)], ['NEKO_WEBRTC_TCPMUX', String(live.udpPort)], ['NEKO_WEBRTC_NAT1TO1', live.publicIp],
      // This machine has a public address, so it only answers and the page chooses the way (ICE lite). Otherwise the connection waited a full second for a better way that never comes: whoever
      // looks is behind a router, and neko then holds back (measured 2026-12-24: from asking to the first picture 2.35 s, with this and the picture asked for at once 0.79 s).
      ['NEKO_WEBRTC_ICELITE', 'true'],
      ['NEKO_WEBRTC_ICESERVERS_BACKEND', '[]'], ['NEKO_WEBRTC_ICESERVERS_FRONTEND', '[]'],
      ['NEKO_CAPTURE_VIDEO_CODEC', 'h264'], ['NEKO_CAPTURE_VIDEO_IDS', 'hq lq'], ['NEKO_CAPTURE_VIDEO_PIPELINES', JSON.stringify(LIVE_PIPELINES)]
    ]) args.push('-e', `${name}=${value}`);
  } else {
    args.push('-e', `NEKO_MEMBER_MULTIUSER_USER_PASSWORD=${userPassword}`, '-e', `NEKO_MEMBER_MULTIUSER_ADMIN_PASSWORD=${adminPassword}`);
  }
  args.push(image);
  return args;
}

/** The actions that carry a secret (a password, a card): their body goes in through standard input, never as an argument (an argument is in the process list of the machine). */
export const SECRET_ACTIONS = Object.freeze(['fill-login', 'fill-code', 'fill-card']);
const MAX_STDIN_ACTION = 32 * 1024;
/** The actions whose body goes in through standard input: the ones with a secret, and the one that carries a file (too large for an argument). */
export const STDIN_ACTIONS = Object.freeze([...SECRET_ACTIONS, 'upload']);
export const MAX_UPLOAD_ACTION = 12 * 1024 * 1024;

/** The size an action may have: a body of an upload is large, one with a secret is small, the rest are short. Throws when it is too large. */
export function checkActionSize(action) {
  const json = JSON.stringify(action ?? {});
  const viaStdin = STDIN_ACTIONS.includes(action?.type);
  if (json.length > (action?.type === 'upload' ? MAX_UPLOAD_ACTION : viaStdin ? MAX_STDIN_ACTION : 8192)) throw new Error('action too large');
  return json;
}
const safeScriptPath = (value) => { if (typeof value !== 'string' || !value.startsWith('/') || /[\s,:=]/.test(value)) throw new Error('bad script path'); return value; };
// (page-look.mjs stands beside cdp-actions.mjs, which reads it.)
const actionFiles = (scriptPath) => ['-v', `${scriptPath}:/app/cdp-actions.mjs:ro`, '-v', `${scriptPath.replace(/[^/]*$/, '')}page-look.mjs:/app/page-look.mjs:ro`];
const SIDECAR_LIMITS = ['--cap-drop=ALL', '--security-opt', 'no-new-privileges', '--read-only', '--user', '65534:65534', '--memory', '256m', '--pids-limit', '64'];

/** One DevTools action, run in a throw-away container that joins the browser's network (the DevTools port is never published). */
export function sidecarArgs({ sessionId, scriptPath, action }) {
  safeScriptPath(scriptPath);
  const json = checkActionSize(action);
  const viaStdin = STDIN_ACTIONS.includes(action?.type);
  return ['run', '--rm', ...(viaStdin ? ['-i'] : []), '--network', `container:${containerName(sessionId)}`, ...SIDECAR_LIMITS, ...actionFiles(scriptPath), SIDECAR_IMAGE, 'node', '/app/cdp-actions.mjs', viaStdin ? '--stdin' : json];
}

/** The long-lived sidecar of one browser: the same limits and the same network as the one-action container, kept for the whole session; the actions come in on standard input (cdp-service.mjs). It ends by itself when standard input does. */
export const sidecarServiceName = (sessionId) => `noureon-sidecar-${checkSessionId(sessionId)}`;
export function sidecarServiceArgs({ sessionId, actionsPath, servicePath }) {
  safeScriptPath(actionsPath); safeScriptPath(servicePath);
  return ['run', '--rm', '-i', '--name', sidecarServiceName(sessionId), '--label', `noureon.sidecar=${checkSessionId(sessionId)}`, '--network', `container:${containerName(sessionId)}`, ...SIDECAR_LIMITS,
    ...actionFiles(actionsPath), '-v', `${servicePath}:/app/cdp-service.mjs:ro`, SIDECAR_IMAGE, 'node', '/app/cdp-service.mjs'];
}
export const sidecarRemoveArgs = (sessionId) => ['rm', '-f', sidecarServiceName(sessionId)];

// Square pixels on the virtual screen (P5, checked on the real host 2026-11-17). ximagesrc labels the picture with a pixel aspect ratio worked out from the screen's size in
// millimetres, snapped to the nearest of 1/1, 16/15, 11/10, 54/59. neko's X screen keeps 508x285 mm whatever its size in pixels, so 1024x768 came out as 11/10 and the
// viewer showed black bands around the picture. The size in millimetres is set to the pixels at 96 dpi when the browser is ready and around every change of ratio, before neko
// builds a new pipeline (it works the ratio out once, when it builds one). A fixed script, run as the user of the image (never root), takes only two checked whole numbers.
export const SCREEN_MM_SCRIPT = [
  'import ctypes,os,sys',
  'mw,mh=int(sys.argv[1]),int(sys.argv[2])',
  'if not (50<=mw<=600 and 50<=mh<=600): sys.exit(2)',
  "X=ctypes.CDLL('libX11.so.6'); R=ctypes.CDLL('libXrandr.so.2'); V=ctypes.c_void_p",
  'X.XOpenDisplay.restype=V; X.XOpenDisplay.argtypes=[ctypes.c_char_p]; X.XDefaultRootWindow.restype=ctypes.c_ulong; X.XDefaultRootWindow.argtypes=[V]',
  'X.XSync.argtypes=[V,ctypes.c_int]; X.XCloseDisplay.argtypes=[V]',
  "for f in ('XDisplayWidth','XDisplayHeight','XDisplayWidthMM','XDisplayHeightMM'): getattr(X,f).argtypes=[V,ctypes.c_int]",
  'R.XRRSetScreenSize.argtypes=[V,ctypes.c_ulong,ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_int]',
  "name=os.environ.get('DISPLAY',':99.0').encode()",
  'd=X.XOpenDisplay(name)',
  'if not d: sys.exit(3)',
  'R.XRRSetScreenSize(d,X.XDefaultRootWindow(d),X.XDisplayWidth(d,0),X.XDisplayHeight(d,0),mw,mh); X.XSync(d,0); X.XCloseDisplay(d)',
  'd=X.XOpenDisplay(name)',
  'if not d: sys.exit(3)',
  'print(X.XDisplayWidth(d,0),X.XDisplayHeight(d,0),X.XDisplayWidthMM(d,0),X.XDisplayHeightMM(d,0))'
].join('\n');
/** The size in millimetres that makes the pixels of a screen of this size square (96 dpi). */
export function squareMm(screen) {
  const { w, h } = checkScreen(screen);
  return { w: Math.round((w * 25.4) / 96), h: Math.round((h * 25.4) / 96) };
}
/** Sets the screen's size in millimetres for `screen` (keeping its pixels as they are now) and prints "width height widthMM heightMM" as read back. */
export function screenMmArgs({ sessionId, screen }) {
  const mm = squareMm(screen);
  return ['exec', '-u', 'neko', containerName(sessionId), 'python3', '-c', SCREEN_MM_SCRIPT, String(mm.w), String(mm.h)];
}

/** The address of the browser container on the isolated network (what the live screen and its proxy talk to). */
export const ipArgs = (sessionId) => ['inspect', '-f', '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}', containerName(sessionId)];
export const stopArgs = (sessionId) => ['stop', '-t', '10', containerName(sessionId)];
export const pauseArgs = (sessionId) => ['pause', containerName(sessionId)];
export const unpauseArgs = (sessionId) => ['unpause', containerName(sessionId)];
export const removeArgs = (sessionId) => ['rm', '-f', containerName(sessionId)];
export const volumeRemoveArgs = (sessionId) => ['volume', 'rm', '-f', volumeName(sessionId)];
/** Whether the browser container still runs, and its address ("running 172.29.0.5"). */
export const stateArgs = (sessionId) => ['inspect', '-f', '{{.State.Status}} {{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}', containerName(sessionId)];
export const orphanContainersArgs = () => ['ps', '-a', '--filter', 'label=noureon.browser=1', '--format', '{{.Label "noureon.session"}} {{.State}}'];
export const orphanVolumesArgs = () => ['volume', 'ls', '--filter', 'label=noureon.browser=1', '--format', '{{.Label "noureon.session"}}'];
