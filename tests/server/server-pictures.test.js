import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createCanvas } from '@napi-rs/canvas';

import { createApp } from '../../server/app.js';
import { loadConfig } from '../../server/config.js';
import { createLogger } from '../../server/log.js';
import { picturesInPage } from '../../server/page-pictures.js';
import { pictureSize } from '../../server/picture-size.js';
import { PICTURE_LIMITS, createPictures, pictureLinkKey } from '../../server/pictures.js';
import { fetchPublic, siteIconDeps } from '../../src/shared/net/public-fetch.js';

// The pictures from the web in the interactive panels (server/pictures.js): the first candidate that is really a picture is chosen, its link can only be made here, and nothing else can be fetched with it.

const ORIGIN = 'https://noureon.test';
/** Something with many shades, as a photograph has. */
const draw = (width, height, kind = 'png') => {
  const surface = createCanvas(width, height);
  const context = surface.getContext('2d');
  for (let x = 0; x < 16; x += 1) for (let y = 0; y < 16; y += 1) { context.fillStyle = `rgb(${x * 16}, ${y * 16}, ${(x * y) % 256})`; context.fillRect((x * width) / 16, (y * height) / 16, width / 16 + 1, height / 16 + 1); }
  return surface.encode(kind, 80);
};
/** A sign: a word on white. */
const sign = (width, height, kind = 'jpeg') => { const surface = createCanvas(width, height); const context = surface.getContext('2d'); context.fillStyle = '#fff'; context.fillRect(0, 0, width, height); context.fillStyle = '#e52'; context.fillRect(width * 0.3, height * 0.4, width * 0.4, height * 0.15); return surface.encode(kind, 90); };

async function withPictures(run, { sites = {}, secrets = ['secret-one'], limits = PICTURE_LIMITS, now } = {}) {
  const asked = [];
  const load = async (address) => {
    asked.push(address);
    const found = sites[address];
    if (typeof found === 'function') return { bytes: await found() };
    if (!found) throw new Error('status');
    return { bytes: found };
  };
  const pictures = createPictures({ keys: () => secrets.map(pictureLinkKey), allowedOrigins: [ORIGIN], load, limits, ...(now ? { now } : {}) });
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://local');
    const status = await pictures(request, response, { url, address: '1.2.3.4', origin: String(request.headers.origin || ''), corsHeaders: { Vary: 'Origin' }, securityHeaders: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    if (!status) { response.writeHead(599); response.end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const ask = (candidates, headers = { Origin: ORIGIN }, more = {}) => fetch(`${base}/v1/pictures`, { method: 'POST', headers, body: JSON.stringify({ candidates, ...more }) });
  try { await run({ base, ask, asked }); } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
}

const addressesIn = (...args) => picturesInPage(...args).map((one) => one.address);
test('the pictures of a page: the one it names as its own, then those named after the words, a card with a title last', () => {
  const page = `<!doctype html><head><meta property="og:image" content="/img/cover.jpg?a=1&amp;b=2"><meta name="twitter:image" content="https://a.test/other.jpg"></head>
    <img src="data:image/gif;base64,xx" data-src="/img/Zamioculcas_zamiifolia_3.jpg"><img src="/img/plant.jpg"><img srcset="/s/zamioculcas-300.jpg 300w, /s/zamioculcas-900.jpg 900w">`;
  assert.deepEqual(addressesIn(page, 'https://a.test/plants/zz', 'Zamioculcas zamiifolia potted plant'), ['https://a.test/img/cover.jpg?a=1&b=2', 'https://a.test/img/Zamioculcas_zamiifolia_3.jpg', 'https://a.test/s/zamioculcas-900.jpg']);
  assert.deepEqual(addressesIn('<meta content="https://a.test/og/title.png" property=og:image><img src="ragdoll-2.jpg">', 'https://a.test/cats/', 'Ragdoll cat'), ['https://a.test/cats/ragdoll-2.jpg', 'https://a.test/og/title.png']);
  for (const none of ['', null, '<p>words</p>', '<meta property="og:image" content="javascript:alert(1)">', '<meta property="og:image" content="/x.svg">']) assert.deepEqual(addressesIn(none, 'https://a.test/', 'x'), []);
});

test('a site that names its sign for every page: the photograph further down is found by the words that stand for it, also when the page writes them in another way', () => {
  const page = (title, alt) => `<title>${title} &gt; 臺北市 &gt; 交通部觀光署</title><meta property="og:image" content="https://www.site.test/images/ogimg.jpg?utm_source=x"><img src="/images/menu.jpg" alt="">
    <img class="lazy" src="images/white.jpg" data-src="/att/pic_93_7.jpg" alt="${alt}"><img src="/att/pic_93_8.jpg" alt="參拜民眾">`;
  const found = ['https://www.site.test/att/pic_93_7.jpg', 'https://www.site.test/images/ogimg.jpg'];
  assert.deepEqual(addressesIn(page('臺北龍山寺', '臺北龍山寺'), 'https://www.site.test/m1.aspx?id=93', '龍山寺 台北'), found);
  assert.deepEqual(addressesIn(page('艋舺龙山寺', '艋舺龙山寺'), 'https://www.site.test/m1.aspx?id=93', '龍山寺 台北'), found);
  assert.deepEqual(picturesInPage(page('x', 'y'), 'https://www.site.test/', '龍山寺 台北'), [{ address: found[1], alone: true }], 'it is named, and stands nowhere on the page');
  const article = '<title>台北101 - 維基百科</title><meta property="og:image" content="https://thumb.wikimedia.org/a/Taipei_101_logo.svg/1280px-Taipei_101_logo.svg.png"><img src="//thumb.wikimedia.org/a/Taipei_101_logo.svg/250px-Taipei_101_logo.svg.png"><img src="//thumb.wikimedia.org/b/From_afar.jpg/250px-From_afar.jpg"><img src="//thumb.wikimedia.org/c/Icon.png/40px-Icon.png">';
  assert.deepEqual(addressesIn(article, 'https://zh.wikipedia.org/zh-tw/101', '台北101 外觀').slice(0, 2), ['https://thumb.wikimedia.org/b/From_afar.jpg/960px-From_afar.jpg', 'https://thumb.wikimedia.org/b/From_afar.jpg/250px-From_afar.jpg']);
});

test('the sign of a site is never shown for a thing, whatever its file is called; whoever looks for a logo gets one', async () => {
  const logo = await sign(600, 428);
  const photo = await draw(1000, 667, 'jpeg');
  const sites = {
    'https://site.test/93': Buffer.from('<meta property="og:image" content="/images/ogimg.jpg">'),
    'https://site.test/images/ogimg.jpg': logo,
    'https://other.test/': Buffer.from('<meta property="og:image" content="/images/gold.jpg">'),
    'https://other.test/images/gold.jpg': logo,
    'https://shop.test/': Buffer.from('<meta property="og:image" content="/cup.jpg"><img src="/cup.jpg">'),
    'https://shop.test/cup.jpg': logo,
    'https://good.test/': Buffer.from('<meta property="og:image" content="/temple.jpg">'),
    'https://good.test/temple.jpg': photo
  };
  await withPictures(async ({ ask }) => {
    const pictureFor = async (pages, words) => (await (await ask(pages.map((page) => ({ page })), undefined, { words })).json()).picture?.page ?? null;
    assert.equal(await pictureFor(['https://site.test/93', 'https://good.test/'], '龍山寺'), 'https://good.test/');
    assert.equal(await pictureFor(['https://site.test/93'], '龍山寺'), null);
    assert.equal(await pictureFor(['https://other.test/'], '龍山寺'), null, 'mostly one colour, and it stands nowhere on its page');
    assert.equal(await pictureFor(['https://shop.test/', 'https://good.test/'], 'white cup'), 'https://good.test/');
    assert.equal(await pictureFor(['https://shop.test/'], 'white cup'), 'https://shop.test/', 'a thing on white that the page shows: when there is nothing else');
    assert.equal(await pictureFor(['https://site.test/93'], 'Taiwan tourism logo'), 'https://site.test/93');
  }, { sites });
});

test('when none of the first ones was right, those are left out and the slower pages get more time', async () => {
  const photo = await draw(800, 600, 'jpeg');
  const slow = () => new Promise((resolve) => setTimeout(() => resolve(photo), 120));
  const sites = { 'https://quick.test/a.jpg': photo, 'https://page.test/': Buffer.from('<meta property="og:image" content="/first.jpg"><img src="/red-gate-2.jpg">'), 'https://page.test/first.jpg': photo, 'https://page.test/red-gate-2.jpg': photo, 'https://slow.test/b.jpg': slow };
  const candidates = [{ url: 'https://quick.test/a.jpg' }, { page: 'https://page.test/' }, { url: 'https://slow.test/b.jpg' }];
  const from = ({ link }) => Buffer.from(link.split('/').pop(), 'base64url').toString();
  await withPictures(async ({ ask }) => {
    const first = await (await ask(candidates, undefined, { words: 'red gate', most: 6, sheet: true })).json();
    assert.deepEqual(first.pictures.map(from), ['https://quick.test/a.jpg', 'https://page.test/first.jpg']);
    const more = await (await ask(candidates, undefined, { words: 'red gate', most: 6, sheet: true, without: [...first.pictures.map((one) => one.link), 'nonsense', 7] })).json();
    assert.deepEqual(more.pictures.map(from), ['https://page.test/red-gate-2.jpg', 'https://slow.test/b.jpg']);
  }, { sites, limits: { ...PICTURE_LIMITS, sheetGraceMs: 30 } });
});

test('several at once, the likeliest first, and small copies of them on one numbered sheet for a model that chooses', async () => {
  const sites = Object.fromEntries(await Promise.all(Array.from({ length: 8 }, async (_none, i) => [`https://a.test/${i}.jpg`, await draw(600 + i * 10, 400, 'jpeg')])));
  await withPictures(async ({ base, ask, asked }) => {
    const all = Object.keys(sites).map((url, i) => ({ url, title: `Page ${i}` }));
    const three = await (await ask(all, undefined, { most: 3 })).json();
    assert.deepEqual([three.pictures.length, three.picture, three.sheet], [three.pictures.length, three.pictures[0], undefined]);
    assert.ok(three.pictures.length >= 1 && three.pictures.length <= 3);
    const looked = await (await ask([{ url: 'https://gone.test/x.jpg' }, ...all], undefined, { most: 40, sheet: true })).json();
    assert.ok(looked.pictures.length >= 4 && looked.pictures.length <= 6, 'four are enough, six is the most');
    assert.equal(looked.pictures[0].title, 'Page 0');
    assert.deepEqual(pictureSize(Buffer.from(looked.sheet, 'base64')), { type: 'image/jpeg', width: 876, height: 438 });
    const before = asked.length;
    assert.equal((await fetch(base + looked.pictures[3].link)).status, 200);
    assert.equal(asked.length, before);
    assert.equal((await (await ask([{ url: 'https://gone.test/x.jpg' }], undefined, { sheet: true })).json()).sheet, undefined);
    for (const [count, width] of [[1, 432], [3, 1308]]) {
      const { sheet } = await (await ask(all.slice(0, count), undefined, { most: 6, sheet: true })).json();
      assert.deepEqual(pictureSize(Buffer.from(sheet, 'base64')), { type: 'image/jpeg', width, height: 324 }, 'one row is large enough for every decision model');
    }
  }, { sites });
});

test('a candidate that is a page: a picture of it is taken; a card with a title only when no page has better', async () => {
  const sites = {
    'https://card.test/': Buffer.from('<meta property="og:image" content="/og/title.jpg">'),
    'https://card.test/og/title.jpg': await draw(1200, 630, 'jpeg'),
    'https://dead.test/': Buffer.from('<meta property="og:image" content="/gone.jpg">'),
    'https://good.test/cats': Buffer.from('<meta property="og:image" content="cat.jpg">'),
    'https://good.test/cat.jpg': await draw(900, 600, 'jpeg')
  };
  await withPictures(async ({ ask, asked }) => {
    const pages = ['https://card.test/', 'https://dead.test/', 'https://none.test/', 'https://good.test/cats'].map((page) => ({ page, title: page }));
    const { picture } = await (await ask(pages)).json();
    assert.deepEqual([picture.page, picture.title, picture.width], ['https://good.test/cats', 'https://good.test/cats', 900]);
    assert.ok(asked.includes('https://good.test/cat.jpg'));
    assert.equal((await (await ask(pages.slice(0, 3))).json()).picture.page, 'https://card.test/');
    assert.equal((await (await ask([{ page: 'https://none.test/' }])).json()).picture, null);
    assert.equal((await ask([{ page: 'ftp://none.test/' }, { title: 'x' }])).status, 400);
  }, { sites });
});

test('the kind and the size of a picture are read from its first bytes', async () => {
  for (const [kind, type] of [['png', 'image/png'], ['jpeg', 'image/jpeg'], ['webp', 'image/webp'], ['avif', 'image/avif']]) assert.deepEqual(pictureSize(await draw(640, 360, kind)), { type, width: 640, height: 360 }, kind);
  const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.from([0x80, 2, 0x68, 1]), Buffer.alloc(30)]);
  assert.deepEqual(pictureSize(gif), { type: 'image/gif', width: 640, height: 360 });
  for (const other of [Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"></svg>`), Buffer.from('<!doctype html><title>404</title>'.padEnd(80)), Buffer.alloc(8), Buffer.from('ffd8ffe000', 'hex')]) assert.equal(pictureSize(other), null);
});

test('the first candidate that is there and is a picture is chosen, made smaller, and can be fetched by its link', async () => {
  const sites = {
    'https://a.test/logo.png': await draw(120, 60),
    'https://a.test/page.html': Buffer.from('<!doctype html><title>x</title>'.padEnd(200)),
    'https://b.test/large.jpg': await draw(2400, 1600, 'jpeg'),
    'https://c.test/other.jpg': await draw(800, 600, 'jpeg')
  };
  await withPictures(async ({ base, ask, asked }) => {
    const candidates = [{ url: 'https://gone.test/x.jpg' }, { url: 'https://a.test/logo.png' }, { url: 'https://a.test/page.html' }, { url: 'https://b.test/large.jpg', page: 'https://b.test/inari', title: '  Fushimi \n Inari ' }, { url: 'https://c.test/other.jpg' }];
    const answer = await ask(candidates);
    assert.equal(answer.status, 200);
    const { picture } = await answer.json();
    assert.deepEqual({ ...picture, link: '' }, { link: '', width: 1200, height: 800, page: 'https://b.test/inari', title: 'Fushimi Inari' });
    assert.match(picture.link, /^\/v1\/pictures\/[\w-]{27}\/[\w-]+$/);
    const before = asked.length;
    const shown = await fetch(base + picture.link);
    assert.equal(shown.status, 200);
    assert.equal(shown.headers.get('content-type'), 'image/webp');
    assert.match(shown.headers.get('cache-control'), /immutable/);
    assert.equal(shown.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(shown.headers.get('access-control-allow-origin'), '*', 'the page may read it, to save it or to ask about it');
    assert.deepEqual(pictureSize(Buffer.from(await shown.arrayBuffer())), { type: 'image/webp', width: 1200, height: 800 });
    assert.equal(asked.length, before, 'what was just looked at is not fetched again');
  }, { sites });
});

test('a slow one does not hold up what is there already, a quick one keeps its place', async () => {
  const picture = await draw(800, 600, 'jpeg');
  const after = (ms) => () => new Promise((resolve) => setTimeout(() => resolve(picture), ms));
  const sites = { 'https://slow.test/a.jpg': after(3000), 'https://quick.test/b.jpg': after(60), 'https://now.test/c.jpg': after(1) };
  const candidates = Object.keys(sites).map((url) => ({ url }));
  await withPictures(async ({ ask }) => {
    const began = Date.now();
    assert.equal((await (await ask(candidates)).json()).picture.page, 'https://quick.test/b.jpg');
    assert.ok(Date.now() - began < 1500);
  }, { sites, limits: { ...PICTURE_LIMITS, graceMs: 200 } });
});

test('nothing to be had is said, and is no error', async () => {
  await withPictures(async ({ ask }) => {
    assert.deepEqual(await (await ask([{ url: 'https://gone.test/x.jpg' }])).json(), { picture: null, pictures: [] });
    assert.equal((await ask([])).status, 400);
    assert.equal((await ask([{ url: 'file:///etc/passwd' }, { url: 'javascript:alert(1)' }])).status, 400);
  });
});

test('a link that was not made here fetches nothing; one made with the secret before this one still does', async () => {
  const address = 'https://a.test/p.jpg';
  const sites = { [address]: await draw(800, 600, 'jpeg') };
  let old = '';
  await withPictures(async ({ ask }) => { old = (await (await ask([{ url: address }])).json()).picture.link; }, { sites, secrets: ['old'] });
  await withPictures(async ({ base, asked }) => {
    const [, , , mark, target] = old.split('/');
    for (const link of [`/v1/pictures/${mark}/${Buffer.from('http://127.0.0.1/admin').toString('base64url')}`, `/v1/pictures/${'A'.repeat(27)}/${target}`, `/v1/pictures/${target}`, '/v1/pictures/']) assert.equal((await fetch(base + link)).status, 404, link);
    assert.deepEqual(asked, []);
    assert.equal((await fetch(base + old)).status, 200);
  }, { sites, secrets: ['new', 'old'] });
  await withPictures(async ({ base }) => { assert.equal((await fetch(base + old)).status, 404); }, { sites, secrets: ['new'] });
});

test('only pages of our own site may ask, and not without end', async () => {
  await withPictures(async ({ ask }) => {
    const one = [{ url: 'https://gone.test/x.jpg' }];
    assert.equal((await ask(one, {})).status, 403);
    assert.equal((await ask(one, { Origin: 'https://other.test' })).status, 403);
    for (let i = 0; i < 3; i += 1) assert.equal((await ask(one)).status, 200);
    assert.equal((await ask(one)).status, 429);
    assert.equal((await ask([{ url: `https://a.test/${'x'.repeat(50_000)}` }])).status, 429);
  }, { limits: { ...PICTURE_LIMITS, asksPerMinute: 3 } });
  await withPictures(async ({ ask }) => { assert.equal((await ask([{ url: `https://a.test/${'x'.repeat(50_000)}` }])).status, 413); });
});

test('a small file that says it is enormous is not unpacked', async () => {
  const bomb = Buffer.from(await draw(400, 400));
  bomb.writeUInt32BE(30_000, 16);
  bomb.writeUInt32BE(30_000, 20);
  await withPictures(async ({ ask }) => { assert.deepEqual(await (await ask([{ url: 'https://a.test/bomb.png' }])).json(), { picture: null, pictures: [] }); }, { sites: { 'https://a.test/bomb.png': bomb } });
});

test('a picture is held for a few minutes only, and so many are fetched at a time', async () => {
  let time = 0;
  let open = 0;
  let most = 0;
  const small = await draw(800, 600, 'jpeg');
  const slow = async () => { open += 1; most = Math.max(most, open); await new Promise((resolve) => setTimeout(resolve, 15)); open -= 1; return small; };
  const sites = Object.fromEntries(Array.from({ length: 9 }, (_none, i) => [`https://a.test/${i}.jpg`, slow]));
  await withPictures(async ({ base, ask, asked }) => {
    const links = await Promise.all(Object.keys(sites).map(async (url) => (await (await ask([{ url }])).json()).picture.link));
    assert.equal(most, 2);
    assert.equal(asked.length, 9);
    time = PICTURE_LIMITS.heldMs + 1;
    assert.equal((await fetch(base + links[0])).status, 200);
    assert.equal(asked.length, 10);
  }, { sites, limits: { ...PICTURE_LIMITS, loads: 2 }, now: () => time });
});

test('Wikipedia is told who asks and is asked for two pictures and three pages at a time; a page is asked for packed', async () => {
  const saved = { ...siteIconDeps };
  const sent = [];
  siteIconDeps.lookup = async () => [{ address: '93.184.216.34', family: 4 }];
  siteIconDeps.fetch = async (url, { headers }) => { sent.push([url.hostname, headers['User-Agent'].split('/')[0], headers['Accept-Encoding']]); return new Response('x'); };
  try {
    for (const address of ['https://en.wikipedia.org/wiki/Quenelle', 'https://notwikipedia.org/', 'https://a.test/']) await fetchPublic(address, { accept: 'text/html', maxBytes: 9 });
    await fetchPublic('https://upload.wikimedia.org/1.jpg', { accept: 'image/*', maxBytes: 9 });
  } finally { Object.assign(siteIconDeps, saved); }
  assert.deepEqual(sent, [['en.wikipedia.org', 'NoureonBot', 'gzip, br'], ['notwikipedia.org', 'Mozilla', 'gzip, br'], ['a.test', 'Mozilla', 'gzip, br'], ['upload.wikimedia.org', 'NoureonBot', undefined]]);
  let open = 0;
  let most = 0;
  const small = await draw(800, 600, 'jpeg');
  const counted = (answer) => async () => { open += 1; most = Math.max(most, open); await new Promise((resolve) => setTimeout(resolve, 5)); open -= 1; return answer; };
  for (const [host, limit, answer] of [['upload.wikimedia.org', 2, small], ['thumb.wikimedia.org', 2, small], ['zh.wikipedia.org', 3, Buffer.from('<p>')]]) {
    most = 0;
    const sites = Object.fromEntries(Array.from({ length: 8 }, (_none, i) => [`https://${host}/${i}.jpg`, counted(answer)]));
    await withPictures(async ({ ask }) => { await Promise.all(Object.keys(sites).map(async (address) => (await ask([host.startsWith('zh') ? { page: address } : { url: address }])).json())); }, { sites });
    assert.equal(most, limit, host);
  }
});

test('slow ones are not waited for: three more are tried beside them', async () => {
  const never = () => new Promise(() => {});
  const sites = { 'https://a.test/1.jpg': never, 'https://a.test/2.jpg': never, 'https://a.test/3.jpg': never, 'https://a.test/4.jpg': await draw(800, 600, 'jpeg') };
  await withPictures(async ({ ask }) => {
    const { picture } = await (await ask(Object.keys(sites).map((url) => ({ url })))).json();
    assert.equal(picture.page, 'https://a.test/4.jpg');
  }, { sites, limits: { ...PICTURE_LIMITS, moreMs: 20, graceMs: 20 } });
});

test('the app has them, without an account, and does not write down whose picture was looked at', async () => {
  const lines = [];
  const config = loadConfig({ SUPABASE_URL: 'https://project.supabase.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_KEY: 'service', KEY_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'), ALLOWED_ORIGINS: ORIGIN, SOURCE_COMMIT: 'abc123' });
  const server = createServer(createApp({ config, log: createLogger((line) => lines.push(String(line))) }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const secret = Buffer.from('https://somebody.test/private.jpg').toString('base64url');
    assert.equal((await fetch(`${base}/v1/pictures/${'A'.repeat(27)}/${secret}`)).status, 404);
    // An address inside is refused before anything is connected to.
    const inside = await fetch(`${base}/v1/pictures`, { method: 'POST', headers: { Origin: ORIGIN }, body: JSON.stringify({ candidates: [{ url: `${base}/healthz` }, { url: 'http://localhost/x.png' }, { url: 'http://169.254.169.254/latest' }] }) });
    assert.deepEqual([inside.status, await inside.json(), inside.headers.get('access-control-allow-origin')], [200, { picture: null, pictures: [] }, ORIGIN]);
    assert.equal(lines.join('\n').includes(secret), false);
    assert.match(lines.join('\n'), /\/v1\/pictures\/:link/);
  } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
});
