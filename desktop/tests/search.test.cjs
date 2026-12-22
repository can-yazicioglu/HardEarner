const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const esbuild=require('esbuild');
const {searchText,searchFor,matchesSearch}=require('../electron/search-text.cjs');
const found=(query,...texts)=>matchesSearch(query,texts);

test('search finds Turkish text typed with a dotted, dotless, capital or small i',()=>{
 for(const [query,text] of [['iş','İş Bankası'],['İŞ','iş bankası'],['istanbul','İstanbul Altın Rafinerisi'],['İSTANBUL','istanbul'],['ALTIN','Altın'],['altın','ALTIN'],['altin','Altın'],['ışık','Işık Menkul'],['IŞIK','Işık Menkul'],['ı','İ'],['iş','I\u0307ş Bankası']])
  assert.equal(found(query,text),true,query+' in '+text);
});

test('search ignores accents in every language of the app and keeps Russian й apart from и',()=>{
 for(const [query,text] of [['ceyrek altin','Çeyrek Altın'],['gumus','Gümüş'],['dogru','Doğru'],['çeyrek','Çeyrek'],['dolar','Dólar estadounidense'],['nino','Niño'],['eleve','Élevé'],['oeuvre','Œuvre'],['ex aequo','ex æquo'],['strasse','Straße'],['GROSSE','Größe'],['uber','Über'],['елка','Ёлка'],['ЁЛКА','елка'],['елка','е\u0308лка'],['Е\u0308ЛКА','елка'],['биткоин','БИТКОИН']])
  assert.equal(found(query,text),true,query+' in '+text);
 assert.equal(found('мои','мой'),false);
 assert.equal(found('altın','Gümüş'),false);
 assert.equal(found('eth','Bitcoin','BTC'),false);
});

test('search ignores extra spaces, skips missing texts and finds every row for an empty query',()=>{
 assert.equal(found('  altın  ','Altın'),true);
 assert.equal(found('çeyrek   altın','Çeyrek\u00a0Altın'),true);
 for(const query of ['','   ',null,undefined])assert.equal(found(query,'Bitcoin'),true);
 assert.equal(found('btc',undefined,'BTC',null),true);
 assert.equal(found('undefined',undefined,'BTC'),false);
 assert.equal(found('42',42000),true);
 assert.equal(matchesSearch('kraken','Kraken'),true);
 assert.equal(found(' btc ','BTC'),true);
 assert.equal(found('bitcoin   cash','Bitcoin Cash'),true);
 // The texts of a row are read together, one space apart, whatever is empty between them.
 assert.equal(found('btc kraken','BTC','',null,' Kraken'),true);
 assert.equal(searchText(' İş  Bankası '),'is bankasi');
});

test('search treats a typographic apostrophe as a typed one',()=>{
 assert.equal(found("frais d'achat",'Frais d’achat inclus'),true);
 assert.equal(found('lloyds’a',"Lloyds'a"),true);
 assert.equal(found('binanceʼte','Binance‘te'),true);
});

test('a space before or after the query marks where a word starts or ends',()=>{
 assert.equal(found('eth ','Ethereum','ETH'),true);
 assert.equal(found('eth ','ether.fi','ETHFI'),false);
 assert.equal(found(' eth','WETH'),false);
 assert.equal(found(' eth','Wrapped Ether'),true);
 assert.equal(found('altın ','Çeyrek Altın'),true);
 assert.equal(found(' iş','Kişisel cüzdan'),false);
 assert.equal(found(' iş ','İş Bankası'),true);
});

test('one search test reads many rows and gives each the answer of its own text',()=>{
 // Texts of the same length and with the same start, which a test that keeps folded texts must not mix up.
 const rows=Array.from({length:3000},(_,i)=>[['Alış','BTC'],['Satış','ETH'],['Satın','SOL'],['SATIŞ','XRP']][i%4]),match=searchFor('satis');
 assert.equal(rows.filter(row=>match(row)).length,1500);
 assert.deepEqual(rows.map(row=>match(row)),rows.map(row=>searchText(row.join(' ')).includes('satis')));
 assert.equal(rows.filter(row=>searchFor('')(row)).length,3000);
});

test('no search in the app compares text after toLowerCase alone',()=>{
 // The files the desktop app is built from, which the web app shares, and the web app's own files.
 const desktopDir=path.join(__dirname,'..'),root=path.join(desktopDir,'..'),client=path.join(root,'web','client');
 const {metafile}=esbuild.buildSync({absWorkingDir:desktopDir,entryPoints:['src/hardearner.jsx'],bundle:true,outfile:path.join(os.tmpdir(),'hardearner-search-check.js'),write:false,metafile:true,logLevel:'silent',loader:{'.jsx':'jsx'}});
 const desktop=Object.keys(metafile.inputs).filter(file=>!file.includes('node_modules')&&/\.(jsx?|cjs|mjs)$/.test(file)).map(file=>path.resolve(desktopDir,file));
 const web=fs.readdirSync(client).filter(file=>/\.(jsx?|cjs|mjs)$/.test(file)).map(file=>path.join(client,file));
 assert.ok(desktop.includes(path.join(desktopDir,'src','imported-history.jsx')),'the build lists its source files');
 const raw=[...desktop,...web].flatMap(file=>fs.readFileSync(file,'utf8').split('\n').flatMap((line,i)=>[...line.matchAll(/\.to(?:Locale)?(?:Lower|Upper)Case\([^)]*\)\s*\??\.(?:includes|indexOf|startsWith|endsWith)\(/g)].map(()=>path.relative(root,file).replaceAll(path.sep,'/')+':'+(i+1))));
 assert.deepEqual(raw,[],'search with searchFor or matchesSearch from desktop/electron/search-text.cjs');
});
