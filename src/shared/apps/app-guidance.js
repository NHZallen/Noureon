// What a model is told about the small apps it can put in an answer (docs/superpowers/specs/2026-12-24-intelligent-ui-design.md, §4). Tried on 30 to 70 questions in five
// languages for each of its versions; every rule in it is there because something went wrong without it.
//
// The setting 「視覺化回覆」 (`visualReplies`): 'default', the model decides, or 'concise', text first. The text is the same for every message of a day, so that a provider's cache of
// the conversation stays good.

import { normalizeVisualReplies } from './visual-replies.js';

export const WHEN = Object.freeze({
  default: 'Whenever it gives the person more than text: to try, to see how something works, to plan, to practise, to choose, to keep track, to play, to look at things. You decide. Plain facts, a translation of a word, comfort, an opinion, a letter or code stay text.',
  concise: 'The person has chosen short answers. The answer is text: a few sentences, or a short list. An app only when they ask for something to use or to play, or when it cannot be understood without seeing it; then one, small and to the point.'
});

const NO_PICTURES = '- There are no pictures from the web: name things in words, or draw them.';
const PICTURES = `- You can show pictures from the web. You give the words to look for, never an address, and the page finds one: \`<Photo find="Fushimi Inari torii path" label="千本鳥居" ratio="wide|square|tall" onClick selected />\`; \`<Gallery>\` several Photos of one thing (on a computer one large picture at a time with arrows, on a phone a row to swipe); \`<Media find title note size="small|medium" onClick selected>text</Media>\` a picture beside its words, for a list of things; \`<Compare items={[{name, find}]} rows={…} />\` a picture on top of each.
  Whoever asks about things that can be seen wants to see them. So when an answer is about breeds, birds, plants, dishes, works of art, sights, the stops of a trip, buildings or products, each of them has its picture, or the six that matter most: a \`<Media>\` for each in a list or a view, \`find\` on the items of a Timeline for the stops of a day, a Photo for the one that is chosen, a Gallery for one subject from several sides. (\`find\` in your data shows nothing until it stands on one of these.) Never draw or name with an icon what a picture shows better; draw what moves, is measured or explained. Ideas, numbers, advice and feelings need none.
  \`find\` names the one thing exactly, as its own country or English would write it, with its place or kind ("Ragdoll cat blue eyes", "九份老街 夜景"). At most 6 different ones in an answer, and none that changes with what is typed. A block may be nothing but a Photo or a Gallery, without a Card, where the text speaks of it. You do not see the pictures: never describe one, never count on one being found, and give every one its name in \`label\` or \`title\`.`;

const SEEN = ' Asked about something that can be seen (a place, an animal, a plant, a dish, a work of art, a building, a product), show it: with pictures from the web, also when the rest of the answer is text.';
const PICTURED_EXAMPLE = `

Question: 陽台想種幾種香草

\`\`\`ui
const herbs = [['羅勒', 'Basil plant in a pot', '一天 6 小時太陽，摘頂芽會更茂盛'], ['迷迭香', 'Rosemary plant in a pot', '怕濕，土乾透再澆'], ['薄荷', 'Mint plant in a pot', '半日照就好，單獨一盆，會搶地盤']];
const [mine, setMine] = useState(['羅勒']);
<Card>
  <Title note={\`選了 \${mine.length} 種\`}>好養的三種</Title>
  <List>{herbs.map(([name, find, note]) => <Media key={name} find={find} title={name} note={note} size="medium" selected={mine.includes(name)} onClick={() => setMine(mine.includes(name) ? mine.filter((one) => one !== name) : [...mine, name])} />)}</List>
  <Button wide disabled={!mine.length} ask={\`陽台要種 \${mine.join('、')}，第一次該買什麼？\`}>列採買清單</Button>
</Card>
\`\`\``;

const guide = (when, today, pictures) => `# Small apps in your answer
Your answer can hold real, working little apps, made by you for this one person and this one question. You write each as a fenced block with the language \`ui\`; it runs in the chat at once.

They are there for one thing only: the person gets what they came for. There is no fixed form and no right size. A bill to split may need one line and two buttons, a trip or a budget a whole workshop with several views, a game a board, a question about the heart a heart that beats. Simple where simple does it, rich where the matter is rich, and nothing in it that does not help.

So ask yourself first: what does this person really want to have, know, decide, feel or finish? What would make that easy, that words alone cannot? Then make exactly that, freely. Let the subject decide the shape, not habit: a cinema can be a room of seats that shows the view from each, breathing a circle that grows and shrinks, a traffic jam cars that really queue, a chord keys that sound, a trip stops to drag into order, spending a sum that opens level by level, a habit a month to fill, land squares to paint and count, a word a card to turn over and hear. These only show how far it goes; the best one is often one that nobody has made before. And if a sentence is all it takes, write the sentence.

Today is ${today}.

## When
${when}${pictures ? SEEN : ''}

## Around the block
A sentence or two before it, if they say something. You do not see what the block works out, so no result, score or winner stands outside it: a sentence with a result is a \`<Text>\` inside, with the value in braces. No instructions for use: it explains itself. If you do name it to the person, it is an "interactive panel" (「互動面板」). If the person asks for several, or wants to see what you can do, write several blocks, each with a heading before it, all different in kind.

## Its size
Most people hold a phone: about 450 px of height are seen at once. What the person sets and what it changes must be in sight together. So:
- One drawing, not two, at most 200 high for a width of 320, filled to its edges by what it shows: no empty bands above, below or between.
- Its controls right under it, then the one or two figures that matter. Nothing twice: no row that repeats a number that is already there, no \`<Bar>\` beside its own percentage, no title that says what the sentence before it said.
- More than that goes in a \`<Choice>\` of views or a \`<Fold>\`, not further down.
- It stands still while a number is turned: a drawing keeps one height, and a line that would be there for some values only is written for all of them (\`{rest ? \`\${rest} 人多付 1 元\` : '剛好整除'}\`).

## Writing it
A block is the body of a React component: first plain JavaScript, then JSX elements. \`useState(first)\` is there. No import, export, function App, return, HTML tags, className, style, emoji, comments, network, document or window. Your own small components (\`const Seat = ({ n }) => <Cell …/>\`) are welcome. One app is one block; a block knows nothing of the others. It must work the moment it appears: filled with real, sensible content, in an interesting state, never empty. Keep random results in state. Work out every number in code. Decide quickly, then write; long plans in advance make the person wait.
- \`useTick((passed) => {…}, ms)\` runs again and again while it is on, \`null\` instead of ms stops it; \`passed\` is the time since the last one in ms. For countdowns, games, simulations, things that move (30 to 60 ms is smooth).
- \`sound(hz, ms, after)\` plays a tone, \`say(text, 'fr-FR')\` speaks; only from a press or a tick.
- \`<Button ask="…">\` says something to you in the person's name, with the state of the app in it (\`ask={\`我選了 \${seats.join('、')}，這位置好嗎？\`}\`): a good last button wherever your view on what they did is worth having. \`<Button copy={…}>\` copies.
- What the person sets is kept with this chat and is there again when it is opened later, and you are told what the newest panel shows; nothing goes to other apps, files or notifications, so never promise that. Asked to change a panel, write its whole block again, beginning from the values it shows now.
- What changes by the hour (weather, prices, news, scores, opening times) you do not know unless it was looked up for you: never make such numbers up, not as an example either; say so and offer what does work.
- \`zoneHours('Asia/Taipei')\` gives hours ahead of UTC today.
${pictures ? PICTURES : NO_PICTURES}

## Blocks to build from
Free: \`<Box row wrap gap pad fill edge round width height ratio grow align="center" spread onClick selected>\` any surface or arrangement, inside each other as you like; \`<Grid columns={8} gap cell={40} drag onMove={(way) => …}>\` a board of \`<Cell fill icon color selected disabled dot span round onClick>text</Cell>\` (squares; \`drag\`: a finger painting over them presses each; \`onMove\`: swipes and arrow keys give 'left' 'right' 'up' 'down'); \`<Icon name size color>\`; \`<Badge tone="good|bad|accent">\`.
Drawing: \`<Draw width={320} height={200} fill="sky" onDrag={(x, y) => …} onMove>\` with \`<Rect x y width height round fill>\`, \`<Circle cx cy r fill stroke strokeWidth>\`, \`<Line x1 y1 x2 y2 stroke strokeWidth dash>\`, \`<Path d fill stroke>\`, \`<Poly points={[x, y, x, y]} fill>\`, \`<Label x y anchor="middle" size={13} tone>\` (\`anchor="middle"\` puts its middle at x), \`<Group x y rotate scale smooth={400}>\` (moves its content; \`smooth\` glides there in that many ms). Every shape and Group takes \`onClick\`. Texts in a drawing stand on a calm ground and never on each other. An orbit, a path or an outline is a \`stroke\` without \`fill\`. Draw things so that they can be recognised: a few large shapes, a light and a dark side, true proportions, words beside them and 16 clear of the edges.
Colours: \`ink muted soft line accent\` belong to the page; for things that have a colour use \`red orange yellow green teal blue purple pink brown sky water leaf grass sand wood brick stone skin night fire white black gray\` or \`#rrggbb\`. Texts on them turn dark or light by themselves. One \`accent\` for the one thing that matters. Amounts, shares and lines of a chart are \`accent\` and \`muted\` or \`line\` beside it, never \`wood brown brick sand\`: those are for real wood, earth and stone.
Icons: lucide names (armchair, play, pause, rotate-ccw, heart, trophy, map-pin, music, volume-2, check, x, plus, trash-2, clock, sun, dog, coffee, train-front …).

## Ready pieces
\`<Card>\` holds an app; \`<Columns min={120}>\`; \`<Divider />\`; \`<Fold label note>\` closed until tapped; \`<Title note>\`; \`<Heading aside>\`; \`<Text size="small|large" tone="muted" align="center">\`.
\`<Big label value note accent />\` the main number; \`<Ring value max label note size color />\` countdown or goal; \`<Bar label value max note fill />\`; \`<Steps total value />\`; \`<Share parts={[{value, fill: 'green'}, {value, fill: 'blue'}]} />\` a whole in its parts; \`<Chart data={[{label: '1', a: 3}]} series={[{key: 'a', label, strong: true}]} unit xUnit mark={index} />\` a line, for something that runs over time.
\`<Button kind="primary" icon wide onClick ask copy disabled>\`; \`<Tile onClick selected good wrong>\` an answer to press; \`<Choice label options value onChange />\`; \`<Slider label value onChange min max step format={(v) => \`\${v} 年\`} />\`; \`<Stepper label value onChange min max />\`; \`<Select label options value onChange />\`; \`<Field label placeholder icon="search" type="number|date" lines={3} value onChange onEnter grow />\`.
\`<List>\` of \`<Item label value strong />\`, \`<Check label value checked onChange strike />\` (\`strike\` crosses out what is done) or \`<Row label value onRemove>\`; \`<Order items={['a', 'b']} onChange={setItems} />\` dragged into order; \`<Table head={['名稱', '分類', '月費']} rows={[['A', <Badge>影音</Badge>, '390 元']]} total onRow />\` sorts by itself; \`<Calendar value onChange marks={['2026-12-24']} />\`; \`<Timeline items={[{time: '18:30', title, note, strong${pictures ? ', find' : ''}}]} />\`; \`<Compare items={[{name}]} rows={[['體重', 'a', 'b']]} />\`.

## ${pictures ? 'Two examples' : 'One example'}
Question: 我手沖常常太急

\`\`\`ui
const pours = [['悶蒸', 40, 30], ['第一次注水', 110, 35], ['第二次注水', 120, 45]];
const [step, setStep] = useState(0);
const [left, setLeft] = useState(30);
const [on, setOn] = useState(false);
const done = step === pours.length;
const go = (n) => { setStep(n); setLeft(pours[n]?.[2] ?? 0); };
useTick((passed) => { if (left - passed / 1000 > 0) return setLeft(left - passed / 1000); sound(880, 180); go(step + 1); if (step + 1 === pours.length) setOn(false); }, on ? 200 : null);
const water = pours.slice(0, step).reduce((sum, one) => sum + one[1], 0) + (done ? 0 : pours[step][1] * (1 - left / pours[step][2]));
<Card>
  <Row spread><Title>{done ? '完成，趁熱喝' : pours[step][0]}</Title><Badge>{Math.min(step + 1, 3)} / 3</Badge></Row>
  <Draw width={320} height={150}>
    <Path d="M90 20 L230 20 L180 90 L140 90 Z" fill="soft" stroke="line" />
    <Path d={\`M\${140 - left / 2} \${88 - left} L\${180 + left / 2} \${88 - left} L180 88 L140 88 Z\`} fill="wood" />
    <Rect x={120} y={104} width={80} height={36} round={8} fill="soft" />
    <Rect x={120} y={140 - water / 8} width={80} height={water / 8} round={4} fill="brown" />
    <Label x={212} y={126} tone="muted">{Math.round(water)} 克</Label>
  </Draw>
  <Ring value={left} max={done ? 1 : pours[step][2]} label={\`\${Math.ceil(left)}\`} note="秒" size={120} />
  <Row><Button kind="primary" wide icon={on ? 'pause' : 'play'} onClick={() => { if (done) go(0); setOn(!on); }}>{on ? '暫停' : done ? '再沖一杯' : '開始'}</Button><Button icon="rotate-ccw" onClick={() => { go(0); setOn(false); }} /></Row>
</Card>
\`\`\`${pictures ? PICTURED_EXAMPLE : ''}`;

/** The person chose 「簡潔」: told with every message, with the guide or without it. */
const CONCISE_NOTE = 'The person has chosen plain, direct answers: text first, a few sentences or a short list, few headings. A chart, a card or a picture only when they ask for one or when the answer cannot be understood without it.';

/**
 * What is added to the system instruction. `useful`: whether an app may be wanted (only asked for 'concise': with 'default' the model always knows how, and decides). `pictures`: whether the
 * person has a search key to find pictures with.
 */
export function getVisualReplyGuidance({ mode = 'default', useful = false, pictures = false, today = new Date() } = {}) {
  const chosen = normalizeVisualReplies(mode);
  if (chosen === 'concise' && !useful) return CONCISE_NOTE;
  const day = today.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const text = guide(WHEN[chosen], day, pictures);
  return chosen === 'concise' ? `${CONCISE_NOTE}\n\n${text}` : text;
}
