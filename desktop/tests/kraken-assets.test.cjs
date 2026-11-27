const {test}=require('node:test'),assert=require('node:assert/strict');
const {assetSymbol}=require('../electron/kraken-assets.cjs');
const {normalize,withFunding,fetchFunding}=require('../electron/funding-history.cjs');
const kraken=require('../electron/kraken-history.cjs');
const {matchTransfers}=require('../electron/portfolio-ledger.cjs');
const T=Date.parse('2026-09-01T10:00:00Z');
const LEGACY={XETC:'ETC',XETH:'ETH',XLTC:'LTC',XMLN:'MLN',XREP:'REP',XXBT:'BTC',XXDG:'DOGE',XXLM:'XLM',XXMR:'XMR',XXRP:'XRP',XZEC:'ZEC',ZAUD:'AUD',ZCAD:'CAD',ZEUR:'EUR',ZGBP:'GBP',ZJPY:'JPY',ZUSD:'USD'};
const ASSETS={XXRP:{altname:'XRP'},XLTC:{altname:'LTC'}};
const ledger=(refid,asset,amount,fee,type)=>({refid,time:T/1000,type,subtype:'',aclass:'currency',asset,amount,fee});
const deposit={refid:'FTQcuak',asset:'XXRP',txid:'7B3E0C0F',method:'Ripple XRP',info:'rAddress',amount:'250',fee:'0',time:T/1000,status:'Success'};
test('Kraken legacy asset names resolve without asset metadata, including wallet suffixes',()=>{
 for(const [raw,asset]of Object.entries(LEGACY)){assert.equal(assetSymbol(raw),asset,raw);assert.equal(assetSymbol(raw+'.F',{}),asset,raw+'.F');}
});
test('Kraken asset metadata still decides the symbol and modern names stay unchanged',()=>{
 assert.equal(assetSymbol('XXRP',{XXRP:{altname:'XRPNEW'}}),'XRPNEW');assert.equal(assetSymbol('XXBT.B',{XXBT:{altname:'XBT'}}),'BTC');assert.equal(assetSymbol('XXDG',{XXDG:{altname:'XDG'}}),'DOGE');assert.equal(assetSymbol('XLTC.S',ASSETS),'LTC');
 for(const asset of ['SOL','DOT','ADA','USDT','USDC','XTZ','ZRX','CHF'])assert.equal(assetSymbol(asset),asset);
 assert.throws(()=>assetSymbol(12));assert.throws(()=>assetSymbol('ETH2.T'));assert.throws(()=>assetSymbol('__proto__'));
});
test('Kraken funding records use the ledger symbol for legacy assets',()=>{
 assert.equal(normalize('kraken',deposit,'deposit').asset,'XRP');assert.equal(normalize('kraken',{...deposit,asset:'XLTC'},'withdrawal').asset,'LTC');
});
test('Kraken XRP and LTC transfers receive funding hashes, including records saved before symbol mapping',()=>{
 const {movements}=kraken.normalize({a:ledger('FTQcuak','XXRP','250','0','deposit'),b:ledger('LTCout','XLTC','-3','0.01','withdrawal')},ASSETS);
 assert.deepEqual(movements.map(m=>m.asset),['XRP','LTC']);
 const saved={refid:'LTCout',asset:'XLTC',txid:'ab12',network:'Litecoin',address:'ltc1q',time:T,quantity:3,fee:.01,direction:'withdrawal'};
 const account={kind:'kraken',funding:{records:[normalize('kraken',deposit,'deposit'),saved]}},original=structuredClone(account);
 const h=withFunding(account,{movements,events:[]});assert.deepEqual(account,original);
 assert.equal(h.movements[0].txid,'7B3E0C0F');assert.equal(h.movements[0].network,'Ripple XRP');assert.equal(h.movements[0].netQuantity,250);
 assert.equal(h.movements[1].txid,'ab12');assert.equal(h.movements[1].netQuantity,3);
 for(const asset of ['XXRP','ETH2.T',undefined]){const other=withFunding({kind:'kraken',funding:{records:[{...saved,asset}]}},{movements,events:[]});assert.equal(other.movements[1].txid,undefined,String(asset));}
 const binance={id:'binance',label:'Binance',included:true,balances:[],history:{accountingVersion:2,complete:true,events:[],movements:[{id:'binance:funding:withdrawal:1',asset:'XRP',delta:-250.25,fee:.25,netQuantity:250,time:T-60000,txid:'7b3e0c0f',network:'XRP',source:'Withdrawal'}]}};
 assert.equal(matchTransfers([binance,{id:'kraken',label:'Kraken',included:true,balances:[],history:h}]).size,1);
});
test('Refetching a Kraken deposit saved under its legacy name replaces it instead of adding a copy',async()=>{
 const reply=result=>({ok:true,status:200,text:async()=>JSON.stringify({error:[],result})});
 const account={kind:'kraken',apiKey:'fixture',apiSecret:Buffer.from('fixture').toString('base64'),funding:{records:[{refid:'FTQcuak',asset:'XXRP',txid:'7B3E0C0F',time:T,quantity:250,fee:0,direction:'deposit'}],complete:true}};
 const h=await fetchFunding(account,{now:T+3600000,fetcher:async url=>reply(url.endsWith('/DepositStatus')?[deposit]:[])});
 assert.equal(h.complete,true);assert.equal(h.records.length,1);assert.equal(h.records[0].asset,'XRP');assert.equal(account.funding.records[0].asset,'XXRP');
});
