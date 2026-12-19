// Missing costs review in Holdings, with synthetic connected accounts and a manual lot restored
// from an encrypted test backup. No provider is contacted: account calls are refused and market
// data is a fixture.
const {chromium,webkit}=require('../../desktop/node_modules/playwright'),assert=require('node:assert/strict');
const {ADVICE,DIFFERENCES:[MORE_HELD,LESS_HELD]}=require('../../desktop/electron/cost-review.cjs'),translations=require('../../desktop/src/translations.json');
const URL='http://127.0.0.1:8794',password='Missing costs fixture password';
const H=3600000;
const turkish=text=>{const value=translations[text]?.tr;assert(value,'No Turkish text for: '+text);return value;};
// The groups the fixture produces, from the largest value: reason, step, lots, value in TRY and where the step continues.
const GROUPS=[
 ['Balance differs from imported history; missing transactions need review','history',4,141817.5,'Open Purchases'],
 ['Purchase cost marked as unknown','unknown',1,90000,null],
 ['Balance present when tracking started; purchase date and cost are unknown.','receipt',1,45000,null],
 ['Received by transfer or reward; original purchase cost is unknown.','transfer',6,22050,'Open Transfer review'],
 ['Original payment currency cost is not fully known','payment',1,13500,null],
 ['Transaction history is incomplete','sync',1,6750,'Manage connections']
];
const market={fx:{USD:1,TRY:45,EUR:.85,GBP:.75},crypto:Object.fromEntries(Object.entries({BTC:100000,ETH:3000,SOL:150,DOT:5,ADA:.5,AVAX:20,XRP:.6,DOGE:.1,LINK:15,USDT:1}).map(([asset,usd])=>[asset,{usd}])),metals:{XAU:{usd:3110.34768}},status:{}};
const gold={id:'fixture-gold',type:'metal',asset:'XAU',name:'Gold coin',quantity:20,purity:1,cost:null,costCurrency:'TRY',purchaseDate:'2025-03-10',storageType:'physical'};
function fixtures(now){
 const start=now-10*24*H,lastSync=new Date(now).toISOString();
 const account=(id,kind,label,balances,history)=>({id,kind,label,included:true,lastSync,coverage:[],balances:balances.map(([asset,quantity])=>({id:asset,asset,name:asset,quantity,available:quantity,type:'crypto'})),history:{accountingVersion:2,complete:true,events:[],movements:[],fx:{},usdPrices:{},...history}});
 // Six coins deposited without a hash or a historical price, a balance held when tracking
 // started, and ETH bought with USDT whose own cost is unknown.
 const deposits=[['SOL',2],['DOT',10],['ADA',100],['AVAX',1.5],['XRP',50],['DOGE',300]];
 const kraken=account('fixture-kraken','kraken','Kraken',[...deposits,['BTC',.01],['ETH',.1]],{
  movements:deposits.map(([asset,delta],i)=>({id:'kraken:in-'+asset,asset,delta,time:start+(i+1)*H,source:'Deposit'})),
  events:[{id:'kraken:trade:eth',base:'ETH',quote:'USDT',quantity:.1,paid:300,time:start+10*H,source:'Spot',side:'BUY',fee:0,feeAsset:'USDT'}]});
 kraken.tracking={at:start,lots:[{id:'opening:BTC',asset:'BTC',quantity:.01,parts:null,time:null,source:'Opening balance'}],resets:{}};
 // Binance holds more BTC than its imported trades explain, less ETH, and SOL that differs only in
 // the tenth decimal. Binance TR history did not finish loading.
 const trade=(n,base,quantity,paid)=>({id:'binance:trade:'+n,base,quote:'USD',quantity,paid,time:start+n*H,source:'Spot',side:'BUY',fee:0,feeAsset:'USD'});
 const binance=account('fixture-binance','binance','Binance',[['BTC',.02],['ETH',.05],['SOL',.0100000003]],{events:[trade(1,'BTC',.02,1000),trade(2,'ETH',.1,300),trade(3,'SOL',.01,1.5)]});
 // Its BTC is in two wallets, so the review counts two lots for one holding.
 binance.balances.push({id:'BTC-earn',asset:'BTC',name:'BTC',quantity:.01,available:.01,type:'crypto',wallet:'Earn'});
 const binancetr=account('fixture-binancetr','binancetr','Binance TR',[['LINK',10]],{complete:false});
 return [kraken,binance,binancetr];
}
async function unlock(page){await page.getByLabel(/^(Kasa şifresi|Vault password)$/).fill(password);const setup=page.getByLabel(/^(Kasa şifresini tekrarla|Confirm vault password)$/);if(await setup.isVisible()){await setup.fill(password);await page.getByRole('button',{name:/^(Özel kasayı oluştur|Create private vault)$/}).click();}else await page.getByRole('button',{name:/^(Kasayı aç|Unlock vault)$/}).click();await page.locator('.private-toolbar').waitFor();}
// Text in the review that is below WCAG AA contrast against the background it is drawn on.
function lowContrast(review){return review.evaluate(root=>{
 const parse=value=>{const m=value.match(/rgba?\(([^)]+)\)/);if(!m)return null;const [r,g,b,a=1]=m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);return{r,g,b,a};};
 const over=(top,bottom)=>({r:top.r*top.a+bottom.r*(1-top.a),g:top.g*top.a+bottom.g*(1-top.a),b:top.b*top.a+bottom.b*(1-top.a),a:1});
 const background=element=>{const layers=[];for(let e=element;e;e=e.parentElement){const c=parse(getComputedStyle(e).backgroundColor);if(c&&c.a>0){layers.push(c);if(c.a>=1)break;}}return layers.reverse().reduce((bottom,top)=>over(top,bottom),{r:255,g:255,b:255,a:1});};
 const luminance=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b);};
 const ratio=(a,b)=>{const [light,dark]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return(light+.05)/(dark+.05);};
 return [...root.querySelectorAll('h2,h3,p,span,small,strong,button')].filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>({text:e.textContent.trim().slice(0,50),ratio:Math.round(ratio(over(parse(getComputedStyle(e).color),background(e)),background(e))*100)/100})).filter(x=>x.ratio<4.5);
});}
async function run(engine,name){const browser=await engine.launch({headless:true});try{
 // Reduced motion turns off colour transitions, so contrast is measured on the final colours.
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});let accountCalls=0;
 await context.addCookies([{name:'test-user',value:'costs-'+name,url:URL}]);
 await context.route('**/api/market',r=>r.fulfill({json:market}));
 await context.route('**/api/research',r=>r.fulfill({json:{state:'unavailable',data:null,message:'Synthetic fixture'}}));
 await context.route('**/api/accounts',r=>{accountCalls++;return r.fulfill({status:503,json:{error:'Synthetic fixture: provider access is disabled.'}})});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(URL);await unlock(page);await page.locator('.portfolio-summary').waitFor();
 // Encrypt the synthetic vault in Node with the same format the browser uses, then restore it in the page.
 const {deriveKey,seal,newSalt}=await import('../client/crypto.mjs');
 const identity=await(await context.request.get(URL+'/api/session')).json(),state=(await page.evaluate(()=>hardearner.load())).state,salt=newSalt();
 const envelope=await seal({version:1,portfolio:{...state,holdings:[gold]},connections:{connections:fixtures(Date.now())}},await deriveKey(password,salt),salt,identity.id);
 const preview=await page.evaluate(({backup,password})=>hardearner.inspectVaultBackup(backup,password),{backup:{format:'hardearner-vault-backup-v1',identity:identity.id,createdAt:new Date().toISOString(),version:'2.16.1',envelope},password});
 // Restoring restarts the app, which refreshes market data. Let that finish before reloading the page,
 // because WebKit reports a request that the reload cuts off as a page error.
 const refreshed=page.waitForRequest(r=>r.url().endsWith('/api/market')&&r.postDataJSON()?.op==='refresh');
 assert.equal(preview.accounts,3);await page.evaluate(token=>hardearner.restoreVaultBackup(token),preview.token);
 await refreshed;await page.evaluate(()=>hardearner.refresh());
 await page.reload();await unlock(page);
 const money=(value,locale)=>page.evaluate(([value,locale])=>new Intl.NumberFormat(locale,{style:'currency',currency:'TRY',minimumFractionDigits:2,maximumFractionDigits:2}).format(value),[value,locale]);
 // Collapsed, the review says how many lots have no known cost and what they are worth.
 const review=page.locator('.cost-review'),groups=review.locator('.cost-review-group');
 await review.getByRole('heading',{name:turkish('Missing costs'),exact:true}).waitFor();
 const toggle=review.getByRole('button',{name:turkish('Review missing costs'),exact:true});
 assert.equal(await toggle.getAttribute('aria-expanded'),'false');assert.equal(await groups.count(),0);
 // Prices can arrive after the review first renders, so wait for the value before reading the rest.
 const worth=turkish('Worth now')+': '+await money(319117.5,'tr-TR');
 await page.waitForFunction(text=>document.querySelector('.cost-review-bar')?.innerText.includes(text),worth);
 const summary=await review.locator('.cost-review-bar').innerText();
 assert(summary.includes(turkish('Lots without a known cost')+': 14'),summary);
 assert(summary.includes(turkish('Tracked capital and profit/loss leave these lots out.')),summary);
 // Expanded, each reason is in Turkish, from the largest value.
 await toggle.click();await groups.nth(GROUPS.length-1).waitFor();assert.equal(await toggle.getAttribute('aria-expanded'),'true');
 assert.deepEqual(await groups.locator('h3').allInnerTexts(),GROUPS.map(([reason])=>turkish(reason)));
 assert.equal(await groups.nth(0).locator('.cost-review-advice').innerText(),turkish(ADVICE.history));
 // Each balance that differs from its imported history shows both figures, with the decimals it takes
 // to tell them apart, and which records are likely missing.
 const differences=()=>groups.nth(0).locator('li').evaluateAll(items=>items.map(li=>[...li.querySelectorAll('.cost-review-holding small')].slice(1).map(s=>s.textContent)));
 assert.deepEqual(await differences(),[
  [turkish('Balance')+': 0,03 BTC · '+turkish('Imported history')+': 0,02 BTC',turkish(MORE_HELD)],
  [turkish('Balance')+': 0,05 ETH · '+turkish('Imported history')+': 0,1 ETH',turkish(LESS_HELD)],
  [turkish('Balance')+': 0,0100000003 SOL · '+turkish('Imported history')+': 0,01 SOL',turkish(MORE_HELD)]
 ]);
 // No other group compares a balance with its history.
 assert.equal(await review.locator('.cost-review-difference').count(),3);
 await groups.nth(3).getByRole('button',{name:turkish('Show all')+' (6)',exact:true}).waitFor();
 await groups.nth(3).getByRole('button',{name:turkish('Open Transfer review')+' · '+turkish(GROUPS[3][0]),exact:true}).waitFor();
 await page.screenshot({path:'../.artifacts/screenshots/missing-costs-'+name+'-tr.png',fullPage:true});
 await page.locator('.language-select').selectOption('en');await review.getByRole('heading',{name:'Missing costs',exact:true}).waitFor();
 assert.equal(await review.getByRole('button',{name:'Review missing costs',exact:true}).getAttribute('aria-expanded'),'true');
 assert.deepEqual(await groups.locator('h3').allInnerTexts(),GROUPS.map(([reason])=>reason));
 // Holdings counts the same lots as unavailable costs.
 assert.match(await page.locator('.portfolio-stats').innerText(),/Partial · 14 costs unavailable/);
 assert.deepEqual(await differences(),[['Balance: 0.03 BTC · Imported history: 0.02 BTC',MORE_HELD],['Balance: 0.05 ETH · Imported history: 0.1 ETH',LESS_HELD],['Balance: 0.0100000003 SOL · Imported history: 0.01 SOL',MORE_HELD]]);
 for(const [i,[reason,step,lots,value,place]] of GROUPS.entries()){
  const group=groups.nth(i),meta=await group.locator('.cost-review-reason p').innerText();
  assert(meta.includes('Lots: '+lots)&&meta.includes('Worth now: '+await money(value,'en-GB')),reason+': '+meta);
  assert.equal(await group.locator('.cost-review-advice').innerText(),ADVICE[step]);
  assert.deepEqual(await group.locator('.cost-review-place').allInnerTexts(),place?[place]:[],reason);
  // The link names the reason it continues, for screen readers moving between links.
  assert.deepEqual(await group.locator('.cost-review-place').evaluateAll(links=>links.map(a=>a.getAttribute('aria-label'))),place?[place+' · '+reason]:[],reason);
 }
 // Each holding offers the editor its cost is entered in, named for screen readers.
 const actions=await review.locator('li .button').evaluateAll(buttons=>buttons.map(b=>b.getAttribute('aria-label')));
 assert.deepEqual(actions,['Add purchase details · Bitcoin (Binance.com)','Add purchase details · Ethereum (Binance.com)','Add purchase details · Solana (Binance.com)','Edit lot · Gold coin (Physical)','Add purchase details · Bitcoin (Kraken)','Add purchase details · Solana (Kraken)','Add purchase details · DOT (Kraken)','Add purchase details · Cardano (Kraken)','Add purchase details · AVAX (Kraken)','Add purchase details · XRP (Kraken)','Add purchase details · Ethereum (Kraken)','Add purchase details · LINK (Binance TR)']);
 assert.equal(await groups.nth(1).locator('li small').first().innerText(),'XAU · 10 Mar 2025');
 // Five holdings show first, and the rest on request.
 const received=groups.nth(3);assert.equal(await received.locator('li').count(),5);
 await received.getByRole('button',{name:'Show all (6)',exact:true}).click();await received.locator('li').nth(5).waitFor();
 assert.match(await received.locator('li').nth(5).innerText(),/Dogecoin \(Kraken\)/);
 const fewer=received.getByRole('button',{name:'Show fewer',exact:true});assert.equal(await fewer.getAttribute('aria-expanded'),'true');
 await fewer.click();await received.locator('li').nth(5).waitFor({state:'detached'});
 await page.screenshot({path:'../.artifacts/screenshots/missing-costs-'+name+'.png',fullPage:true});
 assert.deepEqual(await lowContrast(review),[],'Dark theme text contrast');
 await page.getByRole('button',{name:'Switch to light theme',exact:true}).click();await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
 assert.deepEqual(await lowContrast(review),[],'Light theme text contrast');
 await page.screenshot({path:'../.artifacts/screenshots/missing-costs-'+name+'-light.png',fullPage:true});
 await page.getByRole('button',{name:'Switch to dark theme',exact:true}).click();await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
 // A manual lot opens its lot editor, and a connected balance its purchase details. Closing returns focus.
 // The keyboard opens it here, since engines differ on whether a click focuses a button.
 const editLot=review.getByRole('button',{name:'Edit lot · Gold coin (Physical)',exact:true});await editLot.focus();await page.keyboard.press('Enter');
 await page.getByRole('dialog',{name:'Edit purchase lot'}).waitFor();await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});
 assert.equal(await editLot.evaluate(b=>b===document.activeElement),true);
 await review.getByRole('button',{name:'Add purchase details · Bitcoin (Kraken)',exact:true}).click();
 const details=page.getByRole('dialog',{name:'Purchase details · BTC (Kraken)'});await details.waitFor();
 assert.match(await details.innerText(),/Current quantity: 0\.01 BTC/);
 await details.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByRole('dialog').waitFor({state:'detached'});
 // Each step that continues elsewhere opens that tab and moves focus to it.
 const selected=()=>page.locator('.personal-nav .selected').innerText();
 assert.equal(await selected(),'Assets');
 await groups.nth(3).getByRole('button',{name:'Open Transfer review · '+GROUPS[3][0],exact:true}).click();
 await page.waitForFunction(()=>document.activeElement?.classList.contains('transfer-review'));
 assert.equal(await selected(),'Purchases');assert.match(await page.locator('.transfer-review').innerText(),/Deposit · SOL/);
 await groups.nth(5).getByRole('button',{name:'Manage connections · '+GROUPS[5][0],exact:true}).click();
 await page.waitForFunction(()=>document.activeElement?.matches('.personal-nav .selected')&&document.activeElement.textContent==='Connections');
 await groups.nth(0).getByRole('button',{name:'Open Purchases · '+GROUPS[0][0],exact:true}).click();
 await page.waitForFunction(()=>document.activeElement?.matches('.personal-nav .selected')&&document.activeElement.textContent==='Purchases');
 // Hidden balances mask every value, while the counts stay.
 await page.getByRole('button',{name:'Hide balances',exact:true}).click();await page.getByRole('button',{name:'Show balances',exact:true}).waitFor();
 const masked=await review.innerText();assert.match(masked,/Worth now: ••••••/);assert.match(masked,/Lots without a known cost: 14/);
 assert.doesNotMatch(masked,/TRY\s?[0-9]|₺/);
 assert.deepEqual(await differences(),[['Balance: •••• · Imported history: ••••',MORE_HELD],['Balance: •••• · Imported history: ••••',LESS_HELD],['Balance: •••• · Imported history: ••••',MORE_HELD]]);
 await page.getByRole('button',{name:'Show balances',exact:true}).click();await page.getByRole('button',{name:'Hide balances',exact:true}).waitFor();
 // Removing a lot takes it out of the review together with the button its editor was opened from.
 // Focus then moves to the review's own button instead of the start of the page.
 const goldLot=review.getByRole('button',{name:'Edit lot · Gold coin (Physical)',exact:true});await goldLot.focus();await page.keyboard.press('Enter');
 const lotEditor=page.getByRole('dialog',{name:'Edit purchase lot'});await lotEditor.waitFor();
 await lotEditor.getByRole('button',{name:'Delete holding',exact:true}).click();await lotEditor.getByRole('button',{name:'Yes, remove',exact:true}).click();
 await page.getByRole('dialog').waitFor({state:'detached'});await goldLot.waitFor({state:'detached'});
 await page.waitForFunction(()=>document.activeElement?.classList.contains('cost-review-toggle'),null,{timeout:5000});
 assert.match(await review.locator('.cost-review-bar').innerText(),/Lots without a known cost: 13/);
 // Phones: no sideways scrolling, every part of the review stays inside it, and no value runs into
 // its button. Russian has the longest labels, so the narrowest phone is checked in Russian.
 async function fits(width,label){
  await page.setViewportSize({width,height:844});await review.locator('.cost-review-groups').waitFor();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal page scroll at '+label);
  const problems=await review.evaluate(r=>{
   const box=r.getBoundingClientRect(),overlap=(a,b)=>a.right>b.left+1&&a.left<b.right-1&&a.bottom>b.top+1&&a.top<b.bottom-1;
   // The value's text, which can run past its own box when the row is too narrow.
   const text=element=>{const range=document.createRange();range.selectNodeContents(element);return range.getBoundingClientRect();};
   // Both the element and its text, since text that cannot wrap runs past a box that does not grow.
   const outside=[...r.querySelectorAll('h2,h3,p,li,small,button')].filter(e=>[e.getBoundingClientRect(),text(e)].some(b=>b.left<box.left-1||b.right>box.right+1)).map(e=>'outside: '+e.textContent);
   const crowded=[...r.querySelectorAll('li')].filter(li=>{const value=li.querySelector('.cost-review-value'),button=li.querySelector('.button');return value&&button&&overlap(text(value),button.getBoundingClientRect())}).map(li=>'overlap: '+li.textContent);
   return[...outside,...crowded];
  });
  assert.deepEqual(problems,[],'Every part of the review fits at '+label);
 }
 await fits(390,'390 px');
 await page.screenshot({path:'../.artifacts/screenshots/missing-costs-'+name+'-phone.png',fullPage:true});
 await page.setViewportSize({width:1440,height:1000});await page.locator('.language-select').selectOption('ru');
 await review.getByRole('heading',{name:translations['Missing costs'].ru,exact:true}).waitFor();
 await fits(320,'320 px in Russian');
 await page.screenshot({path:'../.artifacts/screenshots/missing-costs-'+name+'-phone-ru.png',fullPage:true});
 assert.deepEqual((await differences())[0],[translations.Balance.ru+': 0,03 BTC · '+translations['Imported history'].ru+': 0,02 BTC',translations[MORE_HELD].ru]);
 // French puts a no-break space before each colon, in the figures and in every other label of the review.
 await page.locator('.language-select').selectOption('fr');await review.getByRole('heading',{name:translations['Missing costs'].fr,exact:true}).waitFor();
 assert.deepEqual((await differences())[1],[translations.Balance.fr+'\u00a0: 0,05 ETH · '+translations['Imported history'].fr+'\u00a0: 0,1 ETH',translations[LESS_HELD].fr]);
 const french=(text,value)=>translations[text].fr+'\u00a0: '+value;
 assert.deepEqual(await review.locator('.cost-review-summary p').first().locator(':scope > span').allTextContents(),[french('Lots without a known cost',13),french('Worth now',await money(GROUPS.reduce((s,g)=>s+g[3],0)-GROUPS[1][3],'fr-FR'))]);
 assert.deepEqual(await groups.nth(0).locator('.cost-review-reason p span').allTextContents(),[french('Lots',4),french('Worth now',await money(GROUPS[0][3],'fr-FR'))]);
 assert.equal(await groups.nth(0).locator('li').first().locator('.cost-review-holding small').first().textContent(),'BTC · '+french('Lots',2));
 assert.equal(accountCalls,0,'Viewing the review never syncs accounts');assert.deepEqual(errors,[]);
 console.log('PASS '+name+': missing costs review restore, Turkish and English text, reasons by value with their steps, balances that differ from their imported history in both directions, lot and purchase details editors, Transfer review, Purchases and Connections, show all, contrast in both themes, hidden balances, focus after removing a lot, phone widths down to 320 px in Russian, and the French labels');
}finally{await browser.close()}}
(async()=>{if(process.env.TEST_ENGINE!=='webkit')await run(chromium,'chromium');if(process.env.TEST_ENGINE!=='chromium')await run(webkit,'webkit')})().catch(e=>{console.error(e);process.exitCode=1});
