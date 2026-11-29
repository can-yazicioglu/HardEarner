// Transfer review with synthetic connected accounts restored from an encrypted test backup.
// No provider is contacted: account calls are refused and market data is a fixture.
const {chromium,webkit}=require('../../desktop/node_modules/playwright'),assert=require('node:assert/strict');
const URL='http://127.0.0.1:8794',password='Transfer review fixture password';
const H=3600000;
function fixtures(now){
 const start=now-10*24*H,history=movements=>({accountingVersion:2,complete:true,events:[],fx:{},usdPrices:{},movements});
 const account=(id,kind,label,movements)=>({id,kind,label,included:true,lastSync:new Date(now).toISOString(),balances:[],coverage:[],history:history(movements)});
 const kraken=account('fixture-kraken','kraken','Kraken',[
  {id:'kraken:in-btc',asset:'BTC',delta:.5,time:start+H,source:'Deposit',txid:'abc123',network:'Bitcoin'},
  {id:'kraken:in-usdt',asset:'USDT',delta:100,time:start+3*H,source:'Deposit',txid:'def456',network:'Ethereum'},
  {id:'kraken:in-sol',asset:'SOL',delta:2,time:start+5*H,source:'Deposit'},
  {id:'kraken:in-gbp',asset:'GBP',delta:250,time:start+6*H,source:'Deposit'},
  {id:'kraken:in-usdc',asset:'USDC',delta:40,time:start+9*H,source:'Deposit',txid:'fed789',network:'Ethereum'}
 ]);
 kraken.history.usdPrices['SOL:'+Math.floor((start+5*H)/60000)]={price:150,estimated:true};
 kraken.balances=[{id:'SOL',asset:'SOL',quantity:3,available:3,type:'crypto'}];
 const binance=account('fixture-binance','binance','Binance',[
  {id:'binance:funding:withdrawal:1',asset:'BTC',delta:-.5005,fee:.0005,netQuantity:.5,time:start,source:'Withdrawal',txid:'0xABC123',network:'BTC'},
  {id:'binance:funding:withdrawal:2',asset:'USDT',delta:-100,fee:1,netQuantity:99,time:start+2*H,source:'Withdrawal',txid:'0xdef456',network:'ERC20'},
  {id:'binance:funding:withdrawal:3',asset:'ETH',delta:-1.01,fee:.01,netQuantity:1,time:start+7*H,source:'Withdrawal',txid:'0x999',network:'ERC20'},
  {id:'binance:funding:withdrawal:4',asset:'USDC',delta:-41,fee:1,netQuantity:40,time:start+8*H,source:'Withdrawal',txid:'0xfed789',network:'ERC20'}
 ]);
 // BTC was bought on Binance before it moved, so its verified cost moves too. USDC has no purchase there.
 binance.history.events.push({id:'binance:trade:1',base:'BTC',quote:'USD',quantity:1,paid:50000,time:start-24*H,source:'Spot',side:'BUY',fee:0,feeAsset:'USD'});
 return [kraken,binance];
}
async function unlock(page){await page.getByLabel(/^(Kasa şifresi|Vault password)$/).fill(password);const setup=page.getByLabel(/^(Kasa şifresini tekrarla|Confirm vault password)$/);if(await setup.isVisible()){await setup.fill(password);await page.getByRole('button',{name:/^(Özel kasayı oluştur|Create private vault)$/}).click();}else await page.getByRole('button',{name:/^(Kasayı aç|Unlock vault)$/}).click();await page.locator('.private-toolbar').waitFor();}
const rowText=async rows=>Promise.all((await rows.all()).map(r=>r.innerText()));
// Waits until exactly n rows are shown, because a filter click re-renders the table.
async function showsRows(rows,n){await rows.nth(n-1).waitFor();await rows.nth(n).waitFor({state:'detached'});assert.equal(await rows.count(),n);}
async function run(engine,name){const browser=await engine.launch({headless:true});try{
 const context=await browser.newContext({viewport:{width:1440,height:1000}});let accountCalls=0;
 await context.addCookies([{name:'test-user',value:'transfers-'+name,url:URL}]);
 await context.route('**/api/market',r=>r.fulfill({json:{fx:{USD:1,TRY:45,EUR:.85,GBP:.75},crypto:{},metals:{},status:{}}}));
 await context.route('**/api/research',r=>r.fulfill({json:{state:'unavailable',data:null,message:'Synthetic fixture'}}));
 await context.route('**/api/accounts',r=>{accountCalls++;return r.fulfill({status:503,json:{error:'Synthetic fixture: provider access is disabled.'}})});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(URL);await unlock(page);
 await page.getByRole('button',{name:'Alımlar',exact:true}).click();await page.getByRole('heading',{name:'Alım geçmişi',exact:true}).waitFor();
 // Encrypt the synthetic vault in Node with the same format the browser uses, then restore it in the page.
 const {deriveKey,seal,newSalt}=await import('../client/crypto.mjs');
 const identity=await(await context.request.get(URL+'/api/session')).json(),state=(await page.evaluate(()=>hardearner.load())).state,salt=newSalt();
 const envelope=await seal({version:1,portfolio:state,connections:{connections:fixtures(Date.now())}},await deriveKey(password,salt),salt,identity.id);
 const preview=await page.evaluate(({backup,password})=>hardearner.inspectVaultBackup(backup,password),{backup:{format:'hardearner-vault-backup-v1',identity:identity.id,createdAt:new Date().toISOString(),version:'2.16.1',envelope},password});
 // Restoring restarts the app, which refreshes market data. Let that finish before reloading the page,
 // because WebKit reports a request that the reload cuts off as a page error.
 const refreshed=page.waitForRequest(r=>r.url().endsWith('/api/market')&&r.postDataJSON()?.op==='refresh');
 assert.equal(preview.accounts,2);await page.evaluate(token=>hardearner.restoreVaultBackup(token),preview.token);
 await refreshed;await page.evaluate(()=>hardearner.refresh());
 await page.reload();await unlock(page);await page.getByRole('button',{name:'Alımlar',exact:true}).click();
 const panel=page.locator('.transfer-review'),rows=panel.locator('tbody tr');
 await panel.getByRole('heading',{name:'Transfer incelemesi',exact:true}).waitFor();
 for(const label of ['Tüm kayıtlar (9)','İnceleme gerekli (2)','Eşleşmedi (3)','Eşleşti (4)'])await panel.getByRole('button',{name:label,exact:true}).waitFor();
 await showsRows(rows,9);assert.match((await panel.innerText()),/Ağ ücreti düşüldükten sonra miktarlar tutmuyor\./);
 await page.locator('.language-select').selectOption('en');await panel.getByRole('heading',{name:'Transfer review',exact:true}).waitFor();
 const all=await rowText(rows),find=text=>{const found=all.filter(r=>r.includes(text));assert.equal(found.length,1,text);return found[0];};
 const btc=find('Deposit · BTC');assert.match(btc,/Linked/);assert.match(btc,/Matched by transaction hash/);assert.match(btc,/Withdrawal: Binance/);assert.match(btc,/Original cost and purchase date move with this transfer\./);
 const usdc=find('Deposit · USDC');assert.match(usdc,/Linked/);assert.match(usdc,/This amount moves without a verified original cost, because the sending account has no purchase of it with a fully known cost\./);
 assert.match(find('Withdrawal · USDC'),/moves without a verified original cost/);
 const sent=find('Withdrawal · BTC');assert.match(sent,/Network fee: 0\.0005 BTC/);assert.match(sent,/After fee: 0\.5 BTC/);assert.match(sent,/Deposit: Kraken/);
 const usdt=find('Deposit · USDT');assert.match(usdt,/Needs review/);assert.match(usdt,/The amounts differ after the network fee\./);assert.match(usdt,/After fee: 99 USDT/);assert.match(usdt,/Counts as new money\. No historical price was found, so its cost is unknown\./);
 const sol=find('Deposit · SOL');assert.match(sol,/Not linked/);assert.match(sol,/did not report a transaction hash/);assert.match(sol,/Estimated entry value: US\$300\.00/);
 // Kraken holds more SOL than its history explains, so Holdings shows no cost for it and the review says so.
 assert.match(sol,/Holdings shows no cost for this asset in this account yet, and its note there explains why\./);assert.doesNotMatch(btc,/Holdings/);
 assert.match(find('Deposit · GBP'),/Counts as new money at face value\./);
 const eth=find('Withdrawal · ETH');assert.match(eth,/No deposit with this transaction hash was found in your other connected accounts\./);assert.match(eth,/Counts as money leaving your connected accounts\./);
 await panel.getByRole('button',{name:'Needs review (2)',exact:true}).click();await showsRows(rows,2);assert.deepEqual(await rows.evaluateAll(r=>r.map(x=>x.dataset.status)),['review','review']);
 assert.equal(await panel.getByRole('button',{name:'Needs review (2)',exact:true}).getAttribute('aria-pressed'),'true');
 await panel.getByRole('button',{name:'Linked (4)',exact:true}).click();await showsRows(rows,4);assert.deepEqual(await rows.evaluateAll(r=>r.map(x=>x.dataset.status)),['linked','linked','linked','linked']);
 await panel.getByRole('button',{name:'All records (9)',exact:true}).click();await showsRows(rows,9);
 await page.screenshot({path:'../.artifacts/screenshots/transfer-review-'+name+'.png',fullPage:true});
 await page.getByRole('button',{name:'Hide balances',exact:true}).click();await page.getByRole('button',{name:'Show balances',exact:true}).waitFor();
 const masked=(await rowText(rows)).join('\n');assert.match(masked,/••••/);assert.doesNotMatch(masked,/300\.00|0\.5 BTC|99 USDT/);
 await page.setViewportSize({width:390,height:844});await panel.getByRole('heading',{name:'Transfer review',exact:true}).waitFor();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal page scroll at phone width');
 // Each record is a stacked card: no sideways scrolling inside the table, and the cells sit under each other.
 const layout=await panel.evaluate(p=>{const wrap=p.querySelector('.table-wrap'),cells=[...p.querySelectorAll('tbody tr:first-child td')].map(td=>td.getBoundingClientRect());return{overflow:wrap.scrollWidth-wrap.clientWidth,stacked:cells.every((r,i)=>i===0||r.top>=cells[i-1].bottom-1&&Math.abs(r.left-cells[0].left)<1)};});
 assert(layout.overflow<=1,'The table does not scroll sideways at phone width');assert(layout.stacked,'Cells stack in one column at phone width');
 // Column headings are hidden from view but still name the cells for screen readers.
 for(const name of ['Date / time','Account','Transfer','Quantity','Result'])assert.equal(await panel.getByRole('columnheader',{name,exact:true}).count(),1,name);
 assert.equal(await panel.getByRole('row').count(),10);
 await page.screenshot({path:'../.artifacts/screenshots/transfer-review-'+name+'-phone.png',fullPage:true});
 assert.equal(accountCalls,0,'Viewing the review never syncs accounts');assert.deepEqual(errors,[]);
 console.log('PASS '+name+': transfer review restore, Turkish and English text, linked rows with and without a verified original cost, review and external rows, a Holdings note, filters, hidden balances, phone cards and column headings');
}finally{await browser.close()}}
(async()=>{if(process.env.TEST_ENGINE!=='webkit')await run(chromium,'chromium');if(process.env.TEST_ENGINE!=='chromium')await run(webkit,'webkit')})().catch(e=>{console.error(e);process.exitCode=1});
