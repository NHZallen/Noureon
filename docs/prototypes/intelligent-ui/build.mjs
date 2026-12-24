import { readFileSync, writeFileSync } from 'node:fs'; import { compile, wrap } from './compile.mjs';
const read = (f) => readFileSync(f, 'utf8'); const strip = (s) => s.replace(/^\/\/.*\n/gm, '');
const LIST = [
  ['invest', '每月投入 5,000 元，年報酬 7%，10 年後有多少錢？', '大約 85 萬 5 千元。拉一下就能換成自己的數字。', '', '大約 85 萬 5 千元：', 'invest.short'],
  ['birds', '大安森林公園看得到哪些鳥？', '有紀錄的鳥有 91 種，這四種最好認。', '紀錄數來自 iNaturalist，算到公園中心 450 公尺內。', '有紀錄的鳥有 91 種，這四種最好認：', 'birds.short'],
  ['webb', '介紹一下韋伯太空望遠鏡', '目前最大的太空望遠鏡，專門看紅外線，能看到很早期的宇宙。', '', '目前最大的太空望遠鏡，專門看紅外線。', 'webb.short'],
  ['magpie', '尾巴很長的鳥，是台灣藍鵲還是樹鵲？', '看嘴和顏色最快。', '', '看嘴和顏色：紅嘴、身體藍的是台灣藍鵲；黑嘴、灰褐色的是樹鵲，也小一圈。', 'magpie.short'],
  ['home', '現在買房划算，還是繼續租？', '看打算住多久。買房一開始花得多，住得夠久才追得回來。', '這只算錢。住得安不安心、之後想不想搬，得另外想。', '看打算住多久，住得夠久買才划算。把數字換成自己的：', 'home.short'],
  ['hotpot', '週六六個人在家吃火鍋，要準備什麼？', '先用六個人、晚上六點半開動來抓。', '肉片等開動前再從冰箱拿出來。', '六個人大約要：火鍋肉片 1.2 公斤、葉菜和菇類 1.1 公斤、丸子餃類 600 克、豆腐 3 盒、冬粉或麵 5 份、1.5 公升飲料 3 瓶。\n\n六點半開動的話，15:50 開始熬湯底，17:20 洗菜切菜，18:00 擺盤。肉片最後再從冰箱拿出來。'],
  ['moon', '月亮為什麼有圓有缺？', '不是地球的影子擋住，那是月食。是月亮繞著地球轉，我們看它的角度變了。', '', '因為我們看它的角度一直在變。月亮永遠有一半被太陽照亮，它大約 29.5 天繞地球一圈，繞到不同位置，我們就看到那一半的不同部分。\n\n地球的影子擋住月亮是月食，跟圓缺無關。'],
  ['doors', '三門問題，換門真的比較好嗎？', '真的。換門贏的機率是三分之二，不換只有三分之一。', '', '真的。一開始就選中車的機率是三分之一，車在另外兩扇的機率是三分之二。主持人打開其中一扇有羊的，那三分之二就全落在剩下的那扇。\n\n所以換門贏三分之二，不換贏三分之一。'],
  ['split', '小安付民宿 5,400，阿德付加油 2,850，小琪付晚餐 1,680，三個人怎麼分？', '轉兩次帳就打平。', '', '一共 9,930 元，每人 3,310 元。\n\n小琪給小安 1,630 元，阿德給小安 460 元，就打平了。'],
  ['french', '幫我背五個法文單字', '一個一個來，答錯的最後再考一次。', '', '先背這五個：\n\nbonjour　你好\nmerci　謝謝\neau　水\ngare　火車站\ndemain　明天'],
  [null, '「謝謝」的法文怎麼說？', 'merci。想更有禮貌，就說 merci beaucoup。', '', 'merci。']
];
const CHIPS = { invest: '定期定額', birds: '公園的鳥', webb: '韋伯望遠鏡', magpie: '藍鵲或樹鵲', home: '買房或租房', hotpot: '火鍋', moon: '月亮', doors: '三門問題', split: '分帳', french: '法文單字' };
const css = () => read('ui.css') + read('blocks.css'); const lib = () => [read('icons.js'), read('ui.js'), read('blocks.js')].map(strip).join('\n');
const items = LIST.map(([name, ask, before, after, short, small]) => { const pack = (file) => { const text = read(`ex/${file}.ui`).trim(); return `{source:${JSON.stringify(text)},program:${wrap(compile(text))}}`; }; return `{ask:${JSON.stringify(ask)},chip:${JSON.stringify(CHIPS[name] || '一句話')},before:${JSON.stringify(before)},after:${JSON.stringify(after)},short:${JSON.stringify(short)},full:${name ? pack(name) : 'null'},small:${small ? pack(small) : 'null'}}`; });
const photos = JSON.parse(read('pic/photos.json')); Object.values(photos).forEach((one) => { one.src = `data:image/jpeg;base64,${readFileSync(`pic/${one.file}`).toString('base64')}`; delete one.file; });
writeFileSync('intelligent-ui.html', `<title>智慧介面草圖</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="claude:search" content="A sketch of chat answers that are small interfaces, in Traditional Chinese: birds of a park with photos, telling two birds apart, photos of the Webb telescope, what saving every month becomes, a hotpot planner, a rent or buy calculator with a chart, the phases of the moon, the three doors game, splitting a bill and a word quiz. A person picks a question and uses the answer, and can read the code it was made from. Plain black and white with a yellow accent. Each question can be answered in a default and in a concise way. Also called generative UI or intelligent UI.">
<style>
${css()}${read('page.css')}</style>
<div class="page">
<header><h1>智慧介面草圖</h1><div class="u-choice mode" role="group" aria-label="回答方式" id="mode" style="--n:2"><i></i><button type="button">預設</button><button type="button">簡潔</button></div></header>
<nav class="asks" id="asks" aria-label="問題"></nav>
<section class="chat" aria-live="off"><div class="said" id="said"></div><p class="before" id="before"></p><div class="ui" id="ui"></div><p class="after" id="after"></p><p class="why" id="why" hidden>這題一句話就夠，兩種方式都不做介面。</p><div class="acts" id="acts"><button type="button" class="act" id="copy" aria-label="複製文字"></button><button type="button" class="act" id="reset" hidden></button><button type="button" class="act" id="undo" hidden></button></div></section>
<div class="side"><div class="foot"><p>這些回答是照模型要用的寫法手寫的範例，還不是真的模型寫的。計算、操作和照片來源都是真的。</p><button type="button" class="again" id="again">重看一次它怎麼出現</button></div><details class="code" id="code"><summary>模型要寫的內容</summary><pre id="source"></pre></details></div>
</div>
<script>{
${strip(read('prelude.js'))}
${lib()}
const ANSWERS=[${items.join(',\n')}];
const PHOTOS=${JSON.stringify(photos)};
let wait=0; let asked=0; lookUp=(words)=>new Promise((done)=>setTimeout(()=>done(PHOTOS[words]||null),wait&&wait+(asked++%4)*260));
const $=(id)=>document.getElementById(id);
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
const count=(tree)=>tree.reduce((n,item)=>n+1+(item.c?count(item.c):0),0);
let run=0; let short=false; let now=0;
// Words arrive a few at a time, each group fading in.
const speak=(node,text,live)=>{ node.replaceChildren(); if(!live){ node.textContent=text; return 0; } const bits=text.match(/[A-Za-z0-9.,%]+\\s?|[^A-Za-z0-9]{1,3}/g)||[]; node.append(...bits.map((bit,i)=>{ const one=el('span','u-word',bit); one.style.animationDelay=i*42+'ms'; return one; })); return bits.length*42; };
// While the answer is being written the card grows with what comes into it.
const grow=(change)=>{ const cards=[...$('ui').querySelectorAll(':scope>.u-card')]; const old=cards.map((card)=>card.getBoundingClientRect().height); cards.forEach((card)=>card.getAnimations().forEach((one)=>one.effect?.target===card&&one.id==='grow'&&one.cancel())); change(); cards.forEach((card,i)=>{ const to=card.offsetHeight; if(Math.abs(to-old[i])<1)return; card.dataset.growing=1; const one=card.animate([{height:old[i]+'px'},{height:to+'px'}],{duration:300,easing:'cubic-bezier(.3,0,.2,1)'}); one.id='grow'; one.finished.then(()=>{ delete card.dataset.growing; },()=>{}); }); };
// What was set in an answer stays when another question is looked at.
const rooms={}; let shownRoom=null; let undoing=0;
const act=(node,d,words)=>{ const mark=icon(d); node.replaceChildren(...(words?[mark,el('span','',words)]:[mark])); };
const COPY='M6.5 6.5h8v8h-8zM3.5 11.5v-8h8'; const DONE='M4.2 9.6l3.2 3.2 6.4-7'; const BACK='M4.2 7.4h6.3a3.6 3.6 0 010 7.2H7.2M7 4.4l-3 3 3 3'; const AGAIN='M4 9.2a5 5 0 105-5.2H6.2M8 1.8L5.8 4 8 6.2';
act($('copy'),COPY); act($('reset'),AGAIN,'重設'); act($('undo'),BACK,'復原刪除');
function answer(index,live){
  const mine=run+=1; now=index; const one=ANSWERS[index]; const key=index+(short?'s':'f'); const known=!live&&rooms[key]; const lively=live&&!calm; const before=short?one.short:one.before; const after=short?'':one.after; const {source='',program=null}=(short?one.small:one.full)||{}; wait=lively?900:0;
  [...$('asks').children].forEach((node,i)=>node.setAttribute('aria-pressed',i===index)); const chip=$('asks').children[index]; $('asks').scrollTo?.({left:chip.offsetLeft-$('asks').offsetLeft-20,behavior:calm?'instant':'smooth'});
  $('said').textContent=one.ask; $('ui').replaceChildren(); $('ui').hidden=!program; $('code').hidden=!program; $('why').hidden=true; $('again').hidden=!program; $('after').textContent=''; $('undo').hidden=true;
  const place=known||(program?{room:createRoom(program),used:false}:null); if(place&&!known){ place.tree=place.room.draw(); place.first=place.room.keep(); rooms[key]=place; } shownRoom=place; $('reset').hidden=!place?.used; $('acts').hidden=lively;
  let budget=Infinity; const show=()=>view.show(place.tree,budget); const act2=(quiet)=>(what,...args)=>{ if(!what||mine!==run)return; const next=place.room.call(what.call,...args); if(next){ place.tree=next; if(!quiet&&!place.used){ place.used=true; $('reset').hidden=false; } show(); } };
  const send=act2(false); send.quiet=act2(true); send.before=()=>{ place.kept=place.room.keep(); $('undo').hidden=false; clearTimeout(undoing); undoing=setTimeout(()=>{ $('undo').hidden=true; },7000); };
  const view=createView($('ui'),send); if(place)place.show=(tree)=>{ if(mine!==run)return; place.tree=tree; show(); };
  const typing=speak($('before'),before,lively);
  const finish=()=>{ budget=Infinity; $('source').textContent=source; if(place)show(); speak($('after'),after,lively); $('why').hidden=Boolean(one.full); $('source').scrollTop=0; $('acts').hidden=false; };
  if(!lively)return finish();
  $('source').textContent=''; if(!program){ setTimeout(()=>mine===run&&finish(),typing); return; }
  budget=0; const all=count(place.tree); const start=performance.now()+typing+180; const drawing=Math.max(1400,source.length*1.5); let last=0;
  const step=()=>{ if(mine!==run)return; const part=(performance.now()-start)/drawing; if(part>=1){ grow(finish); return; } if(part>0){ budget=Math.ceil(part*all); if(budget!==last){ last=budget; grow(show); } $('source').textContent=source.slice(0,Math.ceil(part*source.length)); $('source').scrollTop=1e6; } requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
$('reset').onclick=()=>{ if(!shownRoom)return; shownRoom.show(shownRoom.room.restore(shownRoom.first)); shownRoom.used=false; $('reset').hidden=true; $('undo').hidden=true; };
$('undo').onclick=()=>{ if(!shownRoom)return; shownRoom.show(shownRoom.room.restore(shownRoom.kept)); $('undo').hidden=true; };
let copied=0; $('copy').onclick=()=>{ const text=[$('before').textContent,shownRoom?plainWords(shownRoom.tree):'',$('after').textContent].filter(Boolean).join('\\n\\n'); Promise.resolve(navigator.clipboard?.writeText(text)).then(()=>{ act($('copy'),DONE); },()=>{ act($('copy'),COPY,'這裡不能複製'); }); clearTimeout(copied); copied=setTimeout(()=>act($('copy'),COPY),1600); window.copiedText=text; };
$('asks').append(...ANSWERS.map(({ask,chip},index)=>{ const node=el('button','',chip); node.type='button'; node.setAttribute('aria-label',ask); node.onclick=()=>answer(index,!rooms[index+(short?'s':'f')]); return node; }));
$('again').onclick=()=>answer(now,true);
const mode=()=>{ const [thumb,...both]=$('mode').children; thumb.style.transform='translateX('+(short?100:0)+'%)'; both.forEach((node,i)=>node.setAttribute('aria-pressed',Boolean(i)===short)); };
[...$('mode').querySelectorAll('button')].forEach((node,i)=>{ node.onclick=()=>{ if(short===Boolean(i))return; short=Boolean(i); mode(); answer(now,!rooms[now+(short?'s':'f')]); }; }); mode();
const wide=matchMedia('(min-width:1100px)'); const side=()=>{ $('code').open=wide.matches; }; wide.addEventListener('change',side); side();
answer(0,false);
}</script>
`);
