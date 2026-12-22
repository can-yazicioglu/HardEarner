// Search boxes in Turkish, the default language, and in Spanish. Holdings, the market lists and the FAQ find text
// however Turkish letters, case and accents are typed, and they find the names each row shows in the chosen language.
// A synthetic vault on the loopback server: account calls are refused, market data is a fixture and every other host
// is blocked.
const {chromium,webkit}=require('../../desktop/node_modules/playwright'),assert=require('node:assert/strict');
const translations=require('../../desktop/src/translations.json'),guidance=require('../client/web-guidance.json');
const URL='http://127.0.0.1:8794',password='Search fixture password 2026';
const text=(key,language='tr')=>{const value=translations[key]?.[language];assert(value,'No '+language+' text for: '+key);return value;};
const market={fx:{USD:1,TRY:45,EUR:.85,GBP:.75,CAD:1.4,AUD:1.5,CHF:.8,JPY:150},crypto:{BTC:{usd:100000,change:1,volume:5e9}},metals:Object.fromEntries(['XAU','XAG','XPT','XPD'].map(asset=>[asset,{usd:1000}])),status:{}};
const bought={cost:10000,costCurrency:'TRY',purchaseFee:0,purchaseDate:'2025-03-10',purchaseFx:{USD:1/45,TRY:1,GBP:.75/45,EUR:.85/45}};
// Two gold lots in different places, silver whose own name does not say silver, and coins in a wallet.
const holdings=[
 {id:'search-quarter',type:'metal',asset:'XAU',name:'Çeyrek Altın',quantity:1.75,purity:.916,storageType:'bank',location:'İş Bankası',...bought},
 {id:'search-republic',type:'metal',asset:'XAU',name:'Cumhuriyet Altını',quantity:7.2,purity:.916,storageType:'physical',...bought},
 {id:'search-silver',type:'metal',asset:'XAG',name:'Külçe',quantity:100,purity:.999,storageType:'exchange',location:'Işık Menkul',...bought},
 {id:'search-bitcoin',type:'crypto',asset:'BTC',name:'Bitcoin',quantity:.01,storageType:'wallet',location:'Soğuk cüzdan',...bought}
];
async function unlock(page){await page.getByLabel(/^(Kasa şifresi|Vault password)$/).fill(password);const setup=page.getByLabel(/^(Kasa şifresini tekrarla|Confirm vault password)$/);if(await setup.isVisible()){await setup.fill(password);await page.getByRole('button',{name:/^(Özel kasayı oluştur|Create private vault)$/}).click();}else await page.getByRole('button',{name:/^(Kasayı aç|Unlock vault)$/}).click();await page.locator('.private-toolbar').waitFor();}
// Types a search and waits until the rows show the expected names, in any order. The list is first made to differ
// from the expected one, by a search that finds nothing or by clearing the box, so the rows must change to pass.
async function search(box,rows,query,expected){
 const want=[...expected].sort(),shown=async()=>(await rows.allTextContents()).map(s=>s.trim()).sort();
 const wait=async done=>{let names;for(const end=Date.now()+5000;;await new Promise(resolve=>setTimeout(resolve,50))){names=await shown();if(done(names)||Date.now()>end)return names;}};
 await box.fill(want.length?'∅∅∅':'');assert.notDeepEqual(await wait(names=>JSON.stringify(names)!==JSON.stringify(want)),want,'The list changes before "'+query+'"');
 await box.fill(query);assert.deepEqual(await wait(names=>JSON.stringify(names)===JSON.stringify(want)),want,'Search for "'+query+'"');
}
async function run(engine,name){const browser=await engine.launch({headless:true});try{
 const context=await browser.newContext({viewport:{width:1440,height:1000}});let accountCalls=0;
 await context.addCookies([{name:'test-user',value:'search-'+name+'-'+process.pid,url:URL}]);
 await context.route(url=>!url.href.startsWith(URL+'/'),r=>r.abort());
 await context.routeWebSocket(/^wss:\/\//,()=>{});
 await context.route('**/api/market',r=>r.fulfill({json:market}));
 await context.route('**/api/research',r=>r.fulfill({json:{state:'unavailable',data:null,message:'Synthetic fixture'}}));
 await context.route('**/api/accounts',r=>{accountCalls++;return r.fulfill({status:503,json:{error:'Synthetic fixture: provider access is disabled.'}})});
 const page=await context.newPage(),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 // The app refreshes market data once it opens. Let that finish before reloading the page, because WebKit reports
 // a request that the reload cuts off as a page error.
 const opened=page.waitForResponse(r=>r.url().endsWith('/api/market')&&r.request().postDataJSON()?.op==='refresh');
 await page.goto(URL);await unlock(page);await opened;
 await page.evaluate(async holdings=>{const {state}=await hardearner.load();state.settings.language='tr';state.settings.currency='TRY';state.holdings=holdings;await hardearner.save(state)},holdings);
 await page.evaluate(()=>hardearner.refresh());await page.reload();await unlock(page);
 const nav=key=>page.locator('.sidebar').getByRole('button',{name:text(key),exact:true}).click();

 // Holdings, grouped by asset and place. Each row shows the asset's Turkish name and where it is kept.
 await nav('Holdings');const panel=page.locator('.holdings-panel'),box=panel.getByPlaceholder(text('Find a holding…'),{exact:true}),rows=panel.locator('tbody .asset-name strong');
 const [quarter,republic,silver,bitcoin]=[text('Gold')+' (İş Bankası)',text('Gold')+' ('+text('Physical')+')',text('Silver')+' (Işık Menkul)','Bitcoin (Soğuk cüzdan)'];
 await search(box,rows,'',[quarter,republic,silver,bitcoin]);
 // A small i, a capital İ and letters typed without their marks all find İş Bankası.
 await search(box,rows,'iş bankası',[quarter]);
 await search(box,rows,'İŞ BANKASI',[quarter]);
 await search(box,rows,'is bankasi',[quarter]);
 // The dotless ı and its capital I find Işık Menkul, and neither finds İş Bankası.
 await search(box,rows,'ışık',[silver]);
 await search(box,rows,'IŞIK',[silver]);
 // The Turkish name and place each row shows are found, typed with or without accents.
 await search(box,rows,'gümüş',[silver]);
 await search(box,rows,'gumus',[silver]);
 await search(box,rows,'altin',[quarter,republic]);
 await search(box,rows,'fiziksel',[republic]);
 await search(box,rows,'ceyrek',[quarter]);
 await search(box,rows,'  soguk   cuzdan ',[bitcoin]);
 // A space left after a word, as phone keyboards leave it, still finds a name that ends there.
 await search(box,rows,'altın ',[quarter,republic]);
 // The asset code and the English name still work.
 await search(box,rows,'xau',[quarter,republic]);
 await search(box,rows,'silver',[silver]);
 await search(box,rows,'ethereum',[]);
 await panel.getByText(text('No matching holdings'),{exact:true}).waitFor();
 await search(box,rows,'',[quarter,republic,silver,bitcoin]);

 // The market lists search the Turkish names they show.
 const list=page.locator('.market-list'),find=list.getByPlaceholder(text('Search assets…'),{exact:true}),names=list.locator('tbody .asset-name strong');
 await nav('Precious Metals');await list.getByRole('heading',{name:text('Precious metal prices'),exact:true}).waitFor();
 await search(find,names,'altin',[text('Gold')]);
 await search(find,names,'GÜMÜŞ',[text('Silver')]);
 await search(find,names,'paladyum',[text('Palladium')]);
 await nav('Currencies');await list.getByRole('heading',{name:text('Exchange rates'),exact:true}).waitFor();
 await search(find,names,'ingiliz',[text('British pound')]);
 await search(find,names,'dolari',[text('US dollar'),text('Canadian dollar'),text('Australian dollar')]);
 await search(find,names,'İSVİÇRE',[text('Swiss franc')]);
 await search(find,names,'gbp',[text('British pound')]);

 // The FAQ finds its Turkish questions and answers typed with a small i or without Turkish letters.
 await nav('FAQ');const faq=page.getByLabel(text('Search FAQ'),{exact:true}),questions=page.locator('.faq-list summary');
 await search(faq,questions,'iş bankası',[text('Which banks can I connect?'),text('Why can’t I connect Lloyds or İş Bankası yet?')]);
 // A typed apostrophe finds the typographic one the answers use, as in Lloyds’a.
 await search(faq,questions,"lloyds'a",[text('Why can’t I connect Lloyds or İş Bankası yet?')]);
 const reset=guidance.extra.find(row=>row[0]==='Reset a forgotten web password')[4];
 await faq.fill('sifremi unuttum');await questions.filter({hasText:reset}).waitFor();
 for(const answer of await page.locator('.faq-list details').evaluateAll(items=>items.map(item=>item.textContent)))assert.match(answer,/Şifremi unuttum/i,'Every question found mentions Şifremi unuttum');
 await search(faq,questions,'zzzz',[]);
 await page.screenshot({path:'../.artifacts/screenshots/search-'+name+'-faq.png'});

 // Spanish: names typed without their accents find the Spanish names the list shows.
 await page.locator('.language-select').selectOption('es');
 await page.locator('.sidebar').getByRole('button',{name:text('Currencies','es'),exact:true}).click();
 await list.getByRole('heading',{name:text('Exchange rates','es'),exact:true}).waitFor();
 const buscar=list.getByPlaceholder(text('Search assets…','es'),{exact:true});
 await search(buscar,names,'dolar',[text('US dollar','es'),text('Canadian dollar','es'),text('Australian dollar','es')]);
 await search(buscar,names,'FRANCO SUIZO',[text('Swiss franc','es')]);
 await search(buscar,names,'yen japones',[text('Japanese yen','es')]);
 assert.equal(accountCalls,0,'Searching never syncs accounts');assert.deepEqual(errors,[]);
 console.log('PASS '+name+': search in Holdings, Precious Metals, Currencies and the FAQ in Turkish and Spanish, with dotted and dotless i, capitals, missing accents, extra spaces, translated names, places, asset codes and English names');
}finally{await browser.close()}}
(async()=>{if(process.env.TEST_ENGINE!=='webkit')await run(chromium,'chromium');if(process.env.TEST_ENGINE!=='chromium')await run(webkit,'webkit')})().catch(e=>{console.error(e);process.exitCode=1});
