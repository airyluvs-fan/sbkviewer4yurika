
import {grades,grade,ordered} from './annotations.js';
import {arrowDefaults,arrowSpecs,geometry,candidateNotation} from './arrows.js';
import {initial,parseSFEN,sfen,side,label,labels,types,order,full,ranks,legal,apply,usi,parseUSI,notation} from './core.js';import {parseGame,parsePosition,diagram,kif,ki2} from './notation.js';import {get,write,keys} from './storage.js';
const $=id=>document.getElementById(id), el=(tag,text,cls)=>{let x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x};const ns='http://www.w3.org/2000/svg';
let positions=[initial()],moves=[],cursor=0,flip=false,selection=null,legalMoves=[],candidates=[],matched=false,querying=false,worker=null,active=null,bookList=[],loading=false,seq=0,loadStart=0,mode='moves',favs=[],memos={},saveTimer,ready=false,saveQueue=Promise.resolve();const defaults={range:'1000',threads:'1',hashMB:'32',limit:'movetime',nodes:'100000',depth:'15',basis:'black',eco:true,researchAgain:true,matchMode:'both',theme:'system',color:'wood',pieceStyle:'one',fontSize:'normal',showArrows:true,showLegal:true,showLast:true,autoRestore:true,autoBook:true,bookSort:'original',bookFilter:'all',engineTime:'5000',enginePV:'3',engineAuto:false,...arrowDefaults};let settings={...defaults};const pos=()=>positions[cursor];let promotionChoices=[],preview=null,arrowFrame=0,lastError='';
function alertText(s,technical=false){$('alert').hidden=!s;$('alert').textContent=s||'';lastError=technical?'SBK Viewer 3.0.0: '+s:'';$('copyError').hidden=!lastError}function page(name){if(name!=='research')stopEngine();for(let x of document.querySelectorAll('.page'))x.classList.toggle('active',x.id===name);for(let x of document.querySelectorAll('nav button'))x.classList.toggle('selected',x.dataset.page===name);if(name==='books')renderBooks();if(name==='favorites')renderFavs();window.scrollTo(0,0);if(name==='research')requestArrows()}
let rawCandidates=[],records={},comments=[],ribbonMaps={},engine=null,engineId=0,engineRows=[],engineTimer;const map=()=>ribbonMaps;
function snapshot(){let saved=prior||{positions,moves,cursor};return {enabled:[...new Set([...pool.keys(),...[currentLoad,...queue].filter(m=>m?.type==='restore').map(m=>m.id)])],ribbonMaps,settings:{...settings},favs,memos,activeId:active?.id||null,bookList,flip,base:sfen(saved.positions[0]),moves:saved.moves.map(encode),cursor:saved.cursor}}
function persist(){if(!ready)return;clearTimeout(saveTimer);saveTimer=setTimeout(()=>{const data=snapshot();saveQueue=saveQueue.catch(()=>{}).then(()=>write('state','main',data)).catch(()=>alertText('研究データを保存できませんでした。JSONバックアップをお試しください。'))},180)}
function applySettings(){let root=document.documentElement;root.dataset.theme=settings.theme;root.dataset.color=settings.color;root.dataset.font=settings.fontSize;for(let k of Object.keys(defaults)){let n=$(k);if(n.type==='checkbox')n.checked=settings[k];else n.value=settings[k]}}
function loadHistory(base,ms,index){let arr=[parseSFEN(base)],parsed=[];if(!Array.isArray(ms)||ms.length>4096)throw Error('棋譜の長さが不正です。');for(let u of ms){let m=u==="pass"?{pass:true}:parseUSI(u),p=advance(arr.at(-1),m);if(!p)throw Error('保存棋譜が不正です。');arr.push(p);parsed.push(m)}positions=arr;moves=parsed;cursor=Math.min(parsed.length,Math.max(0,Number.isInteger(index)?index:parsed.length))}
function currentKey(){return sfen(pos(),false)}function update(){let resume=!!engine&&settings.researchAgain;stopEngine();engineRows=[];renderEngine();rawCandidates=[];records={};comments=[];preview=null;selection=null;legalMoves=[];candidates=[];matched=false;querying=!!active&&!loading;render();query();persist();if((resume||settings.engineAuto)&&!loading&&!document.hidden&&$('research').classList.contains('active'))startEngine()}
import {advance,encode,display} from './study.js'
const pool=new Map(),queue=[]
let hits=[],pending=new Set(),currentLoad=null
function query(){preview=null;
 seq++;hits=[];records={};comments=[];rawCandidates=[];matched=false
 let enabled=bookList.filter(b=>pool.get(b.id)?.ready)
 active=enabled[0]||null
 pending=new Set(enabled.map(b=>b.id));querying=!!pending.size
 $('bookName').textContent=enabled.map(b=>b.name).join(' / ')||'定跡未選択'
 $('bookSize').textContent=enabled.length?enabled.length+'件':''
 for(let b of enabled)pool.get(b.id).w.postMessage({type:'query',seq,sfen:sfen(pos()),mode:settings.matchMode})
 renderCandidates();drawArrows()
}
function collect(){
 hits=[];comments=[];records={}
 for(let b of bookList){
  const m=pool.get(b.id)?.result
  if(!m||m.seq!==seq)continue
  hits.push(...m.hits)
  for(let c of m.comments)comments.push({text:b.name+(c.rev?'（先後逆）':'')+'\n'+c.text})
  for(let [u,rs] of Object.entries(m.records))for(let r of rs)(records[u]??=[]).push({...r,idBook:b.id,name:b.name})
 }
 matched=!!hits.length;querying=!!pending.size;rawCandidates=Object.keys(records)
 renderCandidates();drawArrows()
}
function closeBook(id){pool.get(id)?.w.terminate();pool.delete(id);query();persist();renderBooks()}
function openBook(msg){queue.push(msg);nextLoad()}
function nextLoad(){
 if(currentLoad)return
 let m=queue.shift();if(!m)return
 currentLoad=m;loading=true;stopEngine()
 $('progressBox').hidden=false;$('progress').value=0;$('progressText').textContent='準備中…';alertText('')
 let w=new Worker('./worker.js',{type:'module'}),item={w,ready:false}
 m.w=w
 function finish(){
  currentLoad=null;loading=false;$('progressBox').hidden=true;query();renderBooks();persist();nextLoad()
 }
 function error(message){
  alertText(message,true)
  if(!item.ready){w.terminate();finish()}else closeBook(m.id)
 }
 w.onerror=()=>error('処理を続けられません。空きメモリを確認してください。')
 w.onmessage=({data:r})=>{
  if(r.type==='progress'){$('progress').value=r.p;$('progressText').textContent='索引作成 '+Math.round(100*r.p)+'%'}
  if(r.type==='error'){if(r.seq==null||r.seq===seq)error(r.message);return}
  if(r.type==='ready'){
   pool.get(m.id)?.w.terminate();pool.set(m.id,item);item.ready=true
   let i=bookList.findIndex(b=>b.id===m.id)
   if(i<0)bookList.push(r.meta);else bookList[i]=r.meta
   if(!r.saved)alertText('容量不足などで保存できませんでした。今回は閲覧できます。')
   else if(m.type!=='restore')alertText('定跡を読み込み、端末内に保存しました。')
   finish()
  }
  if(r.type==='result'&&r.seq===seq){item.result=r;pending.delete(m.id);collect()}
 }
 w.postMessage({type:m.type,id:m.id,file:m.file})
}
$('cancel').onclick=()=>{queue.length=0;currentLoad?.w.terminate();currentLoad=null;loading=false;$('progressBox').hidden=true;alertText('中止しました。');query();renderBooks();persist()}
function fmtSize(n){return (n/1e6).toFixed(2)+' MB'}
function renderBooks(){
 let root=$('bookList');root.replaceChildren()
 if(!bookList.length)root.append(el('p','定跡は未登録です。','muted'))
 for(let b of bookList){
  let x=el('article',null,'item'),actions=el('div',null,'quick'),on=pool.has(b.id)
  x.append(el('strong',(on?'✓ ':'')+b.name),el('p',fmtSize(b.size)+' ・ '+b.stats.records.toLocaleString()+'局面 ・ '+b.stats.edges.toLocaleString()+'手','muted'))
  if(b.fileText?.length){let d=el('details');d.append(el('summary','説明'),el('div',b.fileText.join('\n'),'annotation'));x.append(d)}
  if(b.extensions?.unknown)x.append(el('p','未確認フィールド '+b.extensions.unknown+'件','muted'))
  const action=(t,fn)=>{let a=el('button',t);a.onclick=async()=>{if(loading)return;try{await fn()}catch{alertText('保存領域を確認してください。')}};actions.append(a)}
  action(on?'無効化':'有効化',()=>on?closeBook(b.id):openBook({type:'restore',id:b.id}))
  action('最優先',()=>{bookList=[b,...bookList.filter(v=>v!==b)];query();persist();renderBooks()})
  action('索引再生成',()=>openBook({type:'rebuild',id:b.id}))
  action('索引のみ削除',async()=>{if(!confirm('索引を削除し、次回の有効化時に再作成しますか？'))return;let v=await get('books',b.id);delete v.index;await write('books',b.id,v);closeBook(b.id)})
  action('削除',async()=>{if(!confirm('端末内の登録と索引を削除しますか？元ファイルは残ります。'))return;await write('books',b.id);bookList=bookList.filter(v=>v!==b);closeBook(b.id)})
  x.append(actions);root.append(x)
 }
 navigator.storage?.estimate?.().then(e=>$('storageInfo').textContent='保存領域の空き（推定） '+fmtSize(e.quota-e.usage)).catch(()=>{})
}
function sources(rr,wrap){
 let d=el('details',null,'sources')
 d.append(el('summary',rr.length+'件 ・ '+rr.map(r=>(r.rev?'先後逆 ':'')+r.name).join(' / ')))
 for(let r of rr){
  d.append(el('strong',r.name+(r.rev?'（先後逆）':'（通常）')))
  d.append(el('p',r.db?'応手 '+r.reply+'　評価 '+r.value+'（基準不明・原値）　深さ '+r.depth+'　回数 '+r.count+'　回数比 '+(r.rate==null?'―':r.rate.toFixed(1)+'%'):'付加値 '+r.raw.join(',')+' ・ '+grades[grade([r],map())][0]))
  for(let t of r.after)d.append(el('div',t,'annotation'))
 }
 if(rr.some(r=>r.after.length))d.firstChild.textContent+=' ・ コメントあり'
 if(rr[0]?.db){const r=rr[0];wrap.append(el('small','応手 '+r.reply+'　評価 '+r.value+'　深さ '+r.depth+'　'+r.count+'回'))}wrap.append(d)
}




const twoNames={1:'歩兵',2:'香車',3:'桂馬',4:'銀将',5:'金将',6:'角行',7:'飛車',8:'玉将',33:'と金',34:'成香',35:'成桂',36:'成銀',38:'龍馬',39:'龍王'};
function piece(c){let x=el('span',null,'piece'+(Boolean(side(c))!==flip?' white':'')+(c&32?' promoted':''));if(settings.pieceStyle==='two'){x.classList.add('two');for(let ch of twoNames[c&47]||label(c))x.append(el('span',ch))}else x.textContent=label(c);return x}
function hand(root,s){root.replaceChildren(el('strong',s?'後手':'先手'));let any=false;for(let k of order){let n=pos().hand[s*8+k-1];if(!n)continue;any=true;let b=el('button',labels[k]+(n>1?'×'+n:''),'handpiece');b.dataset.side=s;b.dataset.kind=k;b.onpointerdown=e=>{if(!b.disabled)drag={drop:k,x:e.clientX,y:e.clientY}};b.disabled=s!==pos().turn;b.classList.toggle('selected',selection?.drop===k&&s===pos().turn);b.onclick=()=>{selection={drop:k};legalMoves=legal(pos(),selection);renderBoard()};root.append(b)}if(!any)root.append(el('span','持駒なし'))}
const visual=i=>flip?80-i:i;function renderBoard(){let p=pos(),board=$('board');board.replaceChildren();let last=cursor?moves[cursor-1]:null;for(let v=0;v<81;v++){let i=visual(v),c=p.board[i],b=el('button',null,'square');b.dataset.i=i;b.setAttribute('aria-label',`${9-i%9}${ranks[Math.floor(i/9)+1]} ${c?(side(c)?'後手':'先手')+label(c):'空き'}`);if(c)b.append(piece(c));if(settings.showLast&&last?.to===i)b.classList.add('last');if(selection?.from===i)b.classList.add('selected');if(settings.showLegal&&legalMoves.some(m=>m.to===i))b.classList.add('legal');board.append(b)}$('fileLabels').replaceChildren(...Array.from({length:9},(_,i)=>el('span',String(flip?i+1:9-i))));$('rankLabels').replaceChildren(...Array.from({length:9},(_,i)=>el('span',ranks[flip?9-i:i+1])));hand($('topHand'),flip?0:1);hand($('bottomHand'),flip?1:0);drawArrows()}
function requestArrows(){if(!arrowFrame)arrowFrame=requestAnimationFrame(()=>{arrowFrame=0;drawArrows()})}
function svgNode(tag,attrs={}){let n=document.createElementNS(ns,tag);for(let [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n}
function drawArrows(){let svg=$('arrows'),area=$('boardArea'),r=area.getBoundingClientRect(),br=$('board').getBoundingClientRect();svg.replaceChildren();for(let b of area.querySelectorAll('.handpiece.preview'))b.classList.remove('preview');if(!r.width||!r.height||!settings.showArrows)return;svg.setAttribute('viewBox',`0 0 ${r.width} ${r.height}`);let cell=br.width/9;const center=n=>{if(!n)return null;let a=n.getBoundingClientRect();return {x:a.left+a.width/2-r.left,y:a.top+a.height/2-r.top}};let specs=arrowSpecs(pos(),candidates,settings,preview),defs=svgNode('defs');svg.append(defs);for(let [idx,x] of specs.entries()){let m=x.m,src=m.drop?area.querySelector(`.handpiece[data-side="${pos().turn}"][data-kind="${m.drop}"]`):area.querySelector(`.square[data-i="${m.from}"]`),dst=area.querySelector(`.square[data-i="${m.to}"]`);if(!src||!dst)continue;let g=geometry(center(src),center(dst),x.shift,cell,!!m.drop);if(!g)continue;if(x.highlight&&m.drop)src.classList.add('preview');let width=Math.max(1,Math.min(8,Number(settings.arrowWidth)||3))*Math.max(.75,Math.min(1.4,cell/42))*(x.highlight?1.35:1),marker=svgNode('marker',{id:'head-'+idx,markerWidth:4,markerHeight:4,refX:3.7,refY:2,orient:'auto',markerUnits:'strokeWidth'});marker.append(svgNode('path',{d:'M0 0 L4 2 L0 4 Z',fill:x.color}));defs.append(marker);let group=svgNode('g',{'data-usi':x.u,'data-kind':x.kind,opacity:Math.max(.05,Math.min(1,x.opacity||.8))});let path=svgNode('path',{d:g.d,fill:'none',stroke:x.color,'stroke-width':width,'stroke-linecap':'round','marker-end':`url(#head-${idx})`});if(x.kind==='nonpromote')path.setAttribute('stroke-dasharray',`${width*2.3} ${width*1.5}`);group.append(path);if(x.label){let t=svgNode('text',{x:Math.max(16,Math.min(r.width-16,g.label.x)),y:Math.max(10,Math.min(r.height-10,g.label.y)),class:'arrowlabel','font-size':Math.max(10,Math.min(15,cell*.31)),'text-anchor':'middle','dominant-baseline':'central'});t.textContent=x.label;group.append(t)}svg.append(group)}}
if('ResizeObserver' in window)new ResizeObserver(requestArrows).observe($('boardArea'));window.addEventListener('resize',requestArrows);window.addEventListener('scroll',requestArrows,{passive:true});
function choose(i){let p=pos();if(selection){let opts=legalMoves.filter(m=>m.to===i);if(opts.length){if(opts.length===2){promotionChoices=opts;$('promotion').showModal()}else commit(opts[0]);return}}if(p.board[i]&&side(p.board[i])===p.turn){selection={from:i};legalMoves=legal(p,selection)}else{selection=null;legalMoves=[]}renderBoard()}
let drag=null;$('board').addEventListener('pointerdown',e=>{let b=e.target.closest('.square');if(!b)return;drag={i:+b.dataset.i,x:e.clientX,y:e.clientY};e.preventDefault()});window.addEventListener('pointerup',e=>{if(!drag)return;let a=drag;drag=null;let b=document.elementFromPoint(e.clientX,e.clientY)?.closest('.square');if(!b)return;let i=+b.dataset.i;if(a.drop){selection={drop:a.drop};legalMoves=legal(pos(),selection);choose(i);return}if(Math.hypot(a.x-e.clientX,a.y-e.clientY)>8&&a.i!==i&&pos().board[a.i]&&side(pos().board[a.i])===pos().turn){selection={from:a.i};legalMoves=legal(pos(),selection)}choose(i)});window.addEventListener('pointercancel',()=>drag=null);$('board').addEventListener('click',e=>{if(e.detail===0&&e.target.closest('.square'))choose(+e.target.closest('.square').dataset.i)});
function commit(m){prior=null;$('undoPV').hidden=true;if(cursor>=4096)return alertText('研究履歴は4096手までです。');let p=advance(pos(),m);if(!p){alertText(m.pass?'王手中はパスできません。':'その手は指せません。');return}positions=positions.slice(0,cursor+1);moves=moves.slice(0,cursor);moves.push(m);positions.push(p);cursor++;update()}$('promoteYes').onclick=()=>{$('promotion').close();commit(promotionChoices.find(x=>x.promote))};$('promoteNo').onclick=()=>{$('promotion').close();commit(promotionChoices.find(x=>!x.promote))};$('promoteCancel').onclick=()=>$('promotion').close();
function setPreview(u){preview=u;for(let b of $('candidates').querySelectorAll('.candidate'))b.classList.toggle('preview',b.dataset.usi===u&&settings.highlightArrow);drawArrows()}
function renderCandidates(){candidates=ordered(rawCandidates,records,map(),settings.bookSort,settings.bookFilter);renderAnnotations();let box=$('candidates');box.replaceChildren();$('candidateCount').textContent=candidates.length?candidates.length+'手':'';$('bookStatus').textContent=loading?'解析中':querying?'検索中':!active?'定跡未選択':matched?(rawCandidates.length?[...new Set(hits)].join('＋')+' 登録':'登録局面・候補なし'):'確認できる登録なし';if(!candidates.length)box.append(el('div',loading?'索引作成中…':querying?'検索中…':!active?'「定跡を開く」からSBK・DBを選択してください。':rawCandidates.length?'絞り込み条件に一致する手はありません。':'表示できる定跡手がありません。試験解析のため未登録とは断定できません。','empty'));for(let u of candidates){let m=parseUSI(u);if(!m)continue;let b=el('button',null,'candidate');b.dataset.usi=u;let g=grade(records[u],map());b.classList.add('grade-'+g);b.append(el('strong',candidateNotation(pos(),m)),el('em',grades[g][0]));let evaluated=engineRows.find(r=>r?.move===u);if(evaluated?.score!=null){b.append(el('em','検討 '+scoreText(evaluated)))}b.classList.toggle('preview',preview===u&&settings.highlightArrow);let timer=null,start=null,held=false,canceled=false;const stop=()=>{clearTimeout(timer);timer=null};b.addEventListener('pointerdown',e=>{if(e.button!==0)return;held=false;canceled=false;start=[e.clientX,e.clientY];timer=setTimeout(()=>{held=true;setPreview(u)},450)});b.addEventListener('pointermove',e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>9){stop();canceled=true}});for(let event of ['pointerup','pointercancel','pointerleave'])b.addEventListener(event,e=>{stop();if(start&&event!=='pointerup')canceled=true;start=null});b.addEventListener('contextmenu',e=>e.preventDefault());b.addEventListener('keydown',()=>{held=false;canceled=false});b.onclick=e=>{if(held||canceled){held=false;canceled=false;return}commit(m)};let wrap=el('div',null,'candidatewrap');wrap.append(b);let rr=records[u]||[];sources(rr,wrap);box.append(wrap)}}
function render(){let p=pos();$('turn').textContent=`${p.ply-1}手目・${p.turn?'後手':'先手'}番`+(moves.slice(0,cursor).some(m=>m.pass)?'・研究用パスあり':'');$('ply').max=moves.length;$('ply').value=cursor;$('plyLabel').textContent=`${cursor} / ${moves.length}`;for(let id of ['first','back'])$(id).disabled=cursor===0;for(let id of ['forward','last'])$(id).disabled=cursor===moves.length;renderBoard();renderCandidates();let h=$('history');h.replaceChildren();for(let i=0;i<=moves.length;i++){let b=el('button',i?`${positions[i-1].ply} ${display(positions[i-1],moves[i-1])}`:'開始');b.classList.toggle('selected',i===cursor);b.onclick=()=>{cursor=i;update()};h.append(b)}$('memo').value=memos[currentKey()]||''}
function setCursor(c){cursor=c;update()}$('first').onclick=()=>setCursor(0);$('back').onclick=()=>setCursor(Math.max(0,cursor-1));$('forward').onclick=()=>setCursor(Math.min(moves.length,cursor+1));$('last').onclick=()=>setCursor(moves.length);$('ply').oninput=e=>setCursor(+e.target.value);$('flip').onclick=()=>{flip=!flip;renderBoard();persist()};$('reset').onclick=()=>{if(moves.length&&!confirm('手順を消して平手初期局面に戻りますか？'))return;prior=null;$('undoPV').hidden=true;positions=[initial()];moves=[];cursor=0;update()};
$('openFiles').onclick=()=>page('books');for(let b of document.querySelectorAll('nav button'))b.onclick=()=>page(b.dataset.page);$('file').onchange=e=>{let files=[...e.target.files];e.target.value='';for(let f of files)openBook({type:'load',file:f,id:crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random(),name:f.name})};
$('pass').onclick=()=>commit({pass:true})
$('loadGame').onchange=async e=>{
 let f=e.target.files[0];e.target.value='';if(!f)return
 try{if(f.size>4194304)throw Error('棋譜は4MB以下にしてください。')
 let bytes=await f.arrayBuffer(),text
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('shift_jis').decode(bytes)}
 setMode('moves');$('paste').value=text;$('parse').click()
 }catch(e){$('parseError').textContent=e.message}
}

function setMode(m){mode=m;$('modeMoves').classList.toggle('selected',m==='moves');$('modePosition').classList.toggle('selected',m==='position');$('sourceMode').hidden=m!=='moves';$('sourceLabel').hidden=m!=='moves';$('paste').placeholder=m==='moves'?'▲２六歩 △８四歩…':'SFENまたはKIF盤面図';$('parseError').textContent=''}$('modeMoves').onclick=()=>setMode('moves');$('modePosition').onclick=()=>setMode('position');$('pasteMoves').onclick=()=>{setMode('moves');page('notation')};$('pastePosition').onclick=()=>{setMode('position');page('notation')};$('example').onclick=()=>{$('paste').value=mode==='moves'?'▲２六歩 △８四歩 ▲７六歩 △３四歩\n▲２二角成 △同銀':sfen(initial())};$('clipboard').onclick=async()=>{try{$('paste').value=await navigator.clipboard.readText()}catch{$('paste').focus();$('parseError').textContent='長押しして「ペースト」を選択してください。'}};
$('parse').onclick=()=>{try{let text=$('paste').value,sd=$('defaultSide').value,def=sd===''?undefined:+sd,warning='';if(mode==='position'){let p=parsePosition(text,def);positions=[p];moves=[];cursor=0}else{let method=$('sourceMode').value,g=parseGame(text,pos(),method,def,cursor?moves[cursor-1].to:undefined);if(method==='current'){positions=positions.slice(0,cursor+1).concat(g.positions.slice(1));moves=moves.slice(0,cursor).concat(g.moves)}else{positions=g.positions;moves=g.moves}cursor=moves.length;warning=g.warning}update();page('research');alertText(warning||'読み込みました。')}catch(e){$('parseError').textContent=e.message}};
function exportText(type){if(['ki2','kif'].includes(type)&&moves.slice(0,cursor).some(m=>m.pass))throw Error('パスを含む手順は設定からJSONで保存してください。');return type==='sfen'?sfen(pos()):type==='diagram'?diagram(pos()):type==='kif'?kif(positions,moves,cursor):ki2(positions,moves,cursor)}for(let b of document.querySelectorAll('[data-export]'))b.onclick=async()=>{try{let t=exportText(b.dataset.export);$('output').value=t;try{await navigator.clipboard.writeText(t);$('parseError').textContent='コピーしました。'}catch{$('output').focus();$('output').select();$('parseError').textContent='出力欄を長押ししてコピーしてください。'}}catch(e){$('parseError').textContent=e.message}};
function download(name,text,type){let url=URL.createObjectURL(new Blob([text],{type})),a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}$('saveKif').onclick=()=>{try{download('research.kif',exportText('kif'),'text/plain;charset=utf-8')}catch(e){$('parseError').textContent=e.message}}
$('favorite').onclick=()=>{let name=prompt('お気に入りの名前','研究局面 '+(pos().ply-1)+'手目');if(name===null)return;favs.push({id:Date.now()+'-'+Math.random(),name:name.slice(0,120)||'研究局面',sfen:sfen(pos())});persist();alertText('お気に入りを保存しました。')};$('saveMemo').onclick=()=>{let t=$('memo').value.slice(0,20000),k=currentKey();if(t)memos[k]=t;else delete memos[k];persist();alertText('局面メモを保存しました。')};
function renderFavs(){let f=$('favList'),m=$('memoList');f.replaceChildren();m.replaceChildren();if(!favs.length)f.append(el('p','お気に入りはありません。','muted'));for(let x of favs){let item=el('article',null,'item');item.append(el('strong',x.name),el('p',x.sfen,'muted'));let a=el('div',null,'quick');for(let [t,fn] of [['開く',()=>{positions=[parseSFEN(x.sfen)];moves=[];cursor=0;update();page('research')}],['名称変更',()=>{let n=prompt('新しい名前',x.name);if(n!==null){x.name=n.slice(0,120);persist();renderFavs()}}],['削除',()=>{favs=favs.filter(v=>v.id!==x.id);persist();renderFavs()}]]){let b=el('button',t);b.onclick=fn;a.append(b)}item.append(a);f.append(item)}for(let [k,v] of Object.entries(memos)){let item=el('article',null,'item'),b=el('button','局面を開く');b.onclick=()=>{positions=[parseSFEN(k+' 1')];moves=[];cursor=0;update();page('research')};item.append(el('p',v),b);m.append(item)}if(!Object.keys(memos).length)m.append(el('p','研究メモはありません。','muted'))}
$('copyError').onclick=async()=>{try{await navigator.clipboard.writeText(lastError);$('copyError').textContent='コピーしました'}catch{prompt('エラー詳細（長押しでコピー）',lastError)}};$('resetArrows').onclick=()=>{settings={...settings,...arrowDefaults,showArrows:true};preview=null;applySettings();renderBoard();renderCandidates();persist()};
for(let k of Object.keys(defaults))$(k).onchange=e=>{settings[k]=e.target.type==='checkbox'?e.target.checked:e.target.value;applySettings();renderEngine();if(k==="matchMode")query();renderCandidates();renderBoard();persist()};$('backup').onclick=()=>{let s=snapshot();delete s.bookList;delete s.enabled;delete s.activeId;download('sbk-research-backup.json',JSON.stringify({version:1,...s},null,2),'application/json')};$('restoreBackup').onchange=async e=>{let f=e.target.files[0];e.target.value='';if(!f)return;try{if(f.size>10*1024*1024)throw Error('バックアップが大きすぎます。');let a=JSON.parse(await f.text());if(a.version!==1||!Array.isArray(a.favs)||!a.memos||typeof a.memos!=='object'||a.favs.length>5000)throw Error('バックアップ形式が不正です。');let ff=a.favs.map(x=>{if(typeof x.name!=='string'||typeof x.sfen!=='string')throw Error('お気に入りが不正です。');return {id:String(x.id),name:x.name.slice(0,120),sfen:sfen(parseSFEN(x.sfen))}}),mm={};for(let [k,v] of Object.entries(a.memos)){if(typeof v!=='string')throw Error('メモが不正です。');mm[sfen(parseSFEN(k+' 1'),false)]=v.slice(0,20000)}if(!confirm('現在の研究履歴・お気に入り・メモをバックアップで置き換えますか？'))return;loadHistory(a.base,a.moves,a.cursor);favs=ff;memos=mm;update();alertText('研究データを復元しました。')}catch(e){alertText(e.message)}};

function renderAnnotations(){let description=active?.fileText||[];$('bookDescription').hidden=!description.length;$('bookDescriptionText').textContent=description.join('\n\n');$('currentComments').hidden=!comments.length;$('commentText').textContent=comments.map(c=>c.text).join('\n\n');let box=$('ribbonMap');box.replaceChildren();let pairs=[...new Set(Object.values(records).flatMap(rs=>rs.filter(r=>!r.db).map(r=>r.idBook+'|'+r.raw.join(','))))];if(!pairs.length)box.append(el('p','現在の局面に付加値はありません。','muted'));for(let pair of pairs){let [id,key]=pair.split('|');let lab=el('label',bookList.find(b=>b.id===id)?.name+' '+key),sel=el('select');for(let [id,[name]] of Object.entries(grades)){let option=el('option',name);option.value=id;sel.append(option)}sel.value=map()[id]?.[key]||'unknown';sel.onchange=()=>{if(!active)return;let target=ribbonMaps[id]||{};target[key]=sel.value;ribbonMaps[id]=target;renderCandidates();drawArrows();persist()};lab.append(sel);box.append(lab)}}
$('copyComment').onclick=async()=>{let t=$('commentText').textContent;try{await navigator.clipboard.writeText(t)}catch{prompt('長押しでコピー',t)}};
import {inspect} from './protocol.js'
let tools=[],graph=new Map(),prior=null
const chosen=k=>tools.find(t=>t.id===$(k).value)
function toolView(){
 for(let k of ['wasm','net']){
  let s=$(k);s.replaceChildren()
  for(let t of tools.filter(t=>t.kind===k)){
   let o=el('option',t.name+' ・ '+fmtSize(t.size));o.value=t.id;s.append(o)
  }
  if(settings[k+'Id'])s.value=settings[k+'Id']
  if(s.selectedIndex<0&&s.options.length)s.selectedIndex=0
 }
 const w=chosen('wasm'),n=chosen('net')
 $('compat').textContent=[w?.desc,n?.desc,...[w,n].filter(t=>t?.last).map(t=>t.name+' 最終使用 '+new Date(t.last).toLocaleString('ja-JP')),!n||!w?'未確認':n.ok?'構造一致（初期化未確認）':'構造不一致'].filter(Boolean).join('\n')
 $('toolNames').textContent=(w?.name||'探索部未設定')+' / '+(n?.name||'評価関数未設定')
 drawGraph()
}
async function initTools(){
 try{tools=await get('state','tools')||[];toolView()}catch{alertText('検討設定を復元できません。')}
}
for(let k of ['wasm','net']){
 let suffix=k==='net'?'Net':'Wasm'
 $(k).onchange=()=>{stopEngine();engineRows=[];renderEngine();settings[k+'Id']=$(k).value;toolView();persist()}
 $('add'+suffix).onchange=async e=>{
  let f=e.target.files[0];e.target.value='';if(!f)return
  try{
   stopEngine();let meta=await inspect(f,k),id=crypto.randomUUID()
   let name=prompt('表示名',f.name);if(name==null)return
   let next=[...tools,{id,name:name.trim()||f.name,size:f.size,kind:k,...meta}]
   await write('state',id,f);await write('state','tools',next);tools=next;settings[k+'Id']=id;toolView();$(k).onchange()
  }catch(e){$('compat').textContent='登録できません。'+e.message}
 }
 $('del'+suffix).onclick=async()=>{
  let t=chosen(k);if(!t||!confirm(t.name+' の登録を削除しますか？'))return
  try{stopEngine();await write('state',t.id);tools=tools.filter(a=>a!==t);await write('state','tools',tools);toolView();$(k).onchange()}catch{alertText('削除できませんでした。')}
 }
}
$('manage').onclick=()=>{page('settings');$('engineSettings').scrollIntoView()}
$('analysisTab').onclick=()=>{page('research');$('analysisPanel').open=true;$('analysisPanel').scrollIntoView()}
$('undoPV').onclick=()=>{if(prior){({positions,moves,cursor}=prior);prior=null;$('undoPV').hidden=true;update()}}
function scoreText(row){
 let sign=settings.basis==='black'&&pos().turn?-1:1,n=row.score*sign
 return (sign<0?({'≤':'≥','≥':'≤'}[row.bound]||''):row.bound)+(n>=0?'+':'−')+(row.mate?'詰':'')+(Number.isFinite(n)?Math.abs(n):'')
}
function renderEngine(){
 let root=$('engineRows');root.replaceChildren()
 for(let row of engineRows.filter(Boolean)){
  let b=el('button',row.multipv+'位 '+row.names[0]+' '+scoreText(row))
  b.onclick=()=>commit(parseUSI(row.move))
  let line=el('button',row.names.join(' '))
  line.onclick=()=>{
   if(!prior)prior={positions,moves,cursor}
   positions=positions.slice(0,cursor+1);moves=moves.slice(0,cursor)
   for(let u of row.pv){let m=parseUSI(u),p=apply(pos(),m);if(!p||cursor>=4096)break;positions.push(p);moves.push(m);cursor++}
   $('undoPV').hidden=false;update()
  }
  root.append(b,el('p','深さ '+(row.depth??'―')+' / '+(row.seldepth??'―')+' ・ '+(row.nodes??'―')+' nodes ・ '+(row.nps??'―')+' NPS ・ '+(row.time??'―')+' ms ・ Hash '+(row.hashfull??'―')+'‰','tiny'),line)
 }
 drawGraph()
}
function drawGraph(){
 let width=Math.max(280,20*moves.length+30),svg=svgNode('svg',{width,height:108}),limit=+$('range').value||1000
 svg.append(svgNode('line',{x1:0,y1:52,x2:width,y2:52,stroke:'currentColor',opacity:.4}))
 positions.forEach((p,i)=>{
  let row=graph.get(graphKey(p)),x=i*20+12
  if(i&&moves[i-1].pass){let mark=svgNode('text',{x:x-6,y:104,fill:'currentColor'});mark.textContent='P';svg.append(mark)}
  if(!row)return
  let y=52-42*Math.max(-1,Math.min(1,(p.turn?-1:1)*row.score/limit))
  let dot=svgNode('circle',{cx:x,cy:y,r:6,fill:row.mate?'#d56032':'var(--accent)'})
  dot.onclick=()=>setCursor(i);svg.append(dot)
 })
 $('graph').replaceChildren(svg)
}
function graphKey(p){return $('wasm').value+'|'+$('net').value+'|'+sfen(p,false)}
function stopEngine(){
 clearTimeout(engineTimer);engineId++
 if(engine){let w=engine;engine=null;w.postMessage({stop:true});setTimeout(()=>w.terminate(),150)}
 $('engineStatus').textContent='停止中'
}
async function startEngine(){
 stopEngine();let id=engineId,w=chosen('wasm'),n=chosen('net'),status=$('engineStatus')
 if(!w||!n?.ok||loading){status.textContent='対応する探索部と評価関数を設定し、索引作成後に開始してください。';return}
 engineRows=[];renderEngine();status.textContent='初期化中…'
 try{
  let [wasm,net]=await Promise.all([get('state',w.id),get('state',n.id)])
  if(id!==engineId)return
  engine=new Worker('./engine-worker.js',{type:'module'})
  function end(t){if(id===engineId){stopEngine();status.textContent=t}}
  engineTimer=setTimeout(()=>end('初期化がタイムアウトしました。'),30000)
  engine.onerror=()=>end('探索部を実行できません。')
  engine.onmessage=({data:d})=>{
   if(id!==engineId)return
   if(d.error||d.done){$('compat').textContent=d.error||'初期化成功';return end(d.error||'検討終了')}
   if(d.status){
    w.last=n.last=Date.now();write('state','tools',tools).catch(()=>{})
    clearTimeout(engineTimer);status.textContent=d.status;$('compat').textContent=d.status
    let ms=settings.eco?5000:settings.limit==='movetime'?+settings.engineTime+1500:0
    if(ms)engineTimer=setTimeout(()=>end('時間制限で停止しました。'),ms)
   }
   let r=d.row;if(!r)return
   let p=pos();r.names=[]
   for(let u of r.pv){let m=parseUSI(u),q=apply(p,m);if(!q)return;r.names.push(candidateNotation(p,m));p=q}
   r.move=r.pv[0];engineRows[r.multipv-1]=r
   if(r.multipv===1){graph.set(graphKey(pos()),r);if(graph.size>4096)graph.delete(graph.keys().next().value)}
   renderEngine();renderCandidates()
  }
  engine.postMessage({settings,wasm,net,sfen:sfen(pos())})
 }catch{stopEngine();status.textContent='ファイルを再登録してください。'}
}



$('engineStart').onclick=startEngine;$('engineStop').onclick=stopEngine;document.addEventListener('visibilitychange',()=>{if(document.hidden)stopEngine()});

async function boot(){try{let a=await get('state','main');if(a){settings={...defaults,...a.settings};ribbonMaps=a.ribbonMaps||{};favs=a.favs||[];memos=a.memos||{};bookList=a.bookList||[];flip=!!a.flip;if(settings.autoRestore)loadHistory(a.base,a.moves,a.cursor);if(settings.autoBook)for(let id of a.enabled||[a.activeId])if(bookList.some(b=>b.id===id))openBook({type:'restore',id})}
 let ids=await keys('books');for(let id of ids)if(!bookList.some(b=>b.id===id)){let r=await get('books',id);if(r?.meta)bookList.push(r.meta)}bookList=bookList.filter(b=>ids.includes(b.id));}catch(e){alertText('保存済みデータを復元できませんでした。新規研究を開始できます。')}ready=true;initTools();applySettings();render();if(!loading)persist()}
boot();let registration=null;function showUpdate(){if(registration?.waiting&&navigator.serviceWorker.controller)$('updateStatus').textContent='新版の準備が完了しました。ホーム画面版とSafariの同じアプリをすべて閉じて、開き直してください。';else if(registration?.installing)$('updateStatus').textContent='更新ファイルを取得中です。';else $('updateStatus').textContent='利用可能な更新はありません。'}
$('checkUpdate').onclick=async()=>{try{if(!registration)throw Error('HTTPSでアプリを開いてください。');await registration.update();showUpdate()}catch(e){$('updateStatus').textContent='更新を確認できませんでした。接続と配信先を確認してください。'}};
if('serviceWorker' in navigator&&window.isSecureContext){navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(async reg=>{registration=reg;reg.addEventListener('updatefound',()=>{reg.installing?.addEventListener('statechange',showUpdate);showUpdate()});await navigator.serviceWorker.ready;let check=()=>{$('offline').textContent=navigator.serviceWorker.controller?'オフライン準備完了':'準備完了：ホーム画面から再起動してください。';if(reg.waiting)showUpdate()};check();navigator.serviceWorker.addEventListener('controllerchange',check);if(reg.waiting)showUpdate()}).catch(()=>{$('offline').textContent='オフライン準備失敗：HTTPSで開き直してください。'})}else $('offline').textContent='HTTPSが必要です。オフライン起動は未準備';