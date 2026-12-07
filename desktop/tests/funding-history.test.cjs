const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {fetchFunding,withFunding}=require('../electron/funding-history.cjs');
const {matchTransfers}=require('../electron/portfolio-ledger.cjs');
const translations=require('../src/translations.json'),researchTranslations=require('../src/research-translations.json');
const T=Date.parse('2026-09-01T10:00:00Z'),now=T+86400000;
const DEPOSITS_LIMIT='Only the 200 newest Kraken deposits were read. Older deposits that earlier syncs did not save have no transaction hash, so they cannot be linked to withdrawals from your other accounts.';
const WITHDRAWALS_LIMIT='Only the 200 newest Kraken withdrawals were read. Older withdrawals that earlier syncs did not save have no transaction hash, so they cannot be linked to deposits in your other accounts.';
const kraken=(funding)=>({id:'kraken',kind:'kraken',label:'Kraken',apiKey:'fixture',apiSecret:Buffer.from('fixture').toString('base64'),...(funding?{funding}:{})});
const reply=result=>({ok:true,status:200,text:async()=>JSON.stringify({error:[],result})});
// A Kraken funding record, newest first in its list as Kraken returns them.
const row=(refid,seconds,extra={})=>({refid,asset:'XXBT',amount:'0.1',fee:'0',time:seconds,status:'Success',method:'Bitcoin',info:'bc1qfixture',txid:'tx-'+refid,...extra});
// Answers Kraken funding requests from the given pages of each list and records every request.
function krakenServer(lists){
 const requests=[];
 const fetcher=async(url,options)=>{
  const endpoint=url.split('/').pop(),params=new URLSearchParams(options.body),cursor=params.get('cursor');requests.push({endpoint,cursor});
  const answer=lists[endpoint];if(typeof answer==='function')return answer(cursor);
  const page=cursor==='true'?0:Number(cursor.split(':')[1]);
  return reply({[endpoint==='DepositStatus'?'deposits':'withdrawals']:answer.pages[page],...(page+1<answer.pages.length||answer.endless?{next_cursor:endpoint+':'+(page+1)}:{})});
 };
 return{fetcher,requests};
}
// Kraken lists of n records in pages of 25, the newest first, each a minute apart.
function pages(prefix,n,{endless=false}={}){
 const rows=Array.from({length:n},(_,i)=>row(prefix+i,Math.floor(T/1000)-i*60)),out=[];
 for(let i=0;i<rows.length;i+=25)out.push(rows.slice(i,i+25));
 return{pages:out,endless};
}
const endlessDeposits=()=>({...pages('in',25*8),endless:true});

test('A Kraken account with more deposits than one sync reads still loads its withdrawals',async()=>{
 const server=krakenServer({DepositStatus:endlessDeposits(),WithdrawStatus:pages('out',30)});
 const h=await fetchFunding(kraken(),{fetcher:server.fetcher,now});
 assert.equal(server.requests.filter(r=>r.endpoint==='DepositStatus').length,8);
 assert.deepEqual(server.requests.filter(r=>r.endpoint==='WithdrawStatus').map(r=>r.cursor),['true','WithdrawStatus:1']);
 assert.equal(h.records.filter(r=>r.direction==='deposit').length,200);
 assert.equal(h.records.filter(r=>r.direction==='withdrawal').length,30);
 assert.deepEqual(h.issues,[DEPOSITS_LIMIT]);assert.equal(h.complete,false);
 // The withdrawal hash reaches the Kraken ledger, so coins sent to another connected account keep their link.
 const movement={id:'kraken:out3:x',refid:'out3',asset:'BTC',delta:-.1,fee:0,time:T-180000,source:'Withdrawal'};
 const krakenAccount={...kraken(h),included:true,balances:[],history:withFunding({kind:'kraken',funding:h},{accountingVersion:2,complete:true,events:[],movements:[movement]})};
 assert.equal(krakenAccount.history.movements[0].txid,'tx-out3');
 const binance={id:'binance',label:'Binance',included:true,balances:[],history:{accountingVersion:2,complete:true,events:[],movements:[{id:'binance:funding:deposit:1',asset:'BTC',delta:.1,time:T-120000,txid:'tx-out3',network:'BTC',source:'Deposit'}]}};
 assert.equal(matchTransfers([krakenAccount,binance]).size,1);
});

test('A Kraken account with more withdrawals than one sync reads keeps its deposits and says what was left out',async()=>{
 const server=krakenServer({DepositStatus:pages('in',3),WithdrawStatus:{...pages('out',200),endless:true}});
 const h=await fetchFunding(kraken(),{fetcher:server.fetcher,now});
 assert.equal(h.records.filter(r=>r.direction==='deposit').length,3);assert.equal(h.records.filter(r=>r.direction==='withdrawal').length,200);
 assert.deepEqual(h.issues,[WITHDRAWALS_LIMIT]);assert.equal(h.complete,false);
});

test('A Kraken funding list that cannot be read does not stop the other list',async()=>{
 for(const [answer,issue] of [
  [()=>reply({unexpected:true}),'Incomplete Kraken funding history.'],
  [()=>({ok:true,status:200,text:async()=>'<html>Service unavailable</html>'}),'Funding history could not be read. Saved records are kept.'],
  [()=>({ok:true,status:200,text:async()=>'null'}),'Funding history could not be read. Saved records are kept.'],
  [()=>({ok:false,status:403,text:async()=>''}),'Funding history access was refused. Saved records are kept.'],
  [()=>{throw TypeError('fetch failed')},'Funding history is unavailable. Saved records are kept.'],
  [()=>reply({deposits:[row('bad',Math.floor(T/1000),{amount:'-1'})]}),'Invalid funding amount.']
 ]){
  const server=krakenServer({DepositStatus:answer,WithdrawStatus:pages('out',2)});
  const saved={records:[{refid:'kept',direction:'deposit',asset:'BTC',txid:'tx-kept',time:T-3600000,quantity:1,fee:0}],complete:true};
  const h=await fetchFunding(kraken(saved),{fetcher:server.fetcher,now});
  assert.deepEqual(h.issues,[issue]);assert.equal(h.complete,false);
  assert.deepEqual(h.records.map(r=>r.refid),['kept','out1','out0'],issue);
 }
});

test('Kraken deposits from before the ledger history are left out without stopping the list',async()=>{
 const old=Date.parse('2016-05-01T00:00:00Z')/1000;
 const server=krakenServer({DepositStatus:{pages:[[row('new',Math.floor(T/1000)),row('old',old),row('older',old-86400)]]},WithdrawStatus:{pages:[[row('out',Math.floor(T/1000),{amount:'0.05'})]]}});
 const h=await fetchFunding(kraken(),{fetcher:server.fetcher,now});
 assert.deepEqual(h.issues,[]);assert.equal(h.complete,true);
 assert.deepEqual(h.records.map(r=>r.refid).sort(),['new','out']);
 // Dates that cannot be real still stop the list and say so. The date check uses the real clock.
 for(const time of [Math.floor(Date.now()/1000)+7*86400,'soon']){
  const bad=krakenServer({DepositStatus:{pages:[[row('future',time)]]},WithdrawStatus:{pages:[[row('out',Math.floor(T/1000))]]}});
  const result=await fetchFunding(kraken(),{fetcher:bad.fetcher,now});
  assert.deepEqual(result.issues,['Invalid funding date.']);assert.deepEqual(result.records.map(r=>r.refid),['out']);
 }
});

test('A Kraken rate limit stops both lists and is named as one',async()=>{
 for(const answer of [()=>({ok:false,status:429,headers:{get:()=>'600'}}),()=>({ok:true,status:200,text:async()=>JSON.stringify({error:['EAPI:Rate limit exceeded']})})]){
  const server=krakenServer({DepositStatus:answer,WithdrawStatus:pages('out',2)});
  const h=await fetchFunding(kraken({records:[],complete:true}),{fetcher:server.fetcher,now});
  assert.deepEqual(server.requests.map(r=>r.endpoint),['DepositStatus']);
  assert.deepEqual(h.issues,['Funding history rate limit reached. Retry later.']);assert(h.retryAt>now);
  // Until retryAt the saved records are returned without asking Kraken again.
  const later=await fetchFunding(kraken(h),{fetcher:server.fetcher,now:now+60000});
  assert.equal(server.requests.length,1);assert.deepEqual(later.issues,h.issues);
 }
 // A lockout after failed requests is named as one and waits as long as the Kraken key checks do.
 const locked=krakenServer({DepositStatus:()=>({ok:true,status:200,text:async()=>JSON.stringify({error:['EGeneral:Temporary lockout']})}),WithdrawStatus:pages('out',2)});
 const l=await fetchFunding(kraken(),{fetcher:locked.fetcher,now});
 assert.deepEqual(locked.requests.map(r=>r.endpoint),['DepositStatus']);
 assert.deepEqual(l.issues,['Kraken temporarily locked API access after failed requests. HardEarner will wait 20 minutes before retrying.']);assert.equal(l.retryAt,now+20*60000);
 // Other Kraken errors still point to the key permissions. Both lists need the same permission, so the note is saved once.
 const permission=()=>({ok:true,status:200,text:async()=>JSON.stringify({error:['EGeneral:Permission denied']})});
 const denied=krakenServer({DepositStatus:permission,WithdrawStatus:permission});
 const h=await fetchFunding(kraken({records:[{refid:'kept',direction:'deposit',asset:'BTC',txid:'tx-kept',time:T,quantity:1,fee:0}],complete:true}),{fetcher:denied.fetcher,now});
 assert.deepEqual(denied.requests.map(r=>r.endpoint),['DepositStatus','WithdrawStatus']);
 assert.deepEqual(h.issues,['Kraken funding references are unavailable. Check Query funds and Query ledger entries permissions.']);
 assert.deepEqual(h.records.map(r=>r.refid),['kept']);
});

test('Kraken paged deposits load under either name, and pages without records are not called the 200 newest',async()=>{
 // Kraken's API reference names the paged deposit list deposit.
 const documented=krakenServer({DepositStatus:()=>reply({deposit:[row('in0',Math.floor(T/1000))]}),WithdrawStatus:pages('out',1)});
 const h=await fetchFunding(kraken(),{fetcher:documented.fetcher,now});
 assert.deepEqual(h.issues,[]);assert.deepEqual(h.records.map(r=>r.refid).sort(),['in0','out0']);
 // A list that keeps giving a next cursor with empty pages ends with the pagination note.
 const empty=krakenServer({DepositStatus:cursor=>{const page=cursor==='true'?0:Number(cursor.split(':')[1]);return reply({deposits:page?[]:[row('in0',Math.floor(T/1000))],next_cursor:'DepositStatus:'+(page+1)});},WithdrawStatus:pages('out',1)});
 const e=await fetchFunding(kraken(),{fetcher:empty.fetcher,now});
 assert.equal(empty.requests.filter(r=>r.endpoint==='DepositStatus').length,8);
 assert.deepEqual(e.issues,['Kraken funding pagination is incomplete.']);assert.deepEqual(e.records.map(r=>r.refid).sort(),['in0','out0']);
});

test('Each Binance TR funding list loads even when another one stops early',async()=>{
 const requests=[];
 const answer=list=>({ok:true,status:200,text:async()=>JSON.stringify({code:0,data:{list}})});
 // The crypto deposit list answers with something that is not a list. The other three lists hold one record each.
 const fetcher=async url=>{
  const u=new URL(url),key=u.pathname.replace('/open/v1/','');requests.push(key);
  if(key==='common/time')return{ok:true,status:200,text:async()=>JSON.stringify({code:0,timestamp:Date.now()})};
  if(key==='deposits')return answer('not a list');
  if(u.searchParams.get('fromId'))return answer([]);
  const fiat=key.startsWith('fiat/');
  return answer([{id:key==='withdraws'?'11':key==='fiat/deposits'?'21':'31',asset:fiat?'TRY':'USDT',amount:'100',fee:'0',status:10,createTime:T,insertTime:T,txId:fiat?'':'tx-'+key,network:fiat?'':'TRC20',address:fiat?'':'Tfixture'}]);
 };
 const h=await fetchFunding({kind:'binancetr',apiKey:'fixture',apiSecret:'fixture',history:{since:T-86400000}},{fetcher,now});
 assert.deepEqual(h.issues,['Incomplete funding history.']);assert.equal(h.complete,false);
 assert.deepEqual(h.records.map(r=>r.id).sort(),['binancetr:funding:fiat:deposit:21','binancetr:funding:fiat:withdrawal:31','binancetr:funding:withdrawal:11']);
 assert(requests.includes('withdraws')&&requests.includes('fiat/deposits')&&requests.includes('fiat/withdraws'));
});

test('A Binance.com withdrawal list loads when the deposit list cannot be read',async()=>{
 const requests=[];
 const fetcher=async url=>{
  const path=new URL(url).pathname;requests.push(path);
  if(path==='/api/v3/time')return{ok:true,status:200,text:async()=>JSON.stringify({serverTime:Date.now()})};
  if(path==='/sapi/v1/capital/deposit/hisrec')return{ok:true,status:200,text:async()=>JSON.stringify({code:-1022,msg:'Signature for this request is not valid.'})};
  return{ok:true,status:200,text:async()=>JSON.stringify([{id:'w1',coin:'BTC',amount:'0.1',transactionFee:'0.0005',status:6,txId:'tx-w1',network:'BTC',address:'bc1qfixture',applyTime:'2026-09-01 09:00:00',completeTime:'2026-09-01 09:30:00'}])};
 };
 const h=await fetchFunding({kind:'binance',apiKey:'fixture',apiSecret:'fixture',history:{since:T-86400000}},{fetcher,now});
 assert.deepEqual(requests,['/api/v3/time','/sapi/v1/capital/deposit/hisrec','/sapi/v1/capital/withdraw/history']);
 assert.deepEqual(h.issues,['Funding history could not be read. Saved records are kept.']);assert.equal(h.complete,false);
 assert.deepEqual(h.records.map(r=>[r.id,r.txid,r.netQuantity]),[['binance:funding:withdrawal:w1','tx-w1',0.1]]);
});

test('A Binance TR rate limit stops the lists after it',async()=>{
 const requests=[];
 const fetcher=async url=>{
  const key=new URL(url).pathname.replace('/open/v1/','');requests.push(key);
  if(key==='common/time')return{ok:true,status:200,text:async()=>JSON.stringify({code:0,timestamp:Date.now()})};
  return{ok:false,status:429,headers:{get:()=>null}};
 };
 const h=await fetchFunding({kind:'binancetr',apiKey:'fixture',apiSecret:'fixture'},{fetcher,now});
 assert.deepEqual(requests,['common/time','deposits']);
 assert.deepEqual(h.issues,['Funding history rate limit reached. Retry later.']);assert.equal(h.retryAt,now+300000);
});

test('Every note the funding sync can save has text in Turkish, Spanish, Russian, French and German',()=>{
 // The notes are shown under the account's history, so each one the code can raise needs every language.
 const notes=['funding-history.cjs','kraken-assets.cjs'].flatMap(file=>[...fs.readFileSync(path.join(__dirname,'../electron',file),'utf8').matchAll(/Error\('([^']+)'\)/g)].map(m=>m[1]));
 assert(notes.includes(DEPOSITS_LIMIT)&&notes.includes(WITHDRAWALS_LIMIT)&&notes.length>=20);
 const missing=[...new Set(notes)].flatMap(note=>['tr','es','ru','fr','de'].filter(language=>!(researchTranslations[note]?.[language]??translations[note]?.[language])).map(language=>language+': '+note));
 assert.deepEqual(missing,[]);
});
