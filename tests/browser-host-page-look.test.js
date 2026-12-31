// The look at a page in the order of the page (browser-host/page-look.mjs, NOU-287) against a real Chromium: long pages, new tabs, frames, web components, what is clickable without saying so, and secrets.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { runAction } from '../browser-host/cdp-actions.mjs';
import { FRAME_STEP, frameNumber, kindOfFrame, partOf, shortAddress, thingsOf, wordsOf } from '../browser-host/page-look.mjs';

const chromium = () => {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) return process.env.CHROMIUM_PATH;
  const root = '/opt/pw-browsers';
  if (!fs.existsSync(root)) return null;
  const dir = fs.readdirSync(root).find((name) => name.startsWith('chromium-') && fs.existsSync(path.join(root, name, 'chrome-linux64', 'chrome')));
  return dir ? path.join(root, dir, 'chrome-linux64', 'chrome') : null;
};
const SKIP = { skip: chromium() ? false : 'no Chromium here' };

const PAGES = {
  '/asks': () => `<title>Asks</title><button onclick="alert('hi there');document.title='after'">Say</button><button onclick="document.title=''+confirm('Delete this file?')">Ask</button><button onclick="document.title='name '+prompt('Your name?')">Name</button><button onclick="document.title=''+confirm('one?')+confirm('two?')">Twice</button><script>addEventListener('beforeunload',(e)=>{e.preventDefault();e.returnValue='x'})</script>`,
  '/cover': () => '<title>Cover</title><button onclick="document.title=\'bought\'">Buy</button><div id=c style="position:fixed;inset:0;background:#0008"><p>We use cookies</p><button onclick="c.remove()">Accept</button></div>',
  '/bar': () => '<title>Bar</title><style>body{margin:0}</style><div style="position:fixed;top:0;left:0;right:0;height:80px;background:#fff" onclick="document.title=\'hit bar\'">Bar</div><div style="height:900px"></div><button onclick="document.title=\'ok\'">Under</button><label style="position:relative"><input type=checkbox style="position:absolute;opacity:0" onchange="document.title=\'agreed\'"><span style="display:inline-block;width:30px;height:30px;background:#ccc"></span>Agree</label><div style="height:1500px"></div><script>scrollTo(0,890)</script>',
  '/pick': () => '<title>Pick</title><label>Country <select onchange="document.title=this.value"><option value=tw>Taiwan</option><option value=jp>Japan</option><option value=jm>Jamaica</option></select></label><label>Day <input type=date onchange="document.title=this.value"></label><label>Clock <input type=time onchange="document.title=this.value"></label><label>Loud <input type=range min=0 max=100 value=5 onchange="document.title=this.value"></label><label>Paint <input type=color onchange="document.title=this.value"></label><div contenteditable role=textbox aria-label=Post><p>old <b>text</b></p><p>second</p></div>',
  '/hover': () => '<title>Hover</title><style>#m{display:none}#h:hover #m{display:block}</style><div id=h style="width:200px"><button>Menu</button><div id=m><a href="/second">Hidden entry</a></div></div>',
  '/lists': () => `<title>Lists</title><div style="height:200px;overflow:auto"><button>First</button>${'<p>row</p>'.repeat(60)}</div><div style="width:300px;overflow-x:auto;white-space:nowrap"><button>One</button><span style="display:inline-block;width:900px"></span></div><div style="height:3000px"></div>`,
  '/long': () => `<title>Long</title><h1>Top</h1>${Array.from({ length: 400 }, (_, i) => `<p>Paragraph number ${i} with a few words in it.</p><a href="/x${i}">Link ${i}</a>`).join('')}<p>THE END WORDS</p><button onclick="document.title='clicked-last'">Last button</button>`,
  '/menu': () => `<title>Menu</title><nav style="position:sticky;top:0">${Array.from({ length: 8 }, (_, i) => `<a href="/m${i}">Entry ${i}</a>`).join(' ')}</nav><p style="position:fixed;right:0;bottom:0"><a href="/small">Small</a></p>${PAGES['/long']()}`,
  '/links': () => '<title>Old tab</title><p>old page words</p><a target="_blank" href="/second">Open in new tab</a>',
  '/second': () => '<title>Second</title><p>second page words</p><button onclick="document.title=\'in second\'">In second</button>',
  '/frames': (port) => `<title>Framed</title><p>outer words</p><iframe src="/inner" width=400 height=200></iframe><p>between</p><iframe src="http://b.test:${port}/inner" width=400 height=200></iframe><p>after</p><div style="height:1500px"></div><iframe src="http://c.test:${port}/middle" width=500 height=300></iframe>`,
  '/middle': (port) => `<p>middle words</p><iframe src="http://b.test:${port}/inner" width=400 height=200></iframe>`,
  '/inner': () => '<p>inner words</p><input aria-label="Name" onkeydown="if(event.key===\'Enter\')this.nextElementSibling.textContent=\'sent \'+this.value"><button onclick="this.textContent=\'pressed\'">Inner button</button><input type=password aria-label=PW value=hunter2-secret><input name=cardnumber aria-label="Card number" value="4242424242424242">',
  '/box': () => `<title>Box</title><style>body{margin:0;height:100vh;overflow:hidden}#b{height:100vh;overflow:auto}</style><div id=b>${Array.from({ length: 900 }, (_, i) => `<p>row ${i} of the list</p>`).join('')}</div>`,
  '/whole-frame': (port) => `<title>Whole</title><style>body{margin:0;overflow:hidden}iframe{border:0;width:100vw;height:100vh}</style><iframe src="http://b.test:${port}/long"></iframe>`,
  '/parts': () => `<title>Parts</title><x-a></x-a><script>customElements.define('x-a',class extends HTMLElement{constructor(){super();this.attachShadow({mode:'open'}).innerHTML='<p>shadow words here</p><button>Shadow button</button><input aria-label="Shadow field">'}})</script>
    <div style="cursor:pointer" onclick="document.title='div clicked'">Pay now</div><button class="btn-trash"><svg width=20 height=20></svg></button>
    <table><tr><td>A</td><td>B <b>bold</b></td></tr><tr><td>C</td><td><a href="/x?long=${'y'.repeat(90)}">D</a></td></tr></table><ul><li>one</li><li><a href="/two">two</a></li></ul><ol><li>first</li></ol>
    <label>Country <select><option>Taiwan</option><option>Japan</option></select></label><div style="height:0;overflow:hidden"><p>folded words</p></div><p style="display:none">hidden words</p>
    <input type=email autocomplete=username aria-label=Mail value=me@secret.test><textarea aria-label=Note>typed note</textarea>`
};

async function world(t) {
  let port = 0;
  const site = http.createServer((req, res) => {
    const page = PAGES[req.url.split('?')[0]];
    // (A site that lets no script of others run, and no eval: the look must not need either.)
    res.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "script-src 'unsafe-inline'" });
    res.end(page ? `<!doctype html>${page(port)}` : 'none');
  });
  await new Promise((resolve) => site.listen(0, '127.0.0.1', resolve));
  port = site.address().port;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'page-look-'));
  const debug = 20000 + Math.floor(Math.random() * 20000);
  const browser = spawn(chromium(), ['--headless=new', '--no-sandbox', '--site-per-process', '--window-size=1280,800', '--host-resolver-rules=MAP *.test 127.0.0.1', '--no-proxy-server', `--remote-debugging-port=${debug}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore', detached: true });
  t.after(async () => {
    const gone = new Promise((resolve) => browser.once('exit', resolve));
    try { process.kill(-browser.pid, 'SIGKILL'); } catch { browser.kill('SIGKILL'); }
    await gone;
    site.closeAllConnections();
    await new Promise((resolve) => site.close(resolve));
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a temporary folder */ }
  });
  const devtools = `http://127.0.0.1:${debug}`;
  for (let i = 0; i < 240; i += 1) { try { await fetch(`${devtools}/json/version`); break; } catch { await new Promise((resolve) => setTimeout(resolve, 250)); } }
  const act = (action) => runAction(action, devtools);
  const look = (more = {}) => act({ type: 'snapshot', inOrder: true, ...more });
  const open = async (where) => { await act({ type: 'navigate', url: `http://a.test:${port}${where}` }); };
  // (A frame may come a moment after its page.)
  const until = async (check) => { for (let i = 0; ; i += 1) { const page = await look(); if (check(page) || i > 60) return page; await new Promise((resolve) => setTimeout(resolve, 100)); } };
  const ref = (page, name) => { const found = page.elements.find((element) => element.name === name); assert.ok(found, `${name} is listed`); return found.ref; };
  return { act, look, open, until, ref };
}

test('a long page: each scroll down shows what follows, nothing is left out, and what is at the end can be clicked; a box that scrolls and a page that is one frame too', SKIP, async (t) => {
  const { act, look, open, until, ref } = await world(t);
  const readDown = async (pattern) => {
    const seen = new Set();
    let page = await look();
    let scrolls = 0;
    for (; ; scrolls += 1) {
      for (const match of page.content.matchAll(pattern)) seen.add(Number(match[1]));
      if (!page.part.below || scrolls > 40) break;
      assert.ok(page.part.to > 0);
      assert.equal((await act({ type: 'scroll', direction: 'down', by: page.part.to })).moved, true);
      page = await look();
    }
    return { seen, scrolls, page };
  };
  await open('/long');
  const first = await look();
  assert.equal(first.part.above, false);
  assert.ok(first.part.below && !first.content.includes('THE END'));
  const long = await readDown(/Paragraph number (\d+)/g);
  assert.equal(long.seen.size, 400, 'every paragraph was shown');
  assert.ok(long.scrolls < 20, `${long.scrolls} scrolls`);
  assert.match(long.page.content, /THE END WORDS\n\[\d+\] button "Last button"$/);
  assert.equal(long.page.part.above, true);
  assert.equal((await act({ type: 'click', ref: ref(long.page, 'Last button') })).title, 'clicked-last');
  assert.equal((await act({ type: 'scroll', direction: 'down' })).moved, false, 'the end is said');

  await open('/box');
  assert.equal((await readDown(/row (\d+) of/g)).seen.size, 900, 'the page stands still, the box in it scrolls');

  await open('/whole-frame');
  await until((page) => page.content.includes('Paragraph'));
  assert.ok((await act({ type: 'scroll', direction: 'bottom' })).scroll.y > 1000);
  const end = await look();
  assert.match(end.content, /THE END WORDS/);
  await act({ type: 'click', ref: ref(end, 'Last button') });

  // The plain look of before is as it was for a server that does not ask for this one.
  const before = await act({ type: 'snapshot' });
  assert.equal(before.content, undefined);
  assert.ok(Array.isArray(before.elements) && typeof before.text === 'string');
});

test('a link that opens a new tab: the click answers with it, the next look is of it, and back closes it and returns to the tab before', SKIP, async (t) => {
  const { act, look, open, ref } = await world(t);
  await open('/links');
  const clicked = await act({ type: 'click', ref: ref(await look(), 'Open in new tab') });
  assert.equal(clicked.newTab, true);
  assert.equal(clicked.title, 'Second');
  const second = await look();
  assert.equal(second.title, 'Second');
  assert.equal(second.tabs, 2);
  assert.equal((await act({ type: 'click', ref: ref(second, 'In second') })).title, 'in second');
  assert.equal((await act({ type: 'text' })).title, 'in second');
  const { tabs } = await act({ type: 'tabs', op: 'list' });
  assert.deepEqual(tabs.map((tab) => tab.active), [false, true]);
  await act({ type: 'tabs', op: 'activate', tabId: tabs[0].tabId });
  assert.equal((await look()).title, 'Old tab', 'the tab that was brought to the front is the one that is looked at');
  await act({ type: 'tabs', op: 'activate', tabId: tabs[1].tabId });
  const back = await act({ type: 'back' });
  assert.equal(back.closedTab, true);
  assert.equal(back.title, 'Old tab');
  const old = await look();
  assert.equal(old.title, 'Old tab');
  assert.equal(old.tabs, 1);
});

test('frames of the same site, of another site and inside of another frame are read in their place, typed into and clicked; no secret in them is told', SKIP, async (t) => {
  const { act, look, open, until } = await world(t);
  await open('/frames');
  const page = await until((seen) => (seen.content.match(/inner words/g) || []).length === 3);
  assert.match(page.content, /outer words\ninner words\n[^]*between\ninner words\n[^]*after\nmiddle words\ninner words\n/);
  assert.ok(!/hunter2|4242/.test(JSON.stringify(page)), 'the password and the card number are nowhere in what a model gets');
  assert.equal(page.elements.filter((element) => element.role === 'password field').length, 3);
  const fields = page.elements.filter((element) => element.name === 'Name');
  const buttons = page.elements.filter((element) => element.name === 'Inner button');
  assert.equal(new Set(page.elements.map((element) => element.ref)).size, page.elements.length, 'every number is of one thing');
  assert.equal(fields.filter((field) => field.ref > FRAME_STEP).length, 2);
  for (const field of fields) await act({ type: 'type', ref: field.ref, text: 'abc', submit: true });
  assert.equal(((await look()).content.match(/button "sent abc"/g) || []).length, 3, 'the text and Enter went into each frame');
  for (const button of buttons) assert.equal((await act({ type: 'click', ref: button.ref })).ok, true);
  assert.equal(((await look()).content.match(/button "pressed"/g) || []).length, 3, 'the same numbers are good on the next look');
  await act({ type: 'type', ref: fields.at(-1).ref, text: 'xyz' });
  await act({ type: 'press', key: 'Enter' });
  assert.match((await look()).content, /button "sent xyz"/, 'a key goes to the field of the frame that was typed into');
  await assert.rejects(act({ type: 'type', ref: page.elements.filter((element) => element.name === 'Card number')[1].ref, text: '1' }), /filled by the user/);
  await assert.rejects(act({ type: 'type', ref: page.elements.filter((element) => element.name === 'PW')[1].ref, text: '1' }), /login tool/);
  await assert.rejects(act({ type: 'click', ref: 3 * FRAME_STEP + 5 }), /take a new snapshot/);
});

test('web components, tables, lists, a choice with its options, something clickable that does not say so, a button without a name; what is folded or hidden is not told', SKIP, async (t) => {
  const { act, look, open, ref } = await world(t);
  await open('/parts');
  const page = await look();
  assert.match(page.content, /shadow words here\n\[\d+\] button "Shadow button" \[\d+\] textbox "Shadow field"/);
  assert.match(page.content, /\[\d+\] clickable "Pay now"\n/);
  assert.match(page.content, /button \(no name; the page calls it "btn trash"\)/);
  assert.match(page.content, /\nA \| B bold\nC \| \[\d+\] link "D"\n- one\n- \[\d+\] link "two" -> \/two\n1\. first\n/);
  assert.match(page.content, /combobox "Country" value="Taiwan" \(closed\) options: Taiwan \/ Japan/);
  assert.match(page.content, /textbox "Note" value="typed note"/);
  assert.ok(!/folded words|hidden words|me@secret/.test(page.content));
  await act({ type: 'type', ref: ref(page, 'Shadow field'), text: 'hey' });
  assert.match((await look()).content, /"Shadow field" value="hey"/);
  assert.equal((await act({ type: 'click', ref: ref(page, 'Pay now') })).title, 'div clicked');
});

test('a small window of the page: a message is closed, a question gets Cancel unless it is the one that was to be OK, and what was asked is told; leaving a page is not stopped', SKIP, async (t) => {
  const { act, look, open, ref } = await world(t);
  await open('/asks');
  const page = await look();
  const click = (name, dialog) => act({ type: 'click', ref: ref(page, name), ...(dialog ? { dialog } : {}) });
  const said = async (result) => { const { title, dialogs } = await result; return [title, ...dialogs.map((entry) => `${entry.type} ${entry.message} ${entry.answer}`)]; };
  assert.deepEqual(await said(click('Say')), ['after', 'alert hi there ok']);
  assert.deepEqual(await said(click('Ask')), ['false', 'confirm Delete this file? cancel']);
  assert.deepEqual(await said(click('Ask', { message: 'Keep this file?' })), ['false', 'confirm Delete this file? cancel'], 'other words than those that were agreed to');
  assert.deepEqual(await said(click('Ask', { message: 'Delete this file?' })), ['true', 'confirm Delete this file? ok']);
  assert.deepEqual(await said(click('Name', { message: 'Your name?', text: 'Al' })), ['name Al', 'prompt Your name? ok']);
  assert.deepEqual(await said(click('Twice', { message: 'one?' })), ['truefalse', 'confirm one? ok', 'confirm two? cancel'], 'the second question was not read by anybody');
  await open('/second');
  assert.equal((await look()).title, 'Second');
});

test('a click that something would catch is not made, and says what lies there; a bar at the top is scrolled away from; the drawing of a checkbox is no cover; `force` clicks all the same', SKIP, async (t) => {
  const { act, look, open, ref } = await world(t);
  await open('/cover');
  let page = await look();
  await assert.rejects(act({ type: 'click', ref: ref(page, 'Buy') }), /covered by something else on the page \(it says: "We use cookies Accept"\)/);
  assert.equal((await look()).title, 'Cover');
  assert.equal((await act({ type: 'click', ref: ref(page, 'Buy'), force: true })).title, 'bought');
  await open('/cover');
  page = await look();
  await act({ type: 'click', ref: ref(page, 'Accept') });
  assert.equal((await act({ type: 'click', ref: ref(page, 'Buy') })).title, 'bought');
  await open('/bar');
  page = await look();
  assert.equal((await act({ type: 'click', ref: ref(page, 'Under') })).title, 'ok');
  assert.equal((await act({ type: 'click', ref: ref(page, 'Agree') })).title, 'agreed');
});

test('a list of choices, a date, a time, a slider and a colour are set; a value that does not fit is said and nothing changes; an editor of the page gets the new text instead of the old', SKIP, async (t) => {
  const { act, look, open, ref } = await world(t);
  await open('/pick');
  const page = await look();
  const type = (name, text) => act({ type: 'type', ref: ref(page, name), text });
  for (const [name, text, title] of [['Country', 'japan', 'jp'], ['Country', 'jam', 'jm'], ['Day', '2027-01-05', '2027-01-05'], ['Clock', '14:30', '14:30'], ['Loud', '40', '40'], ['Paint', '#FF0000', '#ff0000']]) assert.equal((await type(name, text)).title, title, `${name} ${text}`);
  await assert.rejects(type('Country', 'Ja'), /it has: "Taiwan", "Japan", "Jamaica"/);
  await assert.rejects(type('Day', '5 January'), /a value like 2027-01-31/);
  await assert.rejects(type('Paint', 'red'), /a value like #ff0000/);
  await type('Post', 'new words');
  const after = (await look()).content;
  assert.match(after, /combobox "Country" value="Jamaica"[^]*"Day" value="2027-01-05"[^]*"Post" value="new words"/);
  assert.ok(!/old|second/.test(after));
});

test('a menu that opens under the mouse stays open for the next look and click; a part of the page is scrolled by a thing in it, the page stays', SKIP, async (t) => {
  const { act, look, open, ref } = await world(t);
  await open('/hover');
  let page = await look();
  assert.ok(!page.content.includes('Hidden entry'));
  await act({ type: 'hover', ref: ref(page, 'Menu') });
  page = await look();
  assert.equal((await act({ type: 'click', ref: ref(page, 'Hidden entry') })).title, 'Second');
  await open('/lists');
  page = await look();
  const down = await act({ type: 'scroll', direction: 'bottom', ref: ref(page, 'First') });
  assert.equal(down.moved, true);
  assert.equal(down.scroll.y, 0);
  assert.equal((await act({ type: 'scroll', direction: 'down', ref: ref(page, 'First') })).moved, false);
  assert.equal((await act({ type: 'scroll', direction: 'right', ref: ref(page, 'One') })).moved, true);
});

test('the part of a long page: the window always, then as far down as there is room; a text that is longer than the room is cut, never left out', () => {
  const pieces = Array.from({ length: 100 }, (_, i) => ({ y: i * 100, bottom: i * 100 + 20, text: `line ${i} ${'w'.repeat(90)}`, gap: '\n' }));
  const room = { whole: 1000, window: 3000, beyond: 1500 };
  const top = partOf(pieces, { room, height: 800 });
  assert.match(top.content, /^line 0 /);
  assert.equal(top.part.to, 1500);
  assert.equal(partOf(pieces, { room: { whole: 1000, window: 3000, beyond: 100 }, height: 800 }).part.to, 800, 'what is in the window is told although the room for what is below is gone');
  const down = partOf(pieces.map((piece) => ({ ...piece, y: piece.y - 5000, bottom: piece.bottom - 5000 })), { room, height: 800 });
  assert.match(down.content, /^line 50 /);
  const heap = partOf(Array.from({ length: 100 }, (_, i) => ({ y: 0, bottom: 10, text: `n${i} ${'w'.repeat(90)}`, gap: '\n' })), { room, height: 800 });
  assert.ok(heap.content.length > 2000 && heap.content.length <= 3000 && heap.part.below);
  assert.deepEqual(partOf(pieces.slice(0, 3), { room, height: 800 }).part, { below: false });
});

test('a menu that stays on the screen is told once: not again after a scroll; one of a few things is', SKIP, async (t) => {
  const { act, look, open } = await world(t);
  await open('/menu');
  const first = await look();
  assert.match(first.content, /link "Entry 7"[^]*link "Small"[^]*Paragraph number 0/);
  await act({ type: 'scroll', direction: 'down', by: first.part.to });
  const next = await look({ scrolled: true });
  assert.ok(!next.content.includes('Entry 7') && next.content.includes('link "Small"') && next.content.includes('Paragraph number'));
  assert.ok(next.elements.some((element) => element.name === 'Entry 7'), 'it can still be acted on');
  assert.match((await look()).content, /link "Entry 7"/);
});

test('addresses are whole or not told; frames of advertisers are not read and a check for a person is told as one; the number of a frame stays', () => {
  const base = 'https://shop.example/list?p=1';
  assert.equal(shortAddress('https://shop.example/item/3?a=1', base), '/item/3?a=1');
  assert.equal(shortAddress('https://shop.example/list?p=1#top', base), '#top');
  assert.equal(shortAddress(`https://shop.example/${'a'.repeat(200)}`, base), '');
  assert.equal(shortAddress('https://other.example/a', base), 'https://other.example/a');
  assert.equal(shortAddress(`https://other.example/${'a'.repeat(200)}`, base), 'other.example (long address: click it)');
  assert.equal(shortAddress('javascript:void(0)', base), '');
  assert.equal(kindOfFrame('https://ads.doubleclick.net/x'), 'advert');
  assert.equal(kindOfFrame('https://www.google.com/recaptcha/api2/anchor'), 'check');
  assert.equal(kindOfFrame('https://challenges.cloudflare.com/turnstile'), 'check');
  assert.equal(kindOfFrame('https://forms.example/'), 'page');
  assert.equal(frameNumber('ABC'), frameNumber('ABC'));
  assert.ok(frameNumber('F'.repeat(32)) > 0 && frameNumber('F'.repeat(32)) < 9000);
  const [thing] = thingsOf([{ backendDOMNodeId: 1, role: { value: 'textbox' }, name: { value: 'PW' }, value: { value: '••' }, properties: [{ name: 'protected', value: { value: true } }] }]).values();
  assert.equal(thing.role, 'password field');
  assert.equal(thing.value, undefined);
  assert.equal(wordsOf({ ref: 4, thing: { role: 'checkbox', name: 'Agree', checked: 'true' } }, base), '[4] checkbox "Agree" (checked)');
});
