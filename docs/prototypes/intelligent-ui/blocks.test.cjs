const { chromium } = require('/opt/node22/lib/node_modules/playwright'); const fs = require('fs');
const APP = `
const [items, setItems] = useState(['一', '二', '三', '四']); const [cells, setCells] = useState(Array(25).fill(0)); const [day, setDay] = useState('2026-12-24'); const [left, setLeft] = useState(10); const [on, setOn] = useState(false); const [way, setWay] = useState('無'); const [name, setName] = useState(''); const [pick, setPick] = useState('b'); const [taps, setTaps] = useState(0); const [late, setLate] = useState('還沒'); const [twice, setTwice] = useState(0); useEffect(() => { setTwice(taps * 2); }, [taps]);
useTick((passed) => setLeft((v) => Math.max(0, v - passed / 1000)), on ? 100 : null);
<Card>
  <Order items={items} onChange={setItems} />
  <Text>{'順序 ' + items.join('')}</Text>
  <Grid columns={5} drag>{cells.map((v, i) => <Cell key={i} fill={v ? 'red' : 'soft'} onClick={() => setCells((old) => old.map((x, k) => (k === i ? 1 : x)))} />)}</Grid>
  <Text>{'塗了 ' + cells.filter(Boolean).length}</Text>
  <Calendar value={day} onChange={setDay} marks={['2026-12-25']} />
  <Text>{'日期 ' + day}</Text>
  <Table head={['名稱', '月費']} rows={[['乙', '390 元'], ['甲', '90 元'], ['丙', '1,200 元']]} total={['合計', '1,680 元']} />
  <Ring value={left} max={10} label={left.toFixed(1)} />
  <Button onClick={() => { setOn(!on); sound(440, 50); }}>計時</Button>
  <Grid columns={3} onMove={setWay}>{[0, 1, 2].map((i) => <Cell key={i}>{i}</Cell>)}</Grid>
  <Text>{'方向 ' + way}</Text>
  <Field label="名字" value={name} onChange={setName} onEnter={() => setName(name + '！')} />
  <Text>{'叫 ' + name}</Text>
  <Choice options={[{ label: '短', value: 'a' }, { label: '長', value: 'b' }]} value={pick} onChange={setPick} />
  <Text>{'選 ' + pick}</Text>
  <Box fill="sand" pad onClick={() => setTaps(taps + 1)}><Text>{'按了 ' + taps}</Text></Box>
  <Draw width={200} height={80}><Rect x={0} y={0} width={200} height={80} fill="white" /><Label x={20} y={40}>白底字</Label><Group x={150} y={40} onClick={() => setTaps(taps + 10)}><Circle cx={0} cy={0} r={16} fill="blue" /></Group></Draw>
  <Text>{'沒有 ' + 1.405456737852613 + ' ' + (0 / 0)}</Text>
  <Button onClick={() => { setLate('等'); setTimeout(() => setLate('到了'), 300); localStorage.setItem('a', '記得'); navigator.clipboard.writeText('抄二'); alert('提醒一下'); }}>晚點</Button><Text>{'晚 ' + late + ' ' + (localStorage.getItem('a') || '')}</Text><Text>{'兩倍 ' + twice}</Text>
  <Button ask={'我排成 ' + items.join('')}>問</Button><Button copy="字">抄</Button>
</Card>`;
(async () => { const { compile, wrap } = await import('./compile.mjs'); const read = (f) => fs.readFileSync(f, 'utf8'); const strip = (s) => s.replace(/^\/\/.*\n/gm, '');
 fs.writeFileSync('_blocks.html', `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><style>${read('ui.css')}${read('blocks.css')}${read('page.css')}body{padding:16px}</style><div class="ui" id="ui"></div><script>{${['prelude.js', 'icons.js', 'ui.js', 'blocks.js'].map((f) => strip(read(f))).join('\n')}
 const place=document.getElementById('ui'); const room=createRoom(${wrap(compile(APP))}); const show=(t)=>view.show(t); const send=(what,...a)=>{ if(!what)return; const next=room.call(what.call,...a); clock.does(); if(next)show(next); clock.sync(); }; const clock=live(room,show,place,send); send.quiet=send; send.ask=(t)=>{window.asked=t}; send.copy=(t)=>{window.copied=t}; const view=createView(place,send); show(room.draw()); clock.sync(); }</script>`);
 const b = await chromium.launch(); let bad = 0; const ok = (name, good, more = '') => { if (!good) bad += 1; console.log(good ? 'ok  ' : 'BAD ', name, more); };
 for (const theme of ['dark', 'light']) { const c = await b.newContext({ viewport: { width: 393, height: 852 }, colorScheme: theme, hasTouch: true, isMobile: true }); const p = await c.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`file://${__dirname}/_blocks.html`); const cdp = await c.newCDPSession(p); const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }); const text = (start) => p.evaluate((s) => [...document.querySelectorAll('.u-text')].find((n) => n.textContent.startsWith(s))?.textContent, start); const box = async (s, n = 0) => { await p.locator(s).nth(n).scrollIntoViewIfNeeded(); return p.locator(s).nth(n).boundingBox(); };
  let r = await box('.u-grip', 0); const x = r.x + 18; let y = r.y + 22; await touch('touchStart', x, y); for (let k = 1; k <= 12; k += 1) await touch('touchMove', x, y + k * 10); await p.waitForTimeout(60); await p.screenshot({ path: `_order-${theme}.png`, clip: { x: 0, y: 0, width: 393, height: 330 } }); await touch('touchEnd'); ok(`${theme} 拖曳排序`, (await text('順序')) === '順序 二三一四', await text('順序'));
  await p.locator('.u-grip').nth(3).focus(); await p.keyboard.press('ArrowUp'); ok(`${theme} 用鍵盤排`, (await text('順序')) === '順序 二三四一', await text('順序'));
  r = await box('.u-grid9'); y = r.y + r.height / 2; await touch('touchStart', r.x + 20, y); for (let k = 1; k <= 20; k += 1) await touch('touchMove', r.x + 20 + k * (r.width - 40) / 20, y); await touch('touchEnd'); ok(`${theme} 手指塗過一排`, (await text('塗了')) === '塗了 5', await text('塗了'));
  await p.locator('.u-day').nth(27).click(); ok(`${theme} 月曆`, (await text('日期')) === '日期 2026-12-28'); await p.locator('.u-monthturn').nth(1).click(); ok(`${theme} 換月份`, (await p.locator('.u-monthhead h3').textContent()).includes('2027'), await p.locator('.u-monthhead h3').textContent());
  const order = () => p.evaluate(() => [...document.querySelectorAll('.u-tr')].filter((n) => !n.className.includes('u-th')).sort((a, b) => a.style.order - b.style.order).map((n) => n.children[0].textContent).join('')); await p.locator('.u-th .u-td').nth(1).click(); const up = await order(); await p.locator('.u-th .u-td').nth(1).click(); ok(`${theme} 表格照金額排`, up === '甲乙丙合計' && (await order()) === '丙乙甲合計', `${up} ${await order()}`);
  await p.getByText('計時').click(); await p.waitForTimeout(650); await p.getByText('計時').click(); const at = Number(await p.locator('.u-ringvalue').textContent()); await p.waitForTimeout(250); ok(`${theme} 計時會走也會停`, at < 9.7 && at > 8.9 && Number(await p.locator('.u-ringvalue').textContent()) === at, at);
  r = await box('.u-grid9', 1); await touch('touchStart', r.x + 40, r.y + 30); await touch('touchMove', r.x + 70, r.y + 32); await touch('touchMove', r.x + 100, r.y + 32); await touch('touchEnd'); ok(`${theme} 滑動給方向`, (await text('方向')) === '方向 right', await text('方向')); await p.getByText('計時').focus(); await p.keyboard.press('ArrowUp'); ok(`${theme} 方向鍵`, (await text('方向')) === '方向 up');
  await p.locator('.u-input').fill('小安'); await p.keyboard.press('Enter'); ok(`${theme} 打字和 Enter`, (await text('叫')) === '叫 小安！', await text('叫')); await p.locator('.u-choice button').first().click(); ok(`${theme} 選項是物件`, (await text('選')) === '選 a');
  await p.locator('.u-box').click(); await p.locator('.u-draw g.u-touch').click(); ok(`${theme} 方塊和圖形可以按`, (await text('按了')) === '按了 11', await text('按了')); ok(`${theme} 白底上的字看得見`, (await p.evaluate(() => getComputedStyle(document.querySelector('.u-draw text')).fill)) === 'rgb(20, 23, 28)' , await p.evaluate(() => getComputedStyle(document.querySelector('.u-draw text')).fill)); ok(`${theme} 怪數字`, (await text('沒有')) === '沒有 1.41 —', await text('沒有'));
  ok(`${theme} 效果跟著變`, (await text('兩倍')) === '兩倍 22', await text('兩倍')); await p.getByText('晚點').click(); const soon = await text('晚 '); await p.waitForTimeout(420); ok(`${theme} setTimeout、存東西、提醒`, soon === '晚 等 記得' && (await text('晚 ')) === '晚 到了 記得' && (await p.locator('.u-toast').textContent()) === '提醒一下' && (await p.evaluate(() => window.copied)) === '抄二', `${soon} → ${await text('晚 ')}`);
  await p.getByText('問', { exact: true }).click(); await p.getByText('抄', { exact: true }).click(); ok(`${theme} 傳回對話和複製`, (await p.evaluate(() => `${window.asked}|${window.copied}`)) === '我排成 二三四一|字'); ok(`${theme} 沒有錯誤`, !errors.length, errors.join()); await p.screenshot({ path: `_blocks-${theme}.png`, fullPage: true }); await c.close(); }
 console.log('不對', bad); await b.close(); })();
