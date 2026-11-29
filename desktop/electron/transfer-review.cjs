// Explains why each deposit and withdrawal was or was not linked to another connected
// account, using the same rules and results as the cost projection. Read-only: histories,
// balances and costs are never changed here.
const {project,matchTransfers,transferRows,transferMismatch,sentQuantity,hash,byHash,FIAT}=require('./portfolio-ledger.cjs');
const {projectionScope,holdingLots}=require('./connections-view.cjs');
// Rules checked after the account, in matching order. A later rule means the other
// record came closer to being linked, so it is the more useful explanation.
const RULES=['asset','network','time','quantity'];
const empty=()=>({applied:false,rows:[],counts:{linked:0,review:0,external:0}});
function closest(row,others,mismatch){
 let best=null,rank=-1;
 for(const other of others){const r=RULES.indexOf(mismatch(other));if(r>rank||best&&r===rank&&Math.abs(other.time-row.time)<Math.abs(best.time-row.time)){best=other;rank=r;}}
 // A missing date fails the seven-day rule, but saying the records are far apart would be wrong.
 const reason=RULES[rank]==='time'&&!(Number.isFinite(row.time)&&Number.isFinite(best.time))?'date':RULES[rank];
 return{counterpart:best,reason};
}
function reviewTransfers(connections){
 const scope=Array.isArray(connections)?projectionScope(connections):null;
 if(!scope)return empty();
 const byId=new Map(scope.filter(c=>!c.sandbox).map(c=>[c.id,c])),projection=project(scope),details=projection.eventDetails,notes=new Map();
 const rows=transferRows(scope),ins=rows.filter(m=>m.delta>0),outs=rows.filter(m=>m.delta<0),insByHash=byHash(ins),outsByHash=byHash(outs);
 const links=matchTransfers(scope),outlinks=new Map([...links.values()].map(l=>[l.from.key,l]));
 const side=m=>({key:m.key,connectionId:m.cid,account:m.label,asset:m.asset,quantity:Math.abs(m.delta),netQuantity:m.delta>0?m.delta:sentQuantity(m),time:m.time,network:typeof m.network==='string'?m.network:''});
 // What the cost projection did with the record, so the text never contradicts Holdings.
 function effect(m,link){
  const moved=link&&details[link.to.key];if(moved?.matchedTransfer)return 'moves-'+moved.verifiedCost;
  if(m.delta<0)return 'leaves';
  const d=details[m.key];if(!d?.external)return null;
  return FIAT.has(m.asset)?'cash':d.entryValueUSD==null?'unpriced':'entry';
 }
 // Holdings costs a balance from these results only while it matches the imported history and no
 // purchase details entered by hand replace them. Say so on deposits when the account's balance is shown differently.
 function holdings(m){
  const c=byId.get(m.cid);if(m.delta<0||!c?.included)return null;
  const id=c.id+'|'+m.asset;
  if(!notes.has(id)){
   // Holdings lists only balances that are not zero, so an asset the account no longer holds needs no note.
   const held=(c.balances||[]).some(b=>b.asset===m.asset&&b.quantity!==0),{match,manualCost}=holdingLots(c,m.asset,projection.allocations[c.id]||{});
   notes.set(id,!held||!match?null:manualCost?'manual':!match.matched?'unmatched':match.mode!=='portfolio'?'history':null);
  }
  return notes.get(id);
 }
 function row(m,counterpart,status,reason,link){
  const kind=effect(m,status==='linked'?link:null);
  return{...side(m),included:!!byId.get(m.cid)?.included,direction:m.delta>0?'deposit':'withdrawal',fee:Number.isFinite(m.fee)?m.fee:0,status,reason,counterpart:counterpart?side(counterpart):null,
   effect:kind,entryValueUSD:kind==='entry'?details[m.key].entryValueUSD:null,holdings:holdings(m)};
 }
 function explain(m,others,link,mismatch,several,shared){
  if(link){
   const partner=m.delta>0?link.from:link.to;
   // A link moves cost only when the withdrawal had a balance to move, which a tiny amount may not.
   return details[link.to.key]?.matchedTransfer?row(m,partner,'linked','matched',link):row(m,partner,'review','unapplied');
  }
  if(!hash(m.txid))return row(m,null,'external','no-hash');
  const same=(others.get(hash(m.txid))||[]).filter(o=>o.cid!==m.cid);
  if(!same.length)return row(m,null,'external','no-counterpart');
  const fits=same.filter(o=>!mismatch(o));
  // Matching needs exactly one candidate on both sides, so any extra fit blocks the link.
  if(fits.length>1)return row(m,null,'review',several);
  if(fits.length===1)return row(m,fits[0],'review',shared);
  const near=closest(m,same,mismatch);return row(m,near.counterpart,'review',near.reason);
 }
 const all=[
  ...ins.map(d=>explain(d,outsByHash,links.get(d.key),o=>transferMismatch(o,d),'several-withdrawals','shared-withdrawal')),
  ...outs.map(w=>explain(w,insByHash,outlinks.get(w.key),d=>transferMismatch(w,d),'several-deposits','shared-deposit'))
 ];
 // The projection handles each record key once, so a repeated record is listed once too.
 const seen=new Set(),out=all.filter(r=>!seen.has(r.key)&&seen.add(r.key)).sort((a,b)=>(b.time||0)-(a.time||0)||a.key.localeCompare(b.key));
 const counts={linked:0,review:0,external:0};for(const r of out)counts[r.status]++;
 return{applied:true,rows:out,counts};
}
module.exports={reviewTransfers};
