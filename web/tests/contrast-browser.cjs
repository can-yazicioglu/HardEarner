// Text contrast in both themes on every portfolio route, the Holdings tabs, open panels and editors, the lock
// screen, the password reset view, the web vault's own panels and the research window that Self Analysis opens, at
// desktop and phone widths. Every visible text, field value and placeholder must meet WCAG AA: 4.5:1, or 3:1 for
// large text. The vault is synthetic, restored from an encrypted test backup. No provider is contacted: account calls
// are refused, market and research data are fixtures and every other host is blocked.
const {chromium,webkit}=require('../../desktop/node_modules/playwright'),assert=require('node:assert/strict');
const {version}=require('../../desktop/package.json'),performanceCore=require('../../desktop/electron/performance.cjs');
const URL='http://127.0.0.1:8794',password='Contrast fixture password';
const H=3600000;
// Self Analysis opens the research window in a new tab, which researchWindow() checks.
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
// Daily closes for the result of a period: Bitcoin rose, apart from one day, and the other coins fell.
function dailyCloses(connections,now){
 const held=[...holdings,...connections.flatMap(c=>c.balances.map(b=>({...b,id:c.id+b.asset,connected:true,connectionId:c.id,sourceLabel:c.label})))];
 const prices=days=>Object.fromEntries(Object.entries(market.crypto).map(([asset,{usd}])=>[asset,{usd:usd*(asset==='USDT'?1:asset==='BTC'?(days===4?.9:1-days/100):1+days/100)}]));
 return [9,8,7,6,5,4,3,2,1].map(days=>performanceCore.observation(held,{...market,crypto:prices(days)},now-days*24*H,connections.map(c=>c.id))).reduce(performanceCore.record,performanceCore.empty());
}
function marketData(route){
 const {op,args}=route.request().postDataJSON()||{},now=Date.now(),hour=Math.floor(now/H)*3600;
 if(op==='refresh')return route.fulfill({json:{...market,fetchedAt:new Date(now).toISOString()}});
 if(op==='history')return route.fulfill({json:{points:Array.from({length:30},(_,i)=>({time:now-(29-i)*24*H,value:100+i})),source:'Synthetic fixture',currency:'USD'}});
 // The research window's chart shows all 300 hours, so the Binance purchase ten days ago has a marker.
 if(op==='analysisHistory')return route.fulfill({json:{...args[0],bars:Array.from({length:300},(_,i)=>({time:hour-(299-i)*3600,open:100000+i,high:100010+i,low:99990+i,close:100000+i,volume:10})),rangeStart:hour-299*3600,source:'Synthetic fixture',fetchedAt:now}});
 if(op==='research')return route.fulfill({json:researchMarket(now)});
 if(op==='activity')return route.fulfill({json:{asset:'BTC',trades:[{id:1,time:now-60000,side:'BUY',price:100000,quantity:.02},{id:2,time:now-30000,side:'SELL',price:99990,quantity:.01}],buy:2000,sell:1000,buyPct:66.7,count:2,from:now-60000,to:now-30000,fetched:now,source:'Synthetic fixture'}});
 return route.fulfill({json:{value:100000,at:now,rates:{USD:1,TRY:45,GBP:.75,EUR:.85},date:new Date(now).toISOString().slice(0,10)}});
}
// The research overview's market feeds. Search trends are unavailable, so the volume leaders and their note show
// instead, and the DeFi feed is cached data, so its warning shows too.
function researchMarket(now){
 const feed=data=>({data,at:now,source:'Synthetic fixture',stale:false});
 const coin=(asset,name,price,rank,change)=>({id:asset,asset,name,price,cap:price*1e7,rank,volume:1e9,supply:1e7,change,week:change*2,spark:[1,1.2,1.1,1.4]});
 return{global:feed({cap:3e12,volume:2e11,change:1.5,coins:20000,dominance:[{asset:'BTC',value:60},{asset:'ETH',value:15}]}),coins:feed([coin('BTC','Bitcoin',100000,1,2.5),coin('ETH','Ethereum',3000,2,-1.2)]),
  trending:{data:null,source:'CoinGecko searches',stale:true},defi:{...feed([{id:'aave',name:'Aave',category:'Lending',tvl:2e10,change:1}]),stale:true},stablecoins:feed({cap:3e11,change:1})};
}
// Research data: funding and open interest for the overview panels, a table, series and an order-book snapshot for
// the Research Lab tools, and the setup notice for everything that needs provider access.
function researchData(route){
 const {kind,selection}=route.request().postDataJSON()||{},now=Date.now(),points=Array.from({length:90},(_,i)=>({time:now-(89-i)*24*H,value:40000+i*50}));
 const ready=data=>route.fulfill({json:{state:'ready',stale:false,fetchedAt:now,asset:selection?.asset,period:selection?.period,data:{source:'Synthetic fixture',coverage:'Synthetic fixture only',at:now,unit:'USD',rows:[],series:[],stats:[],...data}}});
 if(kind==='funding')return ready({value:.01,intervalMinutes:480,nextSettlement:now+H,unit:'% per settlement',points:points.map((p,i)=>({time:p.time,value:i%2?.01:-.005}))});
 if(kind==='interest')return ready({value:1000,change:5,changeFrom:now-24*H,quoteNotional:8e7,unit:selection?.asset||'BTC',basis:'single side',points:points.map(p=>({...p,value:1000+p.value/1000}))});
 if(kind==='lab:radar')return ready({rows:[{asset:'ETH',relative:5,return:8,price:3000},{asset:'SOL',relative:-2,return:1,price:150}],columns:['asset','relative','return','price'],value:50,stats:[{name:'Beat BTC',value:50,unit:'%'}]});
 if(kind==='lab:orderbook')return ready({snapshot:{lastUpdateId:100,bids:[['100000','1']],asks:[['100001','1']]}});
 if(kind?.startsWith('lab:')&&kind!=='lab:reserves')return ready({value:55,stats:[{name:'Observed',value:55,unit:'index'}],series:[{name:'Observed price',points}],points});
 return route.fulfill({json:{state:'configuration',data:null,required:'Synthetic fixture: provider access is not configured.',why:'No value is invented.'}});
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
 // Text the order-book heatmap drew on its canvas, which the init script in run() records.
 for(const canvas of document.querySelectorAll('.lab-book-canvas')){
  const box=canvas.getBoundingClientRect();if(getComputedStyle(canvas).visibility!=='visible'||box.width<=1||box.height<=1)continue;
  for(const drawn of canvas.drawnText||[]){
   const text=parse(drawn.fill);if(!text)continue;text.a*=drawn.alpha;const size=parseFloat(drawn.font.match(/([\d.]+)px/)?.[1]),large=size>=24||/bold|[7-9]00/.test(drawn.font)&&size>=18.66;
   let worst=null;for(const background of backgrounds(canvas)){const value=ratio(over(text,background),background);if(!worst||value<worst.value)worst={value,background};}
   if(worst.value<(large?3:4.5))found.push({path:path(canvas),text:'canvas: '+drawn.text.slice(0,32),ratio:Math.round(worst.value*100)/100,color:hex(over(text,worst.background)),background:hex(worst.background)});
  }
 }
 return found;
});}
async function run(engine,name){const browser=await engine.launch({headless:true});try{
 // Reduced motion turns off colour transitions, so contrast is measured on the final colours.
 const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 await context.addCookies([{name:'test-user',value:'contrast-'+name,url:URL}]);
 await context.route(url=>!url.href.startsWith(URL+'/'),r=>r.abort());
 // Sockets open and stay quiet. The order-book heatmap's stream gets one depth update, and the research window's
 // chart gets a trade when a step needs its live colours.
 const sockets=[];await context.routeWebSocket(/^wss:\/\//,ws=>{sockets.push(ws);if(ws.url().includes('@depth'))ws.send(JSON.stringify({e:'depthUpdate',s:'BTCUSDT',U:101,u:101,b:[['100000','2']],a:[['100001','3']]}));});
 // The order-book heatmap draws its price labels on a canvas, which has no text to walk, so its canvas keeps the
 // text, colour and font of each label drawn since it was last cleared.
 await context.addInitScript(()=>{const proto=CanvasRenderingContext2D.prototype,{clearRect,fillText}=proto,book=canvas=>canvas.classList?.contains('lab-book-canvas');
  proto.clearRect=function(...args){if(book(this.canvas))this.canvas.drawnText=[];return clearRect.apply(this,args);};
  proto.fillText=function(text,...args){if(book(this.canvas))(this.canvas.drawnText||=[]).push({text:String(text),fill:String(this.fillStyle),alpha:this.globalAlpha,font:this.font});return fillText.call(this,text,...args);};});
 await context.route('**/api/market',marketData);
 await context.route('**/api/research',researchData);
 await context.route('**/api/accounts',r=>r.fulfill({status:503,json:{error:'Synthetic fixture: provider access is disabled.'}}));
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(URL);await unlock(page);await page.locator('.portfolio-summary').waitFor();
 // Encrypt the synthetic vault in Node with the same format the browser uses, then restore it in the page.
 const {deriveKey,seal,newSalt}=await import('../client/crypto.mjs');
 const identity=await(await context.request.get(URL+'/api/session')).json(),state=(await page.evaluate(()=>hardearner.load())).state,salt=newSalt();
 const now=Date.now(),connections=fixtures(now),envelope=await seal({version:1,portfolio:{...state,holdings},connections:{connections},performance:dailyCloses(connections,now)},await deriveKey(password,salt),salt,identity.id);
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
 const check=async(where,target=page)=>{await settle(target);checks++;for(const f of await lowContrast(target))failures.push(`${where}: ${f.ratio}:1 ${JSON.stringify(f.text)} ${f.color} on ${f.background} (${f.path})`);};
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
 // The research window that Self Analysis opens: every section, the Research Lab with the order-book heatmap, the
 // market data panels, forms and dialogs, a live chart with a drawing and a purchase marker's details, and hover
 // colours, in both themes at desktop and phone widths. A browser hides the portfolio tab while the research tab is
 // in front, which pauses that tab's background vault checks. Headless tabs are never hidden, so the test hides it,
 // or both tabs could save alert checks at once and the research tab would then ask to load cloud changes first.
 async function researchWindow(){
  await page.setViewportSize({width:1440,height:1000});await go('Holdings');
  await page.evaluate(()=>{for(const [key,value] of [['hidden',true],['visibilityState','hidden']])Object.defineProperty(document,key,{configurable:true,get:()=>value});document.dispatchEvent(new Event('visibilitychange'));});
  const opened=new Promise(resolve=>context.once('page',p=>{p.on('pageerror',e=>errors.push(e.message));resolve(p);}));
  await sidebar.getByRole('button',{name:'Self Analysis',exact:true}).click();
  const r=await opened;r.setDefaultTimeout(15000);await r.locator('.research-shell').waitFor();
  const nav=r.getByRole('navigation',{name:'Research navigation'}),lab=r.locator('.lab-navigation'),insights=r.locator('.research-insights');
  const section=async title=>{await nav.getByRole('button',{name:title,exact:true}).click();await r.mouse.move(0,0);};
  // Panels, alerts and settings saved in the first theme are still there in the second, so these helpers set a panel
  // or disclosure to the state a step needs instead of toggling it.
  const panel=async(title,on=true)=>{const toggle=insights.getByRole('button',{name:title,exact:true});if(await toggle.getAttribute('aria-pressed')!==String(on))await toggle.click();await insights.getByRole('button',{name:title,exact:true,pressed:on}).waitFor();};
  const openAll=async selector=>{const closed=r.locator(selector+':not([open])>summary');for(let i=0;i<10&&await closed.count();i++)await closed.first().click();};
  const openFirst=async selector=>{const details=r.locator(selector).first();if(await details.getAttribute('open')===null)await details.locator('summary').first().click();};
  // A trade on the chart's stream makes its feed live, which shows the live badge and the countdown to the next candle.
  let trade=1;const live=async()=>{await r.locator('.feed-status:is(.connected,.delayed)').first().waitFor();sockets.filter(ws=>ws.url().includes('btcusdt@aggTrade')).at(-1).send(JSON.stringify({e:'aggTrade',s:'BTCUSDT',p:'100300',q:'0.2',a:trade++,T:Date.now()}));await r.locator('.live-price-badge').first().waitFor();await r.locator('.candle-countdown').first().waitFor();};
  for(const mode of ['dark','light']){
   await r.setViewportSize({width:1440,height:1000});
   if(await r.evaluate(()=>document.documentElement.dataset.theme)!==mode){await r.getByRole('button',{name:mode==='light'?'Switch to light theme':'Switch to dark theme',exact:true}).click();await r.waitForFunction(value=>document.documentElement.dataset.theme===value,mode);}
   const look=where=>check(`${mode} research window ${where}`,r);
   await section('Research Lab');await lab.getByRole('button',{name:'My dashboard',exact:true}).click();await r.locator('.lab-widget').first().waitFor();await r.getByText('55',{exact:true}).first().waitFor();
   await openAll('.lab-templates');if(!await r.locator('.lab-widget-picker').isVisible())await r.getByRole('button',{name:'Add widget',exact:true}).click();
   await r.locator('.lab-widget-picker').waitFor();await look('Research Lab dashboard with its templates and widget picker');
   await lab.getByRole('button',{name:'Tool library',exact:true}).click();await r.locator('.lab-catalog>button').first().waitFor();await look('Lab tool library');
   await r.locator('.lab-catalog>button').first().hover();await look('Lab tool library with the pointer on a tool');
   await r.locator('.lab-catalog>button').filter({hasText:'ALT / BTC radar'}).click();await r.locator('.lab-detail tbody tr').first().waitFor();
   await r.getByRole('button',{name:'Metric alert',exact:true}).click();await r.locator('.insight-alert-form').waitFor();await look('Lab tool with a table and its metric alert form');
   await lab.getByRole('button',{name:'Tool library',exact:true}).click();await r.locator('.lab-catalog>button').filter({hasText:'Exchange reserves'}).click();
   await r.getByText('Synthetic fixture: provider access is not configured.').first().waitFor();await look('Lab tool that needs provider access');
   await lab.getByRole('button',{name:'Tool library',exact:true}).click();await r.locator('.lab-catalog>button').filter({hasText:'Order-book heatmap'}).click();
   await r.getByText('Live · observed session',{exact:true}).waitFor();await r.waitForFunction(()=>document.querySelector('.lab-book-canvas')?.drawnText?.length>0);await look('Lab order-book heatmap with its price labels');
   await lab.getByRole('button',{name:'Learn FAST',exact:true}).click();await openFirst('.lab-lessons details');await look('Lab Learn FAST with a lesson open');
   await lab.getByRole('button',{name:'Setup needed',exact:true}).click();await openFirst('.lab-setup-list details');await look('Lab setup with a provider open');
   // Whale tracking starts switched off in both themes, so a switch that is off is checked too.
   await section('Overview');await r.locator('.ranking tbody tr').first().waitFor();await r.locator('.insight-panel').first().waitFor();await panel('Whale tracking',false);await look('Overview');
   await r.screenshot({path:'../.artifacts/screenshots/contrast-'+name+'-research-'+mode+'.png'});
   await openFirst('.research-faq details');await panel('Whale tracking');await openAll('.research-insights details.insight-subpanel');await look('Overview with a question answered and whale tracking');
   for(const title of ['BTC / ETH ETF flows','On-chain valuation','Observed liquidations'])await panel(title);await openAll('.research-insights details.insight-subpanel');await look('Overview ETF flows, on-chain valuation and liquidations');
   await insights.getByRole('button',{name:'Metric alert',exact:true}).click();await insights.locator('.insight-alert-form').waitFor();await look('Overview metric alert form');
   // A different threshold in each theme, so the second alert is not a duplicate of the first.
   await insights.getByLabel('Threshold · % / settlement').fill(mode==='dark'?'.02':'.03');await insights.getByRole('button',{name:'Create alert',exact:true}).click();
   await insights.locator('.insight-alert-form').waitFor({state:'detached'});await insights.locator('.insight-alert-row').first().waitFor();
   if(!await insights.locator('.insight-config').count())await insights.getByRole('button',{name:'Research data settings',exact:true}).click();await insights.locator('.insight-config').first().waitFor();
   await insights.getByRole('checkbox',{name:'Evidence summary',exact:true}).check();await insights.getByRole('heading',{name:'Evidence notebook'}).waitFor();
   await look('Overview with a metric alert, data settings and the evidence notebook');
   await r.locator('.research-coin-rows>button').first().hover();await look('Overview with the pointer on a coin');
   await r.locator('.research-collections>button').first().hover();await look('Overview with the pointer on a collection');
   await r.getByRole('button',{name:'Open your charts',exact:true}).hover();await look('Overview with the pointer on a primary button');
   await r.locator('.segmented>button[aria-pressed=false]').first().hover();await look('Overview with the pointer on a filter');
   await nav.getByRole('button',{name:'News',exact:true}).hover();await look('Overview with the pointer on a section');
   // The pointer on the current section's tab keeps its selected colours.
   const current=nav.getByRole('button',{name:'Overview',exact:true}),colours=()=>current.evaluate(e=>{const s=getComputedStyle(e);return s.color+' on '+s.backgroundColor;});
   await r.mouse.move(0,0);const resting=await colours();await current.hover();assert.equal(await colours(),resting,mode+' research window: the current section keeps its colours under the pointer');
   await section('Charts');await r.getByRole('button',{name:'My chart',exact:true}).click();await r.locator('.analysis-chart-panel[data-last-price]').first().waitFor();
   // A horizontal line with its price label, drawn in the first theme and kept in the vault for the second.
   if(mode==='dark'){await r.getByLabel('Horizontal line 1',{exact:true}).click();await r.locator('.drawing-input').first().click({position:{x:400,y:170}});await r.getByLabel('Pan / crosshair 1',{exact:true}).click();}
   await r.locator('.drawing-overlay text').first().waitFor();
   await openAll('.analysis-chart-panel details');await r.mouse.move(0,0);await live();await look('Charts with a live price, a drawing, markers, notes and data source open');
   await r.getByRole('button',{name:'Purchase details · BTC · 1',exact:true}).hover();await r.getByRole('tooltip').waitFor();await look('Charts purchase details');await r.mouse.move(0,0);
   await r.getByRole('button',{name:/^Choose chart market/}).first().click();const picker=r.getByRole('dialog');await picker.waitFor();
   await picker.getByRole('button',{name:'Precious Metals',exact:true}).click();await picker.locator('.market-picker-results>button').first().hover();await look('Charts market picker with the pointer on a market');
   await r.keyboard.press('Escape');await picker.waitFor({state:'detached'});
   await r.getByRole('button',{name:'Market chart',exact:true}).click();await r.getByRole('button',{name:'My chart',exact:true}).hover();await look('Charts market chart with the pointer on a chart mode');
   for(const sub of ['Crypto','Stocks','Crypto heatmap','Currencies','Economic calendar']){await section('Screener');await r.locator('.research-subnav').getByRole('button',{name:sub,exact:true}).click();await r.mouse.move(0,0);await look('Screener '+sub);}
   for(const sub of ['Crypto','Stocks & funds','Currencies & metals']){await section('News');await r.locator('.research-subnav').getByRole('button',{name:sub,exact:true}).click();await r.mouse.move(0,0);await look('News '+sub);}
   await section('Ideas & notes');await look('Ideas & notes');
   await section('Price alerts');await look('Price alerts');
   await r.getByRole('button',{name:'Create price alert',exact:true}).click();const dialog=r.getByRole('dialog');await dialog.waitFor();await look('Price alerts create dialog');
   // A different target in each theme, so the second alert is not a duplicate of the first.
   await dialog.getByLabel('Alert asset',{exact:true}).fill('BTC');await dialog.getByLabel('Target price',{exact:true}).fill(mode==='dark'?'110000':'120000');
   await dialog.getByRole('button',{name:'Arm alert',exact:true}).click();await dialog.waitFor({state:'hidden'});await look('Price alerts with an armed alert');
   await r.setViewportSize({width:390,height:844});
   for(const title of ['Research Lab','Overview','Charts','Screener','News','Ideas & notes','Price alerts']){await section(title);await look(title+' on a phone');}
   await section('Overview');await r.screenshot({path:'../.artifacts/screenshots/contrast-'+name+'-research-'+mode+'-phone.png'});
  }
  await r.close();
  await page.evaluate(()=>{delete document.hidden;delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
 }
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
   if(tab==='Performance'){
    // A result with gains, losses and an asset left out, a day's assets, the chart's tooltip, and an asset without a
    // result. With nine assets the breakdown starts closed.
    const panel=page.locator('.performance-panel');await panel.locator('.period-assets summary').click();for(const part of ['.investment-facts .up','.investment-facts .down','.period-left-out','.period-assets .up','.period-assets .down'])await panel.locator(part).first().waitFor();
    await panel.locator('.daily-log summary').first().click();await panel.locator('.period-chart .recharts-surface').hover();await panel.locator('.chart-tooltip').waitFor();await check(`${mode} period chart tooltip`);
    await page.mouse.move(0,0);await page.getByLabel('Performance asset',{exact:true}).selectOption('crypto:LINK');await panel.locator('.period-result.period-left-out').waitFor();await check(`${mode} asset without a result`);
    await panel.locator('.tabs').getByRole('button',{name:'Fees & taxes',exact:true}).click();await check(`${mode} Holdings fees and taxes`);
   }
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
  await tabs.getByRole('button',{name:'Performance',exact:true}).click();await page.locator('.period-result .investment-facts').waitFor();await check(`${mode} Holdings Performance on a phone`);
  await tabs.getByRole('button',{name:'Assets',exact:true}).click();
 }
 await researchWindow();
 await page.setViewportSize({width:1440,height:1000});await go('Holdings');await page.screenshot({path:'../.artifacts/screenshots/contrast-'+name+'-light.png',fullPage:true});
 assert.deepEqual(failures,[],'Text below WCAG AA contrast');assert.deepEqual(errors,[]);
 console.log(`PASS ${name}: ${checks} views meet WCAG AA text contrast in both themes: every portfolio route at desktop and phone widths, Holdings panels, tabs and editors, the result of a period, notices, chart tooltips, cloud sync, vault backup, the lock screen, password reset, and the research window's sections, Research Lab tools, market data panels, forms, dialogs and hover colours at desktop and phone widths`);
}finally{await browser.close()}}
(async()=>{if(process.env.TEST_ENGINE!=='webkit')await run(chromium,'chromium');if(process.env.TEST_ENGINE!=='chromium')await run(webkit,'webkit')})().catch(e=>{console.error(e);process.exitCode=1});
