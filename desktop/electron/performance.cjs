// Cash-flow adjusted observations, not a reconstructed tax or exchange statement.
const {unitUSD}=require('./domain.cjs');
const {flow,fees}=require('./transaction-ledger.cjs');
const {usdPrice,matchTransfers}=require('./portfolio-ledger.cjs');
const {dayResult,gain}=require('./performance-period.cjs');
const DAY=86400000,REPORTS=['USD','TRY','GBP','EUR'];
const assetKey=h=>['stock','etf','fund'].includes(h.type)?`${h.type}:${h.securityId||h.asset}`:`${h.type}:${h.asset}`;
const sourceKey=h=>h.connectionId||'manual:'+h.id;
const positionKey=h=>sourceKey(h)+'|'+assetKey(h);
const near=(a,b)=>Math.abs(a-b)<=Math.max(1e-8,Math.abs(a)*1e-7,Math.abs(b)*1e-7);
function observation(holdings,market,now=Date.now(),accountIds){
 const entries={};
 for(const h of holdings.filter(h=>!h.excluded)){
  const k=positionKey(h),u=unitUSD(h,market),old=entries[k];
  if(old){old.quantity+=h.quantity;old.valueUSD=u==null||old.valueUSD==null?null:old.valueUSD+u*h.quantity;}
  else entries[k]={key:k,assetKey:assetKey(h),asset:h.asset,type:h.type,name:h.name||h.asset,source:sourceKey(h),label:h.sourceLabel||h.location||'Manual',manual:!h.connected,quantity:h.quantity,unitUSD:u,valueUSD:u==null?null:u*h.quantity};
 }
 return{time:now,day:new Date(now).toISOString().slice(0,10),entries,accountIds:accountIds||[...new Set(Object.values(entries).filter(e=>!e.manual).map(e=>e.source))],fx:{USD:1,...market.fx}};
}
function empty(){return{version:1,baseline:null,closes:{},adjustments:[]}}
function record(book,sample){
 const b=structuredClone(book||empty());if(!b.baseline){b.baseline=sample;b.closes[sample.day]=sample;return b}
 const prior=Object.values(b.closes).sort((a,z)=>z.time-a.time)[0]||b.baseline;
 if(sample.time<=prior.time)return b;
 const beforeSources=new Set(prior.accountIds),afterSources=new Set(sample.accountIds);
 for(const k of new Set([...Object.keys(prior.entries),...Object.keys(sample.entries)])){
  const p=prior.entries[k],n=sample.entries[k],e=n||p,delta=(n?.quantity||0)-(p?.quantity||0);
  if(!delta)continue;
  // Adding, editing or excluding a holding/account changes the tracking boundary.
  if(e.manual||!beforeSources.has(e.source)||!afterSources.has(e.source)){
   const unit=n?.unitUSD??p?.unitUSD;
   b.adjustments.push({key:k,assetKey:e.assetKey,time:sample.time,quantity:delta,usd:unit==null?null:delta*unit,fx:sample.fx,reason:e.manual?'Manual edit':'Tracking boundary'});
  }
 }
 b.closes[sample.day]=sample;
 const keys=Object.keys(b.closes).sort();if(keys.length>731){const removed=keys.slice(0,-731);b.baseline=b.closes[removed.at(-1)];for(const k of removed)delete b.closes[k];b.adjustments=b.adjustments.filter(x=>x.time>b.baseline.time)}
 return b;
}
function historicalRate(c,currency,time){if(currency==='USD')return 1;const day=new Date(time).toISOString().slice(0,10);const fx=c.history?.fx?.['USD:'+day]?.rates?.[currency];return Number.isFinite(fx)&&fx>0?fx:null}
function feeLedger(connections){
 const out=[];
 for(const c of connections.filter(c=>!c.sandbox)){
  for(const e of c.history?.events||[]){
   const fs=e.reportedFee>0&&e.feeIncluded?[{asset:e.feeAsset,amount:e.reportedFee}]:fees(e);
   fs.forEach((f,i)=>{if(!(f.amount>0))return;const p=usdPrice(c,f.asset,e.time);out.push({id:c.id+':trade:'+e.id+':'+i,time:e.time,source:c.label,asset:f.asset,amount:f.amount,usd:p==null?null:p*f.amount,kind:f.name||(/convert/i.test(e.source)||!['USD','TRY','GBP','EUR'].includes(e.quote)?'Conversion':'Trade'),included:!!e.feeIncluded,estimated:!['USD','TRY','GBP','EUR'].includes(f.asset),reference:e.id})});
  }
  for(const m of c.history?.movements||[])if(m.fee>0){const a=m.feeAsset||m.asset,p=usdPrice(c,a,m.time);out.push({id:c.id+':funding:'+m.id,time:m.time,source:c.label,asset:a,amount:m.fee,usd:p==null?null:p*m.fee,kind:m.source==='Fee'?'Account fee':m.delta<0?'Withdrawal':'Deposit',included:true,estimated:!['USD','TRY','GBP','EUR'].includes(a),reference:m.id})}
 }
 return [...new Map(out.map(e=>[e.id,e])).values()].sort((a,b)=>b.time-a.time);
}
function interval(start,end,connections,adjustments,currency='USD'){
 const rows={},changedSources=new Set(),startSources=new Set(start.accountIds),endSources=new Set(end.accountIds);
 for(const s of new Set([...startSources,...endSources]))if(startSources.has(s)!==endSources.has(s))changedSources.add(s);
 // A tracking adjustment knows only the key of what it changed, a record also its name.
 const ensure=(key,meta)=>Object.assign(rows[key]||(rows[key]={key,flow:0,quantityFlow:0,received:0,spent:0,issues:[]}),meta);
 const change=(key,quantity,meta)=>{const r=ensure(key,meta);r.quantityFlow+=quantity;if(quantity>0)r.received+=quantity;else r.spent-=quantity};
 // Money that moved from one asset to another, or into or out of the portfolio, which null stands for.
 // Without a price neither side has a result of its own. The two sides of a transfer share its key.
 const moves=[],pay=(time,from,to,usd,rate,transfer)=>{
  const value=usd==null||usd!==0&&rate==null?null:usd*(rate||1);
  for(const[key,sign]of[[from,-1],[to,1]])if(key){if(value==null)rows[key].issues.push('Missing historical flow price');else rows[key].flow+=sign*value}
  if(value!==0)moves.push({time,from,to,value,transfer});
 };
 const within=t=>t>start.time&&t<=end.time,tracking=adjustments.filter(a=>within(a.time)),switched=new Map();
 for(const a of tracking){
  // Something added before its price was known counts from the price at the close, and something removed until the
  // one at the close before. Neither is a trade, so no money was made or lost in between.
  const known=a.usd!=null&&a.fx?.[currency]>0,close=end.entries[a.key]?end:start,unit=close.entries[a.key]?.unitUSD,usd=known?a.usd:unit==null?null:a.quantity*unit,out=a.quantity<0;
  ensure(a.key).quantityFlow+=a.quantity;pay(a.time,out?a.key:null,out?null:a.key,usd==null?null:Math.abs(usd),(known?a:close).fx?.[currency]);
  const id=a.key.split('|')[0];switched.set(id,(switched.get(id)||new Set()).add(a.time));
 }
 // The records of an account count from the observation that added it until the one that left it out, as its balance
 // did. An account that was empty at that moment left no trace of it, and then all its records count.
 const tracked=(id,time)=>{const times=[...(switched.get(id)||[])],after=n=>startSources.has(id)!==(n%2===1);return after(times.length)!==endSources.has(id)||after(times.filter(t=>t<time).length)};
 const active=connections.filter(c=>!c.sandbox&&(startSources.has(c.id)||endSources.has(c.id))),links=matchTransfers(active),byId=new Map(active.map(c=>[c.id,c]));
 const sent=new Map([...links.values()].map(l=>[l.from.key,l]));
 for(const c of active){
  const kind=a=>c.balances?.find(b=>b.asset===a)?.type||c.history?.events?.find(e=>e.base===a&&e.assetType)?.assetType||(['USD','TRY','GBP','EUR','CHF','CAD','AUD','JPY'].includes(a)?'cash':'crypto');
  const key=a=>c.id+'|'+kind(a)+':'+a;
  const meta=a=>({assetKey:kind(a)+':'+a,asset:a,name:a,type:kind(a),label:c.label});
  for(const e of c.history?.events||[]){if(!within(e.time)||!tracked(c.id,e.time))continue;const f=flow(e),p=usdPrice(c,e.quote,e.time),v=p==null?null:e.paid*p,rate=historicalRate(c,currency,e.time);
   // Equal opposite gross trade flows cancel at portfolio level. Fees reduce NAV.
   change(key(f.outgoing),-f.debit,meta(f.outgoing));change(key(f.incoming),f.credit,meta(f.incoming));pay(e.time,key(f.outgoing),key(f.incoming),v,rate);
   for(const fee of fees(e))if(fee.amount>0){if(fee.asset!==f.outgoing&&fee.asset!==f.incoming)change(key(fee.asset),-fee.amount,meta(fee.asset));if(fee.asset!==e.base){const fp=usdPrice(c,fee.asset,e.time);pay(e.time,key(fee.asset),key(e.base),fp==null?null:fp*fee.amount,rate);}}
  }
  for(const m of c.history?.movements||[]){if(!within(m.time)||!tracked(c.id,m.time))continue;const link=links.get(c.id+':'+m.id),origin=link&&tracked(link.from.cid,link.from.time)?byId.get(link.from.cid):null,time=origin?link.from.time:m.time,p=usdPrice(origin||c,m.asset,time),income=/reward|staking|interest|dividend|earn/i.test(m.source||''),principal=m.delta<0?(m.netQuantity??Math.max(0,-m.delta-(m.fee||0))):m.delta+(m.fee||0);const dividend=m.source==='Dividend'&&m.security&&m.delta>0,rate=historicalRate(origin||c,currency,time),usd=q=>p==null?null:q*p;
   change(key(m.asset),m.delta,meta(m.asset));
   // Income is a gain, a dividend is a gain of its security, and any other movement is money in or out.
   if(dividend){change(key(m.security),0,meta(m.security));pay(m.time,key(m.security),key(m.asset),usd(m.delta),rate)}
   else if(!income)pay(m.time,m.delta<0?key(m.asset):null,m.delta<0?null:key(m.asset),usd(m.delta&&principal),rate,(link||sent.get(c.id+':'+m.id))?.to.key);}
 }
 const sf=start.fx?.[currency],ef=end.fx?.[currency];
 for(const k of new Set([...Object.keys(start.entries),...Object.keys(end.entries),...Object.keys(rows)])){
  const s=start.entries[k],e=end.entries[k],meta=e||s||rows[k];if(!meta?.assetKey){delete rows[k];continue}
  const r=ensure(k),id=meta.source||k.split('|')[0],account=changedSources.has(id)?null:byId.get(id);if(account?.history?.complete===false)r.issues.push('Transaction history is incomplete');if(account?.history?.corporateActions?.some(a=>a.asset===meta.asset&&within(a.time)))r.issues.push('Corporate action needs reconciliation');Object.assign(r,{assetKey:meta.assetKey,asset:meta.asset,name:meta.name,type:meta.type,source:meta.label});
  r.opening=s?s.valueUSD==null||!sf?null:s.valueUSD*sf:0;r.closing=e?e.valueUSD==null||!ef?null:e.valueUSD*ef:0;
  // A trade just before a close can reach the balance after it, so a period result needs the size of the
  // difference and how much of it can be a record of this day that the balance does not show yet.
  const expected=(s?.quantity||0)+r.quantityFlow,actual=e?.quantity||0,difference=actual-expected;
  if(!near(expected,actual)){r.issues.push('Unexplained quantity change');r.unexplained={position:k,quantity:difference,recorded:Math.min(Math.abs(difference),difference<0?r.received:r.spent),scale:Math.max(Math.abs(expected),Math.abs(actual))}}
  if(r.opening==null||r.closing==null)r.issues.push('Missing valuation');
  r.change=r.opening==null||r.closing==null?null:r.closing-r.opening;r.pnl=r.issues.length?null:gain(r);
 }
 const assets={};for(const r of Object.values(rows)){const a=assets[r.assetKey]||(assets[r.assetKey]={key:r.assetKey,asset:r.asset,name:r.name,type:r.type,opening:0,closing:0,flow:0,pnl:0,issues:[],sources:[]});for(const f of ['opening','closing','flow','pnl'])a[f]=a[f]==null||r[f]==null?null:a[f]+r[f];a.issues.push(...r.issues);a.sources.push(r.source);if(r.unexplained)(a.unexplained||=[]).push(r.unexplained)}
 const list=Object.values(assets).map(a=>({...a,issues:[...new Set(a.issues)],sources:[...new Set(a.sources)]})),sum=f=>list.some(a=>a[f]==null)?null:list.reduce((s,a)=>s+a[f],0);
 // In the order they happened, because the most money at work in a period depends on it.
 const moved=moves.flatMap(m=>{const from=m.from&&rows[m.from]?.assetKey||null,to=m.to&&rows[m.to]?.assetKey||null;return from||to?[{time:m.time,from,to,value:m.value,...(m.transfer&&{transfer:m.transfer})}]:[]}).sort((a,b)=>a.time-b.time);
 const known=dayResult(list,moved);
 return{day:end.day,from:start.time,to:end.time,currency,opening:sum('opening'),closing:sum('closing'),flow:sum('flow'),pnl:known.counted<list.length?null:known.pnl,known,assets:list,moves:moved,partial:start.day===end.day||end.time-start.time>DAY*1.5,firstDay:start.day===end.day};
}
function daily(book,connections,currency='USD'){
 if(!REPORTS.includes(currency))throw Error('Unsupported reporting currency.');if(!book?.baseline)return[];
 let prev=book.baseline;return Object.values(book.closes).sort((a,b)=>a.time-b.time).flatMap(s=>{if(s.time<=prev.time)return[];const r=interval(prev,s,connections,book.adjustments||[],currency);prev=s;return[r]}).reverse();
}
function createPerformance({dir,safeStorage}){
 const fs=require('node:fs'),path=require('node:path'),file=path.join(dir,'performance.encrypted');let book=empty(),error=null;
 if(fs.existsSync(file))try{book=JSON.parse(require('./encrypted-read.cjs').readEncrypted(file,safeStorage).text);if(book.version!==1||!book.closes||!Array.isArray(book.adjustments))throw Error('Invalid history')}catch{error='Daily history could not be opened. The original file was preserved.'}
 return{capture(holdings,market,now,accounts){if(error)throw Error(error);const next=record(book,observation(holdings,market,now,accounts.filter(c=>c.included&&!c.sandbox).map(c=>c.id)));next.evidence={...book.evidence};for(const c of accounts.filter(c=>!c.sandbox))next.evidence[c.id]={id:c.id,label:c.label,kind:c.kind,balances:c.balances,history:{events:c.history?.events||[],movements:c.history?.movements||[],fx:c.history?.fx||{},usdPrices:c.history?.usdPrices||{},complete:c.history?.complete,corporateActions:c.history?.corporateActions||[]}};require('./encrypted-file.cjs').writeEncrypted(file,JSON.stringify(next),safeStorage);book=next},view(connections,currency){const evidence={...book.evidence};for(const c of connections)evidence[c.id]=c;return{error,startedAt:book.baseline?.time,days:daily(book,Object.values(evidence),currency),fees:feeLedger(Object.values(evidence)),timeZone:'UTC'}}};
}
module.exports={assetKey,positionKey,observation,record,empty,interval,daily,feeLedger,createPerformance};
