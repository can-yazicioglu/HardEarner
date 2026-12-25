const {test}=require('node:test'),assert=require('node:assert/strict');
const {viewTexts,moduleTexts}=require('./view-texts.cjs');
const translations=require('../src/translations.json'),researchTranslations=require('../src/research-translations.json');
const webCopy=require('../../web/client/web-copy.json');
const LANGUAGES=['tr','es','ru','fr','de'];
// The interface looks up the trimmed text, research texts first, for each language, as desktop/src/i18n.js does.
const untranslated=texts=>[...new Set([...texts].map(text=>text.trim()))].flatMap(text=>LANGUAGES.filter(language=>!(researchTranslations[text]?.[language]??translations[text]?.[language])).map(language=>language+': '+text));
const performance=viewTexts('performance.jsx'),period=viewTexts('performance-period.jsx'),investments=viewTexts('investments.jsx');

test('Every label of the Performance tab and the Stocks & funds workspace has Turkish, Spanish, Russian, French and German text',()=>{
 for(const text of ['Daily performance','Fees & taxes','Day / observation window','Partial period','Asset breakdown','Reported charges','Known USD value','Tracking started','Already included in provider amount','Reported separately',
  'No reported fees in the imported history. This does not mean every transaction was free.','Performance period','1 week','1 year','All','You did not hold this asset in this period.','No daily result starts within this period. Choose a longer one.'])
  assert(performance.texts.has(text),'The Performance tab no longer shows: '+text);
 for(const text of ['Observed period','Profit / loss','Time-weighted return','Maximum drawdown','No fall between closes','Net money flows','Best day','Worst day','Opening value','Closing value','Left out of this result','No result for this period','Profit / loss since the start of the period'])
  assert(period.texts.has(text),'The result of a period no longer shows: '+text);
 // Lists and maps: investment types, comparison periods, research links and issuer fact fields.
 for(const text of ['INVESTMENT DESK','Stocks','ETFs','Funds','1 week','3 years','Turkish company financials and screening','Austrian investment services','Annual ongoing charge','Risk indicator 1–7',
  'Daily NAV','Exchange listing','Stock exchange','A key is already saved. Leave this field empty to keep it.','No key saved yet.','Unknown',
  'No supported listings matched this search. Try the ticker or exact fund name.','These listings have no overlapping price history.'])
  assert(investments.texts.has(text),'The Stocks & funds workspace no longer shows: '+text);
 // Values shown through tr() are checked where they come from in the next test: errors and their cleaned
 // messages, notes on the asset of a day or a period (x, issue), fee types (f.kind) and the income policy saved
 // with issuer facts.
 // Asset names and sources are saved with each holding. Names the app gives, such as US dollar, and the Manual
 // source are translated, and names the person typed are shown as typed. A day left out of a result is named by its
 // date, which dateLabel() already writes in the chosen language.
 assert.deepEqual(performance.values,['a.name','clean(e)','data.error','error','f.kind','source','x']);
 assert.deepEqual(period.values,['a.name','dateLabel(d.day)','issue','source','x']);
 assert.deepEqual(investments.values,['chosen.facts.distribution','clean(e)','data.error','error']);
 assert.deepEqual(untranslated([...performance.texts,...period.texts,...investments.texts]),[]);
});

test('Every error, asset note and fee type these views show from the performance and investment modules has Turkish, Spanish, Russian, French and German text',()=>{
 const {texts,values}=moduleTexts();
 for(const text of ['Unsupported reporting currency.','Daily history could not be opened. The original file was preserved.','Missing historical flow price','Transaction history is incomplete','Missing valuation','Unexplained quantity change',
  'Trade','Conversion','Account fee','Withdrawal','Deposit','Investment settings could not be opened. The original file was preserved.','Investment data rate limit reached. Please wait.',
  'Investment data access was refused. Check your key and plan.','Choose a saved listing.','Invalid ISIN.','Duplicate historical prices.','Enter a valid expense percentage and risk indicator (1–7).','Accumulating','Distributing'])
  assert(texts.has(text),'The scan of the performance and investment modules missed: '+text);
 assert(!texts.has('Invalid history'),'An error the performance module replaces with its own text is not shown');
 // A kept error thrown again, and the charge names Trading 212 reports for a trade, which are the provider's own words.
 assert.deepEqual(values,['performance.cjs: error','performance.cjs: f.name','securities.cjs: error']);
 assert.deepEqual(untranslated(texts),[]);
});

test('The web app has every language for its own versions of texts these views show',()=>{
 const shown=new Set([...performance.texts,...period.texts,...investments.texts]),versions=webCopy.filter(copy=>shown.has(copy.from));
 assert.deepEqual(versions.map(copy=>copy.from.slice(0,40)).sort(),['Daily results begin after the next price','Use your own Twelve Data key. It is stor']);
 for(const {from,to,...text} of versions)assert.deepEqual(Object.keys(text).filter(language=>text[language]),LANGUAGES,'Web version of: '+from);
});
