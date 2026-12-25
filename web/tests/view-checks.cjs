// What the browser suites of translated views share: what an English text is in each language, texts left in English,
// and texts that leave a phone screen or break inside a word.
const assert=require('node:assert/strict');
const translations=require('../../desktop/src/translations.json'),webCopy=require('../client/web-copy.json');
// The web app shows its own version of a few desktop texts (client/web-copy.json).
const web=english=>webCopy.find(copy=>copy.from===english)?.to??english;
// What a language shows for an English text. English shows the text as it is.
const say=(language,english)=>{if(language==='en')return english;const value=translations[english]?.[language]??webCopy.find(copy=>copy.to===english)?.[language];assert(value,'No '+language+' text for: '+english);return value;};
const literal=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// A label before its value, as desktop/src/i18n.js writes it: French puts a no-break space before the colon.
const labelled=(language,english)=>say(language,english)+(language==='fr'?'\u00a0: ':': ');
// Text left in English where a language has its own: an element's own text or a label, placeholder or title that is
// one of these texts, a part of one joined with " · ", or a short text followed by a symbol, as in "Compare AAPL".
// Longer texts are also found inside other text.
const englishLeft=english=>async(page,language,selector)=>{
 if(language==='en')return[];
 const texts=english.filter(text=>say(language,text)!==text);
 return page.evaluate(({selector,texts})=>{
  const found=new Set();
  for(const root of document.querySelectorAll(selector))for(const element of [root,...root.querySelectorAll('*')]){
   const own=[...element.childNodes].filter(node=>node.nodeType===3).map(node=>node.textContent).join('').trim();
   for(const shown of [own,...['aria-label','placeholder','title'].map(name=>element.getAttribute(name))].filter(Boolean))for(const text of texts)
    if(text.length>=10?shown.includes(text):shown===text||shown.split(' · ').includes(text)||shown.startsWith(text+' '))found.add(element.tagName.toLowerCase()+': '+shown.slice(0,90));
  }
  return[...found];
 },{selector,texts});
};
// Everything in these parts stays on a phone screen. The page hides sideways overflow at this width, so each element
// is measured. Tables scroll inside their own boxes and are left out.
const outside=(page,parts)=>page.evaluate(parts=>[...document.querySelectorAll(parts)].flatMap(part=>[part,...part.querySelectorAll('h2,h3,h4,p,li,label,summary,button,input,select,textarea,strong,small,span')]).filter(e=>!e.closest('.table-wrap')).filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left<-1||r.right>innerWidth+1)}).map(e=>e.tagName+'.'+e.className+': '+e.textContent.trim().slice(0,50)),parts);
// Words the layout breaks in the middle, as a long translated word can be in a narrow column. A word may still
// break at a hyphen or slash, and tables scroll instead of wrapping.
const split=(page,parts)=>page.evaluate(parts=>[...document.querySelectorAll(parts)].flatMap(part=>{const words=[],walker=document.createTreeWalker(part,NodeFilter.SHOW_TEXT);
 for(let node;node=walker.nextNode();){if(!node.parentElement.getClientRects().length||node.parentElement.closest('.table-wrap,svg'))continue;
  for(const word of node.textContent.matchAll(/[^\s\-/]+/g)){const range=document.createRange();range.setStart(node,word.index);range.setEnd(node,word.index+word[0].length);
   const lines=[...range.getClientRects()].filter(r=>r.width>0);if(lines.some(r=>r.top>lines[0].top+lines[0].height/2))words.push(word[0])}}
 return words}),parts);
module.exports={web,say,literal,labelled,englishLeft,outside,split};
