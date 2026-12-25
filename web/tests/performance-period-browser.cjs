// The result of a period in the Performance tab: every period, one asset, assets without a result, a price missing at
// a close within a period and at its start, another currency, hidden balances, the chart, all interface languages and
// phones. The portfolio is synthetic and the figures are worked out by hand below. The page's clock stands still, so
// every run shows the same days. No provider is contacted.
const {chromium,webkit}=require('../../desktop/node_modules/playwright'),assert=require('node:assert/strict');
const core=require('../../desktop/electron/performance.cjs');
const {viewTexts,moduleTexts}=require('../../desktop/tests/view-texts.cjs');
const {web,say,labelled,englishLeft,outside,split}=require('./view-checks.cjs');
const URL='http://127.0.0.1:8794',password='Period fixture password',H=3600000,DAY=24*H;
const LANGUAGES=['tr','es','ru','fr','de'];
const english=englishLeft([...new Set([...viewTexts('performance.jsx').texts,...viewTexts('performance-period.jsx').texts,...moduleTexts().texts].map(text=>web(text.trim())))]);
const TODAY=Date.parse('2026-11-20T00:00:00Z'),NOW=TODAY+15*H,ago=(days,hour=21)=>TODAY-days*DAY+hour*H,date=days=>new Date(ago(days)).toISOString().slice(0,10);
// What was held and what it was worth a number of days ago, over 400 days. A tenth of a bitcoin gained 10 dollars a day
// and ended at 5,000. It fell by 100 dollars two days ago and rose by as much the day after. A solana worth 100 dollars
// all along was sold 50 days ago, and 500 dollars were added 5 days ago.
const btc=days=>50000-100*days-(days===2?1000:0),usd=days=>(days>=50?900:1000)+(days<=5?500:0);
const MARKET={fx:{USD:1,TRY:45,EUR:.5,GBP:.75},crypto:{BTC:{usd:btc(0)},SOL:{usd:100},BNB:{usd:600}},metals:{XAU:{usd:3110}},status:{}};
// Binance's history is incomplete and a token in a wallet has no price, so neither has a result.
const token={id:'zzz',type:'crypto',asset:'ZZZ',name:'ZZZ',quantity:5000,purity:1,location:'Wallet',cost:null,costCurrency:'USD'};
function fixture(days,price,gaps){
 const account=(id,label,balances,history)=>({id:'fixture-'+id,kind:id,label,included:true,lastSync:new Date(NOW).toISOString(),coverage:[],
  balances:balances.map(([asset,quantity,name=asset])=>({id:asset,asset,name,quantity,available:quantity,type:asset==='USD'?'cash':'crypto'})),history:{accountingVersion:2,complete:true,events:[],movements:[],usdPrices:{},
   fx:Object.fromEntries([5,50].map(n=>['USD:'+date(n),{rates:MARKET.fx}])),...history}});
 const kraken=account('kraken','Kraken',[['USD',usd(0),'US dollar'],['BTC',.1]],{
  events:[{id:'kraken:sale',base:'SOL',quote:'USD',side:'SELL',quantity:1,paid:100,time:ago(50,12),source:'Spot',fee:0,feeAsset:'USD'}],movements:[{id:'kraken:in',asset:'USD',delta:500,time:ago(5,12),source:'Deposit'}]});
 const binance=account('binance','Binance',[['BNB',2]],{complete:false}),held=(c,asset,quantity,name=asset)=>({id:c.id+asset,type:asset==='USD'?'cash':'crypto',asset,name,quantity,connected:true,connectionId:c.id,sourceLabel:c.label});
 // The app adds today's close itself when it refreshes prices. At the closes in gaps the price of bitcoin was missing.
 const closes=days.map(n=>core.observation([token,held(kraken,'USD',usd(n),'US dollar'),held(kraken,'BTC',.1),...(n>=50?[held(kraken,'SOL',1)]:[]),held(binance,'BNB',2)],
  {...MARKET,crypto:{...MARKET.crypto,BTC:gaps.includes(n)?undefined:{usd:price(n)}}},ago(n),[kraken.id,binance.id]));
 return{connections:[kraken,binance],performance:closes.reduce(core.record,core.empty())};
}
// Whole portfolio, worked out from the values above. Bitcoin and dollars count, and solana while it was held.
// The money at work was 5,940 dollars six days ago, and with the 500 added it went from 6,440 to 6,500 since. So a period
// that opened at 5,700 returned 5,940 / 5,700 * 6,500 / 6,440 - 1 = 5.18%. The largest fall was 6,470 to 6,380.
// The price of bitcoin was missing 20 and 90 days ago. Within a period the result runs on over such a close. Three
// months start with one, so they leave out their first day and open a day later, at 5,110.
const PERIODS=[
 {name:'1 week',days:7,from:'13 Nov 2026',pnl:'US$70.00',counted:'2/4',growth:'+1.10%',opening:'US$5,930.00'},
 {name:'1 month',days:30,from:'21 Oct 2026',pnl:'US$300.00',counted:'2/4',growth:'+5.18%',opening:'US$5,700.00'},
 {name:'3 months',days:90,from:'23 Aug 2026',pnl:'US$890.00',counted:'3/5',growth:'+17.33%',opening:'US$5,110.00',gap:'23 Aug 2026: Missing valuation (BTC)'},
 {name:'1 year',days:365,from:'20 Nov 2025',pnl:'US$3,650.00',counted:'3/5',growth:'+155.12%',opening:'US$2,350.00'},
 {name:'All',days:400,from:'16 Oct 2025',pnl:'US$4,000.00',counted:'3/5',growth:'+199.77%',opening:'US$2,000.00'}];
const LEFT=['Left out of this result','Transaction history is incomplete: BNB','Missing valuation: ZZZ'];
const LABELS=['Profit / loss','Time-weighted return','Maximum drawdown','Net money flows','Best day','Worst day','Opening value','Closing value'];
async function unlock(page){await page.getByLabel(/^(Kasa şifresi|Vault password)$/).fill(password);const setup=page.getByLabel(/^(Kasa şifresini tekrarla|Confirm vault password)$/);if(await setup.isVisible()){await setup.fill(password);await page.getByRole('button',{name:/^(Özel kasayı oluştur|Create private vault)$/}).click();}else await page.getByRole('button',{name:/^(Kasayı aç|Unlock vault)$/}).click();await page.locator('.private-toolbar').waitFor();}
async function run(engine,name){const browser=await engine.launch({headless:true});let page;try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});let accountCalls=0;
 await context.addCookies([{name:'test-user',value:'period-'+name,url:URL}]);await context.clock.setFixedTime(NOW);
 await context.route('**/api/market',r=>r.fulfill({json:MARKET}));
 await context.route('**/api/research',r=>r.fulfill({json:{state:'unavailable',data:null,message:'Synthetic fixture'}}));
 await context.route('**/api/accounts',r=>{accountCalls++;return r.fulfill({status:503,json:{error:'Synthetic fixture: provider access is disabled.'}})});
 page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(URL);await unlock(page);await page.locator('.portfolio-summary').waitFor();
 const panel=page.locator('.performance-panel'),result=panel.locator('.period-result'),log=panel.locator('.daily-log tbody tr'),chart=result.locator('.period-chart');
 const nav=async label=>{if(page.viewportSize().width<761)await page.getByRole('button',{name:'Navigation menu',exact:true}).click();await page.locator('aside').getByRole('button',{name:label,exact:true}).click();};
 const openPerformance=async s=>{await nav(s('Holdings'));await page.locator('.personal-nav .tabs').getByRole('button',{name:s('Performance'),exact:true}).click();await panel.getByRole('heading',{name:s('Daily performance'),exact:true}).waitFor();};
 const period=label=>panel.locator('.period-tabs').getByRole('button',{name:label,exact:true}).click(),show=value=>panel.locator('.research-controls select').selectOption(value);
 // Encrypt a synthetic vault in Node with the same format the browser uses and restore it in the page. Restoring
 // restarts the app, which refreshes market data. Let that finish before reloading the page, because WebKit reports a
 // request that the reload cuts off as a page error.
 const {deriveKey,seal,newSalt}=await import('../client/crypto.mjs'),identity=await(await context.request.get(URL+'/api/session')).json(),state=(await page.evaluate(()=>hardearner.load())).state;
 const restore=async(days,price=btc,gaps=[20,90])=>{
  const salt=newSalt(),{connections,performance}=fixture(days,price,gaps);
  const envelope=await seal({version:1,portfolio:{...state,holdings:[token],settings:{...state.settings,currency:'USD',language:'en'}},connections:{connections},performance},await deriveKey(password,salt),salt,identity.id);
  const preview=await page.evaluate(({backup,password})=>hardearner.inspectVaultBackup(backup,password),{backup:{format:'hardearner-vault-backup-v1',identity:identity.id,createdAt:new Date(NOW).toISOString(),version:'2.16.1',envelope},password});
  const refreshed=page.waitForRequest(r=>r.url().endsWith('/api/market')&&r.postDataJSON()?.op==='refresh');
  await page.evaluate(token=>hardearner.restoreVaultBackup(token),preview.token);await refreshed;await page.evaluate(()=>hardearner.refresh());
  await page.reload();await unlock(page);await page.locator('.portfolio-summary').waitFor();
 };
 const facts=()=>result.locator('.investment-facts>div').evaluateAll(items=>items.map(item=>[...item.children].map(child=>child.textContent)));
 const same=text=>text;

 // One close ten days ago and one today: a result over ten days, without a chart, and nothing within a week.
 await restore([10]);await openPerformance(same);await result.waitFor();
 assert.deepEqual((await facts()).map(([label,value])=>[label,value]).slice(0,2),[['Profit / loss','US$100.00'],['Time-weighted return','+1.56%']],'100 on 5,900 and the 500 added');
 assert.deepEqual((await facts()).slice(4,6),[['Best day','—'],['Worst day','—']],'Ten days are not a day');
 assert.equal(await chart.count(),0);assert.equal(await log.count(),1);
 await period('1 week');await panel.getByText('No daily result starts within this period. Choose a longer one.',{exact:true}).waitFor();
 assert.equal(await result.count()+await log.count(),0);

 await restore(Array.from({length:400},(_,i)=>400-i));await openPerformance(same);await result.waitFor();
 // The last 30 days show first. Each period has its own result, and the log shows its days.
 assert.deepEqual(await panel.locator('.period-tabs button').evaluateAll(buttons=>buttons.map(b=>[b.textContent,b.getAttribute('aria-pressed')])),PERIODS.map(p=>[p.name,String(p.name==='1 month')]));
 assert.equal(await panel.locator('.period-tabs').getAttribute('aria-label'),'Performance period');
 for(const p of PERIODS){
  await period(p.name);assert.equal(await panel.locator('.period-tabs [aria-pressed=true]').textContent(),p.name);
  assert.equal(await result.locator('.period-window').textContent(),'Observed period: '+p.from+' → 20 Nov 2026',p.name);
  assert.deepEqual(await facts(),[['Profit / loss',p.pnl,p.counted+' assets'],['Time-weighted return',p.growth],['Maximum drawdown','-1.39%','17 Nov 2026 → 18 Nov 2026'],['Net money flows','US$500.00'],
   ['Best day','US$110.00','19 Nov 2026'],['Worst day','-US$90.00','18 Nov 2026'],['Opening value',p.opening],['Closing value','US$6,500.00']],p.name);
  assert.deepEqual(await result.locator('.period-left-out>*').allTextContents(),[...LEFT,...(p.gap?[p.gap]:[])],p.name);
  assert.equal(await log.count(),p.days,p.name);
  // The chart runs from zero at the first close to the result at the last.
  await chart.scrollIntoViewIfNeeded();const plot=await chart.locator('.recharts-cartesian-grid').boundingBox();
  for(const [x,day,value] of [[Math.ceil(plot.x),p.from,'US$0.00'],[Math.floor(plot.x+plot.width),'20 Nov 2026',p.pnl]]){await page.mouse.move(x,plot.y+plot.height/2);await chart.locator('.chart-tooltip').getByText(day,{exact:true}).waitFor();assert.equal(await chart.locator('.chart-tooltip strong').textContent(),value,p.name);}
 }
 // The assets, largest result first, with the reason for the two that are left out.
 const breakdown=()=>result.locator('.period-assets tbody tr').evaluateAll(rows=>rows.map(row=>[...row.cells].map(cell=>[...cell.children].length?[...cell.children].map(child=>child.textContent).join(' / '):cell.textContent)));
 assert.deepEqual(await breakdown(),[['BTC / Kraken','US$1,000.00','US$5,000.00','US$0.00','US$4,000.00'],['SOL / Kraken','US$100.00','US$0.00','-US$100.00','US$0.00'],['US dollar / Kraken','US$900.00','US$1,500.00','US$600.00','US$0.00'],
  ['BNB / Binance','US$1,200.00','US$1,200.00','US$0.00','— / Transaction history is incomplete'],['ZZZ / Wallet','—','—','US$0.00','— / Missing valuation']]);
 // The log says what is known of a day. The month's result runs on over the close without a price for bitcoin.
 await period('1 month');
 const day=days=>log.filter({has:page.locator('strong').getByText(date(days),{exact:true})}),cells=row=>row.locator('td').allTextContents().then(texts=>texts.slice(0,5));
 assert.deepEqual((await cells(day(1))).slice(1),['US$6,380.00','US$6,490.00','US$0.00','US$110.00Incomplete evidence']);assert.match((await cells(day(1)))[0],/ · 2\/4 assets$/);
 assert.deepEqual((await cells(day(5))).slice(1),['US$5,940.00','US$6,450.00','US$500.00','US$10.00Incomplete evidence']);
 for(const n of [20,19]){assert.deepEqual((await cells(day(n))).slice(1),['US$1,000.00','US$1,000.00','US$0.00','US$0.00Incomplete evidence']);assert.match((await cells(day(n)))[0],/ · 1\/4 assets$/);}
 // One asset: its own result, without the other assets.
 await period('1 week');await show('crypto:BTC');
 assert.deepEqual(await facts(),[['Profit / loss','US$70.00'],['Time-weighted return','+1.42%'],['Maximum drawdown','-1.81%','17 Nov 2026 → 18 Nov 2026'],['Net money flows','US$0.00'],['Best day','US$110.00','19 Nov 2026'],['Worst day','-US$90.00','18 Nov 2026'],['Opening value','US$4,930.00'],['Closing value','US$5,000.00']]);
 assert.equal(await result.locator('.period-assets,.period-left-out').count(),0);assert.equal(await log.count(),7);
 // Three months of it leave out only their first day.
 await period('3 months');assert.deepEqual(await result.locator('.period-left-out>*').allTextContents(),[LEFT[0],'23 Aug 2026: Missing valuation (BTC)']);
 assert.deepEqual((await facts())[0],['Profit / loss','US$890.00']);assert.equal(await log.count(),90);
 // An asset that was not held, one that never fell and one without a price.
 await period('1 month');await show('crypto:SOL');await panel.getByText('You did not hold this asset in this period.',{exact:true}).waitFor();assert.equal(await result.count()+await log.count(),0);
 await period('3 months');assert.deepEqual((await facts()).slice(0,4),[['Profit / loss','US$0.00'],['Time-weighted return','0.00%'],['Maximum drawdown','0.00%','No fall between closes'],['Net money flows','-US$100.00']]);
 await show('crypto:ZZZ');assert.deepEqual(await result.locator('>*').allTextContents(),['No result for this period','Missing valuation: ZZZ']);
 // Another currency at a constant rate changes the amounts and not the return.
 await show('');await period('1 week');await page.locator('.currency-select').selectOption('EUR');await result.getByText('€35.00',{exact:true}).first().waitFor();
 assert.deepEqual((await facts()).slice(0,4).map(([,value])=>value),['€35.00','+1.10%','-1.39%','€250.00']);
 await page.locator('.currency-select').selectOption('USD');await result.getByText('US$70.00',{exact:true}).first().waitFor();
 // Hidden balances: no amount or percentage in the figures, the chart or the tables.
 await period('1 month');await page.getByRole('button',{name:'Hide balances',exact:true}).click();await result.getByText('••••',{exact:true}).first().waitFor();
 assert.deepEqual((await facts()).map(([,value])=>value),['••••','••','••','••••','••••','••••','••••','••••']);
 assert.equal(await chart.locator('.recharts-yAxis').count(),0);
 await chart.locator('.recharts-surface').hover();assert.equal(await chart.locator('.chart-tooltip strong').textContent(),'••••');
 assert.doesNotMatch(await panel.innerText(),/[$€]|\d%|\d[.,]\d\d\b/);
 await page.getByRole('button',{name:'Show balances',exact:true}).click();await result.getByText('US$300.00',{exact:true}).first().waitFor();
 await page.mouse.move(0,0);await page.screenshot({path:'../.artifacts/screenshots/performance-period-'+name+'.png',fullPage:true});

 // Every language, with a result, without one, and for an asset that was not held.
 for(const language of LANGUAGES){
  const s=text=>say(language,text);await page.locator('.language-select').selectOption(language);await openPerformance(s);
  assert.deepEqual(await panel.locator('.period-tabs button').allTextContents(),PERIODS.map(p=>s(p.name)));assert.equal(await panel.locator('.period-tabs').getAttribute('aria-label'),s('Performance period'));
  assert.deepEqual(await result.locator('.investment-facts>div>small:first-child').allTextContents(),LABELS.map(s));
  assert((await result.locator('.period-window').textContent()).startsWith(labelled(language,'Observed period')),language);
  const left=[s('Left out of this result'),labelled(language,'Transaction history is incomplete')+'BNB',labelled(language,'Missing valuation')+'ZZZ'];
  assert.deepEqual(await result.locator('.period-left-out>*').allTextContents(),left);
  assert.equal(await chart.locator('figcaption').textContent(),s('Profit / loss since the start of the period'));
  assert.deepEqual(await result.locator('.period-assets thead th').allTextContents(),['Asset','Opening value','Closing value','Net money flows','Profit / loss'].map(s));
  assert.equal(await result.locator('.period-assets tbody tr').nth(1).locator('strong').first().textContent(),s('US dollar'));
  assert.deepEqual(await english(page,language,'.performance-panel'),[],language+': English left in the result of a period');
  await show('crypto:SOL');await panel.getByText(s('You did not hold this asset in this period.'),{exact:true}).waitFor();
  await period(s('3 months'));await result.getByText(s('No fall between closes'),{exact:true}).waitFor();
  await show('crypto:ZZZ');await result.getByRole('heading',{name:s('No result for this period'),exact:true}).waitFor();
  assert.deepEqual(await english(page,language,'.performance-panel'),[],language+': English left without a result');
  // Three months leave out their first day, named by its date in this language.
  await show('');await result.locator('.period-assets').waitFor();const named=(await page.evaluate(day=>new Date(day+'T12:00:00').toLocaleDateString(document.documentElement.lang,{day:'numeric',month:'short',year:'numeric'}),date(89)))+(language==='fr'?'\u00a0: ':': ');
  assert.deepEqual(await result.locator('.period-left-out>*').allTextContents(),[...left,named+s('Missing valuation')+' (BTC)']);
  assert.deepEqual(await english(page,language,'.performance-panel'),[],language+': English left with a day left out');
  await period(s('1 month'));
 }
 // Phones: in every language, everything stays on the screen and no word breaks.
 await page.setViewportSize({width:390,height:844});
 for(const language of LANGUAGES){
  const s=text=>say(language,text);await page.locator('.language-select').selectOption(language);await openPerformance(s);await period(s('3 months'));await result.locator('.period-left-out p').nth(2).waitFor();
  assert.deepEqual(await outside(page,'.performance-panel'),[],language+': the result of a period fits at 390 px');
  assert.deepEqual(await split(page,'.performance-panel'),[],language+': no word in the result of a period is broken at 390 px');
  if(language==='ru')await page.screenshot({path:'../.artifacts/screenshots/performance-period-'+name+'-phone-ru.png',fullPage:true});
 }
 // A capture for the gallery in docs/media, with a price that moves more like a real one.
 await page.setViewportSize({width:1440,height:1000});
 await restore(Array.from({length:120},(_,i)=>120-i),days=>btc(days)+900*Math.sin(days/2.3)-1700*Math.sin(days/9)+500*Math.sin(days*2.1)-(days>30?1:days/30)*1500,[]);
 await openPerformance(same);await period('3 months');await chart.waitFor();
 await panel.evaluate(element=>scrollTo(0,element.getBoundingClientRect().top+scrollY-80));await page.mouse.move(0,0);await page.screenshot({path:'../.artifacts/screenshots/HardEarner-gallery-performance-'+name+'.png'});
 assert.equal(accountCalls,0,'The Performance tab never syncs accounts');assert.deepEqual(errors,[]);
 console.log('PASS '+name+': the result of a period in the Performance tab, for five periods against figures worked out by hand, with the chart, one asset, assets without a price or a complete history, missing prices, a day left out, an asset not held, another currency, hidden balances, six languages and phones');
}catch(e){if(page){console.error((await page.locator('body').innerText()).slice(-4000));await page.screenshot({path:'../.artifacts/screenshots/performance-period-'+name+'-failure.png',fullPage:true})}throw e}finally{await browser.close()}}
(async()=>{if(process.env.TEST_ENGINE!=='webkit')await run(chromium,'chromium');if(process.env.TEST_ENGINE!=='chromium')await run(webkit,'webkit')})().catch(e=>{console.error(e);process.exitCode=1});
