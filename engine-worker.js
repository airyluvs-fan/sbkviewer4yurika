import {inspect,info} from './protocol.js'
let api,ptr,phase='idle',settings,position,options={},calls=0
function command(text){
 let bytes=new TextEncoder().encode(text)
 if(bytes.length>8192)throw Error('指示が長すぎます。')
 new Uint8Array(api.memory.buffer,ptr,bytes.length).set(bytes)
 api.command(ptr,bytes.length)
}
function receive(text){
 if(phase==='done')return
 const m=/^option name (Threads|USI_Hash|Hash|MultiPV) type spin .*min (\d+) max (\d+)/.exec(text)
 if(m&&phase==='usi')options[m[1]]=[+m[2],+m[3]]
 if(text==='usiok'&&phase==='usi'){
  phase='ready'
  for(let [key,[min,max]] of Object.entries(options)){
   let value=Number(key==='MultiPV'?settings.enginePV:key==='Threads'?1:settings.hashMB)
   if(min<=value&&value<=max)command('setoption name '+key+' value '+value)
  }
  command('isready')
 }else if(text==='readyok'&&phase==='ready'){
  phase='go';postMessage({status:'初期化成功 ・ 検討中'})
  command('usinewgame');command('position sfen '+position)
  let k=settings.limit,v=Number(k==='movetime'?settings.engineTime:settings[k])
  command('go '+(k==='infinite'?'infinite':k+' '+(Number.isSafeInteger(v)&&v>0?v:1)))
 }else if(phase==='go'){
  if(text.startsWith('bestmove ')){phase='done';postMessage({done:true});command('quit')}
  else {let row=info(text);if(row)postMessage({row})}
 }
}
function fail(e){phase='done';postMessage({error:'検討を終了しました。'+e.message})}
self.onmessage=async({data:m})=>{
 try{
  if(m.stop){if(phase==='go')command('stop');return}
  settings=m.settings;position=m.sfen
  if(!(await inspect(m.net,'net')).ok)throw Error('評価関数の構造が一致しません。')
  await inspect(m.wasm,'wasm')
  const {instance}=await WebAssembly.instantiate(await m.wasm.arrayBuffer(),{sbk:{line:(p,n)=>{
   if(!api||n<0||n>32768||++calls>100000)throw Error('探索部の出力が不正です。')
   let line=new TextDecoder().decode(new Uint8Array(api.memory.buffer,p,n)).trim()
   queueMicrotask(()=>{try{receive(line)}catch(e){fail(e)}})
  }}})
  api=instance.exports
  if(api.sbk_v1_sfnnwop1536()!==1)throw Error('接続仕様が一致しません。')
  let base=api.alloc(m.net.size)
  if(base<=0||base+m.net.size>api.memory.buffer.byteLength)throw Error('メモリが不足しています。')
  for(let i=0;i<m.net.size;i+=1048576){
   let b=await m.net.slice(i,i+1048576).arrayBuffer()
   new Uint8Array(api.memory.buffer,base+i,b.byteLength).set(new Uint8Array(b))
  }
  if(api.load_nnue(base,m.net.size)!==1)throw Error('評価関数の初期化に失敗しました。')
  ptr=api.alloc(8192);if(ptr<=0)throw Error('メモリ不足です。')
  phase='usi';command('usi')
 }catch(e){fail(e)}
}
