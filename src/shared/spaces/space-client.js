// What a space can call: the object `space` that its page and its background program are given (docs/superpowers/specs/2026-12-27-spaces-design.md, §4). It is kept as TEXT because it runs in places that load
// no modules: the closed frame of the page (ui/spaces/space-frame.js puts it into the page) and the QuickJS of the server (server/spaces/job-worker.js). Both give it `call(name, args)`, which asks the
// server; so a program does the same with the page open and closed. It may use only what plain JavaScript has: no page, no timers, no network.
//
// The answers of `call` are plain values. A file is { type, bytes } (an ArrayBuffer) in the page, which makes an address of it (`boot.address`), and { type, base64 } in a background program.

export const SPACE_CLIENT = String.raw`
function makeSpace(boot, call) {
  var data = boot.data || {};
  var ears = {};
  var copy = function (value) { return value === undefined ? undefined : JSON.parse(JSON.stringify(value)); };
  var list = function (value) { return Array.isArray(value) ? value : [value]; };
  var words = function (value) { return String(value === undefined || value === null ? '' : value); };
  var answer = function (got) {
    var status = got.status || 200;
    return { ok: status >= 200 && status < 300, status: status, url: got.url, type: got.type || '', at: new Date(got.at), text: function () { return Promise.resolve(got.text || ''); }, json: function () { return new Promise(function (done) { done(JSON.parse(got.text)); }); } };
  };
  var file = function (got) { return boot.address ? boot.address(got) : got; };
  var space = {
    id: boot.id, name: boot.name, language: boot.language, timeZone: boot.timeZone, preview: !!boot.preview, visible: true,
    load: function (key, fallback) { return Object.prototype.hasOwnProperty.call(data, key) ? copy(data[key]) : fallback; },
    save: function (key, value) { key = words(key); data[key] = copy(value === undefined ? null : value); return call('save', { key: key, value: data[key] }).then(function () { return value; }); },
    remove: function (key) { delete data[words(key)]; return call('remove', { key: words(key) }); },
    append: function (key, items, options) {
      key = words(key); items = copy(list(items));
      var most = Math.min(5000, Math.max(1, Number(options && options.max) || 2000));
      data[key] = (Array.isArray(data[key]) ? data[key] : []).concat(items).slice(-most);
      return call('append', { key: key, items: items, max: most }).then(function () { return copy(data[key]); });
    },
    keys: function () { return Object.keys(data); },
    fetch: function (url, options) {
      if (!Array.isArray(url)) return call('fetch', Object.assign({ url: words(url) }, options ? copy({ method: options.method, headers: options.headers, body: options.body }) : {})).then(answer);
      return Promise.all(url.slice(0, 20).map(function (one) { return call('fetch', { url: words(one) }).then(answer, function () { return null; }); }));
    },
    image: function (url) { return call('image', { url: words(url) }).then(file); },
    search: function (query, options) { return call('search', { words: words(query), limit: options && options.limit }); },
    ask: function (question, options) { options = options || {}; return call('ask', { question: words(question), json: !!options.json, web: !!options.web, files: options.files ? list(options.files).map(words) : [] }); },
    files: {
      list: function (options) { return call('files.list', copy(options || {})); },
      find: function (query, options) { return call('files.find', { words: words(query), limit: options && options.limit }); },
      text: function (id) { return call('files.text', { id: words(id) }); },
      picture: function (id, options) { return call('files.picture', { id: words(id), side: options && options.side }).then(file); },
      open: function (id) { return call('files.open', { id: words(id) }).then(file); },
      add: function (one) { return call('files.add', one); },
      remove: function (id) { return call('files.remove', { id: words(id) }); }
    },
    storage: function () { return call('storage', {}); },
    usage: function (options) { return call('usage', { days: options && options.days }); },
    chats: {
      list: function (options) { return call('chats.list', copy(options || {})); },
      find: function (query, options) { return call('chats.find', { words: words(query), limit: options && options.limit }); },
      read: function (id, options) { return call('chats.read', { id: words(id), limit: options && options.limit }); }
    },
    projects: Object.assign(function () { return call('projects', {}); }, { read: function (id) { return call('projects.read', { id: words(id) }); } }),
    memory: Object.assign(function () { return call('memory', {}); }, { add: function (text) { return call('memory.add', { text: words(text) }); } }),
    tasks: Object.assign(function () { return call('tasks', {}); }, { run: function (id) { return call('tasks.run', { id: words(id) }); }, pause: function (id) { return call('tasks.pause', { id: words(id) }); } }),
    account: function () { return call('account', {}); },
    settings: function () { return call('settings', {}); },
    nouras: function () { return call('nouras', {}); },
    skills: function () { return call('skills', {}); },
    shares: function () { return call('shares', {}); },
    answers: function (options) { return call('answers', copy(options || {})); },
    spaces: { list: function () { return call('spaces.list', {}); }, data: function (id) { return call('spaces.data', { id: words(id) }); } },
    connectors: {
      list: function () { return call('connectors.list', {}); },
      tools: function (id) { return call('connectors.tools', { id: words(id) }); },
      call: function (id, tool, args) { return call('connectors.call', { id: words(id), tool: words(tool), args: copy(args || {}) }); }
    },
    tell: function (text, extra) { return call('tell', { text: words(text), data: extra === undefined ? null : copy(extra) }); },
    on: function (name, fn) { (ears[name] = ears[name] || []).push(fn); return space; }
  };
  // What the place around it says: { on: 'show' | 'hide' | 'data', data? }.
  space.$hear = function (said) {
    if (said.on === 'show') space.visible = true;
    if (said.on === 'hide') space.visible = false;
    if (said.on === 'data') data = said.data || {};
    (ears[said.on] || []).forEach(function (fn) { fn(); });
  };
  return space;
}
`;
