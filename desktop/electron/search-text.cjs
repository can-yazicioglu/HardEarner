// Search boxes compare text the way people type it: case, accents and the Turkish dotted and dotless i do not
// matter, a typographic apostrophe counts as ' and runs of spaces count as one. toLowerCase() alone turns İ into i
// with a combining dot and keeps ı, so "iş" missed "İş Bankası" and "ALTIN" missed "Altın". Russian й stays apart
// from и, and ё counts as е.
const plain=/^[\x00-\x7f]*$/;
function fold(text){
 if(plain.test(text)){const lower=text.toLowerCase();return /\s/.test(lower)?lower.replace(/\s+/g,' ').trim():lower;}
 return text.replace(/[İı]/g,'i').toLowerCase().replace(/ß/g,'ss').replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[‘’ʼ]/g,"'")
  .normalize('NFD').replace(/([a-z])[\u0300-\u036f]+/g,'$1').normalize('NFC').replace(/ё/g,'е').replace(/\s+/g,' ').trim();
}
function searchText(value){return fold(String(value??''));}
// A test for one query: whether the texts of a row, read together, contain it. An empty query matches every row. A
// space typed before or after the query marks the start or end of a word, and the start or end of a text is one too.
// Rows repeat their texts, so each text is folded once per search and dropped with the test. Nothing stays in memory
// once a list is filtered, such as the names of holdings after the vault locks.
function searchFor(query){
 const raw=String(query??''),q=searchText(raw),needle=(/^\s/.test(raw)?' ':'')+q+(/\s$/.test(raw)?' ':''),seen=new Map();
 const part=value=>{const text=String(value??'');let result=seen.get(text);if(result===undefined){result=fold(text);seen.set(text,result);}return result;};
 return row=>{if(!q)return true;let all=' ';for(const value of [].concat(row)){const text=part(value);if(text)all+=text+' ';}return all.includes(needle);};
}
// The same test for a single row, for short lists.
function matchesSearch(query,texts){return searchFor(query)(texts);}
module.exports={searchText,searchFor,matchesSearch};
