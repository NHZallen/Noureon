import assert from 'node:assert/strict';
import test from 'node:test';

import { getPageWords, stepAt } from '../../src/app/ui/apps/app-words-of-page.js';
import { BLOCK_NAMES, compileApp } from '../../src/app/ui/apps/room/app-compiler.js';
import { mendApp } from '../../src/app/ui/apps/room/app-mend.js';
import { createRoomService } from '../../src/app/ui/apps/room/room-service.js';
import { createDom } from '../behaviours/helpers/create-dom.js';
import { find, loadEngine, openApp, samples } from './helpers.js';

/** What the worker answers about a block that is still being written. */
async function draft(text) {
  const told = [];
  const service = createRoomService({ loadEngine, post: (message) => { if (message.type !== 'heard' && message.type !== 'done') told.push(message); } });
  await service.take({ type: 'draft', key: 'draft-1', text, language: 'en' });
  assert.equal(service.open, 0, 'no room is kept');
  assert.equal(told.length, 1);
  return told[0];
}

test('the beginning of a program, wherever it stops, can be read and drawn', async () => {
  let drawn = 0;
  for (const { name, code } of samples()) {
    for (let part = 1; part <= 9; part += 1) {
      const { view, text } = mendApp(code.slice(0, Math.floor((code.length * part) / 9)));
      if (!view) continue;
      const room = await openApp(text).catch((error) => assert.fail(`${name}, ${part} of 9: ${error.message}\n${text.slice(-200)}`));
      assert.ok(Array.isArray(room.draw()), name);
      room.end();
      drawn += 1;
    }
  }
  assert.ok(drawn > 100, `${drawn} of them show something`);
});

test('what is open is closed, in the order it was opened', () => {
  const mended = (text) => mendApp(text).text;
  assert.equal(mended('<Card>\n  <Title>Mo'), '<Card>\n  <Title>Mo</Title></Card>');
  assert.equal(mended('<Card><Slider label="Day" value={da'), '<Card></Card>', 'a head that is not whole is left out');
  assert.equal(mended('<Card>{list.map((x) => (<Tile>{x}</Tile>'), '<Card>{list.map((x) => (<Tile>{x}</Tile>))}</Card>');
  assert.equal(mended('<Card>{on ? <Text>yes</Text>'), '<Card>{on ? <Text>yes</Text> : null}</Card>');
  assert.equal(mended('<Card>{on ? <Text>yes</Text> : <Text>no'), '<Card>{on ? <Text>yes</Text> : <Text>no</Text>}</Card>');
  assert.equal(mended('<Text>don’t say "a" or it\'s {`x ${n > 1 ? "}" : "`"}`} over'), '<Text>don’t say "a" or it\'s {`x ${n > 1 ? "}" : "`"}`} over</Text>');
  assert.equal(mended("<Compare items={['a', 'b']} rows={[['size', 1, 2], ['age', 3"), "<Compare items={['a', 'b']} rows={[['size', 1, 2]]} />", 'one block that is all rows grows row by row');
  assert.equal(mended('const small = a < b;\nconst r = /<Card>/;\n<Card><Text>x'), 'const small = a < b;\nconst r = /<Card>/;\n<Card><Text>x</Text></Card>');
});

test('nothing is shown before the app itself has begun', () => {
  assert.equal(mendApp('const [n, setN] = useState(1);\nconst twice = n * 2;').view, false);
  assert.equal(mendApp('const Seat = ({ n }) => (<Tile>{n}</Tile>);\n').view, false, 'only a part of it');
  assert.equal(mendApp('function App() { const [n] = useState(1); return (<Card><Big value={n} />').view, true);
  assert.equal(mendApp('return <Card><Text>x').view, true);
});

test('the worker draws what there is, keeps a place for the drawing the model is at, and says where it is', async () => {
  const start = 'const [day] = useState(10);\n<Card>\n  <Title>Moon</Title>\n  <Draw width={320} height={160}>\n    <Circle cx={80} cy={80} r={40} fill="sand" />';
  const open = await draft(start);
  assert.equal(open.type, 'drafted');
  assert.equal(open.name, 'Circle');
  assert.equal(stepAt(open.name), 'drawing');
  const place = find(open.tree, 'Draw');
  assert.deepEqual([place.p.awaited, place.p.width, place.p.height, place.c.length], [true, 320, 160, 0]);
  const whole = await draft(`${start}\n  </Draw>\n  <Slider label="Day" value={day} min={0} max={29} />\n  <Big label="Lit" value={day * 2} />`);
  assert.equal(find(whole.tree, 'Draw').p.awaited, undefined);
  assert.equal(find(whole.tree, 'Draw').c.length, 1);
  assert.equal(find(whole.tree, 'Big').p.value, 20, 'the real numbers');
});

test('nothing half made is shown: no empty card, no words of an error, and the same chance each time', async () => {
  assert.equal((await draft('<Card>\n  <Row spread>\n    <Title>')).tree, null);
  assert.ok((await draft('<Card>\n  <Row spread>\n    <Title>M')).tree);
  assert.equal((await draft('<Card><Text>{later(3)}</Text></Card>')).tree, null);
  assert.equal((await draft('const a = {};\n<Card><Text>{String(a.b)}</Text></Card>')).tree, null);
  assert.equal((await draft('const [n] = useState(')).tree, null);
  const dice = 'const [n] = useState(() => Math.floor(Math.random() * 1e6));\n<Card><Big value={n} /></Card>';
  assert.equal(find((await draft(dice)).tree, 'Big').p.value, find((await draft(`${dice}\n<Text>x</Text>`)).tree, 'Big').p.value);
});

test('every step has its words in five languages, and every block that is not only a holder has a step', () => {
  const steps = Object.keys(getPageWords('en').steps).sort();
  for (const language of ['zh-TW', 'fr', 'ru', 'es']) assert.deepEqual(Object.keys(getPageWords(language).steps).sort(), steps);
  const holders = ['Stack', 'Row', 'Columns', 'Card', 'Box', 'Divider', 'Fold', 'List', 'Inline'];
  for (const name of BLOCK_NAMES) assert.equal(holders.includes(name) ? stepAt(name) === '' : steps.includes(stepAt(name)), true, name);
});

test('an app grows in its place and goes on in the same picture when it is whole', async () => {
  const { document, cleanup } = createDom('<div id="chat"></div>');
  try {
    const { createAppHost } = await import('../../src/app/ui/apps/app-host.js');
    const { createGrowingApp } = await import('../../src/app/ui/apps/app-placeholder.js');
    const code = 'const [n, setN] = useState(3);\n<Card>\n  <Title>Tea</Title>\n  <Big value={n} />\n</Card>\n';
    const asked = [];
    const drawn = async (text) => { const room = await openApp(text); const tree = room.draw(); room.end(); return tree; };
    const client = {
      draft: async (text) => { asked.push(text); const mended = mendApp(text); return { name: mended.name, tree: mended.view ? await drawn(mended.text) : null }; },
      open: async (text) => ({ ok: true, tree: await drawn(text), makes: [], room: { press() {}, follow: async () => {}, pace() {}, close() {} } })
    };
    const host = createAppHost({ client, getLanguage: () => 'en' });
    const wait = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
    const chat = document.getElementById('chat');

    const place = createGrowingApp(document, 'en');
    chat.append(place);
    assert.equal(place.querySelector('.waiting-line').getAttribute('aria-label'), 'Making an interactive panel');
    assert.equal(place.querySelector('.waiting-steps').textContent, 'Working out the numbers');
    host.hydrate(document);
    assert.equal(asked.length, 0, 'it is not taken for a whole one');

    host.grow(place, code.slice(0, 20));
    await wait();
    assert.ok(!place.querySelector('.aa-card'));
    host.grow(place, code.slice(0, code.indexOf('  <Big')));
    await wait(300);
    const body = place.querySelector('.aa-body');
    const title = place.querySelector('.aa-title');
    assert.equal(title.textContent, 'Tea');
    assert.ok(!place.querySelector('.waiting-line'), 'no words about it once there is something to see');
    assert.equal(body.inert, true, 'nothing in it can be pressed yet');

    // The last bit that came was the whole program, before the marks that end it.
    host.grow(place, code);
    await wait(300);

    // It is whole: the answer has a new place for it, the old one is gone.
    const final = document.createElement('div');
    final.className = 'answer-app';
    final.dataset.code = encodeURIComponent(code);
    place.remove();
    chat.append(final);
    host.hydrate(chat);
    assert.ok(final.querySelector('.aa-body') === body, 'at once, in the same step');
    await wait(60);
    assert.equal(final.dataset.state, 'open');
    assert.ok(final.querySelector('.aa-title') === title, 'the same picture');
    assert.equal(final.querySelector('.aa-value').textContent, '3');
    assert.ok(!final.querySelector('.waiting-line'));
    assert.equal(body.inert, false);
    assert.equal(host.size, 1);
  } finally { cleanup(); }
});

test('an app that never becomes whole does not hold up the next one', () => {
  assert.throws(() => compileApp('const a = ['));
  assert.deepEqual(mendApp(''), { text: '', view: false, name: '', drawing: false });
  assert.equal(mendApp('<').view, false);
});
