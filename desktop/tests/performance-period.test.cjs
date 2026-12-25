const {test}=require('node:test'),assert=require('node:assert/strict');
const {observation,record,empty,daily}=require('../electron/performance.cjs');
const {periodResult}=require('../electron/performance-period.cjs');
const {key}=require('../electron/history-values.cjs');
const HOUR=3600000,DAY=24*HOUR,START=Date.parse('2026-09-01T00:00:00Z');
const at=(day,hour=22)=>START+day*DAY+hour*HOUR;
const near=(actual,expected,message)=>{if(actual==null||expected==null)return assert.equal(actual,expected,message);assert.ok(Math.abs(actual-expected)<=1e-9*Math.max(1,Math.abs(expected)),`${message??''} ${actual} is not ${expected}`);};
const KEYS={USD:'cash:USD'},assetKey=asset=>KEYS[asset]||'crypto:'+asset;

// Saved closes: the time, the quantities held per account and the prices known then.
const holdings=accounts=>Object.entries(accounts).flatMap(([id,held])=>Object.entries(held).filter(([,quantity])=>quantity).map(([asset,quantity])=>({id:id+asset,asset,quantity,type:asset==='USD'?'cash':'crypto',connected:true,connectionId:id})));
const close=(time,accounts,prices,fx={USD:1})=>observation(holdings(accounts),{fx,crypto:Object.fromEntries(Object.entries(prices).filter(([,usd])=>usd!=null).map(([asset,usd])=>[asset,{usd}]))},time,Object.keys(accounts));
const book=closes=>closes.reduce(record,empty());
// An account's records. Every price a record needs is given, unless the test leaves it out.
const account=(id,events,movements=[],prices=[])=>({id,label:id.toUpperCase(),history:{events,movements,fx:{},usdPrices:Object.fromEntries(prices.map(([asset,time,price])=>[key(asset,time),{price}]))}});
const trade=(side,time,base,quantity,quote,paid,fees=[])=>({id:side+base+time,side,time,base,quantity,quote,paid,fees});
const move=(time,asset,delta,source,rest)=>({id:source+asset+time,time,asset,delta,source,...rest});
const results=(closes,connections,options,currency)=>periodResult(daily(book(closes),connections,currency),options);
const own=(result,asset)=>result.assets.find(a=>a.key===assetKey(asset));

test('A period leaves out added money and links the returns of its days',()=>{
 const a=usd=>({a:{USD:usd,BTC:1}}),closes=[close(at(0),a(1000),{BTC:1000}),close(at(1),a(1000),{BTC:1100}),close(at(2),a(1900),{BTC:1100}),close(at(3),a(1900),{BTC:800})];
 const result=results(closes,[account('a',[],[move(at(2,9),'USD',900,'Deposit')])]);
 // 2,000 became 2,100, then 900 was added, then 3,000 became 2,700.
 assert.deepEqual([result.opening,result.closing,result.flow,result.pnl],[2000,2700,900,-200]);
 near(result.growth,1.05*.9-1);near(result.fall.rate,-.1);
 assert.deepEqual([result.fall.from,result.fall.to],[at(2),at(3)]);
 assert.deepEqual([result.best.day,result.best.pnl,result.worst.day,result.worst.pnl],['2026-09-02',100,'2026-09-04',-300]);
 assert.deepEqual(result.points,[{time:at(0),pnl:0},{time:at(1),pnl:100},{time:at(2),pnl:100},{time:at(3),pnl:-200}]);
 assert.deepEqual(result.assets.map(a=>[a.asset,a.pnl,a.flow,a.counted]),[['BTC',-200,0,true],['USD',0,900,true]]);
 assert.equal(result.counted,2);
});

test('A period holds its last days and starts at the close before them',()=>{
 const closes=(...times)=>times.map((time,i)=>close(time,{a:{BTC:1}},{BTC:100+i})),window=(length,...times)=>{const r=results(closes(...times),[account('a',[])],{length});return[r.days.length,r.from,r.to,r.pnl]};
 const ten=Array.from({length:11},(_,day)=>at(day));
 assert.deepEqual(window(7,...ten),[7,at(3),at(10),7]);
 assert.deepEqual(window(30,...ten),[10,at(0),at(10),10]);
 assert.deepEqual(window(null,...ten),[10,at(0),at(10),10]);
 // The part of the first day before its close belongs to the log, not to the last seven days.
 const first=[at(0,9),...Array.from({length:8},(_,day)=>at(day))];
 assert.deepEqual(window(7,...first),[7,at(0),at(7),7]);
 assert.deepEqual(window(null,...first),[8,at(0,9),at(7),8]);
 assert.deepEqual(window(7,at(0,9),at(0)),[1,at(0,9),at(0),1]);
 // A result over days without a close is left out when it began before the period.
 assert.deepEqual(window(7,at(0),at(1),at(5),at(9),at(10)),[2,at(5),at(10),2]);
 assert.deepEqual(window(7,at(0),at(20)),[0,null,null,null]);
 assert.deepEqual(periodResult([],{length:7}).points,[]);
});

test('A missing price delays the result to the next close that has one',()=>{
 const day=(n,btc,eth=50)=>close(at(n),{a:{BTC:1,ETH:2}},{BTC:btc,ETH:eth}),connections=[account('a',[])];
 const closes=[day(0,100),day(1,null),day(2,120),day(3,115)],result=results(closes,connections);
 assert.deepEqual([result.pnl,own(result,'BTC').pnl,result.counted],[15,15,2]);
 assert.deepEqual(result.points.map(p=>p.time),[at(0),at(2),at(3)]);
 // The gain over two days belongs to neither of them.
 assert.deepEqual([result.best.day,result.best.pnl,result.worst.pnl],['2026-09-04',-5,-5]);
 near(result.growth,215/200-1);
 // Not even when the two days last less than one and a half.
 const short=results([close(at(0,23),{a:{BTC:1}},{BTC:100}),close(at(1,10),{a:{BTC:1}},{}),close(at(2,9),{a:{BTC:1}},{BTC:90})],connections);
 assert.deepEqual([short.pnl,short.best,short.worst],[-10,null,null]);
 // Without a price at the last two closes the asset is left out, and the others still have their result.
 const open=results([...closes,day(4,null),day(5,null,60)],connections);
 assert.deepEqual([open.pnl,open.counted,open.assets.length,open.skipped],[20,1,2,[]]);
 assert.deepEqual([own(open,'BTC').counted,own(open,'BTC').pnl,own(open,'BTC').issues],[false,null,['Missing valuation']]);
 assert.equal(open.assets.at(-1).asset,'BTC');
 assert.deepEqual([open.best.day,open.best.pnl],['2026-09-06',20]);
 // Assets with a result come first, even one of zero.
 assert.deepEqual(results([day(0,100),day(1,null)],connections).assets.map(a=>[a.asset,a.pnl]),[['ETH',0],['BTC',null]]);
 const alone=results([...closes,day(4,null),day(5,null)],connections,{asset:'crypto:BTC'});
 assert.deepEqual([alone.counted,alone.pnl,alone.growth,alone.points,alone.assets.length,alone.from],[0,null,null,[],1,at(0)]);
});

test('A gap on the first or the last day leaves out that day, not the asset',()=>{
 const flat=(from,to,usd,btc)=>Array.from({length:to-from+1},(_,i)=>close(at(from+i),{a:{USD:usd,BTC:btc}},{BTC:100+from+i})),skips=result=>result.skipped.map(d=>[d.day,d.assets.map(a=>[a.asset,a.issues])]);
 // Bitcoin bought today is in the balance, and its record has not been imported yet.
 const today=[...flat(0,9,1000,1),close(at(10,16),{a:{USD:890,BTC:2}},{BTC:110})],bought=trade('BUY',at(10,15),'BTC',1,'USD',110),gap=['Unexplained quantity change'];
 for(const [length,days,pnl] of [[7,6,6],[30,9,9],[null,9,9]]){
  const waiting=results(today,[account('a',[])],{length});
  assert.deepEqual([waiting.counted,waiting.pnl,waiting.to,waiting.points.length,waiting.days.length],[2,pnl,at(9),days+1,days+1]);
  assert.deepEqual(skips(waiting),[['2026-09-11',[['USD',gap],['BTC',gap]]]]);
  assert.deepEqual([waiting.best.pnl,waiting.worst.pnl,waiting.closing],[1,1,1109]);
 }
 const arrived=results(today,[account('a',[bought])]);
 assert.deepEqual([arrived.counted,arrived.pnl,arrived.to,arrived.skipped],[2,10,at(10,16),[]]);
 // For one asset as well. What the others lack is no reason to leave out its day.
 const usd=results([...flat(0,9,1000,1),close(at(10),{a:{USD:1000,BTC:2}},{BTC:110})],[account('a',[])],{asset:'cash:USD'});
 assert.deepEqual([usd.to,usd.skipped],[at(10),[]]);
 // The balance of the night before the period began was a trade behind. Its record belongs to the day before.
 const late=results([...flat(0,3,1000,1),...flat(4,10,900,2)],[account('a',[trade('BUY',at(3,21),'BTC',1,'USD',100)])],{length:7});
 assert.deepEqual([late.counted,late.pnl,late.from,late.points.length],[2,12,at(4),7]);
 assert.deepEqual(skips(late),[['2026-09-05',[['USD',gap],['BTC',gap]]]]);
 // The first observation knew no price, and on the last day another asset has a gap.
 const both=results([close(at(0),{a:{USD:1000,BTC:1}},{}),...flat(1,9,1000,1),close(at(10),{a:{USD:900,BTC:1}},{BTC:110})],[account('a',[])]);
 assert.deepEqual([both.counted,both.pnl,both.from,both.to],[2,8,at(1),at(9)]);
 assert.deepEqual(skips(both),[['2026-09-02',[['BTC',['Missing valuation']]]],['2026-09-11',[['USD',gap]]]]);
 // A gap in the middle still leaves the asset out, and so does one that would cost more than the asset is worth.
 const middle=results([...flat(0,5,1000,1),...flat(6,10,900,1)],[account('a',[])]);
 assert.deepEqual([middle.counted,own(middle,'USD').issues,middle.skipped,middle.to],[1,gap,[],at(10)]);
 const dust=[...flat(0,9,1000,1).map(c=>close(c.time,{a:{USD:1000,BTC:1,SOL:1}},{BTC:100,SOL:5})),close(at(10),{a:{USD:1000,BTC:1,SOL:2}},{BTC:150,SOL:5})],small=results(dust,[account('a',[])]);
 assert.deepEqual([small.counted,small.pnl,small.to,own(small,'SOL').issues,small.skipped],[2,50,at(10),gap,[]]);
 // A single day is never left out, and nothing is when it would not help.
 assert.deepEqual(results(today.slice(-2),[account('a',[])]).skipped,[]);
 const never=results([0,1,2,3].map(n=>close(at(n),{a:{SOL:1}},{})),[account('a',[])]);
 assert.deepEqual([never.counted,never.skipped,never.from,never.to],[0,[],at(0),at(3)]);
});

test('An account counts from the moment it is added until it is left out',()=>{
 const day=(n,hour,accounts)=>close(at(n,hour),accounts,{BTC:100+n}),own=(id,...events)=>account(id,events),b={b:{USD:50}};
 // Connected at noon on the second day. What it did in the morning was over by then, what it did later counts.
 const events=[trade('BUY',at(1,9),'BTC',1,'USD',90),trade('BUY',at(1,15),'BTC',2,'USD',201)],held={a:{USD:799,BTC:4},...b};
 const connected=[day(0,22,b),day(1,11,b),day(1,12,{a:{USD:1000,BTC:2},...b}),day(1,22,held),day(2,22,held)],result=results(connected,[own('a',...events),own('b')]);
 assert.deepEqual([result.counted,result.pnl,result.flow,result.opening,result.closing],[2,5,1000+202,50,849+408]);
 assert.deepEqual(result.days.map(d=>[d.pnl,d.assets.flatMap(a=>a.issues)]),[[4,[]],[1,[]]]);
 // Without the later record its balance is not explained, and one with incomplete records has no result once it is there.
 assert.deepEqual(results(connected.slice(0,4),[own('a',events[0]),own('b')]).assets.map(a=>[a.asset,a.issues]),[['BTC',['Unexplained quantity change']],['USD',['Unexplained quantity change']]]);
 const partly=[{...own('a',...events),history:{...own('a',...events).history,complete:false}},own('b')];
 assert.deepEqual(daily(book(connected),partly).map(d=>d.pnl),[null,4-3]);
 // Left out at noon on the second day, after a sale in the morning. The records of the afternoon are not its own any more.
 const sold=[trade('SELL',at(1,9),'BTC',1,'USD',103),trade('SELL',at(1,15),'BTC',1,'USD',500)],whole={a:{USD:1000,BTC:2},...b};
 const removed=results([day(0,22,whole),day(1,11,{a:{USD:1103,BTC:1},...b}),day(1,12,b),day(1,22,b),day(2,22,b)],[own('a',...sold),own('b')]);
 assert.deepEqual([removed.counted,removed.pnl,removed.flow,removed.closing],[2,4,-1103-101,50]);
 // Left out and added again on one day: only what happened in between does not count.
 const paused=results([day(0,22,whole),day(1,11,{a:{USD:1103,BTC:1},...b}),day(1,12,b),day(1,18,{a:{USD:1603},...b}),day(1,22,{a:{USD:1603},...b})],[own('a',...sold),own('b')]);
 assert.deepEqual([paused.counted,paused.pnl,paused.flow],[2,4,-1103-101+1603]);
 // An account that was empty when it was added has no moment to go by. Its first deposit counts.
 const empty=results([day(0,22,b),day(1,12,{a:{},...b}),day(1,22,{a:{USD:70},...b})],[account('a',[],[move(at(1,15),'USD',70,'Deposit')]),own('b')]);
 assert.deepEqual([empty.counted,empty.pnl,empty.flow],[1,0,70]);
 // A withdrawal from a new account that was sent before it was added is worth what it was on arrival.
 const sent=time=>[account('a',[],[move(at(1,time),'BTC',-1,'Withdrawal',{txid:'0xf1'})],[['BTC',at(1,time),90]]),account('b',[],[move(at(1,16),'BTC',1,'Deposit',{txid:'0xf1'})],[['BTC',at(1,16),100]])];
 const arrives=before=>[day(0,22,b),day(1,12,{a:{USD:1000,...(before?{}:{BTC:1})},...b}),day(1,22,{a:{USD:1000},b:{USD:50,BTC:1}})];
 const earlier=results(arrives(true),sent(11)),later=results(arrives(false),sent(13));
 assert.deepEqual([earlier.pnl,earlier.flow,later.pnl,later.flow],[1,1100,0,1101]);
});

test('A holding added before its price was known counts from the price at the close',()=>{
 const shares=(time,quantity,usd,fx=40)=>observation([{id:'g',type:'cash',asset:'USD',quantity:10},...(quantity?[{id:'s',type:'stock',asset:'ABC',securityId:'ABC',name:'Example',quantity}]:[])],{fx:{USD:1,...(fx&&{TRY:fx})},securities:usd?{ABC:{price:usd,currency:'USD'}}:{}},time,[]);
 const run=(samples,currency)=>periodResult(daily(book(samples),[],currency)),example=result=>result.assets.find(a=>a.asset==='ABC');
 // Saved at noon, the first quote came a minute later.
 const added=run([shares(at(0),0),shares(at(1,12),3,null),shares(at(1),3,20),shares(at(2),3,25)]);
 assert.deepEqual([added.counted,added.pnl,added.flow,example(added).issues],[2,15,60,[]]);
 // The same where the exchange rate was not known yet.
 const lira=run([shares(at(0),0),shares(at(1,12),3,20,null),shares(at(1),3,20),shares(at(2),3,25)],'TRY');
 assert.deepEqual([lira.counted,lira.pnl,lira.flow],[2,600,2400]);
 // A price that was known at the moment is still the one that counts.
 assert.deepEqual([18,20].map(usd=>run([shares(at(0),0),shares(at(1,12),3,usd),shares(at(1),3,20)]).pnl),[6,0]);
 // Removed while its price was missing: it leaves at the price of the close before.
 const removed=run([shares(at(0),3,20),shares(at(1),3,24),shares(at(2,11),3,null),shares(at(2,12),0),shares(at(2),0)]);
 assert.deepEqual([removed.counted,removed.pnl,removed.flow,removed.closing],[2,12,-72,10]);
 // Without any price there is nothing to count from.
 assert.deepEqual(example(run([shares(at(0),0),shares(at(1),3,null),shares(at(2),3,null)])).issues,['Missing valuation','Missing historical flow price']);
});

test('A balance that shows a trade a day late is explained, a change without a record is not',()=>{
 const connections=[account('a',[trade('BUY',at(1,21),'BTC',1,'USD',100)])];
 const closes=[close(at(0),{a:{USD:1000}},{BTC:100}),close(at(1),{a:{USD:1000}},{BTC:100}),close(at(2),{a:{USD:900,BTC:1}},{BTC:130})];
 const result=results(closes,connections);
 assert.deepEqual([result.pnl,own(result,'BTC').pnl,own(result,'BTC').flow,own(result,'USD').pnl,result.points.length],[30,30,100,0,2]);
 near(result.growth,.03);
 assert.deepEqual(result.days.map(d=>d.pnl),[null,null]);
 // From the close that did not show the trade yet, neither balance can be explained.
 const last=results(closes,connections,{length:1});
 assert.deepEqual([last.counted,last.pnl],[0,null]);
 for(const asset of ['USD','BTC'])assert.deepEqual(own(last,asset).issues,['Unexplained quantity change']);
 // A balance that is early settles too: the record is dated a day after the balance shows it.
 const early=results([closes[0],close(at(1),{a:{USD:900,BTC:1}},{BTC:100}),closes[2]],[account('a',[trade('BUY',at(2,1),'BTC',1,'USD',100)])]);
 assert.deepEqual([early.pnl,early.counted,early.points.length],[30,2,2]);
 // One bitcoin left and one came back without a record of either. A recorded withdrawal on the same day does not cover it.
 const held=(...coins)=>coins.map((btc,n)=>close(at(n),{a:{USD:10,BTC:btc}},{BTC:100})),withdrawal=move(at(1,12),'BTC',-1,'Withdrawal');
 for(const [closes,movements] of [[held(2,1,2,2),[]],[held(4,2,3,3),[withdrawal]]]){
  const gone=results(closes,[account('a',[],movements,[['BTC',at(1,12),100]])]);
  assert.deepEqual([own(gone,'BTC').counted,own(gone,'BTC').issues,gone.counted,gone.pnl],[false,['Unexplained quantity change'],1,0]);
 }
});

test('A run of late balances is explained however they overlap',()=>{
 // A sale of 4 is still missing from the balance when it shows the purchase of 3 from the day before.
 const connections=[account('a',[],[move(at(1,21),'BTC',3,'Deposit'),move(at(2,21),'BTC',-4,'Withdrawal')],[['BTC',at(1,21),10],['BTC',at(2,21),10]])];
 const closes=[10,10,13,9,9].map((btc,n)=>close(at(n),{a:{BTC:btc}},{BTC:10+n})),result=results(closes,connections);
 // 10 at 10 became 9 at 14, after 3 arrived and 4 left at 10 each.
 assert.deepEqual([result.counted,result.pnl,result.flow],[1,36,-10]);
 assert.deepEqual(result.points.map(p=>p.time),[at(0),at(3),at(4)]);
 // A balance of a million that the provider rounds may be off by a tenth. A small late deposit after it changes nothing.
 const rounded=results([1e6,1e6,1000.05,1000.05,1010.05].map((btc,n)=>close(at(n),{a:{BTC:btc}},{BTC:1})),[account('a',[],[move(at(1,21),'BTC',-999000,'Withdrawal'),move(at(3,21),'BTC',10,'Deposit')],[['BTC',at(1,21),1],['BTC',at(3,21),1]])]);
 assert.deepEqual([rounded.counted,own(rounded,'BTC').issues],[1,[]]);
});

test('A trade without a price has a result for the two assets together',()=>{
 const connections=[account('a',[trade('BUY',at(2,12),'ETH',1,'BTC',.1)])],before={a:{USD:5,BTC:1}},after={a:{USD:5,BTC:.9,ETH:1}};
 const closes=(...eth)=>[...[0,1].map(n=>close(at(n),before,{BTC:1000,ETH:100})),close(at(2),after,{BTC:1000,ETH:95}),...eth.map((usd,i)=>close(at(3+i),after,{BTC:1100,ETH:usd}))];
 const result=results(closes(120),connections);
 near(result.pnl,110);assert.deepEqual([result.counted,result.skipped],[3,[]]);
 for(const asset of ['BTC','ETH'])assert.deepEqual([own(result,asset).counted,own(result,asset).pnl,own(result,asset).issues],[true,null,['Missing historical flow price']]);
 // The daily log knows the total of that day as well, and still not what each of the two made.
 const day=result.days[1];near(day.pnl,-5);
 assert.deepEqual(day.assets.map(a=>[a.asset,a.pnl]),[['BTC',null],['ETH',null],['USD',0]]);
 // With no price for one of them at the end, what the other received for it is unknown too.
 const open=results(closes(null,null),connections);
 assert.deepEqual([open.counted,open.pnl],[1,0]);
 assert.deepEqual(own(open,'BTC').issues,['Missing historical flow price']);
 assert.deepEqual(own(open,'ETH').issues,['Missing valuation','Missing historical flow price']);
 // Neither asset has a result of its own, unless the trade was on the first or the last day.
 for(const asset of ['BTC','ETH'])assert.equal(results(closes(120),connections,{asset:assetKey(asset)}).pnl,null);
 const since=results(closes(120).slice(1),connections,{asset:'crypto:BTC'});near(since.pnl,90);assert.equal(since.from,at(2));
 // What a deposit without a price was worth is unknown whatever happens later.
 const deposit=results([0,1,2,3].map(n=>close(at(n),{a:{USD:5,BTC:n>1?2:1}},{BTC:1000})),[account('a',[],[move(at(2,12),'BTC',1,'Deposit')])]);
 assert.deepEqual([deposit.counted,own(deposit,'BTC').counted,own(deposit,'BTC').issues,deposit.days[1].pnl],[1,false,['Missing historical flow price'],null]);
});

test('A day says what is known of it when an asset has no price or record',()=>{
 const connections=[account('a',[trade('BUY',at(2,12),'ETH',1,'BTC',.1)],[move(at(1,12),'USD',50,'Deposit')])];
 const closes=[close(at(0),{a:{USD:5,BTC:1,SOL:2}},{BTC:1000,ETH:100,SOL:10}),close(at(1),{a:{USD:55,BTC:1,SOL:2}},{BTC:1010,ETH:100}),close(at(2),{a:{USD:55,BTC:.9,ETH:1}},{BTC:1010,SOL:10})];
 const [second,first]=daily(book(closes),connections);
 assert.deepEqual([first.pnl,first.known],[null,{counted:2,opening:1005,closing:1065,flow:50,pnl:10}]);
 // What bitcoin paid for ether is unknown, and so is what became of the two together without a price for ether.
 assert.deepEqual([second.pnl,second.known],[null,{counted:1,opening:55,closing:55,flow:0,pnl:0}]);
 // Where everything is known the day has its total, and where nothing is it counts nothing.
 const [full]=daily(book(closes.slice(0,2).map(c=>({...c,entries:Object.fromEntries(Object.entries(c.entries).filter(([k])=>!k.includes('SOL')))}))),connections);
 assert.deepEqual([full.pnl,full.known],[10,{counted:2,opening:full.opening,closing:full.closing,flow:full.flow,pnl:10}]);
 const [none]=daily(book([0,1].map(n=>close(at(n),{a:{SOL:2}},{}))),connections.slice(1));
 assert.deepEqual([none.pnl,none.known],[null,{counted:0,opening:0,closing:0,flow:0,pnl:0}]);
});

test('A transfer between own accounts is not new money, whatever its price',()=>{
 const left=at(1,21),arrived=at(1,23),transfer=prices=>[account('a',[],[move(left,'BTC',-1,'Withdrawal',{txid:'0xf1'})],prices),account('b',[],[move(arrived,'BTC',1,'Deposit',{txid:'0xf1'})])];
 // At the close of the second day the bitcoin is in neither account.
 const closes=eth=>[close(at(0),{a:{USD:1000,BTC:1},b:{ETH:1}},{BTC:100,ETH:50}),close(at(1),{a:{USD:1000},b:{ETH:1}},{BTC:100,ETH:eth}),close(at(2),{a:{USD:1000},b:{ETH:1,BTC:1}},{BTC:110,ETH:50})];
 const priced=results(closes(50),transfer([['BTC',left,100]]));
 assert.deepEqual([priced.pnl,priced.flow,priced.points.length],[10,0,3]);near(priced.growth,1160/1150-1);
 // Over both days at once the money never left.
 const outage=results(closes(null),transfer([['BTC',left,100]]));
 assert.deepEqual([outage.pnl,outage.flow,outage.points.length],[10,0,2]);near(outage.growth,1160/1150-1);
 // Without a price only the days between departure and arrival are unknown.
 const unpriced=results(closes(50),transfer([]));
 assert.deepEqual([unpriced.pnl,unpriced.counted,own(unpriced,'BTC').pnl,own(unpriced,'BTC').issues,unpriced.points.map(p=>p.time)],[10,3,10,[],[at(0),at(2)]]);
 near(unpriced.growth,1160/1150-1);
 const half=results(closes(50),transfer([]),{length:1});
 assert.deepEqual([half.counted,own(half,'BTC').counted,own(half,'BTC').issues],[2,false,['Missing historical flow price']]);
});

test('A return is the result over the money at work, which counts from the close before it came in',()=>{
 // One dollar of bitcoin, then 1,000 more bought at 100, then a fall to 90.
 const bought=results([close(at(0),{a:{USD:2000,BTC:.01}},{BTC:100}),close(at(1),{a:{USD:1000,BTC:10.01}},{BTC:90})],[account('a',[trade('BUY',at(1,12),'BTC',10,'USD',1000)])],{asset:'crypto:BTC'});
 near(bought.pnl,-100.1);near(bought.growth,-.1);assert.equal(bought.flow,1000);
 // Sold in full at 120 after an opening at 100: the money stays at work until the end of the day.
 const sold=results([close(at(0),{a:{USD:0,BTC:1}},{BTC:100}),close(at(1),{a:{USD:120}},{BTC:90}),close(at(2),{a:{USD:120}},{BTC:80})],[account('a',[trade('SELL',at(1,12),'BTC',1,'USD',120)])],{asset:'crypto:BTC'});
 near(sold.pnl,20);near(sold.growth,.2);assert.equal(sold.closing,0);
 // An account fee took everything. What is bought later cannot win that back.
 const lost=results([close(at(0),{a:{USD:50,BTC:1}},{BTC:100}),close(at(1),{a:{USD:50}},{BTC:100}),close(at(2),{a:{USD:0,BTC:.5}},{BTC:200})],[account('a',[trade('BUY',at(2,12),'BTC',.5,'USD',50)],[move(at(1,12),'BTC',-1,'Fee',{fee:1})],[['BTC',at(1,12),100]])],{asset:'crypto:BTC'});
 assert.deepEqual([lost.pnl,lost.growth,lost.fall.rate],[-50,-1,-1]);
 // A reward in an asset that was never held is a gain, but not a return on anything.
 const reward=results([close(at(0),{a:{USD:50}},{BTC:100}),close(at(1),{a:{USD:50,BTC:1}},{BTC:100}),close(at(2),{a:{USD:50,BTC:1}},{BTC:110})],[account('a',[],[move(at(1,12),'BTC',1,'Reward')])],{asset:'crypto:BTC'});
 assert.deepEqual([reward.pnl,reward.growth,reward.fall,reward.best.pnl],[110,null,null,100]);
 // Neither is a loss of more than there was.
 const debt=results([close(at(0),{a:{USD:100}},{}),close(at(1),{a:{USD:-50}},{})],[account('a',[],[move(at(1,12),'USD',-150,'Fee',{fee:150})])]);
 assert.deepEqual([debt.pnl,debt.growth],[-150,null]);
});

test('The money at work is the most that was there at any moment, not all that passed through',()=>{
 // Ten bitcoin sold at 1,010 and bought back at 1,000, five times in one day.
 const trades=[];let btc=10;for(let i=0;i<5;i++){trades.push(trade('SELL',at(1,2+i*2),'BTC',btc,'USD',btc*1010),trade('BUY',at(1,3+i*2),'BTC',btc*1.01,'USD',btc*1010));btc*=1.01;}
 const closes=[close(at(0),{a:{USD:5,BTC:10}},{BTC:1000}),close(at(1),{a:{USD:5,BTC:btc}},{BTC:1000})];
 const traded=results(closes,[account('a',trades)],{asset:'crypto:BTC'});
 near(traded.pnl,1e4*(1.01**5-1));near(traded.growth,1.01**5-1);near(results(closes,[account('a',trades)]).growth,1e4*(1.01**5-1)/10005);
 // Everything moved to another account, without a shared hash to say so, on a day it gained 5%.
 const [left,arrived]=[at(1,10),at(1,11)],hop=[account('a',[],[move(left,'BTC',-10,'Withdrawal')],[['BTC',left,1000]]),account('b',[],[move(arrived,'BTC',10,'Deposit')],[['BTC',arrived,1000]])];
 const moved=results([close(at(0),{a:{BTC:10},b:{USD:1}},{BTC:1000}),close(at(1),{a:{},b:{BTC:10,USD:1}},{BTC:1050})],hop);
 assert.deepEqual([moved.pnl,moved.flow],[500,0]);near(moved.growth,500/10001);
 // 300 in, 200 out and 100 in again were never more than 300.
 const passed=results([close(at(0),{a:{USD:100}},{}),close(at(1),{a:{USD:308}},{})],[account('a',[],[move(at(1,3),'USD',300,'Deposit'),move(at(1,8),'USD',100,'Deposit'),move(at(1,5),'USD',-200,'Withdrawal'),move(at(1,9),'USD',8,'Interest')])]);
 near(passed.growth,8/400);
});

test('What comes in after everything was sold does not turn into a huge return',()=>{
 // Ten coins gain 10% and are sold. The last reward for them arrives a day later, on its own or on a forgotten rest.
 for(const rest of [0,.0001]){
  const sold=10-rest,quantities=[10,10,rest,rest+.05,rest+.05],closes=quantities.map((sol,n)=>close(at(n),{a:{SOL:sol,USD:n>1?1000+sold*110:1000}},{SOL:n?110:100}));
  const late=[account('a',[trade('SELL',at(2,12),'SOL',sold,'USD',sold*110)],[move(at(3,12),'SOL',.05,'Staking reward')])],result=results(closes,late,{asset:'crypto:SOL'});
  near(result.pnl,105.5);near(result.growth,1.1*(1+5.5/1100)-1);assert.equal(result.fall,null);
 }
 // A dividend for shares that were sold before it was paid.
 const share=[{id:'x',type:'stock',asset:'ABC',name:'Example',quantity:10,brokerPrice:110,brokerPriceCurrency:'USD',connected:true,connectionId:'a'}],cash=(n,usd,held=[])=>observation([...held,{id:'u',type:'cash',asset:'USD',quantity:usd,connected:true,connectionId:'a'}],{fx:{USD:1}},at(n),['a']);
 const broker=account('a',[{...trade('SELL',at(1,12),'ABC',10,'USD',1100),assetType:'stock'}],[move(at(3,12),'USD',22,'Dividend',{security:'ABC'})]);
 const paid=periodResult(daily(book([cash(0,50,share),cash(1,1150),cash(2,1150),cash(3,1172)]),[broker]),{asset:'stock:ABC'});
 assert.deepEqual([paid.pnl,paid.closing],[22,0]);near(paid.growth,.02);
 // One dollar in a new account doubles and halves before the first real money arrives.
 const start=results([1,2,1,1001,1101].map((usd,n)=>close(at(n),{a:{BTC:n>2?10.01:.01}},{BTC:[100,200,100,100,110][n]})),[account('a',[],[move(at(3,12),'BTC',10,'Deposit')],[['BTC',at(3,12),100]])]);
 near(start.pnl,100.1);near(start.growth,(1+1/1001)*(1-1/1001)*1.1-1);assert.ok(start.fall.rate>-.001);
 // A tenth of the money left is still money at work, and what it makes is its return.
 const tenth=results([100,100,200].map((btc,n)=>close(at(n),{a:{BTC:n?1:10}},{BTC:btc})),[account('a',[],[move(at(1,12),'BTC',-9,'Withdrawal')],[['BTC',at(1,12),100]])]);
 near(tenth.growth,1);
});

test('Rounding never turns into a result or into a loss of more than everything',()=>{
 // Added up in binary, .1, .1 and .4 do not explain the way from .1 to .7.
 const parts=[.1,.1,.4].map((usd,i)=>move(at(1,9+i),'USD',usd,'Deposit')),flat=results([close(at(0),{a:{USD:.1}},{}),close(at(1),{a:{USD:.7}},{})],[account('a',[],parts)]);
 assert.notEqual(.7-.1-(.1+.1+.4),0);
 assert.deepEqual([flat.pnl,flat.growth,own(flat,'USD').pnl,flat.days[0].pnl,flat.days[0].assets[0].pnl],[0,0,0,0,0]);
 // Fees took all there was. The money moves and the assets add up in a different order.
 const fee=(hour,asset,quantity)=>move(at(1,hour),asset,-quantity,'Fee',{fee:quantity}),prices=['ETH','BTC'].flatMap(asset=>[[asset,at(1,9),1],[asset,at(1,20),1]]);
 const gone=results([close(at(0),{a:{USD:.1}},{}),close(at(1),{a:{}},{})],[account('a',[],[fee(20,'USD',1.2),move(at(1,9),'ETH',.1,'Deposit'),move(at(1,9),'BTC',.1,'Deposit'),move(at(1,9),'USD',1.1,'Deposit'),fee(20,'ETH',.1),fee(20,'BTC',.1)],prices)]);
 near(gone.pnl,-1.4);assert.equal(gone.growth,-1);
 // Three deposits of .1 left again in one withdrawal, and nothing but the amounts says how large they were.
 const deposit=(day,hour)=>move(at(day,hour),'USD',.1,'Deposit'),passing=results([0,.1,.3,0].map((usd,n)=>close(at(n),{a:{USD:usd},b:{BTC:1}},{BTC:100})),[account('a',[],[deposit(1,9),deposit(2,9),deposit(2,10),move(at(3,9),'USD',-.3,'Withdrawal')]),account('b')],{asset:'cash:USD'});
 assert.notEqual(.1+(.1+.1)-.3,0);
 assert.deepEqual([passing.pnl,own(passing,'USD').pnl,passing.points.map(p=>p.pnl),passing.growth],[0,0,[0,0,0,0],0]);
});

test('A manual holding that is edited or removed is money in or out',()=>{
 const gold=quantity=>[{id:'g',type:'crypto',asset:'PAXG',quantity,name:'Gold token'}],sample=(day,quantity,usd)=>observation(quantity?gold(quantity):[],{fx:{USD:1},crypto:{PAXG:{usd}}},at(day),[]);
 const result=periodResult(daily(book([sample(0,2,100),sample(1,1,110),sample(2,3,121),sample(3,0,150)]),[]));
 // 200 became 220, of which 110 left. The other 110 became 121 before 242 arrived. A removed holding leaves at its last value.
 assert.deepEqual([result.pnl,result.flow,result.closing],[31,-110+242-363,0]);
 near(result.growth,220/200*(363/(110+242))-1);
 assert.deepEqual(result.assets.map(a=>[a.name,a.pnl,a.issues]),[['Gold token',31,[]]]);
});

test('The largest fall runs from the highest close before it to the lowest after',()=>{
 const run=(...prices)=>results(prices.map((btc,n)=>close(at(n),{a:{BTC:1}},{BTC:btc})),[account('a',[])]).fall;
 const fall=run(100,120,90,110,99,130,125);near(fall.rate,-.25);assert.deepEqual([fall.from,fall.to],[at(1),at(2)]);
 const later=run(100,120,115,120,108,96,97);near(later.rate,-.2);assert.deepEqual([later.from,later.to],[at(3),at(5)]);
 assert.equal(run(100,100,105,110),null);
});

test('Accounts with incomplete history stay out of the result and the reason stays with them',()=>{
 const connections=[account('a',[]),{...account('b',[]),history:{events:[],movements:[],complete:false}}];
 const result=results([0,1].map(n=>close(at(n),{a:{BTC:1,USD:1},b:{ETH:1,USD:1}},{BTC:100+n,ETH:50+n})),connections);
 assert.deepEqual(result.assets.map(a=>[a.asset,a.counted,a.issues]),[['BTC',true,[]],['ETH',false,['Transaction history is incomplete']],['USD',false,['Transaction history is incomplete']]]);
 assert.deepEqual([result.pnl,result.opening,result.closing],[1,100,101]);
});

// Random portfolios whose results are known without the code under test, because the test makes every price, record,
// balance and gap itself. Prices, balances and money moves are kept apart from what the app is given.
// The generator of the other random tests here. Portfolios with neighbouring numbers start far apart.
function generator(seed){let state=Math.imul(seed,2654435761)>>>0;return()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};}
// Accounts a and b are there all the time. Account c is added on one day and may be left out on a later one, and m is a
// coin entered, edited and removed by hand.
const IDS=['a','b','c','m'];
function simulate(seed){
 const random=generator(seed),between=(a,b)=>a+random()*(b-a),chance=p=>random()<p,pick=list=>list[Math.floor(random()*list.length)];
 const days=3+Math.floor(random()*28),currency=pick(['USD','TRY']),coins=['BTC','ETH','SOL'],assets=['USD',...coins],ids=['a','b','c'],end=START+(days+1)*DAY;
 const walks=Object.fromEntries(coins.map((asset,i)=>{let price=[900,60,8][i];return[asset,Array.from({length:(days+3)*24},()=>price*=between(.985,1.0152))];}));
 const price=(asset,time)=>asset==='USD'?1:walks[asset][Math.floor((time-START)/HOUR)],dayOf=time=>Math.floor((time-START)/DAY),rates=Array.from({length:days+3},()=>currency==='USD'?1:between(38,42)),rate=time=>rates[dayOf(time)];
 const connections=ids.map(id=>account(id,[],[])),start={a:{USD:9000,BTC:6,ETH:80,SOL:300},b:{USD:3000,BTC:2,ETH:0,SOL:0},c:{USD:2000,BTC:0,ETH:50,SOL:90}},balance=structuredClone(start),history=[],changes=[],flows=[],agenda=[];
 for(const c of connections){c.history.fx=Object.fromEntries(rates.map((r,n)=>['USD:'+new Date(START+n*DAY).toISOString().slice(0,10),{rates:{USD:1,TRY:r}}]));if(c.id!=='c'&&chance(.1))c.history.complete=false;}
 const added=START+Math.floor(between(1.01,days+1)*DAY),left=chance(.6)&&dayOf(added)<days?START+Math.floor(between(dayOf(added)+1.01,days+1)*DAY):Infinity,tracked=(id,time)=>id!=='c'||time>added&&time<=left;
 // The newest records of an account may not have been imported yet. Its balance is ahead of them.
 const imported=Object.fromEntries(ids.map(id=>[id,id!=='c'&&chance(.2)?end-between(0,1.5)*DAY:Infinity])),has=(id,time)=>time<=imported[id];
 const change=(id,asset,quantity,time,recorded=has(id,time))=>{balance[id][asset]+=quantity;history.push({id,asset,quantity,time});if(tracked(id,time))changes.push({id,asset,quantity,time,recorded});};
 const pay=(id,time,from,to,usd,known,transfer)=>{if(tracked(id,time)&&has(id,time))flows.push({time,from,to,value:usd*rate(time),known,transfer});},keep=(id,kind,record)=>{if(has(id,record.time))connections[ids.indexOf(id)].history[kind].push(record);};
 // Gives an account the price of a record, or not. Another record in the same minute can still bring it.
 const priced=(id,asset,time,given)=>{const {usdPrices}=connections[ids.indexOf(id)].history;if(given&&asset!=='USD')usdPrices[key(asset,time)]={price:price(asset,time)};return()=>asset==='USD'||key(asset,time) in usdPrices;};
 for(let n=0;n<days*5;n++)agenda.push({time:START+Math.floor(between(0,days+1)*DAY)});
 agenda.sort((x,y)=>x.time-y.time);
 for(let n=0;n<agenda.length;n++){
  const {time,arrival}=agenda[n],id=pick(ids),held=assets.filter(a=>balance[id][a]*price(a,time)>50);
  if(arrival){
   // Without the record it left with, what arrives is worth what it is then.
   const {to,asset,quantity,record,flow}=arrival;keep(to,'movements',record);change(to,asset,quantity,time);
   if(flow){if(has(to,time))flows.push({...flow,time,from:null,to:asset});}else pay(to,time,null,asset,quantity*price(asset,time),priced(to,asset,time,chance(.7)));
   continue;
  }
  if(!held.length||id==='c'&&Math.abs(time-left)<2*60000)continue;
  // Now and then almost everything goes, and what is left is too little to trade.
  const asset=pick(held),part=balance[id][asset]*(chance(.25)?.9995:between(.05,.5)),roll=random();
  if(roll<.62){
   // Sold for or paid with the other asset, with a fee in either of them or in a third.
   const other=pick(assets.filter(a=>a!==asset)),side=chance(.5)?'BUY':'SELL',got=part*price(asset,time)/price(other,time)*between(.99,1.01);
   const base=side==='BUY'?other:asset,quote=side==='BUY'?asset:other,quantity=side==='BUY'?got:part,paid=side==='BUY'?part:got,known=priced(id,quote,time,!chance(.12));
   const feeAsset=pick(held),fee=chance(.4)?0:Math.min(balance[id][feeAsset]*.02,quantity*price(base,time)*.002/price(feeAsset,time)),feeKnown=feeAsset===quote?known:priced(id,feeAsset,time,!chance(.12));
   keep(id,'events',{...trade(side,time,base,quantity,quote,paid,[{asset:feeAsset,amount:fee}]),id:'t'+n});
   change(id,asset,-part,time);change(id,other,got,time);pay(id,time,asset,other,paid*price(quote,time),known);
   if(fee){change(id,feeAsset,-fee,time);if(feeAsset!==base)pay(id,time,feeAsset,base,fee*price(feeAsset,time),feeKnown);}
  }else if(roll<.7){
   const known=priced(id,asset,time,!chance(.1));keep(id,'movements',{...move(time,asset,part,'Deposit'),id:'d'+n});change(id,asset,part,time);pay(id,time,null,asset,part*price(asset,time),known);
  }else if(roll<.78){
   const known=priced(id,asset,time,!chance(.1)),fee=part*.01;keep(id,'movements',{...move(time,asset,-part,'Withdrawal',{fee,netQuantity:part-fee}),id:'w'+n});change(id,asset,-part,time);pay(id,time,asset,null,(part-fee)*price(asset,time),known);
  }else if(roll<.85){
   keep(id,'movements',{...move(time,asset,part*.02,'Staking reward'),id:'i'+n});priced(id,asset,time,true);change(id,asset,part*.02,time);
  }else if(roll<.97&&id!=='c'){
   // To the other account, where it arrives up to a day and a half later.
   const to=id==='a'?'b':'a',arrives=time+Math.floor(between(0,1.5)*DAY),fee=part*.01,quantity=part-fee,txid='0x'+n.toString(16).padStart(4,'0');
   if(arrives>=end)continue;
   const known=priced(id,asset,time,!chance(.3)),flow={value:quantity*price(asset,time)*rate(time),known,transfer:n};
   keep(id,'movements',{...move(time,asset,-part,'Withdrawal',{fee,netQuantity:quantity,txid}),id:'w'+n});change(id,asset,-part,time);
   if(has(id,time))flows.push({...flow,time,from:asset,to:null});
   agenda.push({time:arrives,arrival:{to,asset,quantity,record:{...move(arrives,asset,quantity,'Deposit',{txid}),id:'r'+n},flow:has(id,time)&&flow}});agenda.sort((x,y)=>x.time-y.time);
  }else change(id,asset,part*(chance(.5)?1:-.5),time,false);
 }
 for(const f of flows)f.known=f.known();
 // One observation a day, some missing, and two around everything that is added, edited or left out. An account can be
 // read a while before the observation, and a price can be missing.
 const coin=pick(coins),edits=[...new Map(Array.from({length:3},()=>START+Math.floor(between(1.01,days+1)*DAY)).map(time=>[dayOf(time),time])).values()].sort((x,y)=>x-y),lots=[{time:START,quantity:chance(.5)?between(.5,3):0},...edits.map(time=>({time,quantity:chance(.3)?0:between(.5,3)}))],samples=[];
 const sample=(time,exact)=>{
  const shown={},prices={USD:1};
  for(const id of ids){if(id==='c'&&(time<added||time>=left))continue;const read=!exact&&chance(.12)?Math.max(time-Math.floor(between(0,8)*HOUR),id==='c'?added:0):time;shown[id]={...start[id]};for(const c of history)if(c.id===id&&c.time<=read)shown[id][c.asset]+=c.quantity;}
  const {quantity}=lots.filter(l=>l.time<=time).at(-1);if(quantity)shown.m={[coin]:quantity};
  for(const asset of coins)prices[asset]=chance(exact?.15:.05)?null:price(asset,time);
  samples.push({time,day:dayOf(time),shown,prices,rate:rate(time)});
 };
 for(let day=0;day<=days;day++)if(!day||day===days||!chance(.12))sample(START+Math.floor((day+between(.8,1))*DAY));
 for(const time of [added,left,...edits])if(time<end)for(const moment of [time-60000,time])sample(moment,true);
 samples.sort((x,y)=>x.time-y.time);
 const closes=samples.filter((s,i)=>s.day!==samples[i+1]?.day);
 // What is added or left out counts at the price of that moment, or else at the one of that day's close or of the
 // close before it.
 for(const [i,now] of samples.entries())for(const id of ['c','m'])for(const asset of assets){
  const before=samples[i-1],holds=s=>s?.shown[id]?.[asset]||0,quantity=holds(now)-holds(before);if(!before||!quantity||id==='c'&&now.shown.c&&before.shown.c)continue;
  const n=closes.findIndex(c=>c.day===now.day),close=[closes[n],closes[n-1]].find(holds),unit=(holds(now)?now.prices[asset]:null)??(holds(before)?before.prices[asset]:null),value=unit!=null?unit*now.rate:close?.prices[asset]!=null?close.prices[asset]*close.rate:null;
  // What neither close shows and no record of these days names was never part of them.
  if(!close&&!changes.some(c=>c.recorded&&c.id===id&&c.asset===asset&&c.time>closes[n-1].time&&c.time<=closes[n].time))continue;
  changes.push({id,asset,quantity,time:now.time,recorded:true});flows.push({time:now.time,from:quantity<0?asset:null,to:quantity<0?null:asset,value:Math.abs(quantity)*value,known:value!=null});
 }
 flows.sort((x,y)=>x.time-y.time);
 return{currency,connections,changes,flows,samples,closes,assets,coin};
}
// The result of a period from the simulated portfolio itself, worked out per definition: what the assets were worth
// at the end and what was taken out, against what they were worth at the start and what was added.
function expected({connections,changes,flows,closes,assets},length,only){
 const last=closes.at(-1).day,period=closes.slice(1).map((close,i)=>({open:closes[i],close})).filter(({open,close})=>length==null||close.day>last-length&&open.day>=last-length);
 if(!period.length)return null;
 const within=(x,from,to)=>x.time>from.time&&x.time<=to.time,holds=(close,id,asset)=>close.shown[id]?.[asset]||0;
 const worth=(close,asset)=>{const quantity=IDS.reduce((s,id)=>s+(Math.abs(holds(close,id,asset))>1e-12?holds(close,id,asset):0),0);return quantity===0?0:close.prices[asset]==null?null:quantity*close.prices[asset]*close.rate;};
 const both=(from,to)=>{const legs=flows.filter(f=>f.transfer!=null&&within(f,from,to)).map(f=>f.transfer);return new Set(legs.filter((t,i)=>legs.indexOf(t)!==i));};
 // What the balances show and the records do not say, from the start of the period to a close.
 const explained=(asset,first,close)=>IDS.every(id=>Math.abs(holds(close,id,asset)-holds(first,id,asset)-changes.filter(c=>c.recorded&&c.id===id&&c.asset===asset&&within(c,first,close)).reduce((s,c)=>s+c.quantity,0))<1e-6*Math.max(1,holds(first,id,asset)));
 // Which assets have a result over these days.
 const look=run=>{
  const first=run[0].open,end=run.at(-1).close,appears=(id,asset)=>[first,...run.map(p=>p.close)].some(c=>holds(c,id,asset))||changes.some(c=>c.recorded&&c.id===id&&c.asset===asset&&within(c,first,end));
  const listed=assets.filter(a=>(!only||a===only)&&IDS.some(id=>appears(id,a)));
  const fine=new Set(assets.filter(a=>worth(first,a)!=null&&worth(end,a)!=null&&explained(a,first,end)&&!connections.some(c=>c.history.complete===false&&appears(c.id,a))));
  // Assets that traded without a price form groups, and a group counts only when all of it does.
  const arrived=both(first,end),links=flows.filter(f=>!f.known&&within(f,first,end)&&!arrived.has(f.transfer));
  const group=asset=>{const found=new Set([asset]);for(const a of found)for(const {from,to} of links)if(from===a||to===a)found.add(from===a?to:from);return[...found];};
  const counted=listed.filter(a=>group(a).every(x=>fine.has(x)&&listed.includes(x))),ownResult=new Map(listed.map(a=>[a,fine.has(a)&&group(a).length===1?worth(end,a)-worth(first,a)-flows.filter(f=>f.known&&within(f,first,end)).reduce((s,f)=>s+(f.to===a?f.value:0)-(f.from===a?f.value:0),0):null]));
  return{run,first,end,listed,counted,ownResult,skipped:period.filter(p=>!run.includes(p)).map(p=>p.close.day)};
 };
 // Without the last day, the first or both, where the assets that brings back held more than a hundredth of the money
 // at the closes for each day that is given up.
 const known=(close,list)=>list.reduce((s,a)=>s+(worth(close,a)??0),0),value=({listed},counted)=>period.reduce((s,{close})=>s+(known(close,counted)/known(close,listed)||0),0)/period.length;
 const whole=look(period);let found=whole;
 if(whole.counted.length<whole.listed.length)for(const run of [period.slice(0,-1),period.slice(1),period.slice(1,-1)])if(run.length){const next=look(run);if(value(whole,next.counted)-.01*next.skipped.length>value(whole,found.counted)-.01*found.skipped.length)found=next;}
 const {run,first,end,listed,counted}=found;
 if(!counted.length)return{...found,from:first.time,to:end.time,pnl:null,growth:null,points:[]};
 const all=close=>counted.reduce((s,a)=>s+worth(close,a),0),inside=a=>counted.includes(a)?1:0,points=[{time:first.time,pnl:0}],singles=[],steps=[];let from=first,pnl=0;
 for(const {open,close} of run){
  const there=both(from,close),waiting=flows.some(f=>f.transfer!=null&&!f.known&&inside(f.from??f.to)&&within(f,from,close)&&!there.has(f.transfer));
  if(waiting||counted.some(a=>worth(close,a)==null||!explained(a,first,close)))continue;
  // Money from outside the counted assets, and the most of it that was there at any moment.
  let put=0,most=0;for(const f of flows)if(f.known&&within(f,from,close)&&!there.has(f.transfer)){put+=(inside(f.to)-inside(f.from))*f.value;most=Math.max(most,put);}
  const result=all(close)-all(from)-put;pnl+=result;points.push({time:close.time,pnl});steps.push({result,most,work:all(from)+most});
  if(from===open&&close.time-open.time<=1.5*DAY)singles.push(result);
  from=close;
 }
 const largest=Math.max(...steps.map(s=>s.work)),invested=all(first)+steps.reduce((s,x)=>s+x.most,0)>1e-6,indexes=[1];
 for(const s of steps)indexes.push(indexes.at(-1)*(1+(largest?s.result/(s.work<largest*.01?largest:s.work):0)));
 const falls=indexes.flatMap((high,i)=>indexes.slice(i+1).map(low=>low/high-1));
 return{...found,from:first.time,to:end.time,pnl,growth:invested?indexes.at(-1)-1:null,fall:Math.min(0,...falls),points,best:singles.length?Math.max(...singles):null,worst:singles.length?Math.min(...singles):null,small:steps.some(s=>s.work<largest*.01&&Math.abs(s.result)>1e-9)};
}
test('Random portfolios match results worked out from what really happened',()=>{
 const seen={days:0,periods:0,partial:0,bridged:0,unpriced:0,falls:0,none:0,returns:0,withoutFirst:0,withoutLast:0,small:0};
 for(let seed=1;seed<=Number(process.env.PORTFOLIOS||250);seed++){
  const world=simulate(seed),lira=world.currency==='TRY',saved=s=>observation([...holdings(Object.fromEntries(Object.entries(s.shown).filter(([id])=>id!=='m'))),...(s.shown.m?[{id:'m',type:'crypto',asset:world.coin,name:'Entered by hand',quantity:s.shown.m[world.coin]}]:[])],{fx:{USD:1,TRY:lira?s.rate:40},crypto:Object.fromEntries(Object.entries(s.prices).filter(([,usd])=>usd!=null).map(([asset,usd])=>[asset,{usd}]))},s.time,Object.keys(s.shown).filter(id=>id!=='m'));
  const days=daily(world.samples.reduce((b,s)=>record(b,saved(s)),empty()),world.connections,world.currency);
  assert.equal(days.length,world.closes.length-1);
  // Each day of the log on its own.
  for(const [i,day] of days.entries()){
   const n=world.closes.length-1-i,truth=expected({...world,closes:world.closes.slice(n-1,n+1)},null,null),label=`portfolio ${seed}, ${day.day}:`,{known}=day;
   assert.equal(known.counted,truth.counted.length,label);near(known.pnl,truth.pnl??0,label);near(known.closing-known.opening-known.flow,known.pnl,label);
   near(day.pnl,truth.counted.length<truth.listed.length?null:truth.pnl??0,label+' total');if(day.pnl==null&&known.counted)seen.days++;
  }
  for(const length of [null,1,3,7,30])for(const only of [null,'USD','SOL']){
   const result=periodResult(days,{length,asset:only?assetKey(only):''}),truth=expected(world,length,only),label=`portfolio ${seed}, ${length??'all'} days, ${only??'everything'}:`;
   if(!truth){assert.equal(result.days.length,0,label);seen.none++;continue;}
   assert.deepEqual([result.from,result.to],[truth.from,truth.to],label);
   assert.deepEqual(result.assets.map(a=>a.key).sort(),truth.listed.map(assetKey).sort(),label+' assets');
   assert.deepEqual(result.assets.filter(a=>a.counted).map(a=>a.key).sort(),truth.counted.map(assetKey).sort(),label+' counted');
   for(const a of result.assets){near(a.pnl,truth.ownResult.get(a.asset),label+' '+a.asset);assert.equal(a.pnl==null,a.issues.length>0,label);if(!a.counted)assert.ok(a.issues.length,label);if(a.counted&&a.pnl==null)seen.unpriced++;}
   near(result.pnl,truth.pnl,label+' result');near(result.growth,truth.growth,label+' return');
   assert.deepEqual(result.points.map(p=>p.time),truth.points.map(p=>p.time),label+' closes');result.points.forEach((p,i)=>near(p.pnl,truth.points[i].pnl,label+' point'));
   near(result.best?.pnl??null,truth.best??null,label+' best day');near(result.worst?.pnl??null,truth.worst??null,label+' worst day');
   if(result.growth!=null){near(result.fall?.rate??0,truth.fall,label+' fall');seen.returns++;if(result.fall)seen.falls++;if(truth.small)seen.small++;}
   // A day that is left out says which assets had a gap on it that now have a result.
   assert.deepEqual(result.skipped.map(d=>d.day),truth.skipped.map(day=>new Date(START+day*DAY).toISOString().slice(0,10)),label+' days left out');
   for(const d of result.skipped)assert.ok(d.assets.length&&d.assets.every(a=>a.issues.length&&truth.counted.map(assetKey).includes(a.key)),label+' reasons');
   if(result.skipped.length){if(result.from!==result.days.at(-1).from)seen.withoutFirst++;if(result.to!==result.days[0].to)seen.withoutLast++;}
   // When every day of the log has a total, the period is their sum.
   if(!only&&result.days.every(d=>d.pnl!=null))near(result.pnl,result.days.reduce((s,d)=>s+d.pnl,0),label+' daily log');
   seen.periods++;if(result.counted&&result.counted<result.assets.length)seen.partial++;if(result.points.length>1&&result.points.length<result.days.length-result.skipped.length+1)seen.bridged++;
  }
 }
 // The portfolios have to reach every case for this to mean something.
 if(process.env.PORTFOLIOS)console.log(seen);
 for(const [name,count] of Object.entries(seen))assert.ok(count>10,name+' '+count);
});
