import {inCheck,apply,usi,parseUSI,notation} from './core.js'
export function reverse(p){
 return {...p,turn:1-p.turn,board:p.board.map((_,i)=>p.board[80-i]?p.board[80-i]^16:0),hand:p.hand.map((_,i)=>p.hand[i^8])}
}
export const invert=m=>({...m,to:80-m.to,...m.drop?{}:{from:80-m.from}})
export const advance=(p,m)=>m?.pass?(inCheck(p,p.turn)?null:{...p,turn:1-p.turn,ply:p.ply+1}):apply(p,m)
export const encode=m=>m.pass?'pass':usi(m)
export const display=(p,m)=>m.pass?(p.turn?'△':'▲')+'パス':notation(p,m)
export async function lookup(book,p,mode){
 let records={},comments=[],hits=[]
 for(let rev of [false,true]){
  if(mode===(rev?'normal':'reverse'))continue
  let result=await book.query(rev?reverse(p):p)
  if(result.matched)hits.push(rev?'先後逆':'通常')
  for(let c of result.comments||[])comments.push({...c,rev})
  for(let u of result.moves){
   let m=parseUSI(u);if(!m)continue
   if(rev)m=invert(m)
   let next=apply(p,m);if(!next)continue
   for(let r of result.records[u]){
    let reply=r.reply&&parseUSI(r.reply)
    if(reply&&rev)reply=invert(reply)
    ;(records[usi(m)]??=[]).push({...r,rev,reply:reply&&apply(next,reply)?notation(next,reply):'―'})
   }
  }
 }
 return {records,comments,hits}
}
