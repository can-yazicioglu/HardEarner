const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {reviewMissingCosts,decimals,STEPS,ADVICE,REASONS,DIFFERENCES}=require('../electron/cost-review.cjs');
const {linkedHoldings}=require('../electron/connections-view.cjs');
const {portfolio,DEFAULT}=require('../electron/domain.cjs');
const translations=require('../src/translations.json'),researchTranslations=require('../src/research-translations.json');
const T=Date.parse('2026-09-01T10:00:00Z'),at=n=>T+n*60000,synced=new Date(at(600)).toISOString();
const bal=(asset,quantity,extra={})=>({id:asset,asset,name:asset,quantity,available:quantity,type:'crypto',...extra});
const buy=(id,base,quote,quantity,paid,n)=>({id,base,quote,quantity,paid,time:at(n),source:'Spot',side:'BUY',fee:0,feeAsset:quote});
const movement=(id,asset,delta,n,extra={})=>({id,asset,delta,time:at(n),source:delta>0?'Deposit':'Withdrawal',...extra});
const opening=(asset,quantity)=>({at:at(0),lots:[{id:'opening:'+asset,asset,quantity,parts:null,time:null,source:'Opening balance'}],resets:{}});
// Costed by the shared calculation across connected accounts, as synced exchange accounts are.
const shared=(id,balances,history={},extra={})=>({id,label:id,kind:'kraken',included:true,lastSync:synced,balances,history:{accountingVersion:2,complete:true,events:[],movements:[],fx:{},usdPrices:{},...history},...extra});
// Costed from the account's own records only, as accounts were before the shared calculation.
const own=(id,balances,history={},extra={})=>({id,label:id,kind:'binance',included:true,lastSync:synced,balances,history:{complete:true,events:[],movements:[],fx:{},...history},...extra});
const market={fx:{USD:1,TRY:40,GBP:.8,EUR:.9},crypto:{BTC:{usd:100},ETH:{usd:3000},SOL:{usd:150},USDT:{usd:1}},metals:{XAU:{usd:3110.35},XAG:{usd:31.1035}}};
const rowsOf=(holdings,currency='USD',m=market)=>portfolio(holdings,m,DEFAULT.settings,currency).rows;
const manual=(id,extra={})=>({id,type:'metal',asset:'XAU',name:'Gold coin',quantity:10,purity:1,cost:null,costCurrency:'TRY',purchaseFee:0,purchaseDate:'2026-01-05',purchaseFx:{},saleFee:0,saleFeePct:0,location:'',storageType:'physical',...extra});
// The review as text: each group's reason and step, then each holding with its lot count, value and action.
const shown=review=>review.groups.map(g=>[g.reason,g.step,g.count,g.holdings.map(h=>[h.asset+' · '+h.source,h.count,h.unvalued===h.count?null:Math.round(h.value),h.action])]);
const OPENING='Balance present when tracking started; purchase date and cost are unknown.',RECEIVED='Received by transfer or reward; original purchase cost is unknown.';
// Every lot that Holdings counts without a cost is in the review, and no other lot.
function coversHoldings(review,holdings,currency='USD',m=market){
 const p=portfolio(holdings,m,DEFAULT.settings,currency);
 assert.equal(review.count,p.missingCost);
 assert.equal(review.count,review.groups.reduce((s,g)=>s+g.holdings.reduce((n,h)=>n+h.count,0),0));
 for(const g of review.groups)assert.equal(g.advice,ADVICE[g.step]);
}

test('Lots without a known cost are grouped by the reason Holdings gives, with the step that can complete each one',()=>{
 const accounts=[
  shared('Kraken',[bal('BTC',2),bal('SOL',2),bal('ETH',1)],{movements:[movement('dep','SOL',2,0)],events:[buy('eth','ETH','USDT',1,3000,1)]},{tracking:opening('BTC',2)}),
  own('Binance',[bal('BTC',3),bal('TRY',1000,{type:'cash'})],{events:[buy('b','BTC','USD',2,200,0)]},{tracking:opening('TRY',1000)}),
  {...own('Late',[bal('BTC',1)]),history:undefined}
 ];
 const holdings=linkedHoldings(accounts),review=reviewMissingCosts(rowsOf(holdings));
 assert.deepEqual(shown(review),[
  ['Original payment currency cost is not fully known','payment',1,[['ETH · Kraken',1,3000,'add-acquisition']]],
  [RECEIVED,'transfer',1,[['SOL · Kraken',1,300,'add-acquisition']]],
  ['Balance differs from imported history; missing transactions need review','history',1,[['BTC · Binance.com',1,300,'add-acquisition']]],
  [OPENING,'receipt',1,[['BTC · Kraken',1,200,'add-acquisition']]],
  ['Transaction history is incomplete','sync',1,[['BTC · Binance.com',1,100,'add-acquisition']]]
 ]);
 // Cash held when tracking started is costed at face value, so it is not missing.
 coversHoldings(review,holdings);
 assert.deepEqual([review.count,review.value,review.unvalued],[5,3900,0]);
});

test('Accounts costed from their own records give their own reasons, and cash balances have no purchase cost to add',()=>{
 const accounts=[
  own('Binance',[bal('BTC',3),bal('TRY',1000,{type:'cash'})],{events:[buy('b','BTC','USD',2,200,0)]},{tracking:opening('TRY',1000)}),
  {...own('Late',[bal('BTC',1)]),history:undefined},
  {id:'isa',label:'ISA',kind:'trading212',included:true,lastSync:synced,balances:[bal('GBP',80,{type:'cash'})]}
 ];
 const holdings=linkedHoldings(accounts),review=reviewMissingCosts(rowsOf(holdings));
 assert.deepEqual(shown(review),[
  ['Balance differs from imported trades; transfers, rewards or older history may be missing','history',1,[['BTC · Binance.com',1,300,'add-acquisition']]],
  ['Cash balance','cash',2,[['GBP · Trading 212',1,100,null],['TRY · Binance.com',1,25,null]]],
  ['Transaction history not loaded','sync',1,[['BTC · Binance.com',1,100,'add-acquisition']]]
 ]);
 // Each currency balance keeps the explanation Holdings gives for it, unless that is the group's own.
 assert.deepEqual(review.groups[1].holdings.map(h=>h.note),['',OPENING]);
 coversHoldings(review,holdings);
 assert.deepEqual([review.count,review.value,review.unvalued],[4,525,0]);
});

test('Balances from a provider without purchase history, and negative balances, are not sent back to sync',()=>{
 const balancesOnly=(id,kind,balances,extra={})=>({id,label:id,kind,included:true,lastSync:synced,balances,...extra});
 const accounts=[
  balancesOnly('bt','btcturk',[bal('BTC',1),bal('TRY',500,{type:'cash'})]),
  balancesOnly('cb','coinbase',[bal('SOL',2)],{acquisitions:{SOL:{quantity:1,cost:100,currency:'USD',date:'2026-08-01',fx:{USD:1}}}}),
  balancesOnly('ok','okx',[bal('ETH',1)],{acquisitions:{ETH:{quantity:1,cost:2000,currency:'USD',date:'2026-08-01',fx:{USD:1}}}}),
  own('Margin',[bal('ETH',-.5),bal('BTC',1)],{events:[buy('b','BTC','USD',1,90,0)]})
 ];
 const holdings=linkedHoldings(accounts),review=reviewMissingCosts(rowsOf(holdings));
 assert.deepEqual(shown(review),[
  ['Balance changed; review your manually entered purchase details.','entered',1,[['SOL · Coinbase',1,300,'edit-acquisition']]],
  ['This provider currently returns balances only. Purchase history cannot be imported yet.','receipt',1,[['BTC · BtcTurk',1,100,'add-acquisition']]],
  ['Cash balance','cash',1,[['TRY · BtcTurk',1,13,null]]],
  ['Negative balance','negative',1,[['ETH · Binance.com',1,-1500,null]]]
 ]);
 // Purchase details that match the balance complete its cost, as for any connected crypto.
 assert(!review.groups.some(g=>g.holdings.some(h=>h.source==='OKX')));
 assert.equal(review.groups[2].holdings[0].note,'Transaction history not loaded');
 coversHoldings(review,holdings);
 // A negative balance counts at its negative value, as it does in Holdings.
 assert.deepEqual([review.count,review.value,review.unvalued],[4,-1087.5,0]);
});

test('Lots with a known cost, an estimated entry value or entered purchase details stay out of the review',()=>{
 const accounts=[
  shared('a',[bal('BTC',2)],{events:[buy('b','BTC','USD',2,200,0)]}),
  shared('b',[bal('BTC',2)],{usdPrices:{['BTC:'+Math.floor(at(0)/60000)]:{price:100,estimated:true}}},{tracking:opening('BTC',2)}),
  shared('c',[bal('SOL',2)],{movements:[movement('dep','SOL',2,0)]},{acquisitions:{SOL:{quantity:2,cost:150,currency:'USD',date:'2026-08-01',fx:{USD:1}}}}),
  shared('d',[bal('GBP',250,{type:'cash'})],{movements:[movement('dep','GBP',250,0)]})
 ];
 const rows=rowsOf(linkedHoldings(accounts));assert(rows.every(h=>h.costBasis!=null));
 assert.deepEqual(reviewMissingCosts(rows),{count:0,value:0,unvalued:0,groups:[]});
});

test('Manual lots without a cost are edited one by one, and a cost that cannot be converted says why',()=>{
 const holdings=[
  manual('unknown'),manual('unknown-small',{quantity:5}),
  // Paid in GBP on a date with no historical FX: the cost is known but cannot be shown in TRY.
  manual('no-rate',{asset:'XAG',name:'Silver bar',cost:500,costCurrency:'GBP'}),
  manual('known',{cost:20000})
 ];
 const review=reviewMissingCosts(rowsOf(holdings,'TRY'));
 assert.deepEqual(review.groups.map(g=>[g.reason,g.step,g.holdings.map(h=>[h.asset,h.source,h.count,Math.round(h.value),h.action,h.lot.id,h.purchaseDate])]),[
  ['Purchase cost marked as unknown','unknown',[['XAU','Physical',1,40000,'edit','unknown','2026-01-05'],['XAU','Physical',1,20000,'edit','unknown-small','2026-01-05']]],
  ['Historical FX for the purchase date is unavailable','rate',[['XAG','Physical',1,400,'edit','no-rate','2026-01-05']]]
 ]);
 coversHoldings(review,holdings,'TRY');
 // Without a purchase date the cost converts at today's rate, so only a missing rate leaves it out.
 const undated=[manual('undated',{asset:'XAG',cost:500,costCurrency:'GBP',purchaseDate:''})];
 assert.equal(reviewMissingCosts(rowsOf(undated,'TRY')).count,0);
 const noRates=reviewMissingCosts(rowsOf(undated,'TRY',{...market,fx:{USD:1}}));
 assert.deepEqual(noRates.groups.map(g=>[g.reason,g.step,g.unvalued,g.holdings[0].action]),[['Current exchange rate is unavailable','wait',1,'edit']]);
 assert.deepEqual([noRates.count,noRates.value,noRates.unvalued],[1,0,1]);
});

test('Purchase details entered by hand are edited rather than added again, and imported costs wait for historical FX from a sync',()=>{
 const changed=shared('a',[bal('SOL',3)],{movements:[movement('dep','SOL',2,0)]},{acquisitions:{SOL:{quantity:2,cost:150,currency:'USD',date:'2026-08-01',fx:{USD:1}}}});
 assert.deepEqual(shown(reviewMissingCosts(rowsOf(linkedHoldings([changed])))),[['Balance changed; review your manually entered purchase details.','entered',1,[['SOL · Kraken',1,450,'edit-acquisition']]]]);
 // Entered in USD on a date without historical FX for TRY: saving the details again retries it.
 const entered=shared('b',[bal('SOL',2)],{movements:[movement('dep','SOL',2,0)]},{acquisitions:{SOL:{quantity:2,cost:150,currency:'USD',date:'2026-08-01',fx:{USD:1}}}});
 assert.deepEqual(shown(reviewMissingCosts(rowsOf(linkedHoldings([entered]),'TRY'))),[['Historical FX for the purchase date is unavailable','rate',1,[['SOL · Kraken',1,12000,'edit-acquisition']]]]);
 // Bought with GBP before the sync loaded that day's FX: the cost is known in GBP only.
 const imported=[shared('c',[bal('BTC',2)],{events:[buy('g','BTC','GBP',2,160,0)]})];
 const review=reviewMissingCosts(rowsOf(linkedHoldings(imported),'TRY'));
 assert.deepEqual(shown(review),[['Historical FX for the purchase date has not loaded yet','fx',1,[['BTC · Kraken',1,8000,null]]]]);
 assert.deepEqual([review.groups[0].holdings[0].lot.cost,review.groups[0].holdings[0].lot.costCurrency],[160,'GBP']);
 // Once the sync has loaded it, the cost converts and the lot leaves the review.
 imported[0].history.fx={'GBP:2026-09-01':{date:'2026-09-01',rates:{TRY:50,USD:1.25,EUR:1.1}}};
 assert.equal(reviewMissingCosts(rowsOf(linkedHoldings(imported),'TRY')).count,0);
 // Paid in lira with the fee in dollars: no cost at all until that day's FX loads, and purchase
 // details would not replace these imported purchases, so none are offered.
 const twoCurrencies=[shared('d',[bal('BTC',.5)],{events:[{...buy('t','BTC','TRY',.5,1e6,0),fees:[{asset:'USD',amount:5}]}]})];
 assert.deepEqual(shown(reviewMissingCosts(rowsOf(linkedHoldings(twoCurrencies),'TRY'))),[['Historical FX for the purchase date has not loaded yet','fx',1,[['BTC · Kraken',1,2000,null]]]]);
 twoCurrencies[0].history.fx={'USD:2026-09-01':{date:'2026-09-01',rates:{TRY:40,USD:1}}};
 assert.equal(reviewMissingCosts(rowsOf(linkedHoldings(twoCurrencies),'TRY')).count,0);
});

test('Lots of one holding are counted together, groups and holdings run from the largest value, and lots without a value come last',()=>{
 const lot=(id,asset,value,extra={})=>({id,type:'crypto',asset,name:asset,quantity:1,connected:true,connectionId:'k',sourceKind:'kraken',cost:null,costBasis:null,value,costStatus:RECEIVED,...extra});
 const review=reviewMissingCosts([
  lot('1','SOL',10),lot('2','SOL',5),lot('3','BTC',null),lot('4','ETH',40),
  lot('5','ADA',1,{costStatus:OPENING}),lot('6','DOT',null,{costStatus:'Transaction history is incomplete'}),
  // The same asset in another account is its own holding.
  lot('7','SOL',2,{connectionId:'k2'}),
  {id:'8',type:'crypto',asset:'BTC',costBasis:100,value:200}
 ]);
 assert.deepEqual(shown(review),[
  [RECEIVED,'transfer',5,[['ETH · Kraken',1,40,'add-acquisition'],['SOL · Kraken',2,15,'add-acquisition'],['SOL · Kraken',1,2,'add-acquisition'],['BTC · Kraken',1,null,'add-acquisition']]],
  [OPENING,'receipt',1,[['ADA · Kraken',1,1,'add-acquisition']]],
  ['Transaction history is incomplete','sync',1,[['DOT · Kraken',1,null,'add-acquisition']]]
 ]);
 assert.deepEqual([review.count,review.value,review.unvalued],[7,58,2]);
 assert.deepEqual(reviewMissingCosts(undefined),{count:0,value:0,unvalued:0,groups:[]});
});

test('A balance that differs from its imported history shows both figures and the records that are likely missing',()=>{
 const [MORE_HELD,LESS_HELD]=DIFFERENCES,HISTORY='Balance differs from imported history; missing transactions need review',TRADES='Balance differs from imported trades; transfers, rewards or older history may be missing';
 const figures=review=>review.groups.map(g=>[g.reason,g.holdings.map(h=>[h.asset+' · '+h.lot.connectionId,h.difference&&[h.difference.balance,h.difference.history,h.difference.decimals,h.difference.note]])]);
 // Costed by the shared calculation: one account holds more than its records show, one less.
 const shares=[
  shared('more',[bal('BTC',3)],{events:[buy('b','BTC','USD',2,200,0)]}),
  shared('less',[bal('ETH',1)],{events:[buy('e','ETH','USD',2,6000,0)]}),
  // The balance held when tracking started counts as part of the history, and the balance is the
  // account's whole balance of the asset across its wallets.
  shared('tracked',[bal('SOL',4),bal('SOL',1,{id:'SOL-earn',wallet:'Earn'})],{events:[buy('s','SOL','USD',1,150,1)]},{tracking:opening('SOL',2)}),
  // A history that is still loading is not compared with the balance.
  shared('loading',[bal('BTC',1)],{complete:false,events:[buy('b','BTC','USD',2,200,0)]})
 ];
 const review=reviewMissingCosts(rowsOf(linkedHoldings(shares)));
 assert.deepEqual(figures(review),[
  [HISTORY,[['ETH · less',[1,2,8,LESS_HELD]],['SOL · tracked',[5,3,8,MORE_HELD]],['BTC · more',[3,2,8,MORE_HELD]]]],
  ['Transaction history is incomplete',[['BTC · loading',null]]]
 ]);
 // Both wallets of the tracked SOL are one holding with one difference.
 assert.equal(review.groups[0].holdings[1].count,2);
 coversHoldings(review,linkedHoldings(shares));
 // Costed from the account's own records, in both directions.
 const owns=[own('own-more',[bal('BTC',3)],{events:[buy('b','BTC','USD',2,200,0)]}),own('own-less',[bal('ETH',.5)],{events:[buy('e','ETH','USD',2,6000,0)]})];
 assert.deepEqual(figures(reviewMissingCosts(rowsOf(linkedHoldings(owns)))),[[TRADES,[['ETH · own-less',[.5,2,8,LESS_HELD]],['BTC · own-more',[3,2,8,MORE_HELD]]]]]);
 // A balance whose records match apart from a negative balance in another wallet leaves a remainder
 // without figures, since its history does add up to the account's balance.
 const margin=own('margin',[bal('BTC',1),bal('BTC',-.2,{id:'BTC-margin',wallet:'Margin'})],{events:[buy('b','BTC','USD',.8,80,0)]});
 const rest=reviewMissingCosts(rowsOf(linkedHoldings([margin])));
 assert.deepEqual(rest.groups.map(g=>[g.reason,g.holdings.map(h=>h.difference)]),[[TRADES,[null]],['Negative balance',[null]]]);
});

test('A balance and a history that the review compares always show as different numbers',()=>{
 assert.equal(decimals(.03,.02),8);
 assert.equal(decimals(1.5,1.49999999),8);
 // Rounded to eight decimals these two read the same, so they get as many as they need.
 assert.equal(decimals(.01,.0100000002),10);
 assert.equal(decimals(2,2.000000000000004),15);
 assert.equal(decimals(1,1+Number.EPSILON),16);
 // Browsers round a half at the last decimal up, so 0.123456785 reads 0.12345679 at eight decimals,
 // where toFixed gives 0.12345678.
 assert.equal(decimals(.123456785,.12345679),9);
 // Pairs closer than the tolerance that matches a balance with its records never reach the review.
 // Even for those, the decimals stop at 20, the most every browser formats.
 const next=x=>{const n=new Float64Array([x]);new BigInt64Array(n.buffer)[0]+=1n;return n[0];};
 assert.equal(decimals(1e-5,next(1e-5)),20);
 // Every pair further apart than that tolerance reads as two numbers in every language, including
 // halves at the last decimal, small, large and negative quantities and differences just over the
 // tolerance. A figure that rounds to zero reads 0, never -0.
 const pairs=[[.03,.02],[.123456785,.12345679],[.000012345,.0000123455],[1.5,-.5],[.5,-4e-9],[3e-10,-1e-9],[2,-1e-12]];
 for(let e=-6;e<=12;e++)for(const m of [1,1.23456785,4.999999995,7.5,9.87654321]){
  const a=m*10**e,gap=Math.max(1e-10,a*1e-8);
  for(const k of [1.0001,1.5,2,10,1234.5])pairs.push([a,a+gap*k],[a,a-gap*k],[a,-gap*k]);
  // A half at the eighth or ninth decimal next to the value it rounds to.
  for(const d of [8,9]){const half=Math.floor(a*10**d)/10**d+5/10**(d+1);if(Math.abs(half-a)>gap)pairs.push([half,a]);}
 }
 let compared=0;
 for(const [balance,history] of pairs){
  const review=reviewMissingCosts([{id:'x',type:'crypto',asset:'BTC',quantity:1,connected:true,connectionId:'k',sourceKind:'kraken',cost:null,costBasis:null,value:1,costStatus:'Balance differs from imported history; missing transactions need review',balanceQuantity:balance,historyQuantity:history}]);
  assert.equal(review.groups[0].step,'history');const shown=review.groups[0].holdings[0].difference;
  if(Math.abs(balance-history)<=Math.max(1e-10,Math.abs(balance)*1e-8)){assert.equal(shown,null);continue;}
  compared++;
  for(const locale of ['tr-TR','en-GB','es-ES','ru-RU','fr-FR','de-DE']){
   const format=value=>new Intl.NumberFormat(locale,{maximumFractionDigits:shown.decimals}).format(value);
   assert.notEqual(format(shown.balance),format(shown.history),balance+' and '+history+' in '+locale);
   for(const value of [shown.balance,shown.history])assert.doesNotMatch(format(value),/^[-\u2212]0$/,balance+' and '+history+' in '+locale);
  }
 }
 assert(compared>600,'compared '+compared+' pairs');
});

test('What the imported history adds up to starts from the balance observed and counts every record in full, and an amount owed leaves the figures out',()=>{
 const [MORE_HELD,LESS_HELD]=DIFFERENCES,HISTORY='Balance differs from imported history; missing transactions need review',TRADES='Balance differs from imported trades; transfers, rewards or older history may be missing';
 const sell=(id,base,quote,quantity,received,n,extra={})=>({id,base,quote,quantity,paid:received,time:at(n),source:'Spot',side:'SELL',fee:0,feeAsset:quote,...extra});
 // Both figures as the review rounds them.
 const figures=review=>review.groups.map(g=>[g.reason,g.holdings.map(h=>[h.asset+' · '+h.lot.connectionId,h.difference&&[+h.difference.balance.toFixed(h.difference.decimals),+h.difference.history.toFixed(h.difference.decimals),h.difference.note]])]);
 // Tracking that started from records which matched the balance, rather than from an opening balance.
 const matchedAt=(asset,quantity,n)=>({at:at(0),lots:[{id:'b',asset,quantity,parts:[{amount:quantity*100,currency:'USD',date:'2026-09-01'}],time:at(n),source:'Spot'}],resets:{}});
 const shares=[
  // Tracking started at 1 BTC, then 2 BTC came in without a record and a sale of 1.5 BTC was imported.
  // The sale takes the 1 BTC and 0.5 BTC that no record holds, so the history adds up to -0.5 BTC.
  shared('oversold',[bal('BTC',1.5)],{events:[sell('s','BTC','USD',1.5,150,10)]},{tracking:opening('BTC',1)}),
  // A withdrawal and a fee paid in another asset count in full too.
  shared('withdrawn',[bal('BTC',.5)],{movements:[movement('w','BTC',-1.5,10)]},{tracking:opening('BTC',1)}),
  shared('fee',[bal('ETH',.5)],{events:[sell('s','SOL','USD',.2,30,10,{fees:[{asset:'ETH',amount:.01}]})]}),
  // A sale beyond the records before tracking started is replaced by the balance observed then,
  // whether or not the checkpoint had to fill the book, and for an asset not held then as well.
  shared('observed',[bal('ETH',1.2)],{events:[sell('s','ETH','USD',1.5,4500,-10)]},{tracking:opening('ETH',1)}),
  shared('matched',[bal('BTC',.3999)],{events:[sell('s','BTC','USD',2,200,-30),buy('b','BTC','USD',.5,50,-20)],movements:[movement('w','BTC',-.1,10)]},{tracking:matchedAt('BTC',.5,-20)}),
  shared('not-held',[bal('ETH',1.5)],{events:[sell('s','ETH','USD',1,3000,-10),buy('b','ETH','USD',2,6000,10)]},{tracking:{at:at(0),lots:[],resets:{}}}),
  // So is a balance that a later sync found at zero.
  shared('emptied',[bal('ETH',.8)],{events:[sell('s','ETH','USD',1.5,4500,3),buy('b','ETH','USD',1,3000,6)]},{tracking:{...opening('ETH',1),resets:{ETH:at(5)}}}),
  // Rewards too small to keep their own lots still count.
  shared('dust',[bal('BTC',2.00000005)],{events:[buy('b','BTC','USD',2,200,1)],movements:Array.from({length:10},(_,i)=>movement('r'+i,'BTC',1e-8,2+i,{source:'Reward'}))}),
  // Records that add up to the balance, but sell before they buy, show no figures, even when the sum
  // is off in the last binary digit (0.3 - 0.1 is 0.19999999999999998).
  shared('order',[bal('SOL',.2)],{events:[sell('s','SOL','USD',.1,15,1),buy('b','SOL','USD',.3,45,2)]}),
  // An amount owed in a margin wallet: the account's balance of the asset is smaller than the Spot balance.
  shared('owed',[bal('USDT',1),bal('USDT',-1.5,{id:'USDT-margin',wallet:'Margin'})],{events:[buy('u','USDT','USD',.8,.8,0)]}),
  // The part of a spend beyond the lots counts in full even when it is too small a share of the spend
  // to need an entry of its own, such as 5 of a sale of 1e9, whether or not later lots are left.
  shared('rounding',[bal('DOGE',18)],{events:[buy('a','DOGE','USD',1e9,1e8,1),buy('b','DOGE','USD',20,2,2),sell('s','DOGE','USD',1e9+5,1e8,3)]}),
  shared('rounding-out',[bal('DOGE',100)],{events:[buy('a','DOGE','USD',1e9,1e8,1),sell('s','DOGE','USD',1e9+5,1e8,2)]})
 ];
 const review=reviewMissingCosts(rowsOf(linkedHoldings(shares)));
 assert.deepEqual(figures(review),[
  [HISTORY,[['ETH · not-held',[1.5,2,LESS_HELD]],['ETH · observed',[1.2,1,MORE_HELD]],['ETH · emptied',[.8,1,LESS_HELD]],['ETH · fee',[.5,-.01,MORE_HELD]],['BTC · dust',[2.00000005,2.0000001,LESS_HELD]],
   ['BTC · oversold',[1.5,-.5,MORE_HELD]],['BTC · withdrawn',[.5,-.5,MORE_HELD]],['BTC · matched',[.3999,.4,LESS_HELD]],['SOL · order',null],['USDT · owed',null],
   ['DOGE · rounding',[18,15,MORE_HELD]],['DOGE · rounding-out',[100,-5,MORE_HELD]]]],
  ['Negative balance',[['USDT · owed',null]]]
 ]);
 coversHoldings(review,linkedHoldings(shares));
 // The account's own records: the history counts from the balance held when tracking started, every
 // record after it counts in full, and a balance that went to zero at a sync starts it again.
 const owns=[
  own('own-tracked',[bal('SOL',5)],{events:[buy('b','SOL','USD',1,150,10)]},{tracking:opening('SOL',2)}),
  own('own-oversold',[bal('BTC',1.5)],{events:[sell('s','BTC','USD',1.5,150,10)]},{tracking:opening('BTC',1)}),
  own('own-withdrawn',[bal('BTC',.5)],{movements:[movement('w','BTC',-1.5,10)]},{tracking:opening('BTC',1)}),
  own('own-fee',[bal('ETH',.5)],{events:[sell('s','SOL','USD',.2,30,10,{fees:[{asset:'ETH',amount:.01}]})]}),
  own('own-less',[bal('ETH',.2)],{events:[buy('b','ETH','USD',2,6000,1),sell('s','ETH','USD',2.5,7500,2),buy('c','ETH','USD',1,3000,3)]}),
  own('own-owed',[bal('BTC',1),bal('BTC',-1.5,{id:'BTC-margin',wallet:'Margin'})],{events:[buy('b','BTC','USD',.8,80,0)]}),
  own('own-emptied',[bal('ETH',1.2)],{events:[sell('s','ETH','USD',1.5,4500,3),buy('b','ETH','USD',1,3000,6)]},{tracking:{...opening('ETH',1),resets:{ETH:at(5)}}}),
  own('own-rounding',[bal('DOGE',100)],{events:[buy('a','DOGE','USD',1e9,1e8,1),sell('s','DOGE','USD',1e9+5,1e8,2)]})
 ];
 const ownReview=reviewMissingCosts(rowsOf(linkedHoldings(owns)));
 assert.deepEqual(figures(ownReview),[
  [TRADES,[['ETH · own-emptied',[1.2,1,MORE_HELD]],['ETH · own-fee',[.5,-.01,MORE_HELD]],['SOL · own-tracked',[5,3,MORE_HELD]],['ETH · own-less',[.2,.5,LESS_HELD]],
   ['BTC · own-oversold',[1.5,-.5,MORE_HELD]],['BTC · own-owed',null],['BTC · own-withdrawn',[.5,-.5,MORE_HELD]],['DOGE · own-rounding',[100,-5,MORE_HELD]]]],
  ['Negative balance',[['BTC · own-owed',null]]]
 ]);
 coversHoldings(ownReview,linkedHoldings(owns));
});

test('Every reason the cost code gives for an unknown cost has a step in the review',()=>{
 // Explanations written next to a known cost or as a note are not reasons for a missing one.
 const notMissing=new Set(['Cash balance','Broker aggregate cost. Converted cost uses current FX; original fills are in Purchases.','Trading 212 authoritative position; uninvested Pie cash is included once.','Includes entry-value baseline. This is tracked capital, not a verified original purchase cost.','Purchase details entered by you. Quantity is still synced from the account.','Imported transactions · FIFO capital allocation. Balances remain authoritative. Not a tax report.']);
 const written=new Set();
 for(const file of ['connections-view.cjs','portfolio-ledger.cjs','transaction-ledger.cjs'])
  for(const [,expression] of fs.readFileSync(path.join(__dirname,'..','electron',file),'utf8').matchAll(/\b(?:reason|costStatus|notes)\s*:((?:'[^']*'|"[^"]*"|[^'",}])*)/g))
   for(const [,single,double] of expression.matchAll(/'([^']*)'|"([^"]*)"/g))if(/\s/.test(single??double))written.add(single??double);
 assert(written.has(OPENING)&&written.has(RECEIVED),'The scan of the cost code found its explanations');
 assert.deepEqual([...written].filter(text=>!notMissing.has(text)).sort(),Object.keys(STEPS).sort());
 assert.deepEqual(Object.keys(ADVICE).sort(),[...new Set([...Object.values(STEPS),'unknown','rate','fx','wait','cash','other','negative'])].sort());
});

const untranslated=texts=>[...new Set(texts)].flatMap(text=>['tr','es','ru','fr','de'].filter(language=>!(researchTranslations[text.trim()]?.[language]??translations[text.trim()]?.[language])).map(language=>language+': '+text));
test('Every reason and step the review shows has Turkish, Spanish, Russian, French and German text',()=>{
 assert.deepEqual(untranslated([...Object.keys(STEPS),...REASONS,...Object.values(ADVICE),...DIFFERENCES]),[]);
});

test('Every label of the review and of the purchase details editor it opens has Turkish, Spanish, Russian, French and German text',()=>{
 const labels=new Set();
 for(const file of ['cost-review.jsx','acquisition-editor.jsx']){
  const source=fs.readFileSync(path.join(__dirname,'..','src',file),'utf8');
  // Text passed to tr(), directly or as a branch of a condition.
  for(const [,args] of source.matchAll(/\b(?:tr|named)\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g))for(const [,single,double] of args.matchAll(/(?:^|[?:]|\|\|)\s*(?:'([^']*)'|"([^"]*)")/g))labels.add(single??double);
  // Labels kept in a list: where a step continues and the action for each holding.
  for(const [,label] of source.matchAll(/(?:\['[a-z]+',|'[a-z-]+':|\b[a-z]+:)'([A-Z][^']*)'/g))labels.add(label);
 }
 // Messages the editor shows when the main process refuses the details.
 const checks=fs.readFileSync(path.join(__dirname,'..','electron','acquisition.cjs'),'utf8');
 for(const [,message] of checks.matchAll(/throw Error\('([^']*)'\)/g))labels.add(message);
 for(const message of ['Invalid asset symbol.','Connection not found.'])labels.add(message);
 for(const text of ['Missing costs','Review missing costs','Lots without a known cost','Balance','Imported history','Open Transfer review','Open Purchases','Manage connections','Add purchase details','Edit purchase details','Edit lot','Show all','Purchase details','Save purchase details','Use imported history again','Enter a valid purchase cost and currency.'])
  assert(labels.has(text),'The review or the purchase details editor no longer shows: '+text);
 assert.deepEqual(untranslated([...labels]),[]);
});
