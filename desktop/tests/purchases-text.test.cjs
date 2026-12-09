const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const esbuild=require('esbuild');
const {noteParts}=require('../electron/note-parts.cjs');
const translations=require('../src/translations.json'),researchTranslations=require('../src/research-translations.json');
const read=(folder,file)=>fs.readFileSync(path.join(__dirname,'..',folder,file),'utf8');
// The interface looks up the trimmed text, research texts first, as desktop/src/i18n.js does. A note with a row number or a count is looked up in parts.
const keys=text=>{const parts=noteParts(text.trim());return parts?parts.filter(p=>typeof p!=='string').map(p=>p.text):[text.trim()];};
const untranslated=texts=>[...new Set(texts.flatMap(keys))].flatMap(text=>['tr','es','ru','fr','de'].filter(language=>!(researchTranslations[text]?.[language]??translations[text]?.[language])).map(language=>language+': '+text));
// Text an expression can show: the whole expression, or a branch of a condition.
const branches=expression=>[...expression.matchAll(/(?:^|[?:]|\|\|)\s*(?:'([^']*)'|"([^"]*)")/g)].map(([,single,double])=>single??double);
// The parts of an expression between the operators that at() finds outside brackets and strings, each with the operator after it.
function parts(expression,at){
 const found=[];let depth=0,quote=null,start=0;
 for(let i=0;i<expression.length;i++){
  const c=expression[i];
  if(quote){if(c==='\\')i++;else if(c===quote)quote=null;continue;}
  if(`'"\``.includes(c))quote=c;else if('([{'.includes(c))depth++;else if(')]}'.includes(c))depth--;
  else if(!depth){const length=at(expression,i);if(length){found.push([expression.slice(start,i).trim(),expression.slice(i,i+length)]);i+=length-1;start=i+1;}}
 }
 return [...found,[expression.slice(start).trim(),null]];
}
// A condition's ? and :, and the || and ?? that join alternatives.
const condition=(text,i)=>text[i]===':'||text[i]==='?'&&!'.?'.includes(text[i+1])&&text[i-1]!=='?'?1:0;
const alternative=(text,i)=>text.startsWith('||',i)||text.startsWith('??',i)?2:0;
// An expression in brackets of its own, such as (a?b:c), but not (a)+(b).
const wrapped=part=>{
 if(!part.startsWith('(')||!part.endsWith(')'))return false;
 let depth=0,quote=null;
 for(let i=0;i<part.length-1;i++){const c=part[i];if(quote){if(c==='\\')i++;else if(c===quote)quote=null;}else if(`'"\``.includes(c))quote=c;else if(c==='(')depth++;else if(c===')'&&!--depth)return false;}
 return true;
};
// What an expression can show: a?b:c?d:e shows b, d or e, b||c shows b or c, and (b) shows what b shows.
// A part after ? is shown, and so is the last part. A part between : and ? is the next condition.
function results(expression){
 const all=parts(expression,condition);
 return all.filter((part,i)=>i===all.length-1||all[i-1]?.[1]==='?').flatMap(([part])=>parts(part,alternative).map(([text])=>text)).flatMap(part=>wrapped(part)?results(part.slice(1,-1)):[part]);
}
// A value a condition can show, which is not text of its own.
const values=expression=>results(expression).filter(part=>!/^('[^']*'|"[^"]*")$/.test(part));
// An expression that joins a value to text, so the whole is not a key of its own.
const joined=expression=>/\+/.test(expression.replace(/'[^']*'|"[^"]*"/g,''));
// The first argument of a call, with up to two levels of brackets inside.
const ARGUMENT=String.raw`((?:'[^']*'|"[^"]*"|\((?:[^()]|\([^()]*\))*\)|\[[^\[\]]*\]|[^'"()\[\],])*)`;
const HISTORY=['binance-history.cjs','binancetr-history.cjs','kraken-history.cjs','kraken-auth.cjs','kraken-assets.cjs','trading212.cjs','public-wallets.cjs','funding-history.cjs','statement-import.cjs'];
// desktop/src/i18n.js as the interface runs it, bundled with its translation files.
function interfaceText(){
 const [bundle]=esbuild.buildSync({entryPoints:[path.join(__dirname,'..','src','i18n.js')],bundle:true,format:'iife',globalName:'i18n',write:false,logLevel:'silent'}).outputFiles;
 return new Function(bundle.text+';return i18n;')();
}

test('A note with a row number or a count is translated around the number',()=>{
 assert.deepEqual(noteParts('Row 12: Invalid amount.'),[{text:'Row'},' 12: ',{text:'Invalid amount.'}]);
 assert.deepEqual(noteParts('3 unrecognised token balances were omitted because their amounts exceed the supported range. Other returned balances were kept.'),
  [{text:'Unrecognised token balances omitted because their amounts exceed the supported range:'},' 3. ',{text:'Other returned balances were kept.'}]);
 assert.equal(noteParts('Invalid amount.'),null);assert.equal(noteParts('Row: Invalid amount.'),null);assert.equal(noteParts(undefined),null);
});

test('The interface shows a note with its number in the chosen language, and text without a translation as it is',()=>{
 const {t,setLanguage}=interfaceText(),say=(language,text)=>translations[text][language];
 for(const language of ['tr','es','ru','fr','de']){
  setLanguage(language);
  assert.equal(t('Row 5: Invalid amount. Check the decimal format.'),say(language,'Row')+' 5: '+say(language,'Invalid amount. Check the decimal format.'),language);
  assert.equal(t('3 unrecognised token balances were omitted because their amounts exceed the supported range. Other returned balances were kept.'),
   say(language,'Unrecognised token balances omitted because their amounts exceed the supported range:')+' 3. '+say(language,'Other returned balances were kept.'),language);
  assert.equal(t(' Imported transactions '),' '+say(language,'Imported transactions')+' ',language);
  // A $ in the text stays as it is, also where a translation replaces the text around it.
  assert.equal(t('Row 7: Price moved past $& and $\' today.'),say(language,'Row')+' 7: Price moved past $& and $\' today.',language);
  assert.equal(t('No translation for $$ this note.'),'No translation for $$ this note.',language);
 }
 setLanguage('en');assert.equal(t('Row 5: Invalid amount. Check the decimal format.'),'Row 5: Invalid amount. Check the decimal format.');
});

test('Every label of the Purchases tab and the purchase log has Turkish, Spanish, Russian, French and German text',()=>{
 const labels=new Set(),shown=new Set(),page=read('src','hardearner.jsx'),start=page.indexOf("{personalTab==='Purchases'&&<>");
 assert(start>=0,'desktop/src/hardearner.jsx no longer has the Purchases tab');
 // The tab itself, with its purchase timeline, then the components it and each holding's purchase log show.
 for(const [name,source] of [['the Purchases tab',page.slice(start,page.indexOf("{personalTab==='Goals'",start))],...['imported-history.jsx','conversion-import.jsx','purchase-log.jsx','capital-trail.jsx'].map(file=>[file,read('src',file)])]){
  // Text passed to tr(), directly or as a branch of a condition, and fixed error texts, which are shown through tr().
  const calls=[...source.matchAll(/\btr\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)].map(([,args])=>args);
  assert.equal(calls.length,[...source.matchAll(/\btr\(/g)].length,'A tr() call in '+name+' has brackets this scan cannot read');
  assert.deepEqual(calls.filter(joined),[],'A tr() call in '+name+' joins a value to its text, so the whole is not a key');
  for(const args of calls){for(const text of branches(args))labels.add(text);for(const value of values(args))shown.add(value);}
  for(const [,text] of source.matchAll(/\bsetError\('([^']+)'\)/g))labels.add(text);
  // The statement columns list their labels as [key, label] pairs.
  for(const [,label] of source.matchAll(/\['[a-zA-Z]+','([A-Z][^']*)'\]/g))labels.add(label);
 }
 for(const text of ['Exchange transaction timeline','Imported transactions','History requested from','New transactions are checked every five minutes while HardEarner is running.','Import missing Binance TR conversions','Column','Fee coin (optional)','UK winter','Statement must be under 2 MB.','Purchase log','History could not be refreshed. Saved records are kept.','Where this money came from','Estimated historical market value','Purchase timeline','Manual purchases are listed here. Imported exchange transactions are shown above; sync dates never replace purchase dates.'])
  assert(labels.has(text),'The Purchases tab no longer shows: '+text);
 // Values shown through tr() are checked where they come from: history notes, errors and sources in the tests
 // below, statement fields above, and the source of a manual holding in holdings-text.test.cjs.
 assert.deepEqual([...shown].sort(),['e.source','error','holdingSource(h)','issue','label','s.source','x']);
 assert.deepEqual(untranslated([...labels]),[]);
});

test('Every note and error text of the history syncs, the Kraken key checks and the statement import has Turkish, Spanish, Russian, French and German text',()=>{
 const notes=new Set(),composed=new Set(),passed=new Set();
 const scan=source=>{
  for(const [,expression] of source.matchAll(new RegExp(String.raw`\b(?:Error|issues\.push|issue)\(`+ARGUMENT,'g'))){
   // A note built from a value and text is checked below, with the values it can have.
   if(joined(expression))composed.add(expression);else{for(const text of branches(expression))notes.add(text);for(const value of values(expression))passed.add(value);}
  }
  // A list of notes set in one go.
  for(const [,list] of source.matchAll(/\bissues\s*[:=]\s*\[([^\]]*)\]/g))for(const item of list.split(',').map(item=>item.trim()).filter(Boolean)){const text=/^'([^']*)'$|^"([^"]*)"$/.exec(item);if(text)notes.add(text[1]??text[2]);else passed.add(item);}
 };
 for(const file of HISTORY)scan(read('electron',file));
 // The connections module starts history and statement imports and refuses them with these errors.
 const connections=read('electron','connections.cjs');
 for(const name of ['importOlder','importConversions','undoConversions']){const start=connections.indexOf('function '+name+'(');assert(start>=0,'desktop/electron/connections.cjs no longer has '+name);const body=connections.slice(start);scan(body.slice(0,body.search(/\n (?:async )?function /)));}
 // Kraken's answers to a rejected key, signature, nonce, permission or rate are errors with these texts, which a history sync keeps as its note.
 const messages=read('electron','kraken-auth.cjs').match(/\bconst MESSAGES\s*=\s*\{([^}]*)\}/);assert(messages,'desktop/electron/kraken-auth.cjs no longer lists its MESSAGES');
 const entries=[...messages[1].matchAll(/(['"])[^'"]*\1\s*:\s*(['"])((?:(?!\2).)*)\2/g)].map(([,,,text])=>text);
 assert.equal(entries.length,messages[1].split('\n').filter(line=>line.trim()).length,'A MESSAGES entry in desktop/electron/kraken-auth.cjs this scan cannot read');
 for(const text of entries)notes.add(text);
 assert.deepEqual([...composed].sort(),["'Older Trading 212 '+category+' will continue on the next sync.'","'Row '+(i+2)+': '+e.message","skipped+' unrecognised token balances were omitted because their amounts exceed the supported range. Other returned balances were kept.'"]);
 // A note passed on from a value: an error these modules threw with the texts above, a Kraken error from MESSAGES,
 // the note kraken-history.cjs hands to its issue() helper, and lists of notes collected with the calls above.
 // Another kind of value needs its texts checked here.
 assert.deepEqual([...passed].sort(),['...new Set(h.issues)','...new Set(issues)','...new Set(parsed.issues)','MESSAGES[code]','e.message','message']);
 const categories=read('electron','trading212.cjs').match(/for\(const category of \[([^\]]*)\]\)/);assert(categories,'desktop/electron/trading212.cjs no longer lists its history categories');
 const built=[...[...categories[1].matchAll(/'([a-z]+)'/g)].map(([,category])=>'Older Trading 212 '+category+' will continue on the next sync.'),
  '2 unrecognised token balances were omitted because their amounts exceed the supported range. Other returned balances were kept.',...[...notes].map(text=>'Row 2: '+text)];
 for(const text of ['Some transaction history is unavailable.','History import continues on the next sync.','Kraken ledger pagination is incomplete.','Older wallet history will continue on the next sync.','Trading 212 rate limit reached. Retry later.','Invalid amount. Check the decimal format.','Wait for the current sync to finish.','No conversion import to undo.','Kraken rejected the request order. Use a separate API key for each app, then retry.','Some Kraken transactions use an unsupported ledger asset.'])
  assert(notes.has(text),'The scan of the history modules missed: '+text);
 assert.deepEqual(untranslated([...notes,...built]),[]);
});

test('Every source a purchase log row or a capital trail step names has Turkish, Spanish, Russian, French and German text',()=>{
 const sources=new Set();
 // A source is set in a record (source: ...) or chosen first and set by name (const source= ...).
 for(const file of HISTORY)for(const [,expression] of read('electron',file).matchAll(/\bsource(?::|\s*=(?!=))((?:'[^']*'|\((?:[^()]|\([^()]*\))*\)|\[[^\[\]]*\]|[^,;}])*)/g))for(const text of branches(expression))sources.add(text);
 // A capital trail that starts without a purchase names the entry value it starts from.
 for(const [,args] of read('electron','portfolio-ledger.cjs').matchAll(/\bbaseline\(((?:[^()]|\([^()]*\))*)\)/g))for(const [,text] of args.matchAll(/'([^']*\s[^']*)'/g))sources.add(text);
 for(const text of ['Deposit','Withdrawal','Interest','Fee','Dividend','Reward','Transfer','Imported Convert','Reward entry value','Balance first observed by HardEarner · earlier acquisition unavailable'])
  assert(sources.has(text),'The scan of the history modules missed: '+text);
 // Spot, Convert, Fiat and Instant Buy / Sell are the exchanges' own product names and stay as they are.
 const names=['Spot','Convert','Fiat','Instant Buy / Sell'];for(const name of names)assert(sources.has(name),'No history module names '+name+' any more');
 assert.deepEqual(untranslated([...sources].filter(text=>!names.includes(text))),[]);
});
