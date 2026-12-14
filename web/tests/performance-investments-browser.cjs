// The Performance tab and the Stocks & funds workspace in every interface language, with synthetic connected accounts,
// daily observations, fees, listings, quotes and issuer facts. No provider is contacted: market data, investment data
// and account calls are fixtures.
const {chromium,webkit}=require('../../desktop/node_modules/playwright'),assert=require('node:assert/strict');
const translations=require('../../desktop/src/translations.json'),webCopy=require('../client/web-copy.json');
const performanceCore=require('../../desktop/electron/performance.cjs'),{key}=require('../../desktop/electron/history-values.cjs');
const {viewTexts,moduleTexts}=require('../../desktop/tests/view-texts.cjs');
const URL='http://127.0.0.1:8794',password='Investments fixture password',fixtureKey='FIXTURE_ONLY_MARKET_KEY_1214',H=3600000,DAY=24*H;
// Turkish is the default. Russian has the widest labels, and Spanish, French and German the longest sentences.
const LANGUAGES=['tr','en','es','ru','fr','de'];
// The web app shows its own version of a few desktop texts (client/web-copy.json).
const web=english=>webCopy.find(copy=>copy.from===english)?.to??english;
// What a language shows for an English text. English shows the text as it is.
const say=(language,english)=>{if(language==='en')return english;const value=translations[english]?.[language]??webCopy.find(copy=>copy.to===english)?.[language];assert(value,'No '+language+' text for: '+english);return value;};
// Every text these views and the modules behind them can show, as the web app writes it in English.
const ENGLISH=[...new Set([...viewTexts('performance.jsx').texts,...viewTexts('investments.jsx').texts,...moduleTexts().texts].map(text=>web(text.trim())))];
const literal=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// A label before its value, as desktop/src/i18n.js writes it: French puts a no-break space before the colon.
const labelled=(language,english)=>say(language,english)+(language==='fr'?'\u00a0: ':': ');
const market={fx:{USD:1,TRY:45,EUR:.85,GBP:.75},crypto:{BTC:{usd:99000},SOL:{usd:149}},metals:{XAU:{usd:3110}},status:{}};
function fixtures(now){
 const lastSync=new Date(now).toISOString(),start=Math.floor(now/DAY)*DAY-4*DAY+10*H,early=start-2*DAY;
 const account=(id,kind,label,balances,history)=>({id,kind,label,included:true,lastSync,coverage:[],balances:balances.map(([asset,quantity])=>({id:asset,asset,name:asset,quantity,available:quantity,type:'crypto'})),
  history:{accountingVersion:2,complete:true,events:[],movements:[],fx:{},usdPrices:{},since:new Date(early-DAY).toISOString().slice(0,10),updatedAt:lastSync,...history}});
 // Kraken reported a trade fee, a fee included in a conversion paid in BTC, an account fee, and fees on a withdrawal and a deposit.
 const kraken=account('fixture-kraken','kraken','Kraken',[['SOL',2.5]],{
  events:[{id:'kraken:trade',base:'SOL',quote:'USD',quantity:.5,paid:75,time:early,source:'Spot',side:'BUY',fee:.2,feeAsset:'USD'},
   {id:'kraken:convert',base:'SOL',quote:'BTC',quantity:1,paid:.0015,time:early+H,source:'Spot',side:'BUY',fee:.000002,feeAsset:'BTC',feeIncluded:true}],
  movements:[{id:'kraken:fee',asset:'SOL',delta:-.001,fee:.001,time:early+2*H,source:'Fee'},{id:'kraken:out',asset:'SOL',delta:-.1,fee:.01,time:early+3*H,source:'Withdrawal'},
   {id:'kraken:in',asset:'USD',delta:100,fee:1,time:early+4*H,source:'Deposit'}],
  usdPrices:{[key('BTC',early+H)]:{price:100000,estimated:true},[key('SOL',early+2*H)]:{price:150,estimated:true},[key('SOL',early+3*H)]:{price:150,estimated:true}}});
 // Binance's transaction history is incomplete, so its days have no profit or loss.
 const binance=account('fixture-binance','binance','Binance',[['BTC',.02]],{complete:false});
 // Three observations: one day apart, then two days apart, when Kraken holds 0.5 SOL more without a recorded transaction.
 // A manual token without a price has no valuation. Manual US dollars keep the name and source the app gives them.
 const holdings=sol=>[{id:'kraken-sol',type:'crypto',asset:'SOL',name:'SOL',quantity:sol,connected:true,connectionId:'fixture-kraken',sourceLabel:'Kraken'},
  {id:'binance-btc',type:'crypto',asset:'BTC',name:'BTC',quantity:.02,connected:true,connectionId:'fixture-binance',sourceLabel:'Binance'},
  {id:'manual-zzz',type:'crypto',asset:'ZZZ',name:'ZZZ',quantity:5,location:'Wallet'},{id:'manual-usd',type:'cash',asset:'USD',name:'US dollar',quantity:100}];
 let performance=performanceCore.empty();
 for(const [time,sol,btc,solPrice] of [[start,2,100000,150],[start+DAY,2,101000,152],[start+3*DAY,2.5,99000,149]])
  performance=performanceCore.record(performance,performanceCore.observation(holdings(sol),{fx:market.fx,crypto:{BTC:{usd:btc},SOL:{usd:solPrice}}},time,['fixture-kraken','fixture-binance']));
 return{connections:[kraken,binance],performance,days:[start+DAY,start+3*DAY].map(time=>new Date(time).toISOString().slice(0,10))};
}
// Twelve Data answers for three listings. The fund's price is three days old, and a search for ZZ finds nothing.
function investmentData(route){
 const d=route.request().postDataJSON(),now=Math.floor(Date.now()/1000),day=Math.floor(now/86400)*86400;assert.equal(d.parameters.apikey,fixtureKey);
 if(d.endpoint==='/symbol_search'){assert.equal(d.parameters.symbol,'ZZ');return route.fulfill({json:{data:[]}});}
 if(d.endpoint==='/quote'){
  if(d.parameters.symbol==='AAPL')return route.fulfill({json:{symbol:'AAPL',exchange:'NASDAQ',currency:'USD',timestamp:day,last_quote_at:now,close:100,high:101,low:99,volume:10000,percent_change:1}});
  assert.equal(d.parameters.symbol,'FXWLD');return route.fulfill({json:{symbol:'FXWLD',exchange:'FUNDS',currency:'EUR',timestamp:day-3*86400,last_quote_at:now-3*86400,close:12.34,percent_change:-.2}});
 }
 assert.equal(d.endpoint,'/time_series');assert.equal(d.parameters.symbol,'AAPL');
 return route.fulfill({json:{meta:{symbol:'AAPL',exchange:'NASDAQ',currency:'USD'},values:Array.from({length:200},(_,i)=>({datetime:new Date((day-(199-i)*86400)*1000).toISOString().slice(0,10),open:90+i/20,high:91+i/20,low:89+i/20,close:90.5+i/20+(i%7)/20,volume:1000}))}});
}
async function unlock(page){await page.getByLabel(/^(Kasa şifresi|Vault password)$/).fill(password);const setup=page.getByLabel(/^(Kasa şifresini tekrarla|Confirm vault password)$/);if(await setup.isVisible()){await setup.fill(password);await page.getByRole('button',{name:/^(Özel kasayı oluştur|Create private vault)$/}).click();}else await page.getByRole('button',{name:/^(Kasayı aç|Unlock vault)$/}).click();await page.locator('.private-toolbar').waitFor();}
// Text left in English where this language has its own: an element's own text or a label, placeholder or title that
// is a text of these views, a part of one joined with " · ", or a short text followed by a symbol, as in "Compare AAPL".
// Longer texts are also found inside other text.
async function english(page,language,selector){
 if(language==='en')return[];
 const texts=ENGLISH.filter(text=>say(language,text)!==text);
 return page.evaluate(({selector,texts})=>{
  const found=new Set();
  for(const root of document.querySelectorAll(selector))for(const element of [root,...root.querySelectorAll('*')]){
   const own=[...element.childNodes].filter(node=>node.nodeType===3).map(node=>node.textContent).join('').trim();
   for(const shown of [own,...['aria-label','placeholder','title'].map(name=>element.getAttribute(name))].filter(Boolean))for(const text of texts)
    if(text.length>=10?shown.includes(text):shown===text||shown.split(' · ').includes(text)||shown.startsWith(text+' '))found.add(element.tagName.toLowerCase()+': '+shown.slice(0,90));
  }
  return[...found];
 },{selector,texts});
}
// Everything in these parts stays on a phone screen. The page hides sideways overflow at this width, so each element
// is measured. Tables scroll inside their own boxes and are left out.
const outside=(page,parts)=>page.evaluate(parts=>[...document.querySelectorAll(parts)].flatMap(part=>[part,...part.querySelectorAll('h2,h3,h4,p,li,label,summary,button,input,select,textarea,strong,small,span')]).filter(e=>!e.closest('.table-wrap')).filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left<-1||r.right>innerWidth+1)}).map(e=>e.tagName+'.'+e.className+': '+e.textContent.trim().slice(0,50)),parts);
// Words the layout breaks in the middle, as a long translated word can be in a narrow column. A word may still
// break at a hyphen or slash, and tables scroll instead of wrapping.
const split=(page,parts)=>page.evaluate(parts=>[...document.querySelectorAll(parts)].flatMap(part=>{const words=[],walker=document.createTreeWalker(part,NodeFilter.SHOW_TEXT);
 for(let node;node=walker.nextNode();){if(!node.parentElement.getClientRects().length||node.parentElement.closest('.table-wrap,svg'))continue;
  for(const word of node.textContent.matchAll(/[^\s\-/]+/g)){const range=document.createRange();range.setStart(node,word.index);range.setEnd(node,word.index+word[0].length);
   const lines=[...range.getClientRects()].filter(r=>r.width>0);if(lines.some(r=>r.top>lines[0].top+lines[0].height/2))words.push(word[0])}}
 return words}),parts);
async function run(engine,name){const browser=await engine.launch({headless:true});let page;try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});let accountCalls=0;
 await context.addCookies([{name:'test-user',value:'investments-'+name,url:URL}]);
 await context.route('**/api/market',r=>r.fulfill({json:market}));
 await context.route('**/api/research',r=>r.fulfill({json:{state:'unavailable',data:null,message:'Synthetic fixture'}}));
 await context.route('**/api/accounts',r=>{accountCalls++;return r.fulfill({status:503,json:{error:'Synthetic fixture: provider access is disabled.'}})});
 await context.route('**/api/securities-data',investmentData);
 page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(URL);await unlock(page);await page.locator('.portfolio-summary').waitFor();
 // On a phone the sidebar opens from the menu button first.
 const nav=async label=>{if(page.viewportSize().width<761)await page.getByRole('button',{name:'Navigation menu',exact:true}).click();await page.locator('aside').getByRole('button',{name:label,exact:true}).click();};
 const panel=page.locator('.performance-panel'),openPerformance=async s=>{await nav(s('Holdings'));await page.locator('.personal-nav .tabs').getByRole('button',{name:s('Performance'),exact:true}).click();await panel.getByRole('heading',{name:s('Daily performance'),exact:true}).waitFor();};
 const performanceTab=(s,label)=>panel.locator('.tabs').getByRole('button',{name:s(label),exact:true}).click();
 // The demo shows sample holdings in the language and display currency the person chose, and leaving it brings
 // back their own empty vault.
 await page.locator('.language-select').selectOption('es');await page.locator('.currency-select').selectOption('USD');
 // The select shows a setting once it is saved.
 await page.waitForFunction(()=>document.querySelector('.currency-select').value==='USD');
 await nav(say('es','Holdings'));await page.getByRole('button',{name:say('es','Explore demo'),exact:true}).click();
 const demo=page.locator('.banner.demo span');await demo.waitFor();
 assert.equal(await demo.textContent(),say('es','Demo holdings · illustrative purchases, real market quotes.'),'The demo keeps the chosen language');
 assert.equal(await page.locator('.currency-select').inputValue(),'USD','The demo keeps the chosen display currency');
 await page.getByRole('button',{name:say('es','Exit demo'),exact:true}).click();await page.getByRole('button',{name:say('es','Explore demo'),exact:true}).waitFor();
 assert.deepEqual([await page.locator('.language-select').inputValue(),await page.locator('.currency-select').inputValue()],['es','USD']);
 await page.locator('.currency-select').selectOption('TRY');
 // A new vault has no observations or fees yet.
 for(const language of LANGUAGES){
  const s=english=>say(language,english);await page.locator('.language-select').selectOption(language);await openPerformance(s);
  await panel.getByRole('heading',{name:s('Your first observation is the starting line'),exact:true}).waitFor();
  assert.equal(await panel.locator('.research-empty p').textContent(),s(web('Daily results begin after the next price refresh. Earlier days are not invented. Keep HardEarner running in the tray to collect observations.')));
  await performanceTab(s,'Fees & taxes');
  assert.match(await panel.locator('.research-controls span').textContent(),new RegExp('^'+literal(labelled(language,'Reported charges'))+'0 · '+literal(labelled(language,'Known USD value'))+'\\S'),language);
  await panel.getByText(s('No reported fees in the imported history. This does not mean every transaction was free.'),{exact:true}).waitFor();
  assert.deepEqual(await english(page,language,'.performance-panel'),[],language+': English left in the empty Performance tab');
  await performanceTab(s,'Daily log');
 }
 // Encrypt the synthetic vault in Node with the same format the browser uses, then restore it in the page.
 const {deriveKey,seal,newSalt}=await import('../client/crypto.mjs');const fixture=fixtures(Date.now());
 const identity=await(await context.request.get(URL+'/api/session')).json(),state=(await page.evaluate(()=>hardearner.load())).state,salt=newSalt();
 const envelope=await seal({version:1,portfolio:{...state,holdings:[]},connections:{connections:fixture.connections},performance:fixture.performance},await deriveKey(password,salt),salt,identity.id);
 const preview=await page.evaluate(({backup,password})=>hardearner.inspectVaultBackup(backup,password),{backup:{format:'hardearner-vault-backup-v1',identity:identity.id,createdAt:new Date().toISOString(),version:'2.16.1',envelope},password});
 // Restoring restarts the app, which refreshes market data. Let that finish before reloading the page,
 // because WebKit reports a request that the reload cuts off as a page error.
 const refreshed=page.waitForRequest(r=>r.url().endsWith('/api/market')&&r.postDataJSON()?.op==='refresh');
 assert.equal(preview.accounts,2);await page.evaluate(token=>hardearner.restoreVaultBackup(token),preview.token);
 await refreshed;await page.evaluate(()=>hardearner.refresh());
 await page.reload();await unlock(page);await page.locator('.portfolio-summary').waitFor();
 // Three listings: a stock with a current price, an ETF priced in pence without a price yet, and a fund whose
 // price is three days old, with issuer facts. Requests to the provider are spaced eight seconds apart.
 const issued=new Date(Date.now()-10*DAY).toISOString().slice(0,10);
 await page.evaluate(async({fixtureKey,issued})=>{
  await hardearner.securitiesKey(fixtureKey);
  for(const listing of [{type:'stock',symbol:'AAPL',exchange:'NASDAQ',currency:'USD',name:'Apple Inc.',isin:'US0378331005'},{type:'etf',symbol:'VUSA',exchange:'LSE',currency:'GBX',name:'Vanguard S&P 500 UCITS ETF'},{type:'fund',symbol:'FXWLD',exchange:'FUNDS',currency:'EUR',name:'Fixture World Fund'}])await hardearner.securitiesAdd(listing);
  const ids=Object.fromEntries((await hardearner.securities()).instruments.map(i=>[i.symbol,i.id]));
  await hardearner.securitiesFacts(ids.FXWLD,{ter:.22,risk:4,source:'Fixture KID',date:issued,benchmark:'Fixture World Index',domicile:'IE',replication:'Physical',distribution:'Accumulating'});
  await hardearner.securitiesQuote(ids.AAPL);await hardearner.securitiesQuote(ids.FXWLD);
 },{fixtureKey,issued});
 // The app reads investment data when it opens and once a minute, so open it again.
 await page.reload();await unlock(page);await page.locator('.portfolio-summary').waitFor();
 for(const language of LANGUAGES){
  const s=english=>say(language,english);await page.locator('.language-select').selectOption(language);
  // Performance: the daily log, with a partial period, a day without a result and the notes on its assets.
  await openPerformance(s);
  assert.deepEqual(await panel.locator('thead th').allTextContents(),['Day / observation window','Opening value','Closing value','Net money flows','Profit / loss','Details'].map(s));
  assert.match(await panel.locator('.research-controls small').textContent(),new RegExp('^'+literal(s('Daily boundaries: UTC.'))+' '+literal(labelled(language,'Tracking started'))+'\\S'),language);
  const day=date=>panel.locator('tbody tr').filter({has:page.locator('strong').getByText(date,{exact:true})});
  assert.doesNotMatch(await day(fixture.days[0]).locator('td').first().locator('small').textContent(),new RegExp(literal(s('Partial period'))));
  assert.match(await day(fixture.days[1]).locator('td').first().locator('small').textContent(),new RegExp(' · '+literal(s('Partial period'))+'$'),language);
  const later=day(fixture.days[1]);await later.locator('td').nth(4).getByText(s('Incomplete evidence'),{exact:true}).waitFor();
  await later.locator('summary').getByText(s('Asset breakdown'),{exact:true}).click();
  assert.deepEqual((await later.locator('details small.down').allTextContents()).sort(),['Unexplained quantity change','Transaction history is incomplete','Missing valuation'].map(s).sort());
  const dollars=later.locator('details p').filter({has:page.locator('strong').getByText(new RegExp('^'+literal(s('US dollar'))+' · '))});
  assert.equal(await dollars.locator('small').textContent(),s('Manual'),language+': the source of a manual balance');
  assert(new Set(await panel.getByLabel(s('Performance asset'),{exact:true}).locator('option').allTextContents()).has(s('US dollar')+' · USD'),language+': the asset choice names US dollars');
  await later.locator('summary').click();
  assert.deepEqual(await english(page,language,'.performance-panel'),[],language+': English left in the daily log');
  // Fees and taxes: each type in this language, where the charge is counted and where its price is an estimate.
  await performanceTab(s,'Fees & taxes');
  assert.match(await panel.locator('.research-controls span').textContent(),new RegExp('^'+literal(labelled(language,'Reported charges'))+'5 · '+literal(labelled(language,'Known USD value'))+'\\S'),language);
  assert.deepEqual(await panel.locator('thead th').allTextContents(),[s('Date'),s('Source'),s('Type'),s('Original charge'),'USD']);
  const fees=panel.locator('tbody tr'),fee=type=>fees.filter({has:page.locator('td:nth-child(3)').getByText(s(type),{exact:true})});
  assert.deepEqual((await fees.locator('td:nth-child(3)').allTextContents()).sort(),['Trade','Conversion','Account fee','Withdrawal','Deposit'].map(s).sort());
  assert.equal(await fee('Trade').locator('td:nth-child(4) small').textContent(),s('Reported separately'));
  for(const type of ['Conversion','Account fee','Withdrawal','Deposit'])assert.equal(await fee(type).locator('td:nth-child(4) small').textContent(),s('Already included in provider amount'),language+': '+type);
  for(const type of ['Conversion','Account fee','Withdrawal'])assert.equal(await fee(type).locator('td:nth-child(5) small').textContent(),s('Historical price estimate'),language+': '+type);
  assert.equal(await fee('Trade').locator('td:nth-child(5) small').count(),0);
  assert.equal(await panel.getByRole('textbox').getAttribute('placeholder'),s('Search asset or provider'));
  // A search for a fee type in this language finds it.
  await panel.getByRole('textbox').fill(s('Conversion'));assert.deepEqual(await fees.locator('td:nth-child(3)').allTextContents(),[s('Conversion')],language);await panel.getByRole('textbox').fill('');
  assert.deepEqual(await english(page,language,'.performance-panel'),[],language+': English left in the fees table');
  await performanceTab(s,'Daily log');
 }
 // Stocks & funds: the listings, the fund's details and issuer facts, the comparison and the research links. The
 // workspace stays open while the language changes, because leaving it clears its selection, comparison and error.
 const desk=page.locator('.investment-workspace'),dialog=page.getByRole('dialog');
 const rows=desk.locator('.investment-screener tbody tr'),row=name=>rows.filter({has:page.getByText(name,{exact:true})});
 const openInvestments=async s=>{
  // Open the fund and compare the stock over a year. The provider's answer is kept for five minutes.
  await nav(s('Stocks & funds'));await desk.getByRole('heading',{name:s('A clear view of your investments'),exact:true}).waitFor();
  await row('Fixture World Fund').getByRole('button',{name:/Fixture World Fund/}).click();await desk.locator('.investment-detail').waitFor();
  await desk.getByLabel(s('Compare')+' AAPL',{exact:true}).check();await desk.getByRole('button',{name:s('Load comparison'),exact:true}).click();
  await desk.locator('.investment-comparison tbody tr').waitFor();
 };
 for(const [index,language] of LANGUAGES.entries()){
  const s=english=>say(language,english);await page.locator('.language-select').selectOption(language);
  if(!index){
   // Once: a search for a listing the provider does not have.
   await openInvestments(s);
   await desk.getByLabel(s('Search investments'),{exact:true}).fill('ZZ');await desk.getByRole('button',{name:s('Search provider'),exact:true}).click();
   await desk.getByRole('alert').getByText(s('No supported listings matched this search. Try the ticker or exact fund name.'),{exact:true}).waitFor();
   // The search text also filters the saved listings, so clear it. The error stays.
   await desk.getByLabel(s('Search investments'),{exact:true}).fill('');
  }else{
   // The last error stays on the page and follows the language: the invalid ISIN from the previous language.
   await desk.getByRole('heading',{name:s('A clear view of your investments'),exact:true}).waitFor();
   assert.equal(await desk.getByRole('alert').textContent(),s('Invalid ISIN.'));
  }
  assert.equal(await page.locator('.page-heading h1 + p').textContent(),s('Listings, prices, and fund facts.'),language+': the Stocks & funds subtitle');
  assert.deepEqual(await desk.locator('.investment-screener thead th').allTextContents(),['Compare','Investment / listing','Price / NAV','Daily change','Source / date'].map(s).concat(''));
  assert.deepEqual(await row('Apple Inc.').locator('td:nth-child(2) small').allTextContents(),['AAPL · NASDAQ · USD · '+s('Stocks'),'US0378331005']);
  assert.deepEqual(await row('Vanguard S&P 500 UCITS ETF').locator('small').allTextContents(),['VUSA · LSE · GBX · '+s('ETFs'),s('Pence, not pounds'),s('Refresh after data setup')]);
  assert.equal(await row('Vanguard S&P 500 UCITS ETF').locator('td:nth-child(5)').evaluate(td=>td.firstChild.textContent),s('No quote yet'));
  assert.deepEqual((await row('Fixture World Fund').locator('small').allTextContents()).filter(text=>!/\d/.test(text)),['FXWLD · FUNDS · EUR · '+s('Funds'),s('Dated reference')]);
  assert.deepEqual(await desk.locator('select[aria-label]').evaluateAll(selects=>selects.map(select=>select.getAttribute('aria-label'))),[s('Investment type'),s('Investment exchange'),s('Sort investments'),s('Comparison period')]);
  assert.deepEqual(await desk.getByLabel(s('Investment type'),{exact:true}).locator('option').allTextContents(),[s('All investments'),s('Stocks'),s('ETFs'),s('Funds')]);
  assert.deepEqual(await desk.getByLabel(s('Comparison period'),{exact:true}).locator('option').allTextContents(),['1 week','2 weeks','1 month','3 months','6 months','1 year','3 years'].map(s));
  const detail=desk.locator('.investment-detail');
  assert.deepEqual(await detail.locator('.investment-facts').first().locator('small').allTextContents().then(texts=>texts.filter(text=>!/\d/.test(text))),[s('Latest provider price'),s('Session range'),s('Reported volume'),s('Price type'),s('Not an executable offer')]);
  await detail.getByText(s('Daily NAV'),{exact:true}).waitFor();
  assert.deepEqual(await detail.locator('.fund-reference .investment-facts small').allTextContents(),['Annual ongoing charge','Income policy','Benchmark','Domicile / risk','Replication / currency hedging'].map(s));
  await detail.locator('.fund-reference').getByText(s('Accumulating'),{exact:true}).waitFor();
  assert.equal(await detail.locator('.fineprint').textContent(),s('Issuer facts entered by you')+' · Fixture KID · '+issued+'. '+s('Fund expenses are embedded in NAV; do not subtract the annual charge again from daily P/L.'));
  assert.deepEqual(await desk.locator('.investment-comparison thead th').allTextContents(),['Listing','Price return','Maximum drawdown','Annualised volatility'].map(s).concat('SMA 50 / 200'));
  assert.deepEqual(await desk.locator('.research-links small').allTextContents(),['Turkish company financials and screening','US stock screening and market maps','ETF comparison and issuer documents','Turkish fund prices and comparisons','Broker statements and investment information','Investment services and fund information','Austrian investment services'].map(s));
  assert.deepEqual(await english(page,language,'.investment-workspace'),[],language+': English left in Stocks & funds');
  // The data settings, with the web app's own note on where the key is kept.
  await desk.getByRole('button',{name:s('Data settings'),exact:true}).click();await dialog.getByRole('heading',{name:s('Investment data settings'),exact:true}).waitFor();
  await dialog.getByText(s(web('Use your own Twelve Data key. It is stored encrypted on this device and sent only to Twelve Data. Available exchanges, fundamentals and delays depend on your subscription; HardEarner does not buy a plan for you.')),{exact:true}).waitFor();
  await dialog.getByText(s('A key is already saved. Leave this field empty to keep it.'),{exact:true}).waitFor();
  assert.deepEqual(await english(page,language,'[role=dialog]'),[],language+': English left in the data settings');
  await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
  // Issuer facts, with every field and income policy.
  await detail.getByRole('button',{name:s('Add issuer facts'),exact:true}).click();await dialog.getByRole('heading',{name:s('Issuer facts'),exact:true}).waitFor();
  assert.deepEqual(await dialog.locator('label').evaluateAll(labels=>labels.map(label=>[...label.childNodes].filter(node=>node.nodeType===3).map(node=>node.textContent).join(''))),
   ['Annual ongoing charge','Benchmark','Domicile','Source document','Document date','Risk indicator 1–7','Income policy','Replication / currency hedging'].map(s));
  assert.deepEqual(await dialog.locator('option').allTextContents(),['Unknown','Accumulating','Distributing'].map(s));
  assert.deepEqual(await english(page,language,'[role=dialog]'),[],language+': English left in the issuer facts');
  await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
  // A listing with an invalid ISIN is refused in this language, in the form and on the page.
  await desk.getByRole('button',{name:s('Add exact listing'),exact:true}).click();await dialog.getByRole('heading',{name:s('Add exact investment listing'),exact:true}).waitFor();
  const field=label=>dialog.locator('label').filter({hasText:new RegExp('^'+literal(label))}).locator('input');
  await field(s('Name')).fill('Fixture listing');await field(s('Ticker')).fill('FIX');await field(s('Stock exchange')).fill('XFIX');await field('ISIN').fill('XX123');
  await dialog.getByRole('button',{name:s('Save listing'),exact:true}).click();await dialog.locator('.inline-error').getByText(s('Invalid ISIN.'),{exact:true}).waitFor();
  assert.deepEqual(await english(page,language,'[role=dialog]'),[],language+': English left in the new listing form');
  await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
  if(language==='fr')await page.screenshot({path:'../.artifacts/screenshots/investments-'+name+'-fr.png',fullPage:true});
 }
 // Phones: in Russian and German, every heading, line and control of both views stays on the screen.
 await page.setViewportSize({width:390,height:844});
 for(const language of ['ru','de']){
  const s=english=>say(language,english);await page.locator('.language-select').selectOption(language);
  await openInvestments(s);
  assert.deepEqual(await outside(page,'.investment-workspace'),[],language+': everything in Stocks & funds fits at 390 px');
  assert.deepEqual(await split(page,'.investment-workspace'),[],language+': no word in Stocks & funds is broken across two lines at 390 px');
  if(language==='ru')await page.screenshot({path:'../.artifacts/screenshots/investments-'+name+'-phone-ru.png',fullPage:true});
  await openPerformance(s);await panel.locator('tbody tr').first().waitFor();
  assert.deepEqual(await outside(page,'.performance-panel'),[],language+': everything in the daily log fits at 390 px');
  assert.deepEqual(await split(page,'.performance-panel'),[],language+': no word in the daily log is broken across two lines at 390 px');
  await performanceTab(s,'Fees & taxes');await panel.locator('tbody tr').first().waitFor();
  assert.deepEqual(await outside(page,'.performance-panel'),[],language+': everything in the fees table fits at 390 px');
  assert.deepEqual(await split(page,'.performance-panel'),[],language+': no word in the fees table is broken across two lines at 390 px');
  if(language==='ru')await page.screenshot({path:'../.artifacts/screenshots/performance-'+name+'-phone-ru.png',fullPage:true});
  await performanceTab(s,'Daily log');
 }
 assert.equal(accountCalls,0,'Viewing these views never syncs accounts');assert.deepEqual(errors,[]);
 console.log('PASS '+name+': Performance tab and Stocks & funds in Turkish, English, Spanish, Russian, French and German, the demo in the chosen language and currency, an empty vault, daily results with partial periods and asset notes, every fee type, listings with pence and dated prices, fund details and issuer facts, the comparison, research links, the data settings with the web key note, a provider search without results, an invalid ISIN, and both views on a phone in Russian and German');
}catch(e){if(page){console.error((await page.locator('body').innerText()).slice(-4000));await page.screenshot({path:'../.artifacts/screenshots/performance-investments-'+name+'-failure.png',fullPage:true})}throw e}finally{await browser.close()}}
(async()=>{if(process.env.TEST_ENGINE!=='webkit')await run(chromium,'chromium');if(process.env.TEST_ENGINE!=='chromium')await run(webkit,'webkit')})().catch(e=>{console.error(e);process.exitCode=1});
