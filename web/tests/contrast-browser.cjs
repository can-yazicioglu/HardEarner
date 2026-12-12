// Text contrast in both themes on every portfolio route, the Holdings tabs, open panels and editors, the lock
// screen, the password reset view and the web vault's own panels, at desktop and phone widths. Every visible text,
// field value and placeholder must meet WCAG AA: 4.5:1, or 3:1 for large text. The vault is synthetic, restored from an encrypted test backup. No provider is contacted:
// account calls are refused, market data is a fixture and every other host is blocked.
const {chromium,webkit}=require('../../desktop/node_modules/playwright'),assert=require('node:assert/strict');
const {version}=require('../../desktop/package.json');
const URL='http://127.0.0.1:8794',password='Contrast fixture password';
const H=3600000;
// Self Analysis opens the research window in a new tab, which is not checked here.
const ROUTES=['Holdings','Accounts','Crypto','Stocks & funds','Precious Metals','Currencies','Watchlist','FAQ','Customer service','Learn FAST','Settings & data'];
// The breadcrumb names the page Settings.
const PAGES={'Settings & data':'Settings'};
// Gains and losses both show, so both colours are checked.
const market={fx:{USD:1,TRY:45,EUR:.85,GBP:.75},metals:{XAU:{usd:3110.34768},XAG:{usd:36}},status:{crypto:{ok:true},fx:{ok:true},XAU:{ok:true}},
 crypto:Object.fromEntries(Object.entries({BTC:100000,ETH:3000,SOL:150,DOT:5,ADA:.5,LINK:15,USDT:1}).map(([asset,usd])=>[asset,{usd,bidUSD:usd*.999,askUSD:usd*1.001,low:usd*.98,high:usd*1.01,volume:usd*1000,change:asset==='BTC'?2.5:-1.2}]))};
const holdings=[
 {id:'fixture-gold',type:'metal',asset:'XAU',name:'Gold coin',quantity:20,purity:1,cost:null,costCurrency:'TRY',purchaseDate:'2025-03-10',storageType:'physical'},
 {id:'fixture-btc',type:'crypto',asset:'BTC',name:'Bitcoin',quantity:.05,purity:1,cost:2500,costCurrency:'USD',purchaseDate:'2025-01-10',location:'Ledger'},
 {id:'fixture-usd',type:'cash',asset:'USD',name:'US Dollar',quantity:500,purity:1,cost:500,costCurrency:'USD',purchaseDate:'2025-02-01'}
];
// Connected accounts with deposits, trades, an opening balance, a balance under USD 1 and a history that did not
// finish loading.
function fixtures(now){
 const start=now-10*24*H,lastSync=new Date(now).toISOString();
 const account=(id,kind,label,balances,history)=>({id,kind,label,included:true,lastSync,coverage:[],balances:balances.map(([asset,quantity])=>({id:asset,asset,name:asset,quantity,available:quantity,type:'crypto'})),history:{accountingVersion:2,complete:true,events:[],movements:[],fx:{},usdPrices:{},...history}});
 const deposits=[['SOL',2],['DOT',10],['ADA',100]];
 const kraken=account('fixture-kraken','kraken','Kraken',[...deposits,['BTC',.01],['ETH',.1]],{
  movements:deposits.map(([asset,delta],i)=>({id:'kraken:in-'+asset,asset,delta,time:start+(i+1)*H,source:'Deposit'})),
  events:[{id:'kraken:trade:eth',base:'ETH',quote:'USDT',quantity:.1,paid:300,time:start+10*H,source:'Spot',side:'BUY',fee:0,feeAsset:'USDT'}]});
 kraken.tracking={at:start,lots:[{id:'opening:BTC',asset:'BTC',quantity:.01,parts:null,time:null,source:'Opening balance'}],resets:{}};
 const binance=account('fixture-binance','binance','Binance',[['BTC',.03],['USDT',.5]],{events:[{id:'binance:trade:1',base:'BTC',quote:'USD',quantity:.02,paid:1000,time:start+H,source:'Spot',side:'BUY',fee:0,feeAsset:'USD'}]});
 const binancetr=account('fixture-binancetr','binancetr','Binance TR',[['LINK',10]],{complete:false});
 return [kraken,binance,binancetr];
}
function marketData(route){
 const {op,args}=route.request().postDataJSON()||{},now=Date.now(),hour=Math.floor(now/H)*3600;
 if(op==='refresh')return route.fulfill({json:{...market,fetchedAt:new Date(now).toISOString()}});
 if(op==='history')return route.fulfill({json:{points:Array.from({length:30},(_,i)=>({time:now-(29-i)*24*H,value:100+i})),source:'Synthetic fixture',currency:'USD'}});
 if(op==='analysisHistory')return route.fulfill({json:{...args[0],bars:Array.from({length:200},(_,i)=>({time:hour-(199-i)*3600,open:100000+i,high:100010+i,low:99990+i,close:100000+i,volume:10})),source:'Synthetic fixture',fetchedAt:now}});
 if(op==='activity')return route.fulfill({json:{asset:'BTC',trades:[{id:1,time:now-60000,side:'BUY',price:100000,quantity:.02},{id:2,time:now-30000,side:'SELL',price:99990,quantity:.01}],buy:2000,sell:1000,buyPct:66.7,count:2,from:now-60000,to:now-30000,fetched:now,source:'Synthetic fixture'}});
 return route.fulfill({json:{value:100000,at:now,rates:{USD:1,TRY:45,GBP:.75,EUR:.85},date:new Date(now).toISOString().slice(0,10)}});
}
async function unlock(page){await page.getByLabel(/^(Kasa şifresi|Vault password)$/).fill(password);const setup=page.getByLabel(/^(Kasa şifresini tekrarla|Confirm vault password)$/);if(await setup.isVisible()){await setup.fill(password);await page.getByRole('button',{name:/^(Özel kasayı oluştur|Create private vault)$/}).click();}else await page.getByRole('button',{name:/^(Kasayı aç|Unlock vault)$/}).click();await page.locator('.private-toolbar').waitFor();}
// Resolves once the page has not changed for a moment, so data that arrives after a click is drawn first.
function settle(page){return page.evaluate(()=>new Promise(resolve=>{let quiet;const done=()=>{observer.disconnect();clearTimeout(quiet);clearTimeout(limit);resolve();};const observer=new MutationObserver(()=>{clearTimeout(quiet);quiet=setTimeout(done,200);});observer.observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true});quiet=setTimeout(done,200);const limit=setTimeout(done,3000);}));}
// Every visible text below WCAG AA contrast against any colour it can be drawn on. An empty field is checked by its
// placeholder. Disabled controls are exempt.
function lowContrast(page){return page.evaluate(()=>{
 const parse=value=>{const hex=value.match(/^#([0-9a-f]{3,8})$/i);if(hex){const h=hex[1].length<5?[...hex[1]].map(c=>c+c).join(''):hex[1];return{r:parseInt(h.slice(0,2),16),g:parseInt(h.slice(2,4),16),b:parseInt(h.slice(4,6),16),a:h.length>6?parseInt(h.slice(6,8),16)/255:1};}
  const m=value.match(/rgba?\(([^)]+)\)/);if(!m)return null;const [r,g,b,a=1]=m[1].split(/[\s,\/]+/).filter(Boolean).map(v=>v.endsWith('%')?parseFloat(v)/100:Number(v));return{r,g,b,a};};
 const over=(top,bottom)=>({r:top.r*top.a+bottom.r*(1-top.a),g:top.g*top.a+bottom.g*(1-top.a),b:top.b*top.a+bottom.b*(1-top.a),a:1});
 // Background colours and gradient stops, from the nearest opaque background up to the element.
 const backgrounds=element=>{const layers=[];for(let e=element;e;e=e.parentElement){const s=getComputedStyle(e),color=parse(s.backgroundColor),stops=s.backgroundImage.includes('gradient')?[...s.backgroundImage.matchAll(/rgba?\([^)]+\)|#[0-9a-f]{3,8}\b/gi)].map(m=>parse(m[0])):[];layers.push({color:color&&color.a>0?color:null,stops});if(color?.a>=1)break;}
  let colours=[{r:255,g:255,b:255,a:1}];for(const {color,stops} of layers.reverse()){if(color)colours=colours.map(c=>over(color,c));if(stops.length)colours=colours.flatMap(c=>stops.map(stop=>over(stop,c)));}return colours;};
 const luminance=c=>{const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;};return .2126*f(c.r)+.7152*f(c.g)+.0722*f(c.b);};
 const ratio=(a,b)=>{const [light,dark]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return(light+.05)/(dark+.05);};
 const hex=c=>'#'+[c.r,c.g,c.b].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
 const path=e=>{const parts=[];for(let n=e;n&&n!==document.body&&parts.length<4;n=n.parentElement)parts.unshift(n.tagName.toLowerCase()+[...n.classList].slice(0,2).map(c=>'.'+c).join(''));return parts.join(' > ');};
 const found=[];
 for(const e of document.body.querySelectorAll('*')){
  const field=e.matches('input:not([type=checkbox],[type=radio],[type=range],[type=color],[type=file],[type=hidden]),select,textarea'),svg=e instanceof SVGElement;
  const placeholder=field&&!e.value&&!e.matches('select')&&e.placeholder.trim()!=='';
  if(field?!e.value&&!placeholder:e.matches('option,optgroup')||!(e instanceof HTMLElement||svg)||![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;
  if(e.closest(':disabled,[aria-disabled=true]'))continue;
  const own=getComputedStyle(e),box=e.getBoundingClientRect();if(own.visibility!=='visible'||box.width<=1||box.height<=1)continue;
  const s=placeholder?getComputedStyle(e,'::placeholder'):own;
  let alpha=svg?Number(s.fillOpacity):placeholder?Number(s.opacity||1):1;for(let n=e;n;n=n.parentElement)alpha*=Number(getComputedStyle(n).opacity);if(alpha<.05)continue;
  // Chart text is SVG, drawn in its fill colour.
  const text=parse(svg&&/^(rgb|#)/.test(s.fill)?s.fill:s.color);if(!text)continue;text.a*=alpha;
  const size=parseFloat(s.fontSize),large=size>=24||Number(s.fontWeight)>=700&&size>=18.66;
  let worst=null;for(const background of backgrounds(e)){const value=ratio(over(text,background),background);if(!worst||value<worst.value)worst={value,background};}
  if(worst.value<(large?3:4.5))found.push({path:path(e),text:(placeholder?'placeholder: '+e.placeholder:field?e.value:e.textContent).trim().replace(/\s+/g,' ').slice(0,40),ratio:Math.round(worst.value*100)/100,color:hex(over(text,worst.background)),background:hex(worst.background)});
 }
 return found;
});}
async function run(engine,name){const browser=await engine.launch({headless:true});try{
 // Reduced motion turns off colour transitions, so contrast is measured on the final colours.
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 await context.addCookies([{name:'test-user',value:'contrast-'+name,url:URL}]);
 await context.route(url=>!url.href.startsWith(URL+'/'),r=>r.abort());
 await context.routeWebSocket(/^wss:\/\//,()=>{});
 await context.route('**/api/market',marketData);
 await context.route('**/api/research',r=>r.fulfill({json:{state:'unavailable',data:null,message:'Synthetic fixture'}}));
 await context.route('**/api/accounts',r=>r.fulfill({status:503,json:{error:'Synthetic fixture: provider access is disabled.'}}));
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(URL);await unlock(page);await page.locator('.portfolio-summary').waitFor();
 // Encrypt the synthetic vault in Node with the same format the browser uses, then restore it in the page.
 const {deriveKey,seal,newSalt}=await import('../client/crypto.mjs');
 const identity=await(await context.request.get(URL+'/api/session')).json(),state=(await page.evaluate(()=>hardearner.load())).state,salt=newSalt();
 const envelope=await seal({version:1,portfolio:{...state,holdings},connections:{connections:fixtures(Date.now())}},await deriveKey(password,salt),salt,identity.id);
 const backup={format:'hardearner-vault-backup-v1',identity:identity.id,createdAt:new Date().toISOString(),version,envelope};
 const preview=await page.evaluate(({backup,password})=>hardearner.inspectVaultBackup(backup,password),{backup,password});
 // Restoring restarts the app, which refreshes market data. Let that finish before reloading the page,
 // because WebKit reports a request that the reload cuts off as a page error.
 const refreshed=page.waitForRequest(r=>r.url().endsWith('/api/market')&&r.postDataJSON()?.op==='refresh');
 assert.equal(preview.accounts,3);await page.evaluate(token=>hardearner.restoreVaultBackup(token),preview.token);
 await refreshed;await page.evaluate(()=>hardearner.refresh());
 await page.reload();await unlock(page);
 await page.locator('.language-select').selectOption('en');
 const sidebar=page.locator('.sidebar');await sidebar.getByRole('button',{name:'Holdings',exact:true}).waitFor();
 // A new route has to be added here, so that it is checked too.
 assert.deepEqual((await sidebar.locator('button').allInnerTexts()).map(t=>t.trim()).filter(t=>t&&t!=='Self Analysis'&&!t.startsWith('HardEarner')),ROUTES);
 const failures=[];let checks=0;
 const check=async where=>{await settle(page);checks++;for(const f of await lowContrast(page))failures.push(`${where}: ${f.ratio}:1 ${JSON.stringify(f.text)} ${f.color} on ${f.background} (${f.path})`);};
 const phone=()=>page.viewportSize().width<761;
 async function go(route){
  if(phone()){await page.getByRole('button',{name:'Navigation menu',exact:true}).click();await sidebar.getByRole('button',{name:route,exact:true}).waitFor();}
  await sidebar.getByRole('button',{name:route,exact:true}).click();
  await page.waitForFunction(name=>document.querySelector('.breadcrumb')?.textContent.trim().endsWith(name),PAGES[route]||route);
  // Hover colours are checked where a step hovers on purpose, not where the click left the pointer.
  await page.mouse.move(0,0);
 }
 async function theme(value){
  await go('Holdings');if(await page.evaluate(()=>document.documentElement.dataset.theme)===value)return;
  await page.getByRole('button',{name:value==='light'?'Switch to light theme':'Switch to dark theme',exact:true}).click();
  await page.waitForFunction(value=>document.documentElement.dataset.theme===value,value);
 }
 async function closeModal(){await page.keyboard.press('Escape');await page.locator('.modal').waitFor({state:'detached'});}
 for(const mode of ['dark','light']){
  await page.setViewportSize({width:1440,height:1000});await theme(mode);
  for(const route of ROUTES){await go(route);await check(`${mode} ${route}`);}
  // Holdings with its panels open, its tabs, and its editors.
  await go('Holdings');
  await page.getByRole('button',{name:'Review missing costs',exact:true}).click();await page.locator('.cost-review-group').first().waitFor();
  await page.locator('.purchase-log-toggle').first().click();
  await page.locator('tbody').getByRole('button',{name:'Details',exact:true}).first().click();await page.locator('.lot-detail').first().waitFor();
  await page.locator('.tiny-balances-note').waitFor();
  await check(`${mode} Holdings with the missing costs review, a purchase log and lot details open`);
  await page.locator('.cost-review li .button').filter({hasText:'Add purchase details'}).first().click();await page.locator('.modal').waitFor();await check(`${mode} purchase details editor`);await closeModal();
  await page.getByRole('button',{name:/^Edit Gold/}).first().click();await page.getByRole('button',{name:'Delete holding',exact:true}).click();
  await page.locator('.delete-confirm').waitFor();await check(`${mode} holding editor asking to remove the lot`);await closeModal();
  await page.getByRole('button',{name:'Add holding',exact:true}).first().click();await page.locator('.modal').waitFor();await check(`${mode} Add holding`);await closeModal();
  // A balance notice, raised the way the web runtime raises one after a sync.
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('hardearner-notice',{detail:'Balance increased · Kraken · 2 SOL'})));
  await page.locator('.private-notices section').first().waitFor();await check(`${mode} notice`);
  await page.getByRole('button',{name:'Dismiss notification',exact:true}).click();
  const tabs=page.locator('.personal-nav .tabs');
  for(const tab of ['Performance','Connections','Purchases','Goals','Snapshots']){
   await tabs.getByRole('button',{name:tab,exact:true}).click();
   await check(`${mode} Holdings ${tab}`);
   if(tab==='Performance'){await page.locator('.performance-panel .tabs').getByRole('button',{name:'Fees & taxes',exact:true}).click();await check(`${mode} Holdings fees and taxes`);}
  }
  await tabs.getByRole('button',{name:'Assets',exact:true}).click();
  await page.getByRole('button',{name:'Cloud sync',exact:true}).click();await page.locator('.private-cloud-popover').waitFor();await check(`${mode} cloud sync panel`);
  await page.getByRole('button',{name:'Cloud sync',exact:true}).click();await page.locator('.private-cloud-popover').waitFor({state:'hidden'});
  // The price chart's tooltip.
  await go('Crypto');const chart=page.locator('.full-chart .recharts-surface').first();await chart.waitFor();
  const area=await chart.boundingBox();await page.mouse.move(area.x+area.width*.6,area.y+area.height/2);await page.locator('.chart-tooltip').waitFor();await check(`${mode} price chart tooltip`);
  await page.mouse.move(0,0);
  await go('FAQ');await page.locator('.faq-item summary').first().click();await check(`${mode} FAQ answer`);
  // The web vault's panels open, with a backup preview, which replaces nothing, and the message after a download.
  await go('Settings & data');
  for(const summary of await page.locator('details.password-change>summary').all())await summary.click();
  await page.getByLabel('Encrypted backup file',{exact:true}).setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
  await page.getByLabel('Backup password',{exact:true}).fill(password);await page.getByRole('button',{name:'Preview backup',exact:true}).click();
  await page.locator('.private-restore-preview').waitFor();
  await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download full vault backup',exact:true}).click()]);
  await page.locator('.private-success').waitFor();await check(`${mode} vault backup and restore preview`);
  // The lock screen, with its details open.
  await page.locator('.topbar').getByRole('button',{name:'Lock vault',exact:true}).click();await page.locator('.private-lock-details summary').click();
  await check(`${mode} lock screen`);
  if(mode==='light')await page.screenshot({path:'../.artifacts/screenshots/contrast-'+name+'-lock-light.png'});
  // The password reset view only asks whether email reset is available until a code is requested. Like unlock(),
  // it accepts Turkish, because the lock screen can still show the default language.
  await page.getByRole('button',{name:/^(Şifremi unuttum|Forgot your password\?)$/}).click();await page.locator('.password-reset').waitFor();
  await check(`${mode} password reset`);await page.getByRole('button',{name:/^(Girişe dön|Back to sign in)$/}).click();
  await unlock(page);await page.locator('.portfolio-summary').waitFor();
  // Phones, with the navigation drawer.
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Navigation menu',exact:true}).click();await sidebar.getByRole('button',{name:'Holdings',exact:true}).waitFor();await check(`${mode} navigation on a phone`);
  await page.getByRole('button',{name:'Navigation menu',exact:true}).click();
  for(const route of ROUTES){await go(route);await check(`${mode} ${route} on a phone`);}
  await go('Holdings');await page.screenshot({path:'../.artifacts/screenshots/contrast-'+name+'-'+mode+'-phone.png',fullPage:true});
 }
 await page.setViewportSize({width:1440,height:1000});await go('Holdings');await page.screenshot({path:'../.artifacts/screenshots/contrast-'+name+'-light.png',fullPage:true});
 assert.deepEqual(failures,[],'Text below WCAG AA contrast');assert.deepEqual(errors,[]);
 console.log(`PASS ${name}: ${checks} views meet WCAG AA text contrast in both themes: every portfolio route at desktop and phone widths, Holdings panels, tabs and editors, notices, chart tooltip, cloud sync, vault backup, the lock screen and password reset`);
}finally{await browser.close()}}
(async()=>{if(process.env.TEST_ENGINE!=='webkit')await run(chromium,'chromium');if(process.env.TEST_ENGINE!=='chromium')await run(webkit,'webkit')})().catch(e=>{console.error(e);process.exitCode=1});
