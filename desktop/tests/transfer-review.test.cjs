const {test}=require('node:test'),assert=require('node:assert/strict');
const {reviewTransfers}=require('../electron/transfer-review.cjs');
const {project,matchTransfers,transferMismatch}=require('../electron/portfolio-ledger.cjs');
const {linkedHoldings,projectionScope}=require('../electron/connections-view.cjs');
const {key}=require('../electron/history-values.cjs');
const T=Date.parse('2026-09-01T10:00:00Z'),at=n=>T+n*60000,DAY=1440;
const movement=(id,asset,delta,n,extra={})=>({id,asset,delta,time:at(n),source:delta>0?'Deposit':'Withdrawal',...extra});
const buy=(id,base,quote,quantity,paid,n)=>({id,base,quote,quantity,paid,time:at(n),source:'Convert',side:'BUY',fee:0,feeAsset:quote});
const sell=(...args)=>({...buy(...args),side:'SELL'}),bal=(asset,quantity)=>({id:asset,asset,quantity,available:quantity,type:'crypto'});
function c(id,movements=[],extra={},events=[]){return{id,label:id,kind:'kraken',included:true,balances:[],history:{accountingVersion:2,complete:true,events,movements,fx:{},usdPrices:{}},...extra}}
const rowsOf=(connections,id)=>reviewTransfers(connections).rows.find(r=>r.key===id);
const near=(a,b)=>assert(Math.abs(a-b)<1e-9,`${a} != ${b}`);

test('A linked transfer shows both sides and the account it came from',()=>{
 const a=c('Binance',[movement('out','BTC',-.5005,0,{txid:'0xABC',fee:.0005,netQuantity:.5,network:'BTC'})]),b=c('Kraken',[movement('in','BTC',.5,30,{txid:'abc',network:'Bitcoin'})]);
 const review=reviewTransfers([a,b]);assert.deepEqual(review.counts,{linked:2,review:0,external:0});
 const deposit=rowsOf([a,b],'Kraken:in'),withdrawal=rowsOf([a,b],'Binance:out');
 assert.equal(deposit.status,'linked');assert.equal(deposit.reason,'matched');assert.equal(deposit.direction,'deposit');assert.equal(deposit.counterpart.account,'Binance');near(deposit.counterpart.netQuantity,.5);
 assert.equal(withdrawal.status,'linked');assert.equal(withdrawal.counterpart.account,'Kraken');near(withdrawal.quantity,.5005);near(withdrawal.netQuantity,.5);near(withdrawal.fee,.0005);
 assert.equal(deposit.entryValueUSD,null);assert.equal(project([a,b]).transfers.length,1);
});

test('Linked rows say whether a verified purchase cost moved, as Holdings shows it',()=>{
 const price=(asset,n,usd)=>({[key(asset,at(n))]:{price:usd,estimated:true}});
 // Name, asset, purchases and earlier records in the sending account, its prices, and the expected result.
 const scenarios=[
  ['bought with dollars','BTC',[buy('buy','BTC','USD',1,50000,-60)],[],{},'all'],
  ['partly bought','BTC',[buy('buy','BTC','USD',.3,15000,-60)],[],{},'some'],
  ['partly bought, rest priced','BTC',[buy('buy','BTC','USD',.3,15000,-60)],[],price('BTC',0,60000),'some'],
  ['never bought','BTC',[],[],{},'none'],
  // A price gives coins without a purchase an entry-value estimate, which is still not a purchase cost.
  ['never bought, priced','BTC',[],[],price('BTC',0,60000),'none'],
  ['bought with deposited USDT','BTC',[buy('buy','BTC','USDT',.5005,30000,-60)],[movement('usdt','USDT',30000,-120)],price('USDT',-120,1),'none'],
  ['bought with unpriced USDT','BTC',[buy('buy','BTC','USDT',.5005,30000,-60)],[movement('usdt','USDT',30000,-120)],{},'none'],
  ['deposited cash','GBP',[],[movement('gbp','GBP',.5005,-120)],{},'none']
 ];
 for(const [name,asset,events,earlier,prices,expected] of scenarios){
  const a=c('Binance',[...earlier,movement('out',asset,-.5005,0,{txid:'h',fee:.0005,netQuantity:.5})],{},events);Object.assign(a.history.usdPrices,prices);
  const b=c('Kraken',[movement('in',asset,.5,30,{txid:'h'})],{balances:[{id:asset,asset,quantity:.5,available:.5,type:asset==='GBP'?'cash':'crypto'}]}),connections=[a,b];
  const deposit=rowsOf(connections,'Kraken:in'),withdrawal=rowsOf(connections,'Binance:out');
  assert.equal(deposit.status,'linked',name);assert.equal(deposit.effect,'moves-'+expected,name);assert.equal(withdrawal.effect,'moves-'+expected,name);
  assert.equal(project(connections).eventDetails['Kraken:in'].verifiedCost,expected,name);
  // Holdings shows a verified purchase for every moved lot, for some of them or for none.
  const lots=linkedHoldings(connections).filter(h=>h.connectionId==='Kraken'),verified=lots.filter(h=>h.purchaseTime&&!h.costStatus);
  assert(lots.length>0,name);assert.equal(verified.length===lots.length?'all':verified.length?'some':'none',expected,name);
  if(name==='bought with dollars'){near(lots[0].cost,.5005*50000);assert.equal(lots[0].purchaseTime,at(-60));}
  if(['partly bought, rest priced','never bought, priced','bought with deposited USDT'].includes(name))assert(lots.some(h=>h.entryEstimate),name+': Holdings labels the estimate');
  if(name==='bought with unpriced USDT'){assert.equal(lots[0].cost,null);assert.equal(lots[0].purchaseTime,at(-60));}
 }
});

test('Leftovers from rounding do not change whether a verified cost moved',()=>{
 // Name, expected result, purchases and sales, earlier deposits in the sending account, and the amount sent.
 const scenarios=[
  // Selling two purchases together leaves a sliver of the second one, so the amount sent is new money.
  ['sliver of a purchase','none',[buy('one','BTC','USD',.1,5000,-60),buy('two','BTC','USD',.2,10000,-50),sell('sold','BTC','USD',.3,15000,-40)],[movement('gift','BTC',.3,-30)],.3],
  // Selling a deposit in two parts leaves a sliver of it, so the amount sent is a purchase.
  ['sliver of a deposit','all',[sell('part','BTC','USD',.7,35000,-50),sell('rest','BTC','USD',.3,15000,-40),buy('bought','BTC','USD',.5,25000,-30)],[movement('gift','BTC',1,-60)],.5],
  // A small reward is a real amount without a purchase, not a leftover.
  ['small reward','some',[buy('bought','BTC','USD',1,50000,-60)],[movement('reward','BTC',.0001,-30,{source:'Reward'})],1.0001]
 ];
 for(const [name,expected,events,earlier,q] of scenarios){
  const connections=[c('a',[...earlier,movement('out','BTC',-q,0,{txid:'h'})],{},events),c('b',[movement('in','BTC',q,30,{txid:'h'})],{balances:[bal('BTC',q)]})];
  assert.equal(rowsOf(connections,'b:in').effect,'moves-'+expected,name);
  const lots=linkedHoldings(connections).filter(h=>h.connectionId==='b'),verified=lots.filter(h=>h.purchaseTime&&!h.costStatus);
  assert.equal(verified.length===lots.length?'all':verified.length?'some':'none',expected,name);
 }
});

test('A purchase paid in two currencies keeps a verified cost only when the exchange rate for that day is known',()=>{
 for(const [rates,expected] of [[null,'none'],[{TRY:40,USD:1},'all']]){
  // Bought with lira, with the fee in dollars.
  const a=c('a',[movement('out','BTC',-.5,0,{txid:'h'})],{},[{...buy('buy','BTC','TRY',.5,1e6,-60),fees:[{asset:'USD',amount:5}]}]);if(rates)a.history.fx['USD:2026-09-01']={rates};
  const connections=[a,c('b',[movement('in','BTC',.5,30,{txid:'h'})],{balances:[bal('BTC',.5)]})],[lot]=linkedHoldings(connections).filter(h=>h.connectionId==='b');
  assert.equal(rowsOf(connections,'b:in').effect,'moves-'+expected);assert.equal(lot.purchaseTime,at(-60));
  if(rates){near(lot.cost,1e6+5*40);assert.equal(lot.costStatus,null);}else{assert.equal(lot.cost,null);assert.equal(lot.costStatus,'Historical FX for the purchase date has not loaded yet');}
 }
});

test('Deposits say when Holdings shows the received asset with other figures',()=>{
 const pair=(extra={},events=[],sender={})=>[c('a',[movement('out','BTC',-.5,0,{txid:'h'})],sender,events),c('b',[movement('in','BTC',.5,30,{txid:'h'})],{balances:[bal('BTC',.5)],...extra})];
 const note=connections=>rowsOf(connections,'b:in').holdings,shown=connections=>linkedHoldings(connections).filter(h=>h.connectionId==='b');
 // Holdings uses this calculation, so there is nothing to add.
 let connections=pair();assert.equal(note(connections),null);assert.equal(shown(connections).length,1);
 // The balance is more than the history explains, so Holdings shows no cost and says why. Withdrawals never get a note.
 connections=pair({balances:[bal('BTC',.7)]},[],{balances:[bal('BTC',1)]});assert.equal(note(connections),'unmatched');assert.equal(rowsOf(connections,'a:out').holdings,null);
 assert.deepEqual(shown(connections).map(h=>[h.cost,h.costStatus]),[[null,'Balance differs from imported history; missing transactions need review']]);
 // Purchase details entered by hand replace a cost the history cannot verify.
 const acquisitions={BTC:{quantity:.5,cost:20000,currency:'USD',date:'2026-08-01',fx:{USD:1,TRY:40,GBP:.8}}};
 connections=pair({acquisitions});assert.equal(note(connections),'manual');assert.equal(shown(connections)[0].manualAcquisition,true);near(shown(connections)[0].cost,20000);
 // A verified purchase cost is used instead of the entered details, so there is again nothing to add.
 connections=pair({acquisitions},[buy('buy','BTC','USD',.5,25000,-60)]);assert.equal(note(connections),null);assert.equal(shown(connections)[0].manualAcquisition,false);near(shown(connections)[0].cost,25000);
 // The account held less when tracking started than its history shows, so Holdings uses the account's own records.
 connections=pair({balances:[bal('BTC',.2)],tracking:{at:at(100),lots:[{id:'opening:BTC',asset:'BTC',quantity:.2,parts:null,time:null,source:'Opening balance'}],resets:{}}});
 assert.equal(project(connections).allocations.b.BTC.mode,'tracking');assert.equal(note(connections),'history');
 assert.deepEqual(shown(connections).map(h=>[h.quantity,h.cost,h.purchaseTime]),[[.2,null,null]]);
 // A purchase paid with nothing is left out of the shared history but kept in the account's own records, so Holdings uses those
 // and shows no purchase for the amount received, although its original cost moved.
 connections=pair({balances:[bal('BTC',.6)]},[buy('buy','BTC','USD',.5,25000,-60)]);connections[1].history.events.push(buy('promo','BTC','USD',.1,0,40));
 assert.equal(rowsOf(connections,'b:in').effect,'moves-all');assert.equal(project(connections).allocations.b.BTC.mode,'history');assert.equal(note(connections),'history');
 const [received,promo]=shown(connections);near(received.quantity,.5);near(promo.quantity,.1);
 assert.equal(received.purchaseTime,null);assert.equal(received.costStatus,'Received by transfer or reward; original purchase cost is unknown.');assert.equal(promo.purchaseTime,at(40));
 // Holdings lists neither an account left out of totals nor an asset the account no longer holds.
 assert.equal(note(pair({balances:[bal('BTC',.7)],included:false})),null);
 for(const extra of [{balances:[bal('BTC',0)]},{balances:[],acquisitions}]){connections=pair(extra);assert.equal(shown(connections).length,0);assert.equal(note(connections),null);}
});

test('Each rule that blocks a link is named, with the record that almost matched',()=>{
 const cases={
  asset:[movement('out','USDT',-10,0,{txid:'h'}),movement('in','USDC',10,5,{txid:'h'})],
  network:[movement('out','USDT',-10,0,{txid:'h',network:'ERC20'}),movement('in','USDT',10,5,{txid:'h',network:'TRC20'})],
  time:[movement('out','USDT',-10,0,{txid:'h'}),movement('in','USDT',10,7*DAY+1,{txid:'h'})],
  quantity:[movement('out','USDT',-10,0,{txid:'h',fee:1}),movement('in','USDT',10,5,{txid:'h'})]
 };
 for(const [reason,[out,inn]] of Object.entries(cases)){
  const connections=[c('a',[out]),c('b',[inn])],review=reviewTransfers(connections);
  assert.equal(matchTransfers(connections).size,0,reason);assert.deepEqual(review.counts,{linked:0,review:2,external:0},reason);
  for(const r of review.rows)assert.equal(r.reason,reason,reason);
  const deposit=rowsOf(connections,'b:in');assert.equal(deposit.counterpart.account,'a');assert.equal(deposit.counterpart.asset,'USDT');
 }
 const quantity=rowsOf([c('a',[cases.quantity[0]]),c('b',[cases.quantity[1]])],'b:in');near(quantity.quantity,10);near(quantity.counterpart.netQuantity,9);
 const network=rowsOf([c('a',[cases.network[0]]),c('b',[cases.network[1]])],'b:in');assert.equal(network.network,'TRC20');assert.equal(network.counterpart.network,'ERC20');
});

test('A record without a valid date is named instead of a seven-day gap',()=>{
 const connections=[c('a',[movement('out','USDT',-10,0,{txid:'h'})]),c('b',[{...movement('in','USDT',10,5,{txid:'h'}),time:NaN}])];
 assert.equal(transferMismatch({...connections[0].history.movements[0],cid:'a'},{...connections[1].history.movements[0],cid:'b'}),'time');
 for(const r of reviewTransfers(connections).rows){assert.equal(r.status,'review');assert.equal(r.reason,'date');}
});

test('The closest of several same-hash records explains the deposit',()=>{
 const connections=[c('a',[movement('out1','USDC',-10,0,{txid:'h'})]),c('b',[movement('out2','USDT',-11,0,{txid:'h'})]),c('d',[movement('in','USDT',10,5,{txid:'h'})])];
 const deposit=rowsOf(connections,'d:in');assert.equal(deposit.reason,'quantity');assert.equal(deposit.counterpart.account,'b');
});

test('Records that share a hash with several possible partners are never guessed',()=>{
 // Two withdrawals fit one deposit.
 let connections=[c('a',[movement('out','ETH',-1,0,{txid:'h'})]),c('b',[movement('out','ETH',-1,1,{txid:'h'})]),c('d',[movement('in','ETH',1,5,{txid:'h'})])];
 assert.equal(matchTransfers(connections).size,0);
 assert.equal(rowsOf(connections,'d:in').reason,'several-withdrawals');assert.equal(rowsOf(connections,'d:in').counterpart,null);
 for(const id of ['a:out','b:out']){const r=rowsOf(connections,id);assert.equal(r.status,'review');assert.equal(r.reason,'shared-deposit');assert.equal(r.counterpart.account,'d');}
 // One withdrawal fits two deposits.
 connections=[c('a',[movement('out','ETH',-1,0,{txid:'h'})]),c('b',[movement('in','ETH',1,5,{txid:'h'})]),c('d',[movement('in','ETH',1,6,{txid:'h'})])];
 assert.equal(matchTransfers(connections).size,0);
 assert.equal(rowsOf(connections,'a:out').reason,'several-deposits');
 for(const id of ['b:in','d:in']){const r=rowsOf(connections,id);assert.equal(r.reason,'shared-withdrawal');assert.equal(r.counterpart.account,'a');}
});

test('Records without a hash or a partner in another connected account count as external',()=>{
 const connections=[c('a',[movement('nohash','SOL',2,0),movement('alone','SOL',-1,1,{txid:'z'}),movement('back','SOL',1,2,{txid:'z'})]),c('b',[movement('other','SOL',-3,0,{txid:'y'})])];
 const review=reviewTransfers(connections);assert.deepEqual(review.counts,{linked:0,review:0,external:4});
 assert.equal(rowsOf(connections,'a:nohash').reason,'no-hash');
 // A record with the same hash in the same account is not a transfer between accounts.
 assert.equal(rowsOf(connections,'a:alone').reason,'no-counterpart');assert.equal(rowsOf(connections,'a:back').reason,'no-counterpart');
 assert.equal(rowsOf(connections,'b:other').reason,'no-counterpart');assert.equal(rowsOf(connections,'b:other').direction,'withdrawal');assert.equal(rowsOf(connections,'b:other').effect,'leaves');
});

test('Unlinked deposits show the entry value the cost projection uses',()=>{
 const a=c('a',[movement('sol','SOL',2,0),movement('cash','TRY',500,1),movement('dark','ETH',1,2)]);a.history.usdPrices[key('SOL',at(0))]={price:150,estimated:true};
 const details=project([a]).eventDetails;
 const sol=rowsOf([a],'a:sol');assert.equal(sol.effect,'entry');near(sol.entryValueUSD,300);near(sol.entryValueUSD,details['a:sol'].entryValueUSD);
 const cash=rowsOf([a],'a:cash');assert.equal(cash.effect,'cash');assert.equal(cash.entryValueUSD,null);
 const dark=rowsOf([a],'a:dark');assert.equal(dark.effect,'unpriced');assert.equal(dark.entryValueUSD,null);assert.equal(details['a:dark'].entryValueUSD,null);
 // Holdings shows the same deposit as an entry-value estimate.
 a.balances=[{id:'SOL',asset:'SOL',quantity:2,available:2,type:'crypto'}];const holding=linkedHoldings([a]).find(h=>h.asset==='SOL');assert.equal(holding.entryEstimate,true);near(holding.cost,sol.entryValueUSD);
});

test('A match that moves no balance is not shown as linked',()=>{
 // Amounts this small match by rule, but the withdrawal has nothing to move, so the deposit counts as new money.
 const connections=[c('a',[movement('out','BTC',-1e-11,0,{txid:'h'})]),c('b',[movement('in','BTC',1e-11,5,{txid:'h'})])];
 assert.equal(matchTransfers(connections).size,1);assert.equal(project(connections).eventDetails['b:in'].external,true);
 const review=reviewTransfers(connections);assert.deepEqual(review.counts,{linked:0,review:2,external:0});
 for(const r of review.rows)assert.equal(r.reason,'unapplied');
 assert.equal(rowsOf(connections,'b:in').effect,'unpriced');assert.equal(rowsOf(connections,'a:out').effect,'leaves');assert.equal(rowsOf(connections,'b:in').counterpart.account,'a');
});

test('A record repeated in one history is listed once, as the cost projection counts it',()=>{
 const deposit=movement('in','BTC',1,5,{txid:'h'}),connections=[c('a',[movement('out','BTC',-1,0,{txid:'h'})]),c('b',[deposit,{...deposit}])];
 const review=reviewTransfers(connections);assert.deepEqual(review.rows.map(r=>r.key).sort(),['a:out','b:in']);assert.deepEqual(review.counts,{linked:2,review:0,external:0});
});

test('Review scope is the cost projection scope',()=>{
 const pair=()=>[movement('out','BTC',-1,0,{txid:'h'}),movement('in','BTC',1,5,{txid:'h'})];
 const sandbox=c('sandbox',[pair()[0]],{sandbox:true}),broker=c('t212',[pair()[0]],{kind:'trading212'}),excluded=c('cold',[pair()[0]],{included:false}),target=c('kraken',[pair()[1],movement('reward','BTC',.1,9,{source:'Reward'}),movement('fee','BTC',-.1,9,{source:'Fee'})]);
 assert.deepEqual(projectionScope([sandbox,broker,target]).map(x=>x.id),['sandbox','kraken']);
 let review=reviewTransfers([sandbox,broker,target]);assert.deepEqual(review.rows.map(r=>r.key),['kraken:in']);assert.equal(review.rows[0].reason,'no-counterpart');
 review=reviewTransfers([sandbox,broker,excluded,target]);assert.deepEqual(review.counts,{linked:2,review:0,external:0});assert.equal(rowsOf([excluded,target],'cold:out').included,false);
 // Matching only runs once a history uses the current accounting format.
 const old=c('old',pair());delete old.history.accountingVersion;assert.equal(projectionScope([old]),null);assert.deepEqual(reviewTransfers([old]),{applied:false,rows:[],counts:{linked:0,review:0,external:0}});
 assert.deepEqual(reviewTransfers([]).rows,[]);assert.equal(reviewTransfers(undefined).applied,false);
});

test('Rows are newest first and the inputs stay unchanged',()=>{
 const connections=[c('a',[movement('old','BTC',1,0),movement('new','BTC',-1,90,{txid:'q'})]),c('b',[movement('mid','ETH',1,45,{txid:'r'})])],before=structuredClone(connections);
 assert.deepEqual(reviewTransfers(connections).rows.map(r=>r.key),['a:new','b:mid','a:old']);assert.deepEqual(connections,before);
});

test('Every row agrees with the matching and cost projection used for Holdings',()=>{
 let seed=11;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;},pick=a=>a[Math.floor(rand()*a.length)];
 let linkedRows=0,reviewRows=0;const effects={};
 for(let n=0;n<2000;n++){
  const connections=['a','b','d'].map(id=>c(id,[],{sandbox:rand()<.05,kind:rand()<.05?'trading212':'kraken'}));let i=0;
  for(let p=0;p<1+Math.floor(rand()*4);p++){
   const from=pick(connections),to=rand()<.85?pick(connections.filter(x=>x!==from)):from,q=pick([1,.5,499]),fee=pick([0,.5]),tx=pick(['h1','h2']),asset=pick(['USDT','USDT','USDT','USDC']);
   // A purchase before the withdrawal covers all of it, part of it or more than it.
   if(rand()<.6){const bought=pick([q+fee,q/2,2*q]);from.history.events.push(buy('b'+i++,asset,'USD',bought,bought,p*DAY-30));}
   from.history.movements.push(movement('w'+i++,asset,-(q+fee),p*DAY,{txid:pick(['0x'+tx,tx,tx,undefined]),fee,network:pick(['ERC20','TRC20',undefined])}));
   const n=p*DAY+pick([5,5,8*DAY]);to.history.movements.push(movement('d'+i++,'USDT',pick([q,q,q,q+1]),n,{txid:pick([tx.toUpperCase(),tx,tx,undefined]),source:pick(['Deposit','Transfer']),network:pick(['Ethereum','tron',undefined])}));
   // Some deposits have a historical price, which gives new money an estimated entry value.
   if(rand()<.3)to.history.usdPrices[key('USDT',at(n))]={price:1,estimated:true};
  }
  const scope=projectionScope(connections),links=matchTransfers(scope),from=new Map([...links.values()].map(l=>[l.from.key,l.to.key])),details=project(scope).eventDetails;
  const review=reviewTransfers(connections),expected=scope.filter(x=>!x.sandbox).flatMap(x=>x.history.movements.map(m=>x.id+':'+m.id));
  assert.deepEqual(review.rows.map(r=>r.key).sort(),expected.sort());
  const record=k=>{const [id,m]=k.split(':'),x=scope.find(x=>x.id===id);return{...x.history.movements.find(v=>v.id===m),cid:id};};
  for(const r of review.rows){
   const deposit=r.direction==='deposit',linked=deposit?links.has(r.key):from.has(r.key),depositKey=deposit?r.key:from.get(r.key);
   assert.equal(r.status==='linked',linked&&details[depositKey].matchedTransfer===true,r.key);
   if(linked)assert.equal(r.counterpart.key,deposit?links.get(r.key).from.key:from.get(r.key));
   if(r.counterpart&&!linked){
    const [w,d]=deposit?[record(r.counterpart.key),record(r.key)]:[record(r.key),record(r.counterpart.key)];
    assert.equal(transferMismatch(w,d),['asset','network','time','quantity'].includes(r.reason)?r.reason:null,r.key);
   }
   // The cost text comes from what the projection did with the record.
   if(r.status==='linked')assert.equal(r.effect,'moves-'+details[depositKey].verifiedCost);
   else if(!deposit)assert.equal(r.effect,'leaves');
   else{assert.equal(details[r.key].external,true);assert.equal(r.effect,details[r.key].entryValueUSD==null?'unpriced':'entry');if(r.effect==='entry')assert.equal(r.entryValueUSD,details[r.key].entryValueUSD);}
   if(r.status==='linked')linkedRows++;else if(r.status==='review')reviewRows++;
   if(r.effect)effects[r.effect]=(effects[r.effect]||0)+1;
  }
  assert.equal(review.counts.linked,links.size*2);
 }
 assert(linkedRows>800&&reviewRows>2000,`${linkedRows} linked and ${reviewRows} review rows`);
 for(const effect of ['moves-all','moves-some','moves-none','leaves','entry','unpriced'])assert(effects[effect]>100,JSON.stringify(effects));
});

test('Generated purchase histories agree with Holdings on how much verified cost moved',()=>{
 let seed=5;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;},pick=a=>a[Math.floor(rand()*a.length)];
 const counts={all:0,some:0,none:0};
 for(let n=0;n<3000;n++){
  // Purchases in dollars or in lira with a fee in either currency, deposits with or without a price, and sales.
  // .1+.2 is slightly more than .3, so some sales leave rounding slivers.
  const events=[],earlier=[],a=c('a');let held=0;
  for(let s=0;s<1+Math.floor(rand()*5);s++){
   const q=pick([.1,.2,.3,.7,1,.1+.2]),kind=pick(['usd','try','deposit','sell']),time=-1000+10*s;
   if(kind==='usd'){events.push(buy('e'+s,'BTC','USD',q,q*50000,time));held+=q;}
   if(kind==='try'){events.push({...buy('e'+s,'BTC','TRY',q,q*2e6,time),fee:pick([0,5]),feeAsset:pick(['TRY','USD'])});held+=q;}
   if(kind==='deposit'){earlier.push(movement('m'+s,'BTC',q,time));if(rand()<.5)a.history.usdPrices[key('BTC',at(time))]={price:60000,estimated:true};held+=q;}
   if(kind==='sell'&&held>q){events.push(sell('e'+s,'BTC','USD',q,q*50000,time));held-=q;}
  }
  // Sales can leave a rounding sliver that is too small to move any cost.
  const q=pick([.5,held,held/2,.3]);if(!(q>1e-9))continue;
  if(rand()<.5)a.history.fx['USD:2026-08-31']={rates:{USD:1,TRY:40}};
  a.history.events=events;a.history.movements=[...earlier,movement('out','BTC',-q,0,{txid:'h'})];
  const connections=[a,c('b',[movement('in','BTC',q,30,{txid:'h'})],{balances:[bal('BTC',q)]})],row=rowsOf(connections,'b:in');
  const lots=linkedHoldings(connections).filter(h=>h.connectionId==='b'),verified=lots.filter(h=>h.purchaseTime&&!h.costStatus),shown=verified.length===lots.length?'all':verified.length?'some':'none';
  assert.equal(row.status,'linked');assert(lots.length>0);assert.equal(row.effect,'moves-'+shown,JSON.stringify(a.history));counts[shown]++;
 }
 assert(counts.all>300&&counts.some>300&&counts.none>300,JSON.stringify(counts));
});

test('Reviewing thousands of transfers stays fast enough for every refresh',()=>{
 const a=c('a'),b=c('b');
 for(let i=0;i<4000;i++){a.history.movements.push(movement('w'+i,'USDT',-(100+i),i*60,{txid:'0xh'+i,network:'TRC20'}));b.history.movements.push(movement('d'+i,'USDT',100+i,i*60+1,{txid:'h'+i,network:'TRON'}));}
 const started=performance.now(),review=reviewTransfers([a,b]),elapsed=performance.now()-started;
 assert.equal(review.counts.linked,8000);
 // Comparing every deposit with every withdrawal took several seconds at this size.
 assert(elapsed<3000,`${Math.round(elapsed)} ms`);
});
