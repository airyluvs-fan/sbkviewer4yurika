import {parseSFEN,parseUSI,apply,hash,same} from './core.js'
const header='#YANEURAOU-DB2016 1.00'
const position=s=>parseSFEN(s.trim().replace(/\s0$/,' 1'))
function entry(line,p){
 const a=line.trim().split(/\s+/),[u,reply,value,depth,count]=a
 if(a.length!==5||!a.slice(2).every(x=>/^[+-]?\d+$/.test(x)&&Number.isSafeInteger(+x))||+count<0)throw Error('DBの数値または列数が不正です。')
 const q=apply(p,parseUSI(u))
 if(!q||reply!=='none'&&!apply(q,parseUSI(reply)))throw Error('DBの指し手または応手が不正です。')
 return {u,reply:reply==='none'?null:reply,value:+value,depth:+depth,count:+count,after:[],raw:[],db:true}
}
export async function indexDB(file,progress=()=>{}){
 if(file.size>0xffffffff)throw Error('DBは4GiB未満にしてください。')
 let n=0,edges=0,lines=0,p,start=0,tail='',offset=0
 const pages=[],dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
 function line(s,at){
  if(++lines===1){if(s.replace(/^\uFEFF/,'').trim()!==header)throw Error('DBの形式が未対応です。');return}
  if(!s.trim())return
  if(s.startsWith('sfen ')){
   if(n>=8000000)throw Error('DBの局面が800万件を超えました。')
   p=position(s);start=at
   if(!(n%65536))pages.push(new Uint32Array(131072))
   let a=pages.at(-1),i=(n%65536)*2;a[i]=hash(p);a[i+1]=at;n++
  }else{
   if(!p||at-start>131072)throw Error('DBの局面の区切りが不正です。')
   entry(s,p);edges++
  }
 }
 for(let i=0;i<file.size;i+=524288){
  const bytes=new Uint8Array(await file.slice(i,i+524288).arrayBuffer())
  let from=0
  for(let j=0;j<bytes.length;j++)if(bytes[j]===10){
   let s=tail+dec.decode(bytes.subarray(from,j));tail='';line(s,offset);offset=i+j+1;from=j+1
  }
  tail+=dec.decode(bytes.subarray(from));if(tail.length>4096)throw Error('DBの行が長すぎます。')
  progress(.94*Math.min(1,(i+bytes.length)/file.size))
 }
 if(tail)line(tail,offset)
 if(!n||!edges)throw Error('定跡手がありません。')
 const field=(id,k)=>pages[id>>>16][(id&65535)*2+k]
 const order=new Uint32Array(n);for(let i=0;i<n;i++)order[i]=i
 order.sort((a,b)=>field(a,0)-field(b,0)||a-b)
 return {version:'db1',pages,order,stats:{records:n,edges}}
}
export class DBBook{
 constructor(file,index){this.file=file;this.index=index}
 async query(p){
  const {pages,order}=this.index,n=order.length,h=hash(p)
  const field=(id,k)=>pages[id>>>16][(id&65535)*2+k]
  let l=0,r=n,records={},matched=false,seen=0
  while(l<r){let mid=(l+r)>>>1;if(field(order[mid],0)<h)l=mid+1;else r=mid}
  for(;l<n&&field(order[l],0)===h;l++){
   let id=order[l],start=field(id,1),end=id+1<n?field(id+1,1):this.file.size
   if(end-start>262144||++seen>1024)throw Error('同じ局面のデータが大きすぎます。')
   let [s,...rows]=(await this.file.slice(start,end).text()).trim().split('\n')
   if(!same(position(s),p))continue
   matched=true;let list=rows.filter(x=>x.trim()).map(x=>entry(x,p)),total=list.reduce((a,x)=>a+x.count,0)
   for(let x of list)(records[x.u]??=[]).push({...x,rate:total&&Number.isSafeInteger(total)?100*x.count/total:null})
  }
  return {matched,moves:Object.keys(records),records,comments:[]}
 }
}
