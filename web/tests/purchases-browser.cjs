// The Purchases tab, a purchase log and the Binance TR conversion import in every interface language,
// with synthetic connected accounts restored from an encrypted test backup. No provider is contacted:
// account calls are refused and market data is a fixture.
const {chromium,webkit}=require('../../desktop/node_modules/playwright'),assert=require('node:assert/strict');
const translations=require('../../desktop/src/translations.json'),{key}=require('../../desktop/electron/history-values.cjs');
const URL='http://127.0.0.1:8794',password='Purchases fixture password',H=3600000;
// Turkish is the default. Russian has the widest table columns, and Spanish, French and German the longest sentences.
const LANGUAGES=['tr','en','es','ru','fr','de'];
// What a language shows for an English text. English shows the text as it is.
const say=(language,english)=>{if(language==='en')return english;const value=translations[english]?.[language];assert(value,'No '+language+' text for: '+english);return value;};
const KRAKEN_ISSUE='Kraken ledger pagination is incomplete.',BINANCETR_ISSUE='Binance TR refused this date range (three-month limit). Saved records are kept.';
const market={fx:{USD:1,TRY:45,EUR:.85,GBP:.75},crypto:Object.fromEntries(Object.entries({BTC:100000,SOL:150,LINK:15,USDT:1}).map(([asset,usd])=>[asset,{usd}])),metals:{XAU:{usd:3110}},status:{}};
function fixtures(now){
 const start=now-10*24*H,since=now-40*24*H,lastSync=new Date(now).toISOString();
 const account=(id,kind,label,balances,history)=>({id,kind,label,included:true,lastSync,coverage:[],balances:balances.map(([asset,quantity])=>({id:asset,asset,name:asset,quantity,available:quantity,type:'crypto'})),history:{accountingVersion:2,complete:true,events:[],movements:[],fx:{},usdPrices:{},since,updatedAt:lastSync,...history}});
 // SOL came in by a deposit valued at that minute, then earned interest and paid a fee.
 const kraken=account('fixture-kraken','kraken','Kraken',[['SOL',2.009]],{issues:[KRAKEN_ISSUE],
  movements:[{id:'kraken:in-SOL',asset:'SOL',delta:2,time:start+H,source:'Deposit'},{id:'kraken:int-SOL',asset:'SOL',delta:.01,time:start+5*H,source:'Interest'},{id:'kraken:fee-SOL',asset:'SOL',delta:-.001,time:start+6*H,source:'Fee'}],
  usdPrices:{[key('SOL',start+H)]:{price:150,estimated:true}}});
 const binance=account('fixture-binance','binance','Binance',[['BTC',.02]],{events:[{id:'binance:trade:1',base:'BTC',quote:'USD',quantity:.02,paid:1000,time:start+3*H,source:'Spot',side:'BUY',fee:0,feeAsset:'USD'}]});
 // A conversion imported from a Binance TR statement, and a date range Binance TR refused.
 const binancetr=account('fixture-binancetr','binancetr','Binance TR',[['LINK',10]],{issues:[BINANCETR_ISSUE],
  events:[{id:'statement:1',base:'LINK',quote:'TRY',quantity:10,paid:6750,time:start+4*H,source:'Imported Convert',side:'BUY',fee:0,feeAsset:'TRY'}]});
 return {connections:[kraken,binance,binancetr],since:new Date(since).toISOString().slice(0,10)};
}
async function unlock(page){await page.getByLabel(/^(Kasa şifresi|Vault password)$/).fill(password);const setup=page.getByLabel(/^(Kasa şifresini tekrarla|Confirm vault password)$/);if(await setup.isVisible()){await setup.fill(password);await page.getByRole('button',{name:/^(Özel kasayı oluştur|Create private vault)$/}).click();}else await page.getByRole('button',{name:/^(Kasayı aç|Unlock vault)$/}).click();await page.locator('.private-toolbar').waitFor();}
const literal=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
async function run(engine,name){const browser=await engine.launch({headless:true});try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});let accountCalls=0;
 await context.addCookies([{name:'test-user',value:'purchases-'+name,url:URL}]);
 await context.route('**/api/market',r=>r.fulfill({json:market}));
 await context.route('**/api/research',r=>r.fulfill({json:{state:'unavailable',data:null,message:'Synthetic fixture'}}));
 await context.route('**/api/accounts',r=>{accountCalls++;return r.fulfill({status:503,json:{error:'Synthetic fixture: provider access is disabled.'}})});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(URL);await unlock(page);await page.locator('.portfolio-summary').waitFor();
 // Encrypt the synthetic vault in Node with the same format the browser uses, then restore it in the page.
 const {deriveKey,seal,newSalt}=await import('../client/crypto.mjs');const fixture=fixtures(Date.now());
 const identity=await(await context.request.get(URL+'/api/session')).json(),state=(await page.evaluate(()=>hardearner.load())).state,salt=newSalt();
 const envelope=await seal({version:1,portfolio:{...state,holdings:[]},connections:{connections:fixture.connections}},await deriveKey(password,salt),salt,identity.id);
 const preview=await page.evaluate(({backup,password})=>hardearner.inspectVaultBackup(backup,password),{backup:{format:'hardearner-vault-backup-v1',identity:identity.id,createdAt:new Date().toISOString(),version:'2.16.1',envelope},password});
 // Restoring restarts the app, which refreshes market data. Let that finish before reloading the page,
 // because WebKit reports a request that the reload cuts off as a page error.
 const refreshed=page.waitForRequest(r=>r.url().endsWith('/api/market')&&r.postDataJSON()?.op==='refresh');
 assert.equal(preview.accounts,3);await page.evaluate(token=>hardearner.restoreVaultBackup(token),preview.token);
 await refreshed;await page.evaluate(()=>hardearner.refresh());
 await page.reload();await unlock(page);await page.locator('.portfolio-summary').waitFor();
 const tab=(language,label)=>page.locator('.personal-nav .tabs').getByRole('button',{name:say(language,label),exact:true}).click();
 for(const language of LANGUAGES){
  const s=english=>say(language,english);
  await page.locator('.language-select').selectOption(language);
  // Purchases: each account's history line reads as whole sentences, with its notes in this language.
  await tab(language,'Purchases');const timeline=page.locator('.imported-history');
  await timeline.getByRole('heading',{name:s('Exchange transaction timeline'),exact:true}).waitFor();
  assert.equal(await timeline.getByRole('textbox').getAttribute('aria-label'),s('Search imported transactions'));
  const status=label=>timeline.locator('.history-status').filter({has:page.getByText(s('Automatic transaction history')+' · '+label,{exact:true})});
  assert.equal(await status('Binance').locator('p').nth(1).innerText(),s('Spot trades for held and previously discovered coins, plus Convert and fiat payments.')+' '+s('Convert and fiat payments requested from')+': '+fixture.since+'. '+s('New transactions are checked every five minutes while HardEarner is running.'));
  assert.equal(await status('Kraken').locator('p').nth(1).innerText(),s('Kraken Spot, paired Buy Crypto and conversion ledger entries. Requires Data → Query ledger entries permission.')+' '+s('History requested from')+': '+fixture.since+'. '+s('New transactions are checked every five minutes while HardEarner is running.'));
  for(const [label,count,issue] of [['Kraken',0,KRAKEN_ISSUE],['Binance',1,null],['Binance TR',1,BINANCETR_ISSUE]]){
   assert.match(await status(label).locator('p').first().innerText(),new RegExp(literal(' · '+s('Imported transactions')+': '+count)+'$'),label);
   const notes=status(label).locator('details').filter({has:page.getByText(s('History is incomplete · see details'),{exact:true})});
   if(issue){await notes.locator('summary').click();assert.deepEqual(await notes.locator('li').allInnerTexts(),[s(issue)],label);}else assert.equal(await notes.count(),0,label);
  }
  const search=timeline.getByRole('textbox'),rows=timeline.locator('tbody tr');
  assert.deepEqual(await timeline.locator('tbody small').filter({hasText:'Binance TR'}).allInnerTexts(),['Binance TR · '+s('Imported Convert')]);
  // Search finds a transaction by the source it shows in this language.
  assert.equal(await rows.count(),2);await search.fill(s('Imported Convert'));await rows.nth(1).waitFor({state:'detached'});
  assert.deepEqual(await rows.locator('small').filter({hasText:'Binance TR'}).allInnerTexts(),['Binance TR · '+s('Imported Convert')],language+': search by source');
  await search.fill('');await rows.nth(1).waitFor();
  assert.match(await page.locator('.purchase-history').innerText(),new RegExp(literal(s('Manual purchases are listed here. Imported exchange transactions are shown above; sync dates never replace purchase dates.'))));
  // Assets: the purchase log names where each movement came from, and opening it does not widen
  // the holdings table. Its sentences wrap inside the table, however long they are in this language.
  await tab(language,'Assets');const toggle=page.getByRole('button',{name:s('Purchase log')+' SOL (Kraken)',exact:true});
  const wrap=page.locator('.table-wrap').filter({has:toggle}),width=()=>wrap.evaluate(w=>({scroll:w.scrollWidth,client:w.clientWidth}));
  await toggle.waitFor();const closed=await width();await toggle.click();
  const log=page.getByRole('region',{name:s('Purchase log')+' SOL',exact:true});await log.waitFor();const open=await width();
  assert(open.scroll<=Math.max(closed.scroll,closed.client)+1,language+': the open purchase log widens the holdings table from '+closed.scroll+' to '+open.scroll+' px');
  assert.deepEqual(await log.locator('tbody small').allInnerTexts(),['Fee','Interest','Deposit'].map(source=>s(source)+' · Kraken'));
  await log.getByText(s('Automatic tracking is on while HardEarner is running. Updates every five minutes; use Fetch from exchange to check now.'),{exact:true}).waitFor();
  assert.deepEqual(await log.locator('.log-status.down').allInnerTexts(),[s(KRAKEN_ISSUE)]);
  await log.getByRole('heading',{name:s('Where this money came from'),exact:true}).waitFor();
  if(language==='de')await page.screenshot({path:'../.artifacts/screenshots/purchase-log-'+name+'-de.png',fullPage:true});
  await toggle.click();await log.waitFor({state:'detached'});
  // Connections: a statement error names its row in this language, and a column without a heading is numbered.
  await tab(language,'Connections');const form=page.locator('details.conversion-import');await form.locator('summary').click();
  await form.locator('textarea').fill('When,,Amount out,Coin in,Amount in\n2026-09-22 15:30:00,TRY,abc,LINK,10');
  const field=label=>form.locator('label').filter({hasText:new RegExp('^'+literal(s(label)))}).locator('select');
  for(const [i,label] of ['Date / time','Paid coin','Paid amount','Received coin','Received amount'].entries())await field(label).selectOption(String(i));
  assert(await field('Paid coin').locator('option').allInnerTexts().then(options=>options.includes(s('Column')+' 2')),language+': unnamed column');
  assert.deepEqual(await field('Statement time zone').locator('option').allInnerTexts(),[s('Unknown · preserve displayed time'),s('Türkiye')+' (UTC+03:00)','UTC',s('UK summer')+' (UTC+01:00)',s('UK winter')+' (UTC)']);
  await form.getByRole('button',{name:s('Preview conversions'),exact:true}).click();
  assert.equal(await form.getByRole('alert').innerText(),s('Row')+' 2: '+s('Invalid amount. Check the decimal format.'));
  await form.locator('summary').click();
 }
 // Phones: in Russian, which has the widest labels, every heading, line and control of the timeline, the history lines
 // and the statement import stays on the screen. The page hides sideways overflow at this width, so each element is
 // measured. Tables scroll inside their own boxes and are left out.
 await page.setViewportSize({width:390,height:844});await page.locator('.language-select').selectOption('ru');
 for(const [label,parts] of [['Purchases','.imported-history,.purchase-history'],['Connections','.history-status,details.conversion-import']]){
  await tab('ru',label);await page.locator(parts).first().waitFor();
  if(label==='Connections'){const form=page.locator('details.conversion-import');await form.locator('summary').click();await form.locator('textarea').fill('When,,Amount out,Coin in,Amount in\n2026-09-22 15:30:00,TRY,abc,LINK,10');await form.locator('select').first().waitFor();}
  const outside=await page.evaluate(parts=>[...document.querySelectorAll(parts)].flatMap(part=>[part,...part.querySelectorAll('h2,h3,h4,p,li,label,summary,button,input,select,textarea,strong,small')]).filter(e=>!e.closest('.table-wrap')).filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left<-1||r.right>innerWidth+1)}).map(e=>e.tagName+'.'+e.className+': '+e.textContent.trim().slice(0,50)),parts);
  assert.deepEqual(outside,[],'Everything on '+label+' fits at 390 px');
 }
 await page.screenshot({path:'../.artifacts/screenshots/purchases-'+name+'-phone-ru.png',fullPage:true});
 assert.equal(accountCalls,0,'Viewing purchases never syncs accounts');assert.deepEqual(errors,[]);
 console.log('PASS '+name+': Purchases tab, purchase log and conversion import in Turkish, English, Spanish, Russian, French and German, history lines as whole sentences, history notes, movement sources, an open purchase log that keeps the holdings table width, search by the source shown, numbered statement rows and columns, and every line on a phone in Russian');
}finally{await browser.close()}}
(async()=>{if(process.env.TEST_ENGINE!=='webkit')await run(chromium,'chromium');if(process.env.TEST_ENGINE!=='chromium')await run(webkit,'webkit')})().catch(e=>{console.error(e);process.exitCode=1});
