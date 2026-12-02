const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {linkedHoldings}=require('../electron/connections-view.cjs');
const {key}=require('../electron/history-values.cjs');
const {portfolio,DEFAULT}=require('../electron/domain.cjs');
const {holdingSource}=require('../electron/holding-source.cjs');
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
const IMPORTED='Imported transactions · FIFO capital allocation. Balances remain authoritative. Not a tax report.';
const OPENING='Balance present when tracking started; purchase date and cost are unknown.',RECEIVED='Received by transfer or reward; original purchase cost is unknown.';
const ESTIMATE='Includes entry-value baseline. This is tracked capital, not a verified original purchase cost.';
const UNEXPLAINED='Balance differs from imported trades; transfers, rewards or older history may be missing';
// Each situation lists every Holdings row it produces as [cost explanation, lot note].
const cases=[
 ['a balance held when tracking started, with no USD price for that minute',[shared('a',[bal('BTC',2)],{},{tracking:opening('BTC',2)})],[[OPENING,IMPORTED]]],
 ['a balance held when tracking started, valued at that minute',[shared('a',[bal('BTC',2)],{usdPrices:{[key('BTC',at(0))]:{price:100,estimated:true}}},{tracking:opening('BTC',2)})],[[ESTIMATE,IMPORTED]]],
 ['part of that balance moved by a linked transfer to another account, which received it',[
  shared('a',[bal('BTC',1.5)],{movements:[movement('out','BTC',-.5,1,{txid:'0xabc'})]},{tracking:opening('BTC',2)}),
  shared('b',[bal('BTC',.5)],{movements:[movement('in','BTC',.5,2,{txid:'abc'})]})],[[OPENING,IMPORTED],[RECEIVED,IMPORTED]]],
 ['coins deposited from outside the connected accounts, with no USD price',[shared('a',[bal('SOL',2)],{movements:[movement('dep','SOL',2,0)]})],[[RECEIVED,IMPORTED]]],
 ['cash held when tracking started, which keeps its face value as its cost',[shared('a',[bal('TRY',1000,{type:'cash'})],{},{tracking:opening('TRY',1000)})],[['Cash balance',IMPORTED]]],
 ['cash deposited from outside the connected accounts',[shared('a',[bal('GBP',250,{type:'cash'})],{movements:[movement('dep','GBP',250,0)]})],[['Cash balance',IMPORTED]]],
 ['a purchase paid with coins whose cost is unknown',[shared('a',[bal('ETH',1)],{events:[buy('eth','ETH','USDT',1,3000,1)]})],[['Original payment currency cost is not fully known',IMPORTED]]],
 ['a negative balance in another wallet, next to coins deposited with no USD price',[shared('a',[bal('BTC',3),bal('BTC',-1,{id:'BTC.M',wallet:'Margin'})],{movements:[movement('dep','BTC',2,0)]})],
  [[RECEIVED,IMPORTED],[UNEXPLAINED,null],['Historical entry price is unavailable; cost remains incomplete',null]]],
 ['a history the provider did not return in full',[shared('a',[bal('BTC',1)],{complete:false,events:[buy('b','BTC','USD',1,100,0)]})],[['Transaction history is incomplete',null]]],
 ['a wallet that could not be read',[shared('a',[bal('BTC',1)],{events:[buy('b','BTC','USD',1,100,0)]},{coverage:[{wallet:'Earn',ok:false}]})],[['Some wallet balances are unavailable',null]]],
 ['a balance larger than the shared history explains',[shared('a',[bal('BTC',3)],{events:[buy('b','BTC','USD',2,200,0)]})],[['Balance differs from imported history; missing transactions need review',null]]],
 ['a balance just above what the history explains, within the matching tolerance',[shared('a',[bal('BTC',1+5e-9)],{events:[buy('b','BTC','USD',1,100,0)]})],[[null,IMPORTED],[UNEXPLAINED,null]]],
 ['purchase details entered by hand for the whole balance',[shared('a',[bal('SOL',2)],{movements:[movement('dep','SOL',2,0)]},{acquisitions:{SOL:{quantity:2,cost:150,currency:'USD',date:'2026-08-01',fx:{USD:1}}}})],[[null,'Purchase details entered by you. Quantity is still synced from the account.']]],
 ['purchase details entered by hand before the balance changed',[shared('a',[bal('SOL',3)],{movements:[movement('dep','SOL',2,0)]},{acquisitions:{SOL:{quantity:2,cost:150,currency:'USD',date:'2026-08-01',fx:{USD:1}}}})],[['Balance changed; review your manually entered purchase details.',null]]],
 ['an account whose history has not loaded yet',[{...own('a',[bal('BTC',1)]),history:undefined}],[['Transaction history not loaded',null]]],
 ['own records: a balance held when tracking started',[own('a',[bal('BTC',2)],{},{tracking:opening('BTC',2)})],[[OPENING,IMPORTED]]],
 ['own records: coins received by a deposit',[own('a',[bal('SOL',2)],{movements:[movement('dep','SOL',2,0)]})],[[RECEIVED,IMPORTED]]],
 ['own records: cash held when tracking started, which they give no cost',[own('a',[bal('TRY',1000,{type:'cash'})],{},{tracking:opening('TRY',1000)})],[[OPENING,IMPORTED]]],
 ['own records: a purchase with a known cost',[own('a',[bal('BTC',2)],{events:[buy('b','BTC','TRY',2,200,0)]})],[[null,IMPORTED]]],
 ['own records: a balance larger than the history explains',[own('a',[bal('BTC',3)],{events:[buy('b','BTC','TRY',2,200,0)]})],[[UNEXPLAINED,null]]],
 ['own records: a history the provider did not return in full',[own('a',[bal('BTC',2)],{complete:false,events:[buy('b','BTC','TRY',2,200,0)]})],[['Transaction history is incomplete',null]]],
 ['own records: a wallet that could not be read',[own('a',[bal('BTC',2)],{events:[buy('b','BTC','TRY',2,200,0)]},{coverage:[{wallet:'Earn',ok:false}]})],[['Some wallet balances are unavailable',null]]],
 ['a Trading 212 account with cash and a position',[{id:'t',kind:'trading212',label:'Trading 212',included:true,lastSync:synced,balances:[
  {id:'cash:GBP',asset:'GBP',name:'Cash',type:'cash',quantity:100,available:100},
  {id:'AAPL_US_EQ',asset:'AAPL',name:'Apple',type:'stock',quantity:2,available:2,brokerCost:300,brokerCostCurrency:'GBP'}]}],
  [['Cash balance','Trading 212 authoritative position; uninvested Pie cash is included once.'],['Broker aggregate cost. Converted cost uses current FX; original fills are in Purchases.','Trading 212 authoritative position; uninvested Pie cash is included once.']]]
];
const shown=accounts=>linkedHoldings(accounts).map(h=>[h.costStatus??null,h.notes||null]);

test('Holdings explains each missing or estimated cost, and a balance held when tracking started as such',()=>{
 // Compared together, so a failure lists every situation that changed.
 assert.deepEqual(Object.fromEntries(cases.map(([situation,accounts])=>[situation,shown(accounts)])),Object.fromEntries(cases.map(([situation,,rows])=>[situation,rows])));
 // The cash note sits next to a known cost: the face value, with no purchase date.
 const cash=cases.filter(([situation])=>situation.startsWith('cash '));assert.equal(cash.length,2);
 for(const [situation,accounts] of cash){const [h]=linkedHoldings(accounts);assert.equal(h.cost,h.quantity,situation);assert.equal(h.costCurrency,h.asset,situation);assert.equal(h.purchaseDate,'',situation);}
});

// The interface looks up the trimmed text, research texts first, as desktop/src/i18n.js does.
const untranslated=texts=>[...new Set(texts)].flatMap(text=>['tr','es','ru','fr','de'].filter(language=>!(researchTranslations[text.trim()]?.[language]??translations[text.trim()]?.[language])).map(language=>language+': '+text));

test('Every cost explanation, note and sale estimate source in the lot details has Turkish, Spanish, Russian, French and German text',()=>{
 // BTC and ETH have a best bid, SOL and the stock only a last price.
 const market={fx:{USD:1,TRY:40,GBP:.8},crypto:{BTC:{usd:100,bidUSD:99},ETH:{usd:3000,bidUSD:2999},SOL:{usd:150},USDT:{usd:1}}};
 const texts=new Set(),sources=new Set();
 for(const [,accounts] of cases)for(const h of portfolio(linkedHoldings(accounts),market,DEFAULT.settings).rows){for(const text of [h.costStatus,h.notes])if(text)texts.add(text);sources.add(h.saleMethod);}
 assert.deepEqual([...sources].sort(),['Binance best bid','Binance best bid · available balance','FX reference','Last price estimate · available balance']);
 // Explanations written in the code, including any that no situation above reaches. The scan must find each one shown above.
 const written=new Set();
 for(const file of ['connections-view.cjs','portfolio-ledger.cjs','transaction-ledger.cjs'])
  for(const [,expression] of fs.readFileSync(path.join(__dirname,'..','electron',file),'utf8').matchAll(/\b(?:reason|costStatus|notes)\s*:((?:'[^']*'|"[^"]*"|[^'",}])*)/g))
   for(const [,single,double] of expression.matchAll(/'([^']*)'|"([^"]*)"/g))if(/\s/.test(single??double))written.add(single??double);
 for(const text of texts)assert(written.has(text),'The scan of the code missed: '+text);
 assert.deepEqual(untranslated([...written,...sources]),[]);
});

test('Every label of the Holdings page and every place a holding is kept has Turkish, Spanish, Russian, French and German text',()=>{
 const source=fs.readFileSync(path.join(__dirname,'..','src','hardearner.jsx'),'utf8');
 const between=(from,to)=>{const start=source.indexOf(from);assert(start>=0,'desktop/src/hardearner.jsx no longer has '+from);return source.slice(start,source.indexOf(to,start+from.length));};
 // The summary, notices and tabs above the table, then the table with its lot details.
 const page=between("{page==='Holdings'&&<>","{personalTab==='Connections'")+between('function HoldingRows','\nfunction '),labels=new Set();
 // Text passed to tr(), directly or as a branch of a condition.
 for(const [,args] of page.matchAll(/\btr\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g))for(const [,single,double] of args.matchAll(/(?:^|[?:]|\|\|)\s*(?:'([^']*)'|"([^"]*)")/g))labels.add(single??double);
 // Tabs and filters list their labels in an array, alone or as [key, label] pairs.
 for(const [,list] of page.matchAll(/\[((?:'[^']*',?)+)\]\.map\(/g))for(const [,label] of list.matchAll(/'([A-Z][^']*)'/g))labels.add(label);
 for(const [,label] of page.matchAll(/\['[a-z]+','([^']+)'\]/g))labels.add(label);
 for(const text of ['TRACKED CAPITAL','Performance','Stocks & funds','Tracked capital','REMAINING PURCHASE COST','Manually entered purchase details','Imported purchase fees already included','Part of this balance is locked. Spot P/L covers the whole holding; sale P/L is unavailable until the whole lot is available.','Sale estimates exclude exchange fees, slippage and tax.','Last sync: '])
  assert(labels.has(text),'The Holdings page no longer shows: '+text);
 // Where a holding is kept, shown next to its name. Account names such as Kraken are names and stay as they are.
 const places=[{connected:true,sourceKind:'truelayer'},{connected:true},...['physical','bank','exchange','wallet','other'].map(storageType=>({storageType})),{type:'metal'},{type:'crypto'}].map(holdingSource);
 assert.deepEqual(untranslated([...labels,...places]),[]);
});
