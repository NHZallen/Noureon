// What a page looks like to a model, in the order of the page (NOU-287, design doc §18): the words and the things that can be acted on in one text, each thing with its number where it stands, so that the
// "Add to cart" of a shop stands under its product. It reads the page the way the browser has laid it out (DOMSnapshot) and names the things by the accessibility tree, so it needs no script in the page and
// sees what a script of the page does not: web components, the frames of the page and frames of other sites, and things that can be clicked without being a button.
//
// A page that is longer than the model is given at once is given from the top of the window down, as far as the room goes; what is not shown is said, and a scroll goes on where the text ended (`part.to`).
// Used by cdp-actions.mjs, which runs in the same container: both files are given to it (docker-args.mjs).

export const MAX_THINGS = 1500;
const MAX_CHARS = 20_000;
// How much a look gives, in characters: a page that is not longer than `whole` is given as it is; of a longer one what is in the window (at most `window`) and what is below it, up to `beyond` in all.
export const ROOM = Object.freeze({ whole: 14_000, window: 16_000, beyond: 10_000 });
// Of a page that is given in part: how far above the top of the window it begins (a line that is cut by the edge), and how many windows down it goes at most.
const ABOVE = 40;
export const MOST_WINDOWS = 6;

const ACTIONABLE = new Set(['link', 'button', 'textbox', 'searchbox', 'checkbox', 'radio', 'combobox', 'listbox', 'option', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'switch', 'slider', 'spinbutton', 'treeitem', 'textarea', 'gridcell', 'Date', 'DateTime', 'InputTime', 'ColorWell', 'Month', 'Week', 'PopUpButton', 'ComboBoxSelect', 'DisclosureTriangle']);
// Roles with a name of the browser's own, by the words the model (and the tripwire of the server) knows.
const ROLE_NAMES = { Date: 'date field', DateTime: 'date field', Month: 'date field', Week: 'date field', InputTime: 'time field', ColorWell: 'color field', PopUpButton: 'combobox', ComboBoxSelect: 'combobox', DisclosureTriangle: 'button' };
export const FIELD_ROLES = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton', 'textarea', 'date field', 'time field']);
const INLINE = /^(inline|contents|ruby)/;
const SKIPPED = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD']);
// What a person has typed is not in the text: a field is told with its value where it may be (never one that holds a secret).
const FIELDS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'VIDEO', 'AUDIO', 'METER', 'PROGRESS']);

// (The letters of an icon font mean nothing outside of it.)
const squeeze = (text) => String(text ?? '').replace(/[\s\u200b\u200e\u200f\ue000-\uf8ff\ufeff]+/g, ' ');
const clip = (value, limit) => { const text = squeeze(value).trim(); return text.length > limit ? `${text.slice(0, limit - 1)}…` : text; };
const plain = (text) => squeeze(text).trim().toLowerCase();

// ---- Frames ----
// The number of a thing is the one the browser has for it in the document's process. A frame of another site has a process of its own, whose numbers start again: they get a number of the frame in front,
// worked out from the frame itself, so that it is the same on the next look and the frame can be found again from the number alone.
export const FRAME_STEP = 10_000_000;
export function frameNumber(targetId) {
  let hash = 7;
  for (const char of String(targetId)) hash = (hash * 31 + char.charCodeAt(0)) % 8_999;
  return hash + 1;
}

const ADVERTS = /(^|\.)(doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google\.[a-z.]+|amazon-adsystem\.com|adnxs\.com|criteo\.(com|net)|taboola\.com|outbrain\.com|rubiconproject\.com|pubmatic\.com|openx\.net|smartadserver\.com|teads\.tv|3lift\.com|casalemedia\.com|moatads\.com)$/i;
// A check that a person is there is for the person (the instruction of the model says so): what is in it is not listed, only that it is there.
const PERSON_CHECK = /(^|\.)(hcaptcha\.com|challenges\.cloudflare\.com|arkoselabs\.com|funcaptcha\.com|geetest\.com|captcha-delivery\.com)$|recaptcha/i;
const hostOf = (url) => { try { return new URL(url).hostname; } catch { return ''; } };
export function kindOfFrame(url) {
  const host = hostOf(url);
  if (PERSON_CHECK.test(host) || /\/recaptcha\//.test(String(url))) return 'check';
  return ADVERTS.test(host) ? 'advert' : 'page';
}

/** The frames of other sites in a tab (each is a target of its own), those inside of them too: [{ targetId, sessionId, url, parentSession }]. They are let go with the connection. */
export function framesOf(cdp, sessionId, { limit = 12 } = {}) {
  // (The browser tells of a frame once for each connection, and a connection is of one action: the answer is kept with it.)
  cdp.frames ??= new Map();
  if (!cdp.frames.has(sessionId)) cdp.frames.set(sessionId, findFrames(cdp, sessionId, limit));
  return cdp.frames.get(sessionId);
}
async function findFrames(cdp, sessionId, limit) {
  const found = [];
  const open = async (session) => {
    await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true, filter: [{ type: 'iframe' }] }, session, 5000).catch(() => {});
    const inside = cdp.events.filter((e) => e.method === 'Target.attachedToTarget' && e.sessionId === session && e.params.targetInfo.type === 'iframe');
    for (const { params } of inside) {
      if (found.length >= limit || found.some((frame) => frame.targetId === params.targetInfo.targetId)) continue;
      const frame = { targetId: params.targetInfo.targetId, sessionId: params.sessionId, url: params.targetInfo.url, parentSession: session };
      found.push(frame);
      if (kindOfFrame(frame.url) === 'page') await open(frame.sessionId);
    }
  };
  await open(sessionId);
  return found;
}

/** Where a number of a look belongs: the session of its document and the number there. */
export async function findRef(cdp, sessionId, ref) {
  if (ref < FRAME_STEP) return { sessionId, node: ref, frame: null };
  const number = Math.floor(ref / FRAME_STEP);
  const frame = (await framesOf(cdp, sessionId)).find((entry) => frameNumber(entry.targetId) === number);
  if (!frame) throw new Error('that element is not on the page any more: take a new snapshot');
  return { sessionId: frame.sessionId, node: ref % FRAME_STEP, frame };
}

/** Where the top left corner of a frame of another site is in the window of the tab. */
export async function frameCorner(cdp, frame) {
  await cdp.send('DOM.enable', {}, frame.parentSession).catch(() => {});
  const { backendNodeId } = await cdp.send('DOM.getFrameOwner', { frameId: frame.targetId }, frame.parentSession);
  const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId }, frame.parentSession);
  return { x: model.content[0], y: model.content[1], backendNodeId };
}

// ---- One document, as the browser laid it out ----
const STYLES = ['display', 'visibility', 'cursor', 'overflow-y', 'position'];
// A menu or a list of contents that stays on the screen while the page is scrolled (one with this many things in it) is not told again after a scroll.
const BAR_THINGS = 5;

// The names of the things come from the accessibility tree, asked for one thing at a time: the tree of a long article is 17 MB and takes a second, 300 of its things take 40 ms.
const NAMED_AT_ONCE = 1000;
const TAG_ROLES = { A: 'link', AREA: 'link', BUTTON: 'button', SELECT: 'combobox', TEXTAREA: 'textbox', SUMMARY: 'button' };
const INPUT_ROLES = { button: 'button', submit: 'button', reset: 'button', image: 'button', checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton', search: 'searchbox', password: 'password field' };

async function readSession(cdp, sessionId, height) {
  const [shot] = await Promise.all([
    cdp.send('DOMSnapshot.captureSnapshot', { computedStyles: STYLES }, sessionId, 30_000),
    cdp.send('Accessibility.enable', {}, sessionId).catch(() => {})
  ]);
  const near = []; const far = [];
  shot.documents.forEach((doc, at) => {
    const { nodes, layout } = doc;
    const seen = new Map();
    layout.nodeIndex.forEach((node, i) => { if (!seen.has(node)) seen.set(node, layout.bounds[i]); });
    for (const [node, [, y, , tall]] of seen) {
      const role = guessedRole(shot, doc, node);
      if (!role) continue;
      const top = y - (doc.scrollOffsetY || 0);
      (at > 0 || (top + tall > -ABOVE && top < height * (MOST_WINDOWS + 1)) ? near : far).push({ doc, node, role, id: nodes.backendNodeId[node] });
    }
  });
  const asked = near.length + far.length <= NAMED_AT_ONCE ? [...near, ...far] : near.slice(0, NAMED_AT_ONCE);
  const answers = await Promise.all(asked.map(({ id }) => cdp.send('Accessibility.getPartialAXTree', { backendNodeId: id, fetchRelatives: false }, sessionId, 30_000).then((answer) => answer.nodes, () => [])));
  const things = thingsOf(answers.flat());
  // What is far from the window is only known by what the document says of it (no value): the model is not shown it, the server judges a click by it.
  const told = new Set(asked);
  for (const entry of [...near, ...far]) if (!told.has(entry) && entry.role !== 'heading') { const name = guessedName(shot, entry.doc, entry.node); things.set(entry.id, { role: entry.role, name: clip(name, 160), all: plain(name) }); }
  return { shot, things };
}

const attributesAt = ({ strings }, { nodes }, node) => { const list = nodes.attributes[node] || []; const map = {}; for (let i = 0; i < list.length; i += 2) map[strings[list[i]]] = strings[list[i + 1]] ?? ''; return map; };
function guessedRole(shot, doc, node) {
  const tag = String(shot.strings[doc.nodes.nodeName[node]] || '').toUpperCase();
  if (!tag || tag.startsWith('#') || tag.startsWith('::')) return '';
  if (/^H[1-6]$/.test(tag)) return 'heading';
  if (!doc.nodes.attributes[node]?.length) return TAG_ROLES[tag] && tag !== 'A' && tag !== 'AREA' ? TAG_ROLES[tag] : tag === 'INPUT' ? 'textbox' : '';
  const attributes = attributesAt(shot, doc, node);
  if (attributes.role && attributes.role !== 'presentation' && attributes.role !== 'none') return attributes.role === 'heading' || ACTIONABLE.has(attributes.role) ? attributes.role : TAG_ROLES[tag] || '';
  if (tag === 'A' || tag === 'AREA') return attributes.href !== undefined ? 'link' : '';
  if (tag === 'INPUT') return attributes.type === 'hidden' ? '' : INPUT_ROLES[(attributes.type || '').toLowerCase()] || 'textbox';
  if (attributes.contenteditable !== undefined && attributes.contenteditable !== 'false') return 'textbox';
  return TAG_ROLES[tag] || '';
}
function guessedName(shot, doc, node) {
  const { nodes } = doc;
  const attributes = attributesAt(shot, doc, node);
  if (attributes['aria-label']) return attributes['aria-label'];
  if (String(shot.strings[nodes.nodeName[node]]).toUpperCase() === 'INPUT') return attributes.placeholder || (/^(submit|button|reset)$/.test(attributes.type) ? attributes.value : '') || attributes.title || attributes.name || attributes.id || '';
  // (The nodes are in the order of the document: what is in this one comes right after it.)
  let text = '';
  const inside = new Set([node]);
  for (let at = node + 1; at < nodes.parentIndex.length && inside.has(nodes.parentIndex[at]) && text.length < 200; at += 1) {
    inside.add(at);
    if (nodes.nodeType[at] === 3) text += ` ${shot.strings[nodes.nodeValue[at]] || ''}`;
    else if (String(shot.strings[nodes.nodeName[at]]).toUpperCase() === 'IMG') text += ` ${attributesAt(shot, doc, at).alt || ''}`;
  }
  return squeeze(text).trim() || attributes.title || '';
}

/** The things of an accessibility tree by the number of their node: what they are, what they are called and how they stand. */
export function thingsOf(nodes) {
  const things = new Map();
  for (const node of nodes || []) {
    if (node.ignored || !node.backendDOMNodeId) continue;
    const role = String(node.role?.value || '');
    const props = {};
    for (const entry of node.properties || []) props[entry.name] = entry.value?.value;
    if (role === 'heading') { things.set(node.backendDOMNodeId, { role: 'heading', level: Number(props.level) || undefined, name: clip(node.name?.value, 160) }); continue; }
    const editable = role === 'generic' && props.editable && props.focusable;
    if (!ACTIONABLE.has(role) && !editable) continue;
    if (role === 'gridcell' && !props.focusable) continue;
    const thing = { role: editable ? 'textbox' : ROLE_NAMES[role] || role, name: clip(node.name?.value, 160), all: plain(node.name?.value) };
    if (props.protected === true || props.protected === 'true') thing.role = 'password field';
    else if (node.value?.value !== undefined && node.value.value !== '') thing.value = clip(node.value.value, 160);
    for (const flag of ['disabled', 'required', 'focused', 'readonly', 'selected']) if (props[flag] === true) thing[flag] = true;
    if (props.checked !== undefined && props.checked !== false && props.checked !== 'false') thing.checked = props.checked;
    if (props.expanded !== undefined) thing.expanded = props.expanded;
    if (props.url) thing.href = String(props.url);
    things.set(node.backendDOMNodeId, thing);
  }
  return things;
}

// A thing without a name (a button that is only a picture) is told by what its page calls it.
const CALLED = /icon|btn|button|cart|menu|close|search|play|next|prev|delete|trash|remove|edit|share|like/i;
const hintOf = (attributes, sure = false) => {
  const raw = attributes.title || attributes['data-testid'] || attributes['data-test'] || (sure ? '' : attributes.name || attributes.id) || (attributes.class || '').split(/\s+/).find((part) => CALLED.test(part)) || '';
  const words = String(raw).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_:./]+/g, ' ').replace(/\b(?=\w*\d)(?=\w*[a-z])\w{6,}\b/gi, '');
  return clip(words, 40);
};

/**
 * One session of the browser (a page, or a frame of another site), as a list of pieces in the order of the page: { y, bottom, text, ref?, thing?, gap } where `gap` says how it stands to the one before it
 * ('' the same word goes on, ' ' the same line, '\n' a new line). `corner` is where its window begins in the window of the tab; `inner(backendNodeId)` gives the pieces of a frame of another site.
 */
export function piecesOf({ shot, things: named, corner = { x: 0, y: 0 }, view = { width: 1280, height: 800 }, numberOf = (node) => node, inner = () => null }) {
  const { documents, strings } = shot;
  const word = (index) => (index >= 0 ? strings[index] || '' : '');
  const out = [];

  const document = (doc, left, top) => {
    const { nodes, layout } = doc;
    const count = nodes.parentIndex.length;
    const layoutOf = new Int32Array(count).fill(-1);
    layout.nodeIndex.forEach((node, at) => { if (layoutOf[node] < 0) layoutOf[node] = at; });
    // The words of a text node may be laid out in several pieces (the first letter in another style): all of them together.
    const words = new Map();
    layout.nodeIndex.forEach((node, at) => { if (layout.text[at] >= 0) words.set(node, (words.get(node) || '') + word(layout.text[at])); });
    const clickable = new Set(nodes.isClickable?.index || []);
    const frames = new Map((nodes.contentDocumentIndex?.index || []).map((node, at) => [node, nodes.contentDocumentIndex.value[at]]));
    const x0 = left - (doc.scrollOffsetX || 0);
    const y0 = top - (doc.scrollOffsetY || 0);
    const boxOf = (node) => { const at = layoutOf[node]; if (at < 0) return null; const [x, y, width, height] = layout.bounds[at]; return { x: x + x0, y: y + y0, width, height }; };
    const styleOf = (node, which) => { const at = layoutOf[node]; return at < 0 ? '' : word(layout.styles[at]?.[which] ?? -1); };
    const attributesOf = (node) => attributesAt(shot, doc, node);
    const children = Array.from({ length: count }, () => []);
    for (let node = 1; node < count; node += 1) if (nodes.parentIndex[node] >= 0) children[nodes.parentIndex[node]].push(node);

    const thingAt = (node) => named.get(nodes.backendNodeId[node]);
    // The words in a node, and whether something that can be acted on is in it.
    const saying = new Map();
    const said = (node, limit = 200) => {
      if (saying.has(node)) return saying.get(node);
      let text = words.get(node) || '';
      for (const child of children[node]) { if (text.length > limit) break; text += ` ${said(child, limit)}`; }
      text = squeeze(text);
      saying.set(node, text);
      return text;
    };
    const holds = new Map();
    const holdsThing = (node) => {
      if (holds.has(node)) return holds.get(node);
      const yes = children[node].some((child) => { const thing = thingAt(child); return Boolean(thing && thing.role !== 'heading') || holdsThing(child); });
      holds.set(node, yes);
      return yes;
    };

    // How the next piece stands to the one before: '' (the same word), ' ', ' | ' (the next cell of a row), a new line, or a new entry of a list. The last cell or entry that began keeps its mark until
    // something is in it.
    const labelled = (node) => { for (const child of children[node]) { const thing = thingAt(child); const name = thing && thing.role !== 'heading' ? thing.all : labelled(child); if (name) return name; } return ''; };
    let gap = '\n';
    const need = (next) => { if ((next === '\n' && gap !== ' | ' && gap !== '\n- ') || (next === ' ' && gap === '')) gap = next; };
    const put = (piece) => { out.push({ ...piece, gap }); gap = ''; };
    let row = -1;

    // A long text is cut into parts, each at about the height where it stands, so that a look can end in the middle of it.
    const putText = (text, box) => {
      for (let from = 0; from < text.length;) {
        let to = Math.min(text.length, from + 400);
        if (to < text.length) { const space = text.lastIndexOf(' ', to); if (space > from + 200) to = space + 1; }
        put({ y: box.y + box.height * (from / text.length), bottom: box.y + box.height * (to / text.length), text: text.slice(from, to).trim() });
        gap = text[to - 1] === ' ' ? ' ' : '';
        from = to;
      }
    };

    const visit = (node, up) => {
      const tag = word(nodes.nodeName[node]).toUpperCase();
      if (SKIPPED.has(tag)) return;
      // What a style sheet adds is not said, but for the number of an entry in a list.
      if (tag === '::MARKER') { const mark = said(node).trim(); if (/[\p{L}\p{N}]/u.test(mark)) { gap = '\n'; put({ y: boxOf(up.item ?? node)?.y ?? 0, bottom: boxOf(up.item ?? node)?.y ?? 0, text: mark }); gap = ' '; } return; }
      if (tag.startsWith('::')) return;
      const box = boxOf(node);
      const display = styleOf(node, 0);
      if (words.has(node)) {
        const text = words.get(node);
        if (!box || styleOf(nodes.parentIndex[node], 1) === 'hidden' || styleOf(nodes.parentIndex[node], 1) === 'collapse') return;
        if (/^\s/.test(text)) need(' ');
        const clean = squeeze(text).trim();
        if (!clean) return;
        // (What a thing is called is told with the thing.)
        if (box.width > 1 && box.height > 1 && box.x + box.width > 0 && box.y + box.height > -1e6 && !up.name.includes(plain(clean))) putText(clean, box);
        if (/\s$/.test(text)) need(' ');
        return;
      }
      if (tag === 'BR') { need('\n'); return; }
      const thing = thingAt(node);
      // A box that is folded shut (no height, and what is in it is cut) shows nothing.
      if (box && box.height <= 1 && /hidden|clip/.test(styleOf(node, 3)) && !thing) return;
      // (A cell stands in the line of its row; what is in a line of its own begins one.)
      const block = display && !INLINE.test(display);
      const cell = display === 'table-cell';
      const edge = cell ? '' : /^inline-/.test(display) ? ' ' : block ? '\n' : '';
      if (display === 'table-row') { gap = '\n'; row = -1; }
      if (cell && row === nodes.parentIndex[node]) gap = ' | ';
      if (edge) need(edge);

      const inThing = { ...up };
      const seen = box && box.width > 1 && box.height > 1 && box.x + box.width > 0 && styleOf(node, 1) !== 'hidden' && styleOf(node, 1) !== 'collapse';
      const pointer = styleOf(node, 2) === 'pointer';
      if (thing?.role === 'heading') {
        if (seen) inThing.heading = Math.min(6, thing.level || 2);
      } else if (thing?.role === 'option' && up.list) {
        return; // told with the list it is in
      } else if (thing && (seen || (box && /^(checkbox|radio|switch)$/.test(thing.role)))) {
        const mine = { ...thing };
        // (A field that is hidden behind a drawing of its own, as most switches are, stands where its label is.)
        const list = tag === 'SELECT';
        if (list) mine.options = children[node].flatMap((child) => (word(nodes.nodeName[child]) === 'OPTGROUP' ? children[child] : [child])).filter((child) => word(nodes.nodeName[child]) === 'OPTION').map((child) => clip(optionText(child), 40));
        if (!mine.name) { const hint = hintOf(attributesOf(node)); if (hint) mine.hint = hint; }
        put({ y: box.y, bottom: box.y + box.height, box, ref: numberOf(nodes.backendNodeId[node]), thing: mine });
        // (Its name and what is in it are told with it, not a second time as the words of the page.)
        inThing.name = `${mine.all} ${plain(mine.value)}`;
        inThing.inside = true;
        inThing.loose = false;
        if (list) return;
      } else if (seen && (!up.inside || (up.loose && clickable.has(node))) && (clickable.has(node) || !up.pointer) && tag !== 'BODY' && tag !== 'HTML' && tag !== 'LABEL' && !FIELDS.has(tag) && (pointer || clickable.has(node)) && !holdsThing(node)) {
        // Something that can be clicked and does not say what it is: the hand of the mouse is over it, or a script listens there. Only one that is small or has few words, never half a page.
        const attributes = attributesOf(node);
        const text = said(node).trim();
        const small = box.width * box.height < view.width * view.height * 0.35 && box.width >= 8 && box.height >= 8;
        const mine = { role: 'clickable', name: clip(attributes['aria-label'] || text || attributes.title, 120) };
        // (One without words is told when it is a small picture, or when its page has a word for what it does.)
        if (!mine.name) { const hint = hintOf(attributes, true); if (hint) mine.hint = hint; }
        const drawn = box.width <= 80 && box.height <= 80 && children[node].some((child) => /^(SVG|IMG|I)$/.test(word(nodes.nodeName[child]).toUpperCase()));
        const known = up.loose && mine.name && up.name.includes(plain(mine.name));
        if (small && !known && (mine.name ? text.length <= (pointer ? 300 : 60) : pointer && (mine.hint || drawn))) {
          put({ y: box.y, bottom: box.y + box.height, box, ref: numberOf(nodes.backendNodeId[node]), thing: mine });
          inThing.name = plain(`${mine.name} ${text}`);
          inThing.inside = true;
          inThing.loose = true;
        }
        inThing.pointer = pointer;
      }
      if (tag === 'IFRAME' || tag === 'FRAME') {
        if (seen && box.width >= 60 && box.height >= 20) frame(node, box);
        need('\n');
        return;
      }
      if (FIELDS.has(tag)) { if (edge) need(edge); return; }
      const from = out.length;
      const bar = /fixed|sticky/.test(styleOf(node, 4));
      if (tag === 'LI') { gap = '\n- '; inThing.item = node; }
      // (The words of a label are what its field is called.)
      if (tag === 'LABEL' && !up.inside) inThing.name = plain(labelled(node));
      for (const child of children[node]) visit(child, inThing);
      if ((tag === 'LI' && gap === '\n- ') || display === 'table-row') gap = '\n';
      if (cell && out.length > from) row = nodes.parentIndex[node];
      if (inThing.heading && !up.heading && out.length > from) out[from].heading = inThing.heading;
      if (bar && out.length - from >= BAR_THINGS && out.slice(from).filter((piece) => piece.thing).length >= BAR_THINGS) for (const piece of out.slice(from)) piece.bar = true;
      if (edge) need(edge);
    };
    const optionText = (node) => children[node].map((child) => word(nodes.nodeValue[child])).join(' ') || attributesOf(node).label || '';

    const frame = (node, box) => {
      // A frame of the same site is in this same picture; one of another site was read on its own.
      const own = frames.get(node);
      const pieces = own !== undefined && documents[own] ? null : inner(nodes.backendNodeId[node], box);
      if (pieces?.note) { put({ y: box.y, bottom: box.y + box.height, text: pieces.note }); return; }
      if (pieces) { need('\n'); for (const piece of pieces.list) out.push(piece); gap = '\n'; return; }
      if (own === undefined || !documents[own]) return;
      const url = word(documents[own].documentURL);
      if (kindOfFrame(url) === 'advert') return;
      need('\n');
      document(documents[own], box.x, box.y);
      gap = '\n';
    };

    visit(0, { name: '', inside: false, loose: false, pointer: false, heading: 0, list: false });
  };

  if (documents.length) document(documents[0], corner.x, corner.y);
  // A field or button with a drawing of its own laid over it that can be clicked too (a list that a shop styles itself): it is told once.
  const things = out.filter((piece) => piece.thing);
  const twice = new Set();
  things.forEach((piece, at) => {
    if (piece.thing.role !== 'clickable' || !piece.thing.name) return;
    const name = plain(piece.thing.name);
    const over = (other) => other.box.x < piece.box.x + piece.box.width && piece.box.x < other.box.x + other.box.width && other.box.y < piece.box.y + piece.box.height && piece.box.y < other.box.y + other.box.height;
    if (things.slice(Math.max(0, at - 3), at + 4).some((other) => other !== piece && other.thing.role !== 'clickable' && other.thing.name && over(other) && (plain(other.thing.name).includes(name) || name.includes(plain(other.thing.name))))) twice.add(piece);
  });
  return twice.size ? out.filter((piece) => !twice.has(piece)) : out;
}

// ---- The text of the pieces ----
const flagsOf = (thing) => [
  thing.checked !== undefined ? (thing.checked === true || thing.checked === 'true' ? 'checked' : `checked=${thing.checked}`) : '', thing.selected ? 'selected' : '', thing.expanded === true ? 'open' : thing.expanded === false ? 'closed' : '',
  thing.disabled ? 'disabled' : '', thing.filled ? 'filled, shown to you as dots' : '', thing.required ? 'required' : '', thing.readonly ? 'read-only' : '', thing.focused ? 'focused' : ''
].filter(Boolean).join(', ');

// The address of a link, for opening several at once without clicking each: short when it is on the site of the page. A long one is left out (the model clicks the link), it is never cut in the middle,
// which would make it another address; of a long one of another site the site is told.
const LONGEST_ADDRESS = 80;
export function shortAddress(href, base) {
  try {
    const url = new URL(href);
    if (!/^https?:$/.test(url.protocol)) return '';
    const here = new URL(base);
    if (url.origin !== here.origin) return url.href.length <= LONGEST_ADDRESS ? url.href : `${url.host} (long address: click it)`;
    if (url.pathname === here.pathname && url.search === here.search) return url.hash.length <= LONGEST_ADDRESS ? url.hash : '';
    const path = url.pathname + url.search + url.hash;
    return path.length <= LONGEST_ADDRESS ? path : '';
  } catch { return ''; }
}

export function wordsOf(piece, base) {
  if (!piece.thing) return piece.text;
  const { thing } = piece;
  const flags = flagsOf(thing);
  const address = thing.href ? shortAddress(thing.href, base) : '';
  const options = thing.options?.length ? ` options: ${thing.options.slice(0, 15).join(' / ')}${thing.options.length > 15 ? ` / … ${thing.options.length - 15} more` : ''}` : '';
  return `[${piece.ref}] ${thing.role}${thing.name ? ` "${thing.name}"` : thing.hint ? ` (no name; the page calls it "${thing.hint}")` : ' (no name)'}${thing.value ? ` value="${thing.value}"` : ''}${flags ? ` (${flags})` : ''}${address ? ` -> ${address}` : ''}${options}`;
}

/**
 * The part of the page a look gives (`room`, see ROOM): all of it when it is short; else what is in the window and below it, as far down as there is room for, in the order of the page.
 * { content, part: { below, to }, chosen }: `scrolled` is a look after a scroll, `to` is where the text ended, in pixels from the top of the window (a scroll goes on there).
 */
export function partOf(pieces, { room = ROOM, base = '', height = 800, scrolled = false } = {}) {
  const written = pieces.map((piece, at) => ({ ...piece, at, text: wordsOf(piece, base) }));
  const size = (piece) => piece.text.length + (piece.gap?.length || 0);
  const total = written.reduce((sum, piece) => sum + size(piece), 0);
  let chosen = written;
  let part = { below: false };
  if (total > room.whole) {
    const shown = written.filter((piece) => piece.bottom > -ABOVE && !(scrolled && piece.bar));
    let used = 0;
    let to = Infinity;
    // Down the page, line by line: where the room ends. (What is above the window but beside it in a fixed bar has its place in the window.)
    for (const piece of [...shown].sort((a, b) => a.y - b.y)) {
      used += size(piece);
      if (used > (piece.y < height ? room.window : room.beyond) || piece.y > height * MOST_WINDOWS) { to = piece.y; break; }
    }
    // One place with more in it than there is room for (a list of thousands laid on top of each other): as much of it as fits, in the order of the page.
    const inside = shown.filter((piece) => piece.y < to);
    if (inside.length) chosen = inside;
    else { let left = room.window; chosen = shown.filter((piece) => (left -= size(piece)) >= 0); to = height; }
    part = { partial: true, below: to !== Infinity, ...(to !== Infinity ? { to: Math.round(Math.max(1, to)) } : {}) };
  }
  let content = '';
  let last = null;
  for (const piece of chosen) {
    // (A piece that stands after something that is not shown begins a line of its own.)
    let gap = last && last.at + 1 !== piece.at ? '\n' : piece.gap || '';
    if (!gap && last && (piece.thing || last.thing)) gap = ' ';
    content += `${content ? gap : gap.replace(/^\n/, '')}${piece.heading ? `${'#'.repeat(piece.heading)} ` : ''}${piece.text}`;
    last = piece;
  }
  return { content: content.trim(), part, chosen };
}

/**
 * The whole look at a tab. `secretsOf(sessionId, things)` takes the values of the fields that hold a secret out of them (it asks the page what kind of field each is).
 * { content, part: { below, to }, elements, elementsCut }: `elements` is every thing of the page (the server judges a click by it), `content` what the model reads.
 */
export async function lookAtPage(cdp, sessionId, { maxChars, view, url = '', scrolled = false, secretsOf }) {
  const asked = Math.floor(Number(maxChars)) > 0 ? Math.min(MAX_CHARS, Math.max(200, Math.floor(Number(maxChars)))) : 0;
  const [main, frames] = await Promise.all([readSession(cdp, sessionId, view.height), framesOf(cdp, sessionId)]);
  const readFrame = new Map(await Promise.all(frames.filter((frame) => kindOfFrame(frame.url) === 'page').map(async (frame) => {
    await cdp.send('DOM.enable', {}, frame.sessionId).catch(() => {});
    const read = await readSession(cdp, frame.sessionId, view.height).catch(() => null);
    return [frame, read];
  })));
  const owners = new Map(await Promise.all(frames.map(async (frame) => {
    const owner = await cdp.send('DOM.getFrameOwner', { frameId: frame.targetId }, frame.parentSession, 5000).catch(() => null);
    return [`${frame.parentSession} ${owner?.backendNodeId}`, frame];
  })));
  const piecesIn = async (session, read, number, corner) => {
    const { things } = read;
    await secretsOf(session, things);
    const waiting = [];
    const inner = (node, at) => {
      const frame = owners.get(`${session} ${node}`);
      if (!frame) return null;
      const kind = kindOfFrame(frame.url);
      if (kind === 'advert') return { list: [] };
      if (kind === 'check') return { note: '(Here the page checks that a person is there. That is for the user: browser_request_handover.)' };
      const got = readFrame.get(frame);
      if (!got) return { list: [] };
      const list = [];
      // (The things of the frame are looked through for secrets first, which takes a question to the page: its pieces come in a moment later, in this place.)
      waiting.push((async () => { list.push(...await piecesIn(frame.sessionId, got, frameNumber(frame.targetId), { x: at.x, y: at.y })); })());
      return { list: [{ later: list, gap: '\n' }] };
    };
    const pieces = piecesOf({ shot: read.shot, things, corner, view, numberOf: (node) => (number ? number * FRAME_STEP + node : node), inner });
    await Promise.all(waiting);
    return pieces.flatMap((piece) => piece.later || [piece]);
  };
  const pieces = await piecesIn(sessionId, main, 0, { x: 0, y: 0 });
  const { content, part, chosen } = partOf(pieces, { ...(asked ? { room: { whole: asked, window: asked, beyond: asked } } : {}), base: url, height: view.height, scrolled });
  // (The things the model was shown come first: a page with thousands of them is not told to its end.)
  const things = [...new Map([...chosen, ...pieces].filter((piece) => piece.thing).map((piece) => [piece.ref, piece.thing]))];
  const elements = things.slice(0, MAX_THINGS).map(([ref, { options: _options, all: _all, hint, href, ...thing }]) => ({ ref, ...thing, name: thing.name || hint || '', ...(href ? { href: clip(href, 200) } : {}) }));
  return { content, part, elements, elementsCut: things.length > MAX_THINGS };
}
