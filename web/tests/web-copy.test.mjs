// The web app replaces some desktop texts with its own versions, listed in client/web-copy.json.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const esbuild=require('../../desktop/node_modules/esbuild'),{adapters}=require('../build.cjs');
const webCopy=require('../client/web-copy.json');

// desktop/src/i18n.js as the web build bundles it, with the web texts merged into its translations.
async function webInterface(){
 const {outputFiles:[bundle]}=await esbuild.build({entryPoints:[fileURLToPath(new URL('../../desktop/src/i18n.js',import.meta.url))],bundle:true,format:'iife',globalName:'i18n',write:false,logLevel:'silent',plugins:[adapters(true)]});
 return new Function(bundle.text+';return i18n;')();
}

test('The web app shows its own version of a text in every language the version has',async()=>{
 const {t,setLanguage}=await webInterface();
 let checked=0;
 for(const {from,to,...text} of webCopy){
  assert(text.tr,'No Turkish for the web version of: '+from);
  for(const [language,value] of Object.entries(text)){setLanguage(language);assert.equal(t(to),value,language+': '+to);checked++;}
 }
 // Every version has Turkish, and some have Spanish, Russian, French and German as well.
 assert(checked>webCopy.length,'Only Turkish versions were checked');
 setLanguage('en');assert.equal(t(webCopy[0].to),webCopy[0].to);
});
