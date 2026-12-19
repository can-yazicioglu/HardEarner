import React,{useEffect,useId,useRef,useState} from 'react';
import {ArrowRight,ChevronDown,Info} from 'lucide-react';
import {names,price,Badge} from './shared';
import {t as tr,dateLabel,getLocale,label as named} from './i18n';
import {reviewMissingCosts} from '../electron/cost-review.cjs';
import {projectionScope} from '../electron/connections-view.cjs';
import './cost-review.css';
// Where a step continues outside the review. Transfer review lists records only when the
// shared cost calculation is in use, so it is offered only then.
const PLACES={transfer:['transfers','Open Transfer review'],history:['purchases','Open Purchases'],sync:['connections','Manage connections'],fx:['connections','Manage connections']};
const ACTIONS={'add-acquisition':'Add purchase details','edit-acquisition':'Edit purchase details',edit:'Edit lot'};
const SHOWN=5;
// Lists the lots that Tracked capital and profit/loss leave out, by the reason Holdings gives,
// with the step that can complete each cost. It opens existing editors and changes nothing itself.
export function CostReview({rows,connections,currency,hidden,onEdit,onAcquisition,onOpen}){
 const [open,setOpen]=useState(false),[expanded,setExpanded]=useState({}),id=useId(),toggle=useRef(null),opened=useRef(null);
 // Saving a cost removes its holding, and with it the button the closing editor returns focus to.
 // Focus then moves to the review's own button instead of the start of the page.
 useEffect(()=>{
  const button=opened.current;
  if(!button||document.querySelector('[role=dialog]'))return;
  opened.current=null;
  if(!button.isConnected&&(!document.activeElement||document.activeElement===document.body))toggle.current?.focus();
 });
 const review=reviewMissingCosts(rows);
 if(!review.count)return null;
 const transfers=!!projectionScope(connections||[]);
 const worth=x=>x.unvalued===x.count?'—':hidden?'••••••':price(x.value,currency);
 const partial=x=>x.unvalued>0&&x.unvalued<x.count;
 const label=h=>h.lot.connected?tr(names[h.asset]||h.name||h.asset):h.name||tr(names[h.asset]||h.asset);
 // A balance and its imported history with enough decimals to tell them apart.
 const quantity=(h,q)=>hidden?'••••':new Intl.NumberFormat(getLocale(),{maximumFractionDigits:h.difference.decimals}).format(q)+' '+h.asset;
 return <section className="cost-review" aria-labelledby={id+'title'}>
  <div className="cost-review-bar">
   <Info size={15} aria-hidden="true"/>
   <div className="cost-review-summary">
    <h2 id={id+'title'}>{tr('Missing costs')}</h2>
    <p><span>{named('Lots without a known cost')}<strong>{review.count}</strong></span><span>{named('Worth now')}<strong>{worth(review)}</strong>{partial(review)&&<small> · {tr('Partial valuation')}</small>}</span></p>
    <p>{tr('Tracked capital and profit/loss leave these lots out.')}</p>
   </div>
   <button className="button cost-review-toggle" ref={toggle} aria-expanded={open} aria-controls={open?id+'groups':undefined} onClick={()=>setOpen(!open)}>{tr('Review missing costs')}<ChevronDown size={15} aria-hidden="true"/></button>
  </div>
  {open&&<div className="cost-review-groups" id={id+'groups'}>
   <p className="cost-review-intro">{tr('Lots are grouped by why their cost is unknown, with what can complete it.')}</p>
   {review.groups.map(g=>{
    const key=g.reason+'\n'+g.step,place=PLACES[g.step],all=expanded[key],list=all?g.holdings:g.holdings.slice(0,SHOWN);
    return <div className="cost-review-group" key={key}>
     <div className="cost-review-reason"><h3>{tr(g.reason)}</h3><p><span>{named('Lots')}{g.count}</span><span>{named('Worth now')}{worth(g)}</span></p></div>
     <p className="cost-review-advice">{tr(g.advice)}</p>
     {place&&(place[0]!=='transfers'||transfers)&&<button className="text-button cost-review-place" aria-label={tr(place[1])+' · '+tr(g.reason)} onClick={()=>onOpen(place[0])}>{tr(place[1])}<ArrowRight size={14} aria-hidden="true"/></button>}
     <ul className="cost-review-holdings">{list.map(h=><li key={h.key}>
      <Badge asset={h.asset} type={h.type}/>
      <span className="cost-review-holding"><strong>{label(h)} <span className="holding-source">({tr(h.source)})</span></strong><small>{h.asset}{h.count>1?' · '+named('Lots')+h.count:''}{h.purchaseDate?' · '+dateLabel(h.purchaseDate):''}</small>{h.note&&<small>{tr(h.note)}</small>}{h.difference&&<><small className="cost-review-difference">{named('Balance')}{quantity(h,h.difference.balance)} · {named('Imported history')}{quantity(h,h.difference.history)}</small><small>{tr(h.difference.note)}</small></>}</span>
      <span className="cost-review-value"><strong>{worth(h)}</strong>{partial(h)&&<small>{tr('Partial valuation')}</small>}</span>
      {h.action&&<button className="button" aria-label={tr(ACTIONS[h.action])+' · '+label(h)+' ('+tr(h.source)+')'} onClick={e=>{opened.current=e.currentTarget;h.action==='edit'?onEdit(h.lot):onAcquisition(h.lot)}}>{tr(ACTIONS[h.action])}</button>}
     </li>)}</ul>
     {g.holdings.length>SHOWN&&<button className="text-button" aria-expanded={!!all} onClick={()=>setExpanded({...expanded,[key]:!all})}>{all?tr('Show fewer'):tr('Show all')+' ('+g.holdings.length+')'}</button>}
    </div>;
   })}
  </div>}
 </section>;
}
