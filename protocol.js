export const network='ModelType=SFNNWithoutPsqt;Features=HalfKA_hm(Friend)[73305->1536x2],Network=AffineTransform[1<-32](ClippedReLU[32](AffineTransform[32<-15](ClippedReLU[15](AffineTransform[15<-3072](InputSlice[3072(0:3072)]))))){LayerStack=9}'
export async function inspect(file,kind){
 let b=await file.slice(0,4108).arrayBuffer(),v=new DataView(b)
 if(b.byteLength<12)throw Error('ファイルが短すぎます。')
 if(v.getUint16(0)===0x4d5a)throw Error('Windows用の実行ファイルです。iPhoneでは対応するWebAssembly版が必要です。')
 if(kind==='net'){
  let n=v.getUint32(8,true)
  if(!n||n>4096||file.size<=12+n||file.size>536870912)throw Error('評価関数の長さを確認してください。')
  let desc=new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(b,12,n))
  if(!desc.startsWith('ModelType='))throw Error('未対応の評価関数です。')
  return {desc,ok:desc===network&&file.size===112887658&&v.getUint32(0,true)===0x7af32f16&&v.getUint32(4,true)===0x3c203b32}
 }
 if(file.size>67108864||v.getUint32(0)!==0x0061736d)throw Error('対応するWASM（64MiB以下）を選んでください。')
 let mod=await WebAssembly.compile(await file.arrayBuffer()),names=WebAssembly.Module.exports(mod)
 if(WebAssembly.Module.imports(mod).some(x=>x.module!=='sbk'||x.name!=='line'||x.kind!=='function')||!['memory','sbk_v1_sfnnwop1536','alloc','load_nnue','command'].every(n=>names.some(x=>x.name===n&&x.kind===(n==='memory'?'memory':'function'))))throw Error('SBK-USI 1 の入出力に対応していません。')
 return {desc:'SBK-USI 1 / SFNNwoP1536',ok:true}
}
export function info(line){
 let a=line.split(/\s+/),i=a.indexOf('score'),j=a.indexOf('pv')
 if(a[0]!=='info'||a[1]==='string'||i<0||j<0||!['cp','mate'].includes(a[i+1]))return
 let mate=a[i+1]==='mate',v=a[i+2]
 if(!/^[+-]?\d+$/.test(v)&&!(mate&&['+','-'].includes(v)))return
 let row={mate,score:mate&&['+','-'].includes(v)?(v==='+'?Infinity:-Infinity):Number(v),bound:a.includes('lowerbound')?'≥':a.includes('upperbound')?'≤':'',pv:a.slice(j+1,j+257),multipv:1}
 for(let k of ['multipv','time','nps','nodes','hashfull','depth','seldepth']){
  let t=a.indexOf(k);if(t>=0&&Number.isSafeInteger(+a[t+1]))row[k]=+a[t+1]
 }
 if(row.multipv>0&&row.multipv<=5&&row.pv.length)return row
}
