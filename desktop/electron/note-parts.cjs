// Some notes and import errors carry a number, such as "Row 5: Invalid amount.". The interface translates the
// words around the number and shows the number as it is, so no translation key holds a row number or a count.
// Returns the parts in order: {text} parts are looked up, strings are shown as they are. Other notes return null.
const PATTERNS=[
 [/^Row (\d+): ([^]+)$/,([,row,message])=>[{text:'Row'},' '+row+': ',...(noteParts(message)||[{text:message}])]],
 [/^(\d+) unrecognised token balances were omitted because their amounts exceed the supported range\. ([^]+)$/,([,count,rest])=>[{text:'Unrecognised token balances omitted because their amounts exceed the supported range:'},' '+count+'. ',{text:rest}]]
];
function noteParts(text){
 if(typeof text!=='string')return null;
 for(const [pattern,parts] of PATTERNS){const match=pattern.exec(text);if(match)return parts(match);}
 return null;
}
module.exports={noteParts};
