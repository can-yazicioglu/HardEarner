import translations from './translations.json';
import researchTranslations from './research-translations.json';
import{ageParts}from'../electron/purchase-age.cjs';
import{noteParts}from'../electron/note-parts.cjs';
export const LANGUAGES={en:'English',tr:'Türkçe',es:'Español',ru:'Русский',fr:'Français',de:'Deutsch'};
const locales={en:'en-GB',tr:'tr-TR',es:'es-ES',ru:'ru-RU',fr:'fr-FR',de:'de-DE'};
let language='en';
export function setLanguage(value){language=LANGUAGES[value]?value:'en';if(typeof document!=='undefined')document.documentElement.lang=language;}
export function getLocale(){return locales[language];}
// The replacement is returned by a function, so a $ in the text is never read as a replacement pattern.
export function t(text){if(typeof text!=='string'||language==='en')return text;const key=text.trim();const value=researchTranslations[key]?.[language]??translations[key]?.[language];if(value!=null)return text.replace(key,()=>value);
 // A note with a row number or a count is translated around the number.
 const parts=noteParts(key);return parts?text.replace(key,()=>parts.map(p=>typeof p==='string'?p:t(p.text)).join('')):text;}
// A label before its value, such as "Tracking started: 4 Dec". French puts a no-break space before the colon.
export function label(text){return t(text)+(language==='fr'?'\u00a0: ':': ');}
export function ageLabel(date){const a=ageParts(date);if(!a)return t('Purchase date not recorded');if(a.days===0)return t('Bought today');const unit=a.years>0?'year':a.months>0?'month':'day',value=a.years||a.months||a.days;return new Intl.RelativeTimeFormat(getLocale(),{numeric:'always'}).format(-value,unit);}

export function dateLabel(date){return date?new Date(date+'T12:00:00').toLocaleDateString(getLocale(),{day:'numeric',month:'short',year:'numeric'}):t('Purchase date not recorded');}
