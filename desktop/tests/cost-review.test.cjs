const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {reviewMissingCosts,STEPS,ADVICE,REASONS}=require('../electron/cost-review.cjs');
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
 assert.deepEqual(untranslated([...Object.keys(STEPS),...REASONS,...Object.values(ADVICE)]),[]);
});

test('Every label of the review and of the purchase details editor it opens has Turkish, Spanish, Russian, French and German text',()=>{
 const labels=new Set();
 for(const file of ['cost-review.jsx','acquisition-editor.jsx']){
  const source=fs.readFileSync(path.join(__dirname,'..','src',file),'utf8');
  // Text passed to tr(), directly or as a branch of a condition.
  for(const [,args] of source.matchAll(/\btr\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g))for(const [,single,double] of args.matchAll(/(?:^|[?:]|\|\|)\s*(?:'([^']*)'|"([^"]*)")/g))labels.add(single??double);
  // Labels kept in a list: where a step continues and the action for each holding.
  for(const [,label] of source.matchAll(/(?:\['[a-z]+',|'[a-z-]+':|\b[a-z]+:)'([A-Z][^']*)'/g))labels.add(label);
 }
 // Messages the editor shows when the main process refuses the details.
 const checks=fs.readFileSync(path.join(__dirname,'..','electron','acquisition.cjs'),'utf8');
 for(const [,message] of checks.matchAll(/throw Error\('([^']*)'\)/g))labels.add(message);
 for(const message of ['Invalid asset symbol.','Connection not found.'])labels.add(message);
 for(const text of ['Missing costs','Review missing costs','Lots without a known cost','Open Transfer review','Open Purchases','Manage connections','Add purchase details','Edit purchase details','Edit lot','Show all','Purchase details','Save purchase details','Use imported history again','Enter a valid purchase cost and currency.'])
  assert(labels.has(text),'The review or the purchase details editor no longer shows: '+text);
 assert.deepEqual(untranslated([...labels]),[]);
});
