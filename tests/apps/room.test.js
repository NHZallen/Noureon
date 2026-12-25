import assert from 'node:assert/strict';
import test from 'node:test';

import { pressesOf, tryApp } from '../../src/app/ui/apps/room/app-check.js';
import { compileApp } from '../../src/app/ui/apps/room/app-compiler.js';
import { ROOM_NAMES, writtenTexts } from '../../src/app/ui/apps/room/room-names.js';
import { find, loadEngine, openApp, samples } from './helpers.js';

const press = (room, tree, type, index = 0, name = 'onClick', ...args) => { const { call, turn } = find(tree, type, index).p[name]; return room.call(call, turn, args); };

test('statements and elements side by side become a program that draws', async () => {
  const room = await openApp('const [n, setN] = useState(2);\n<Card>\n  <Stepper label="People" value={n} onChange={setN} />\n  <Big value={`${12 / n} €`} />\n</Card>\n<Text>{n > 2 && "many"}</Text>');
  const tree = room.draw();
  assert.deepEqual(tree.map((node) => node.t), ['Card', 'Text']);
  assert.equal(find(tree, 'Big').p.value, '6 €');
  assert.equal(find(press(room, tree, 'Stepper', 0, 'onChange', 3), 'Big').p.value, '4 €');
  assert.deepEqual(find(room.call(find(tree, 'Stepper').p.onChange.call, 2, [3]) || room.draw(), 'Text').c, ['many']);
  room.end();
});

test('a space between two values is a space, line breaks between elements are nothing', async () => {
  const room = await openApp('const [a, b] = [\'Ada\', 3];\n<Card>\n  <Text>{a} {b}</Text>\n  <Text>{a}: <Badge>{b}</Badge> {a}</Text>\n  <Row><Badge>x</Badge> <Badge>y</Badge></Row>\n</Card>');
  const [card] = room.draw();
  room.end();
  assert.deepEqual(card.c.map((node) => node.c.map((one) => one.t || one)), [['Ada', ' ', '3'], ['Ada', ': ', 'Badge', ' ', 'Ada'], ['Badge', 'Badge']]);
});

test('slips with one meaning are put right', async () => {
  const drawn = async (code) => { const room = await openApp(code); const tree = room.draw(); room.end(); return tree; };
  assert.equal(find(await drawn('const total = 3\n<Text>{total}</Text>'), 'Text').c[0], '3', 'no semicolon before an element');
  assert.equal(find(await drawn("import React from 'react';\nexport default function App() {\n  return (\n<Card><Text>hi</Text></Card>\n  );\n}"), 'Text').c[0], 'hi', 'a whole component around it');
  assert.equal(find(await drawn('const a = 1;\nreturn <Text>{a}</Text>;'), 'Text').c[0], '1', 'a return');
  assert.equal(find(await drawn('const open = true;\nif (open) { <Text>in</Text> }'), 'Text').c[0], 'in', 'an element inside an if');
  assert.equal(find(await drawn('const total = 4;\n<Big label="{total} left" value={1} />'), 'Big').p.label, '4 left', 'braces between quotation marks');
  assert.equal(find(await drawn('<Big label="{name} stays" value={1} />'), 'Big').p.label, '{name} stays', 'but only for a name that is there');
  assert.deepEqual((await drawn('<Progress value={0.5} /><div><p>x</p></div>')).map((node) => node.t), ['Bar', 'Stack'], 'other names for the same blocks');
  assert.equal(find(await drawn('const h = 5;\nconst $ = "a";\n<Text>{h}{$}</Text>'), 'Text').c.join(''), '5a', 'any name is free');
});

test('a name nobody made is found before anything runs', () => {
  assert.deepEqual(compileApp('<Text>{count}</Text>').unknown, ['count']);
  assert.deepEqual(compileApp('const { a, b: [c] } = { a: 1, b: [2] };\nconst f = ({ d }, ...e) => a + c + d + e.length;\n<Text>{f({ d: 1 })}{Math.max(1, 2)}</Text>').unknown, []);
  assert.deepEqual(compileApp('<Text>{window.innerWidth}{document.title}</Text>').unknown.sort(), ['document', 'window']);
});

test('a component of the program keeps its own states, found again by its key', async () => {
  const room = await openApp('const Seat = ({ n }) => { const [on, setOn] = useState(false); return <Cell selected={on} onClick={() => setOn(!on)}>{n}</Cell>; };\nconst [more, setMore] = useState(false);\n<Card>{more && <Seat key="x" n={0} />}{[1, 2].map((n) => <Seat key={n} n={n} />)}<Button onClick={() => setMore(true)}>more</Button></Card>');
  let tree = press(room, room.draw(), 'Cell', 1);
  tree = press(room, tree, 'Button');
  const seats = [0, 1, 2].map((i) => find(tree, 'Cell', i));
  assert.deepEqual(seats.map((seat) => [seat.c[0], seat.p.selected]), [['0', false], ['1', false], ['2', true]]);
  room.end();
});

test('what is worked out once stays (a shuffled pack), and effects end what they began', async () => {
  const room = await openApp('const pack = useMemo(() => Math.random(), []);\nconst [on, setOn] = useState(true);\nconst [n, setN] = useState(0);\nuseEffect(() => { if (!on) return; const id = setInterval(() => setN((x) => x + 1), 100); return () => clearInterval(id); }, [on]);\n<Card><Text>{pack}</Text><Big value={n} /><Button onClick={() => setOn(false)}>stop</Button></Card>');
  const first = room.draw();
  const later = room.tick(0, 100);
  assert.equal(find(later, 'Big').p.value, 1);
  assert.deepEqual(find(later, 'Text').c, find(first, 'Text').c);
  press(room, later, 'Button');
  assert.deepEqual(room.ticks(), [], 'the interval is gone');
  room.end();
});

test('a press on a picture that is just being replaced still counts', async () => {
  const room = await openApp('const [n, setN] = useState(0);\n<Card><Big value={n} /><Button onClick={() => setN(n + 1)}>+</Button></Card>');
  const first = room.draw();
  press(room, first, 'Button');
  const again = press(room, first, 'Button'); // the same old picture
  assert.equal(find(again, 'Big').p.value, 2);
  room.end();
});

test('numbers and days are in the words of the page', async () => {
  const code = '<Text>{(1234567.5).toLocaleString()}|{new Date(Date.UTC(2026, 11, 24)).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}|{new Intl.NumberFormat("de-DE").format(1234.5)}|{(5).toLocaleString("xx-nonsense!", { style: "wrong" })}</Text>';
  const room = await openApp(code, { language: 'en' });
  assert.equal(find(room.draw(), 'Text').c.join(''), '1,234,567.5|December 24|1.234,5|5');
  room.end();
  const french = await openApp('<Text>{(1234.5).toLocaleString()}</Text>', { language: 'fr' });
  assert.match(find(french.draw(), 'Text').c[0], /^1\s234,5$/u);
  french.end();
});

test('what cannot be worked out is a dash, unless the program writes about it', async () => {
  const drawn = async (code) => { const room = await openApp(code); const tree = room.draw(); room.end(); return find(tree, 'Text').c.join(''); };
  assert.equal(await drawn('<Text>{0 / 0} km, {1.405456737852613} m</Text>'), '— km, 1.41 m');
  assert.equal(await drawn('<Text>{"In JavaScript, 0 / 0 is NaN"}</Text>'), 'In JavaScript, 0 / 0 is NaN');
});

test('the room gives every name the compiler makes known', async () => {
  const room = await openApp(`<Text>{[${ROOM_NAMES.join(', ')}].filter((one) => one === undefined).length}</Text>`);
  assert.equal(find(room.draw(), 'Text').c[0], '0');
  room.end();
});

test('nothing of a page can be reached from the room', async () => {
  const room = await openApp(`const there = ['window', 'document', 'fetch', 'XMLHttpRequest', 'WebSocket', 'indexedDB', 'importScripts', 'process', 'require', 'self', 'postMessage', 'Worker', 'caches']
    .filter((name) => { try { return typeof (0, eval)(name) !== 'undefined'; } catch { return false; } });
const made = (() => { try { return String(useState.constructor('return typeof fetch + typeof document')()); } catch (error) { return error.name; } })();
<Text>{there.join(',') || 'none'}|{made}</Text>`);
  assert.equal(find(room.draw(), 'Text').c.join(''), 'none|undefinedundefined');
  room.end();
});

test('a program without an end, one that eats the memory and one that never stops calling itself are stopped', async () => {
  await assert.rejects(async () => { const room = await openApp('let i = 0;\nwhile (true) i += 1;\n<Text>x</Text>'); room.draw(); }, /interrupted/);
  await assert.rejects(async () => { const room = await openApp('const all = [];\nwhile (true) all.push(new Array(1e5).fill(1));\n<Text>x</Text>'); room.draw(); }, /out of memory|interrupted|null/);
  await assert.rejects(async () => { const room = await openApp('const f = () => f();\nf();\n<Text>x</Text>'); room.draw(); }, /stack|recursion|InternalError/i);
  const room = await openApp('<Text>still fine</Text>');
  assert.equal(find(room.draw(), 'Text').c[0], 'still fine');
  room.end();
});

const trying = async (code) => { const app = compileApp(code); const open = await loadEngine(); return tryApp(() => open(app, { language: 'en' }), { written: writtenTexts(app.tree) }); };

test('the check finds what breaks only when something is pressed or time passes', async () => {
  await assert.rejects(trying('const [who, setWho] = useState({ name: "a" });\n<Card><Text>{who.name}</Text><Button onClick={() => setWho(null)}>x</Button></Card>'), (error) => error.step === 'press Button');
  await assert.rejects(trying('const [n, setN] = useState(3);\nconst list = ["a", "b", "c"];\nuseTick(() => setN(n - 1), 100);\n<Text>{list[n - 1].toUpperCase()}</Text>'), (error) => error.step === 'time');
  await assert.rejects(trying('const o = {};\n<Text>{`${o.name} is here`}</Text>'), /undefined/);
  await assert.rejects(trying('<Text>{String({})}</Text>'), /\[object Object\]/);
  await assert.rejects(trying('const a = 1;\n<Text>{null}</Text>;'.replace('<Text>{null}</Text>;', '{null && <Text />}')), /draws nothing/);
  assert.ok(await trying('<Text>{"typeof undefined is a word in a lesson"}</Text>'), 'a word that is meant is no mistake');
});

test('a slider is tried between its ends too', async () => {
  await assert.rejects(trying('const [v, setV] = useState(0);\nconst names = { 0: "a", 100: "b" };\n<Card><Slider label="v" value={v} onChange={setV} min={0} max={100} /><Text>{(v === 50 ? names[v] : "x").length}</Text></Card>'), (error) => error.step === 'press Slider');
});

test('what models really wrote runs, and everything in it can be pressed', async (t) => {
  for (const { name, code } of samples()) {
    await t.test(name, async () => {
      const { tree } = await trying(code);
      assert.ok(tree.length > 0);
      assert.ok(pressesOf(tree).length > 0 || /useTick|setInterval/.test(code) || !/on[A-Z]/.test(code));
    });
  }
});

test('an empty mark <>…</> is only what is in it, wherever it stands', async () => {
  const drawn = async (code) => { const room = await openApp(code); const tree = room.draw(); room.end(); return tree; };
  const [card] = await drawn('const Sea = () => <><Rect width={9} height={9} /><Circle r={3} /></>;\nconst View = [Sea][0];\n<Card><Draw width={100} height={50}><View /></Draw><Row><><Text>a</Text><Text>b</Text></></Row></Card>');
  assert.deepEqual(find([card], 'Draw').c.map((node) => node.t), ['Rect', 'Circle']);
  assert.deepEqual(find([card], 'Row').c.map((node) => node.t), ['Text', 'Text']);
  assert.deepEqual((await drawn('<>\n  <Title>x</Title>\n  <React.Fragment>y</React.Fragment>\n</>')).map((node) => node.t || node), ['Title', 'y']);
});

test('what the person has set goes into a new room of the same program: every kind of value, parts with states of their own, and time that has passed', async () => {
  const code = `const [picked, setPicked] = useState(new Set());
const [notes, setNotes] = useState(new Map([['a', { n: NaN, at: new Date(5) }]]));
const [board, setBoard] = useState(Array(64).fill(0));
const [gone, setGone] = useState(undefined);
const [run, setRun] = useState(() => () => 1);
const deck = useMemo(() => [3, 1, 2], [board.length]);
const since = useRef(performance.now());
const Counter = ({ name }) => { const [n, setN] = useState(0); return <Button onClick={() => setN(n + 1)}>{name} {n}</Button>; };
<Card>
  <Button onClick={() => { setPicked(new Set([...picked, 'x'])); setBoard(board.map((v, i) => (i === 9 ? 1 : v))); setGone(null); }}>go</Button>
  <Counter name="one" /><Counter name="two" />
  <Text>{[...picked].join()} {String(notes.get('a').n)} {notes.get('a').at.getTime()} {board.length} {board[9]} {board[10]} {String(gone)} {run()} {deck.join('')} {performance.now() - since.current < 1000 ? 'soon' : 'late'}</Text>
</Card>`;
  const room = await openApp(code);
  let tree = room.draw();
  const tap = (index) => { tree = press(room, tree, 'Button', index) || tree; };
  tap(0); tap(2); tap(2);
  const kept = JSON.parse(JSON.stringify(room.keep()));
  room.end();
  assert.ok(JSON.stringify(kept).length < 700, 'a board that is mostly the same takes little room');
  const again = (await loadEngine())(compileApp(code), { language: 'en', kept });
  const plain = (one) => JSON.stringify(one, (name, value) => (name === 'turn' ? 0 : value)); // which drawing it is does not count
  assert.equal(plain(again.draw()), plain(tree));
  again.end();
  assert.equal(find(tree, 'Text').c.join(''), 'x — 5 64 1 0 null 1 312 soon'); // (NaN is never shown)
  assert.equal(find(tree, 'Button', 2).c.join(''), 'two 2');
});

test('a line that begins with an element is a statement of its own among statements, and no semicolon is seen between the children of an element', async () => {
  const room = await openApp("const [n] = useState(1)\n<Card>\n{n > 0 && <Text>one</Text>}\n<Text>two; three</Text>\n{n}\n<Button copy=\"x\">Copy</Button>\n</Card>\n<Text>four</Text>");
  const [card, after] = room.draw();
  assert.deepEqual(card.c.map((item) => (typeof item === 'string' ? item : item.c.join(''))), ['one', 'two; three', '1', 'Copy']);
  assert.deepEqual(after.c, ['four']);
  room.end();
});
