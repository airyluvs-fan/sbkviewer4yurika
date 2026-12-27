import {build,Book,readFile,VERSION} from './book.js'
import {parseSFEN} from './core.js'
import {get,write} from './storage.js'
import {indexDB,DBBook} from './dbbook.js'
import {lookup} from './study.js'
let book
const send=(type,data={})=>postMessage({type,...data})
self.onmessage=async({data:m})=>{
 try{
  if(m.type==='query'){send('result',{seq:m.seq,...await lookup(book,parseSFEN(m.sfen),m.mode)});return}
  let stored=m.file?null:await get('books',m.id),file=m.file||stored?.file
  if(!file)throw Error('ファイルをもう一度選んでください。')
  let db=(await file.slice(0,32).text()).startsWith('#YANEURAOU-DB'),idx=m.type==='restore'&&stored?.index
  let reuse=idx?.version===(db?'db1':VERSION),progress=p=>send('progress',{p})
  if(db){
   if(!reuse)idx=await indexDB(file,progress)
   book=new DBBook(file,idx)
  }else{
   let bytes=await readFile(file)
   if(!reuse)idx=build(bytes,progress)
   book=new Book(bytes,idx)
  }
  let meta={id:m.id,name:file.name||stored?.meta?.name||'定跡',size:file.size,stats:idx.stats,extensions:idx.extensions,fileText:idx.fileText,db}
  let saved=true
  if(!reuse)try{await write('books',m.id,{file,index:idx,meta})}catch{saved=false}
  send('ready',{meta,saved})
 }catch(e){send('error',{seq:m.seq,message:e.message||'読み込みに失敗しました。'})}
}
