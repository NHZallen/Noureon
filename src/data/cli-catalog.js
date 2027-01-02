// The official CLI tools ("命令工具"): the ones the owner puts in the CLI store (docs/superpowers/specs/2026-10-04-cli-store-design.md).
// A tool is a manifest: what it is called, who made it and where its program comes from (with the hash the file must have). What the
// page says about it (the description) is in data/cli-words/<language>.js, and what the model is told about using it in data/cli-usage.js
// (the server's). The server fetches the program and puts it in a sandbox.
// Both sides read this one list, so it may not use the browser (the server reaches it: scripts/server-shared-modules.json).

export const CLI_PLATFORM = 'linux-x64';

/** Where the program of an official tool may be downloaded from (the final address after redirects). */
export const CLI_DOWNLOAD_HOSTS = Object.freeze(['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com']);

/** Where the picture of a tool (its project's logo) may be loaded from: GitHub's pictures of a project's owner. A tool without one shows the terminal glyph. */
export const CLI_ICON_HOSTS = Object.freeze(['github.com', 'avatars.githubusercontent.com']);

/** The biggest download a tool may have (bytes). */
export const CLI_MAX_PROGRAM_BYTES = 150 * 1024 * 1024;

/** The biggest program that is taken out of an archive (bytes, once unpacked): Pandoc is 35 MB to download and 165 MB unpacked. */
export const CLI_MAX_UNPACKED_BYTES = 400 * 1024 * 1024;

// What a tool is: 'binary' (a program that is one file, fetched from where its makers publish it; when the download is a .tar.gz the artifact says
// which file in it is the program, `archive`), 'pip' (a Python package, installed once on the host and shared) or 'image' (a program that is in the
// sandbox's image already, such as SoX from Debian: nothing is fetched, the store only tells the model about it). `status`: 'ready' (it can be used now) or 'soon' (it is listed, but needs what a later stage of the
// store brings). `needs` says what a tool asks of the sandbox: 'network' (it reaches sites, which the person is asked about) and 'credentials'
// (the person's secure credentials, `credentials`, which the server puts in the tool's environment).
const KINDS = Object.freeze(['binary', 'pip', 'image']);
const STATUSES = Object.freeze(['ready', 'soon']);
const ID = /^[a-z][a-z0-9-]{1,39}$/;
const SHA256 = /^[0-9a-f]{64}$/;
/** What a secure credential is, so the person is asked for the right thing (a token, a cookie or a password) and not "a password" for everything. */
export const CREDENTIAL_TYPES = Object.freeze(['token', 'cookie', 'password']);

// What the server can make a login file of (see server/cli-credentials.js).
const CREDENTIAL_FILE_FORMATS = Object.freeze(['rdt-cookies']);

/**
 * One tool of the store (the fields that some do not have are optional).
 * @typedef {object} CliTool
 * @property {string} id
 * @property {string} name
 * @property {string} kind
 * @property {string} status
 * @property {string} [version]
 * @property {string} [icon]
 * @property {string} [author]
 * @property {string} [license]
 * @property {string} [homepage]
 * @property {string} [category]
 * @property {readonly string[]} [needs]
 * @property {Readonly<Record<string, any>>} [artifacts]
 * @property {{ command: string }} [image]
 * @property {{ package: string, version: string, command: string, commands?: readonly string[] }} [pip]
 * @property {Readonly<Record<string, string>>} [env]
 * @property {readonly { env: string, label: string, type: string, site: string }[]} [credentials]
 * @property {readonly { path: string, format: string, from: string }[]} [credentialFiles]
 */

// The groups of the store, in the order they are shown (their words are in the page's texts, `category_<id>`).
export const CLI_CATEGORIES = Object.freeze(['documents', 'media', 'data', 'dev', 'web', 'social']);

// The tools that have a picture of their own in public/cli/ (the others show the terminal glyph).
const PICTURED = new Set(['ast-grep', 'calibre', 'duckdb', 'exiftool', 'ghostscript', 'glab', 'gnuplot', 'graphviz', 'httpie', 'hugo', 'imagemagick', 'jq', 'poppler', 'prettier', 'ruff', 'semgrep', 'shellcheck', 'streamlink', 'supabase-cli', 'trivy', 'uv', 'weasyprint']);

// A tool that is a program of the sandbox's image, and one that is a Python package: what they share is filled in here.
const shared = (id, name, category, version, author, license, homepage, extra) => ({
  id, name, ...(PICTURED.has(id) ? { icon: `/cli/${id}.png` } : {}), status: 'ready', version, author, license, homepage, category, env: Object.freeze({}), ...extra
});
const inImage = (id, name, category, version, author, license, homepage, command, extra = {}) => /** @type {CliTool} */ (Object.freeze({ ...shared(id, name, category, version, author, license, homepage, extra), kind: 'image', image: Object.freeze({ command }) }));
const fromPip = (id, name, category, version, author, license, homepage, pip, extra = {}) => /** @type {CliTool} */ (Object.freeze({ ...shared(id, name, category, version, author, license, homepage, extra), kind: 'pip', pip }));

/** The tools of the store. Frozen: nothing changes them while the program runs. */
/** @type {readonly CliTool[]} */
export const OFFICIAL_CLI_CATALOG = Object.freeze([
  Object.freeze({
    id: 'officecli',
    name: 'OfficeCLI',
    icon: 'https://github.com/iOfficeAI.png?size=96',
    kind: 'binary',
    status: 'ready',
    version: '1.0.153',
    author: 'iOfficeAI',
    license: 'Apache-2.0',
    homepage: 'https://github.com/iOfficeAI/OfficeCLI',
    category: 'documents',
    artifacts: Object.freeze({
      [CLI_PLATFORM]: Object.freeze({
        url: 'https://github.com/iOfficeAI/OfficeCLI/releases/download/v1.0.153/officecli-linux-x64',
        sha256: 'dc1bf7ec9e0bf3ac45c5bd32934842ca2f8939775660526e057642ea68606a80',
        size: 35416933,
        file: 'officecli'
      })
    }),
    // What the program needs in the sandbox: no globalization data (the image has none), no update checks, no program left running in
    // the background that holds the file (every command writes it).
    env: Object.freeze({
      DOTNET_SYSTEM_GLOBALIZATION_INVARIANT: '1',
      OFFICECLI_SKIP_UPDATE: '1',
      OFFICECLI_NO_AUTO_RESIDENT: '1'
    })
  }),
  Object.freeze({
    id: 'ffmpeg',
    name: 'FFmpeg',
    icon: 'https://github.com/FFmpeg.png?size=96',
    kind: 'binary',
    status: 'ready',
    version: '7.0.2',
    // The FFmpeg project publishes source code only: the program is the static build of John Van Sickle, as eugeneware/ffmpeg-static
    // publishes it on GitHub (its release b6.1.1).
    author: 'FFmpeg developers',
    license: 'GPL-3.0-or-later',
    homepage: 'https://github.com/FFmpeg/FFmpeg',
    category: 'media',
    artifacts: Object.freeze({
      [CLI_PLATFORM]: Object.freeze({
        url: 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-linux-x64',
        sha256: 'e7e7fb30477f717e6f55f9180a70386c62677ef8a4d4d1a5d948f4098aa3eb99',
        size: 79826272,
        file: 'ffmpeg'
      })
    }),
    env: Object.freeze({})
  }),
  Object.freeze({
    id: 'yt-dlp',
    name: 'yt-dlp',
    icon: 'https://github.com/yt-dlp.png?size=96',
    kind: 'binary',
    status: 'ready',
    needs: Object.freeze(['network']),
    version: '2026.08.19',
    author: 'yt-dlp contributors',
    license: 'Unlicense',
    homepage: 'https://github.com/yt-dlp/yt-dlp',
    category: 'media',
    // The program that is one Python file (it runs with the sandbox's Python; the one-file program for Linux unpacks itself into a folder
    // where the sandbox allows no programs to run).
    artifacts: Object.freeze({
      [CLI_PLATFORM]: Object.freeze({
        url: 'https://github.com/yt-dlp/yt-dlp/releases/download/2026.08.19/yt-dlp',
        sha256: '1fa6733c37ea6fb51c99ad8fe785e7b7e5f3246c9b980230329d4fb72ed8d4d6',
        size: 3072469,
        file: 'yt-dlp'
      })
    }),
    env: Object.freeze({})
  }),
  Object.freeze({
    id: 'twitter-cli',
    name: 'twitter-cli',
    icon: 'https://github.com/public-clis.png?size=96',
    kind: 'pip',
    status: 'ready',
    needs: Object.freeze(['network', 'credentials']),
    version: '0.8.5',
    author: 'jackwener',
    license: 'Apache-2.0',
    homepage: 'https://github.com/public-clis/twitter-cli',
    category: 'social',
    pip: Object.freeze({ package: 'twitter-cli', version: '0.8.5', command: 'twitter' }),
    credentials: Object.freeze([Object.freeze({ env: 'TWITTER_AUTH_TOKEN', label: 'auth_token', type: 'token', site: 'x.com' }), Object.freeze({ env: 'TWITTER_CT0', label: 'ct0', type: 'cookie', site: 'x.com' })]),
    env: Object.freeze({})
  }),
  Object.freeze({
    id: 'rdt-cli',
    name: 'rdt-cli',
    icon: 'https://github.com/public-clis.png?size=96',
    kind: 'pip',
    // It reads its login from a browser on the machine it runs on, which a server has none of: the person's reddit_session cookie is
    // a secure credential, and the server writes the file the tool would have saved (credentialFiles) for the time a command runs.
    status: 'ready',
    needs: Object.freeze(['network', 'credentials']),
    version: '0.4.1',
    author: 'jackwener',
    license: 'Apache-2.0',
    homepage: 'https://github.com/public-clis/rdt-cli',
    category: 'social',
    pip: Object.freeze({ package: 'rdt-cli', version: '0.4.1', command: 'rdt' }),
    credentials: Object.freeze([Object.freeze({ env: 'REDDIT_SESSION', label: 'reddit_session', type: 'cookie', site: 'reddit.com' })]),
    credentialFiles: Object.freeze([Object.freeze({ path: '.config/rdt-cli/credential.json', format: 'rdt-cookies', from: 'REDDIT_SESSION' })]),
    env: Object.freeze({})
  }),
  Object.freeze({
    id: 'csvkit',
    name: 'csvkit',
    icon: 'https://github.com/wireservice.png?size=96',
    kind: 'pip',
    // A Python package: it is installed in the sandbox the first time, which needs pypi.org (allowed at first).
    status: 'ready',
    needs: Object.freeze(['network']),
    version: '2.2.0',
    author: 'wireservice',
    license: 'MIT',
    homepage: 'https://github.com/wireservice/csvkit',
    category: 'data',
    pip: Object.freeze({ package: 'csvkit', version: '2.2.0', command: 'csvstat', commands: Object.freeze(['csvstat', 'csvcut', 'csvgrep', 'csvsort', 'csvjoin', 'csvsql', 'csvjson', 'csvlook', 'csvclean', 'csvformat', 'csvstack', 'csvpy', 'in2csv', 'sql2csv']) }),
    credentials: Object.freeze([]),
    env: Object.freeze({})
  }),
  Object.freeze({
    id: 'pandoc',
    name: 'Pandoc',
    kind: 'binary',
    status: 'ready',
    version: '3.12',
    author: 'John MacFarlane',
    license: 'GPL-2.0-or-later',
    homepage: 'https://github.com/jgm/pandoc',
    category: 'documents',
    artifacts: Object.freeze({
      [CLI_PLATFORM]: Object.freeze({
        url: 'https://github.com/jgm/pandoc/releases/download/3.12/pandoc-3.12-linux-amd64.tar.gz',
        sha256: '67d7d011fed8c8543306022b985b9b2499ab9b74818df91d8727c7e9ebc5ba06',
        size: 35326100,
        file: 'pandoc',
        // The download is an archive: only this file in it is the program (165 MB unpacked); the runner checks the archive's hash as a whole.
        archive: Object.freeze({ format: 'tar.gz', member: 'pandoc-3.12/bin/pandoc', size: 165299760 })
      })
    }),
    env: Object.freeze({})
  }),
  Object.freeze({
    id: 'sox',
    name: 'SoX',
    // Its official releases on SourceForge are source code: the program is the one of Debian (the same version, 14.4.2), installed in the sandbox's image.
    kind: 'image',
    status: 'ready',
    version: '14.4.2',
    image: Object.freeze({ command: 'sox' }),
    author: 'SoX contributors',
    license: 'GPL-2.0-or-later',
    homepage: 'https://sourceforge.net/projects/sox/',
    category: 'media',
    env: Object.freeze({})
  }),
  // The tools added with NOU-298.
  inImage('tesseract', 'Tesseract', 'documents', '5.3.0', 'Tesseract contributors', 'Apache-2.0', 'https://github.com/tesseract-ocr/tesseract', 'tesseract'),
  inImage('poppler', 'Poppler', 'documents', '22.12.0', 'Poppler developers', 'GPL-2.0-or-later', 'https://poppler.freedesktop.org/', 'pdftotext'),
  inImage('ghostscript', 'Ghostscript', 'documents', '10.0.0', 'Artifex', 'AGPL-3.0-or-later', 'https://www.ghostscript.com/', 'gs'),
  inImage('calibre', 'Calibre', 'documents', '6.13.0', 'Kovid Goyal', 'GPL-3.0-only', 'https://calibre-ebook.com/', 'ebook-convert', { env: Object.freeze({ QT_QPA_PLATFORM: 'offscreen', QTWEBENGINE_CHROMIUM_FLAGS: '--no-sandbox' }) }),
  inImage('qpdf', 'qpdf', 'documents', '11.3.0', 'Jay Berkenbilt', 'Apache-2.0', 'https://qpdf.sourceforge.io/', 'qpdf'),
  fromPip('weasyprint', 'WeasyPrint', 'documents', '70.0', 'CourtBouillon', 'BSD-3-Clause', 'https://weasyprint.org/', Object.freeze({ package: 'weasyprint', version: '70.0', command: 'weasyprint' })),
  inImage('imagemagick', 'ImageMagick', 'media', '6.9.11-60', 'ImageMagick Studio', 'ImageMagick', 'https://imagemagick.org/', 'convert'),
  inImage('exiftool', 'ExifTool', 'media', '12.57', 'Phil Harvey', 'Artistic-1.0-Perl OR GPL-1.0-or-later', 'https://exiftool.org/', 'exiftool'),
  inImage('libheif', 'libheif', 'media', '1.15.1', 'struktur AG', 'LGPL-3.0-or-later', 'https://github.com/strukturag/libheif', 'heif-convert'),
  inImage('rembg', 'rembg', 'media', '2.0.91', 'Daniel Gatis', 'MIT', 'https://github.com/danielgatis/rembg', 'rembg'),
  fromPip('gifsicle', 'gifsicle', 'media', '1.96.4', 'Eddie Kohler', 'GPL-2.0-only', 'https://www.lcdf.org/gifsicle/', Object.freeze({ package: 'gifsicle-bin', version: '1.96.4', command: 'gifsicle' })),
  fromPip('youtube-transcript', 'YouTube Transcript', 'media', '1.2.6', 'Jonas Depoix', 'MIT', 'https://github.com/jdepoix/youtube-transcript-api', Object.freeze({ package: 'youtube-transcript-api', version: '1.2.6', command: 'youtube_transcript_api' }), { needs: Object.freeze(['network']) }),
  fromPip('gallery-dl', 'gallery-dl', 'web', '1.32.22', 'Mike Fährmann', 'GPL-2.0-only', 'https://github.com/mikf/gallery-dl', Object.freeze({ package: 'gallery-dl', version: '1.32.22', command: 'gallery-dl' }), { needs: Object.freeze(['network']) }),
  fromPip('streamlink', 'Streamlink', 'web', '8.6.3', 'Streamlink contributors', 'BSD-2-Clause', 'https://streamlink.github.io/', Object.freeze({ package: 'streamlink', version: '8.6.3', command: 'streamlink' }), { needs: Object.freeze(['network']) }),
  fromPip('spotdl', 'spotDL', 'web', '4.6.0', 'spotDL contributors', 'MIT', 'https://github.com/spotDL/spotify-downloader', Object.freeze({ package: 'spotdl', version: '4.6.0', command: 'spotdl' }), { needs: Object.freeze(['network']) }),
  fromPip('gdown', 'gdown', 'web', '7.0.0', 'Kentaro Wada', 'MIT', 'https://github.com/wkentaro/gdown', Object.freeze({ package: 'gdown', version: '7.0.0', command: 'gdown' }), { needs: Object.freeze(['network']) }),
  fromPip('httpie', 'HTTPie', 'web', '3.2.4', 'HTTPie', 'BSD-3-Clause', 'https://httpie.io/', Object.freeze({ package: 'httpie', version: '3.2.4', command: 'http', commands: Object.freeze(['http', 'https', 'httpie']) }), { needs: Object.freeze(['network']) }),
  inImage('aria2', 'aria2', 'web', '1.36.0', 'Tatsuhiro Tsujikawa', 'GPL-2.0-or-later', 'https://aria2.github.io/', 'aria2c', { needs: Object.freeze(['network']) }),
  fromPip('instaloader', 'Instaloader', 'social', '4.16.1', 'Instaloader contributors', 'MIT', 'https://instaloader.github.io/', Object.freeze({ package: 'instaloader', version: '4.16.1', command: 'instaloader' }), { needs: Object.freeze(['network']) }),
  inImage('jq', 'jq', 'data', '1.6', 'jq developers', 'MIT', 'https://jqlang.org/', 'jq'),
  inImage('duckdb', 'DuckDB', 'data', '2.0.1', 'DuckDB Foundation', 'MIT', 'https://duckdb.org/', 'duckdb'),
  inImage('yq', 'yq', 'data', '4.55.1', 'Mike Farah', 'MIT', 'https://github.com/mikefarah/yq', 'yq'),
  fromPip('sqlite-utils', 'sqlite-utils', 'data', '4.4', 'Simon Willison', 'Apache-2.0', 'https://sqlite-utils.datasette.io/', Object.freeze({ package: 'sqlite-utils', version: '4.4', command: 'sqlite-utils' })),
  inImage('graphviz', 'Graphviz', 'data', '2.42.2', 'Graphviz authors', 'EPL-1.0', 'https://graphviz.org/', 'dot'),
  inImage('gnuplot', 'gnuplot', 'data', '5.4.4', 'gnuplot team', 'gnuplot', 'http://www.gnuplot.info/', 'gnuplot'),
  inImage('d2', 'D2', 'data', '0.10.1', 'Terrastruct', 'MPL-2.0', 'https://d2lang.com/', 'd2'),
  inImage('ripgrep', 'ripgrep', 'dev', '13.0.0', 'Andrew Gallant', 'Unlicense OR MIT', 'https://github.com/BurntSushi/ripgrep', 'rg'),
  fromPip('ruff', 'Ruff', 'dev', '0.17.8', 'Astral', 'MIT', 'https://docs.astral.sh/ruff/', Object.freeze({ package: 'ruff', version: '0.17.8', command: 'ruff' })),
  inImage('shellcheck', 'ShellCheck', 'dev', '0.9.0', 'Vidar Holen', 'GPL-3.0-or-later', 'https://www.shellcheck.net/', 'shellcheck'),
  inImage('trivy', 'Trivy', 'dev', '0.77.0', 'Aqua Security', 'Apache-2.0', 'https://trivy.dev/', 'trivy', { env: Object.freeze({ TRIVY_DISABLE_TELEMETRY: 'true' }) }),
  fromPip('uv', 'uv', 'dev', '0.14.0', 'Astral', 'MIT OR Apache-2.0', 'https://docs.astral.sh/uv/', Object.freeze({ package: 'uv', version: '0.14.0', command: 'uv', commands: Object.freeze(['uv', 'uvx']) }), { needs: Object.freeze(['network']), env: Object.freeze({ UV_PYTHON_DOWNLOADS: 'never', UV_LINK_MODE: 'copy', UV_CACHE_DIR: '/opt/pip/uv-cache', UV_TOOL_DIR: '/opt/pip/uv-tools' }) }),
  inImage('hugo', 'Hugo', 'dev', '0.172.0', 'Hugo authors', 'Apache-2.0', 'https://gohugo.io/', 'hugo'),
  inImage('glab', 'GitLab CLI', 'dev', '1.140.0', 'GitLab', 'MIT', 'https://gitlab.com/gitlab-org/cli', 'glab', { needs: Object.freeze(['network', 'credentials']), env: Object.freeze({ GLAB_SEND_TELEMETRY: '0', GLAB_CHECK_UPDATE: '0' }), credentials: Object.freeze([Object.freeze({ env: 'GITLAB_TOKEN', label: 'access token', type: 'token', site: 'gitlab.com' })]) }),
  fromPip('ast-grep', 'ast-grep', 'dev', '0.51.4', 'Herrington Darkholme', 'MIT', 'https://ast-grep.github.io/', Object.freeze({ package: 'ast-grep-cli', version: '0.51.4', command: 'ast-grep' })),
  fromPip('semgrep', 'Semgrep', 'dev', '1.190.0', 'Semgrep', 'LGPL-2.1-or-later', 'https://semgrep.dev/', Object.freeze({ package: 'semgrep', version: '1.190.0', command: 'semgrep', commands: Object.freeze(['semgrep', 'pysemgrep']) }), { needs: Object.freeze(['network']), env: Object.freeze({ SEMGREP_SEND_METRICS: 'off', SEMGREP_ENABLE_VERSION_CHECK: '0' }) }),
  fromPip('yamllint', 'yamllint', 'dev', '1.38.0', 'Adrien Vergé', 'GPL-3.0-or-later', 'https://github.com/adrienverge/yamllint', Object.freeze({ package: 'yamllint', version: '1.38.0', command: 'yamllint' })),
  inImage('supabase-cli', 'Supabase CLI', 'dev', '3.6.0', 'Supabase', 'MIT', 'https://github.com/supabase/cli', 'supabase', { needs: Object.freeze(['network', 'credentials']), env: Object.freeze({ SUPABASE_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' }), credentials: Object.freeze([Object.freeze({ env: 'SUPABASE_ACCESS_TOKEN', label: 'access token', type: 'token', site: 'supabase.com' })]) }),
  inImage('prettier', 'Prettier', 'dev', '3.10.3', 'Prettier', 'MIT', 'https://prettier.io/', 'prettier')
]);

export const getCliTool = (id) => OFFICIAL_CLI_CATALOG.find((tool) => tool.id === id) || null;

/**
 * Whether a manifest is well formed. Returns a list of problems (empty when it is fine); the tests run the whole catalog through it,
 * and the server runs a tool through it before it fetches anything.
 */
export function validateCliManifest(tool) {
  const problems = [];
  if (!tool || typeof tool !== 'object') return ['not an object'];
  if (!ID.test(String(tool.id || ''))) problems.push('id');
  if (!String(tool.name || '').trim()) problems.push('name');
  if (!KINDS.includes(tool.kind)) problems.push('kind');
  // A picture the site serves itself (public/cli/), or one of a project's owner on GitHub.
  if (tool.icon !== undefined && !/^\/cli\/[a-z0-9-]+\.png$/.test(String(tool.icon))) {
    let iconHost = '';
    try {
      const url = new URL(tool.icon);
      iconHost = url.protocol === 'https:' ? url.hostname : '';
    } catch { /* not an address */ }
    if (!CLI_ICON_HOSTS.includes(iconHost)) problems.push('icon (https, an allowed host)');
  }
  if (!STATUSES.includes(tool.status)) problems.push('status');
  // A tool that is only listed may leave its version out until its program is set.
  if (!(tool.status === 'soon' && !tool.version) && !/^\d+(?:\.\d+){0,3}(?:[-+][\w.]+)?$/.test(String(tool.version || ''))) problems.push('version');
  if (tool.kind === 'binary' && (tool.status === 'ready' || tool.artifacts)) {
    const artifact = tool.artifacts?.[CLI_PLATFORM];
    if (!artifact) problems.push(`artifact for ${CLI_PLATFORM}`);
    else {
      let host = '';
      try {
        const url = new URL(artifact.url);
        host = url.protocol === 'https:' ? url.hostname : '';
      } catch { /* not an address */ }
      if (!CLI_DOWNLOAD_HOSTS.includes(host)) problems.push('artifact url (https, an allowed host)');
      if (!SHA256.test(String(artifact.sha256 || ''))) problems.push('artifact sha256');
      if (!(Number(artifact.size) > 0 && Number(artifact.size) <= CLI_MAX_PROGRAM_BYTES)) problems.push('artifact size');
      if (!/^[A-Za-z0-9._-]{1,60}$/.test(String(artifact.file || ''))) problems.push('artifact file name');
      if (artifact.archive !== undefined) {
        const archive = artifact.archive;
        if (archive?.format !== 'tar.gz') problems.push('artifact archive format');
        if (!/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/.test(String(archive?.member || '')) || String(archive?.member).includes('..')) problems.push('artifact archive member');
        if (!(Number(archive?.size) > 0 && Number(archive?.size) <= CLI_MAX_UNPACKED_BYTES)) problems.push('artifact archive size');
      }
    }
  }
  if (tool.kind === 'image' && tool.status === 'ready' && !/^[A-Za-z0-9._-]{1,60}$/.test(String(tool.image?.command || ''))) problems.push('image command');
  if (tool.kind === 'pip') {
    const pip = tool.pip;
    if (!pip || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(String(pip.package || '')) || !/^\d+(?:\.\d+){0,3}$/.test(String(pip.version || '')) || !/^[A-Za-z0-9._-]{1,60}$/.test(String(pip.command || ''))) problems.push('pip package, version and command');
  }
  for (const [key, value] of Object.entries(tool.env || {})) {
    if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(key) || typeof value !== 'string' || value.length > 200) problems.push(`env ${key}`);
  }
  for (const credential of tool.credentials || []) {
    if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(String(credential?.env || ''))) problems.push('credential env');
    if (!String(credential?.label || '').trim()) problems.push('credential label');
    if (!CREDENTIAL_TYPES.includes(credential?.type)) problems.push('credential type');
    if (!/^[a-z0-9.-]{3,80}$/.test(String(credential?.site || ''))) problems.push('credential site');
  }
  for (const file of tool.credentialFiles || []) {
    if (!/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/.test(String(file?.path || '')) || String(file.path).includes('..')) problems.push('credential file path');
    if (!CREDENTIAL_FILE_FORMATS.includes(file?.format)) problems.push('credential file format');
    if (!(tool.credentials || []).some((credential) => credential.env === file?.from)) problems.push('credential file source');
  }
  return problems;
}

/** Where a tool's Python packages are installed in the sandbox (a place that may run programs: some packages are compiled). */
export const CLI_PIP_TARGET = '/opt/pip';

/** The command that installs a pip tool in the sandbox ('' for a tool that is not one). The package and its version are the manifest's, never the model's. */
export const cliInstallCommand = (tool) => (tool?.kind === 'pip' && tool.pip
  ? `pip install --quiet --no-input --disable-pip-version-check --no-cache-dir --target ${CLI_PIP_TARGET} ${tool.pip.package}==${tool.pip.version} && test -x ${CLI_PIP_TARGET}/bin/${tool.pip.command}`
  : '');

/** The command names of a pip tool (what a command line says when it uses the tool). */
export const cliPipCommands = (tool) => (tool?.kind === 'pip' && tool.pip ? (tool.pip.commands?.length ? [...tool.pip.commands] : [tool.pip.command]) : []);

/** What the catalog knows of a credential by its name ('TWITTER_CT0'): { env, label, type, site, tool: { id, name } }, or null (a credential the person made up). */
export function cliCredentialInfo(env) {
  for (const tool of OFFICIAL_CLI_CATALOG) {
    const found = (tool.credentials || []).find((credential) => credential.env === env);
    if (found) return { ...found, tool: { id: tool.id, name: tool.name } };
  }
  return null;
}

/** The programs that make a tool's files for its login, in the form the sandbox's commands take: [{ path, format, from }]. */
export const cliCredentialFiles = (tool) => (Array.isArray(tool?.credentialFiles) ? tool.credentialFiles : []);

/** Whether a tool can be used now (a tool that is "soon" is listed in the store and cannot be added or chosen yet). */
export const isCliReady = (tool) => Boolean(tool) && tool.status === 'ready';

/** A list of tool ids as the settings keep them: the ones that look like ids, once each, at most `limit`. */
export function normalizeCliIds(value, limit = 100) {
  const list = Array.isArray(value) ? value : [];
  return [...new Set(list.filter((id) => typeof id === 'string' && ID.test(id)))].slice(0, limit);
}

/** The versions of the tools the person has added ({ id: version }), as the settings keep them. */
export function normalizeCliVersions(value) {
  const kept = {};
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [id, version] of Object.entries(value)) {
      if (ID.test(id) && typeof version === 'string' && version.length > 0 && version.length <= 40) kept[id] = version;
    }
  }
  return kept;
}

