import React,{useMemo,useState} from 'react';
import {digits,price} from './shared';
import {t as tr,getLocale} from './i18n';
import {reviewTransfers} from '../electron/transfer-review.cjs';
import './transfer-review.css';
const STATUS={linked:'Linked',review:'Needs review',external:'Not linked'};
const FILTERS=[['all','All records'],['review','Needs review'],['external','Not linked'],['linked','Linked']];
const REASONS={
 matched:'Matched by transaction hash',
 'no-hash':'The provider did not report a transaction hash, so this record cannot be linked safely.',
 asset:'The record with the same transaction hash is for a different asset.',
 network:'The two records report different networks.',
 time:'The two records are more than seven days apart.',
 date:'One of the two records has no valid date, so they cannot be compared.',
 quantity:'The amounts differ after the network fee.',
 'several-withdrawals':'Several withdrawals with this transaction hash fit this deposit, so it was not linked automatically.',
 'several-deposits':'Several deposits with this transaction hash fit this withdrawal, so it was not linked automatically.',
 'shared-withdrawal':'The withdrawal that fits this deposit also fits another deposit, so neither deposit was linked automatically.',
 'shared-deposit':'The deposit that fits this withdrawal also fits another withdrawal, so neither withdrawal was linked automatically.',
 unapplied:'These records match, but the amount is too small to carry a cost, so they are counted separately.'
};
const EFFECTS={
 'moves-all':'Original cost and purchase date move with this transfer.',
 'moves-some':'Original cost and purchase date move with part of this amount. For the rest, the sending account has no purchase with a fully known cost.',
 'moves-none':'This amount moves without a verified original cost, because the sending account has no purchase of it with a fully known cost.',
 leaves:'Counts as money leaving your connected accounts.',
 cash:'Counts as new money at face value.',
 unpriced:'Counts as new money. No historical price was found, so its cost is unknown.'
};
// When Holdings shows the deposit's asset in that account with other figures than this calculation.
const HOLDINGS={
 manual:'Holdings uses the purchase details you entered for this asset in this account.',
 unmatched:'Holdings shows no cost for this asset in this account yet, and its note there explains why.',
 history:'Holdings costs this asset from this account’s own records, because the history across your connected accounts does not match its balance.'
};
const reason=r=>r.reason==='no-counterpart'?(r.direction==='deposit'?'No withdrawal with this transaction hash was found in your other connected accounts.':'No deposit with this transaction hash was found in your other connected accounts.'):REASONS[r.reason];
const effect=(r,usd)=>r.effect==='entry'?tr('Counts as new money.')+' '+tr('Estimated entry value')+': '+usd(r.entryValueUSD):r.effect&&tr(EFFECTS[r.effect]);
// Explains transfer matching without linking anything itself. Each cost effect is the one the shared projection applied.
export function TransferReview({connections,hidden}){
 const review=useMemo(()=>reviewTransfers(connections),[connections]),[filter,setFilter]=useState('all'),[limit,setLimit]=useState(50);
 if(!review.rows.length)return null;
 const amount=(q,asset)=>hidden?'••••':digits(q)+' '+asset,usd=v=>hidden?'••••':price(v,'USD');
 const when=time=>Number.isFinite(time)?new Date(time).toLocaleString(getLocale(),{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
 const rows=filter==='all'?review.rows:review.rows.filter(r=>r.status===filter);
 // Explicit roles keep the table readable to screen readers when phones show each row as a card.
 return <section className="panel transfer-review" aria-label={tr('Transfer review')} tabIndex={-1}>
  <div className="panel-heading"><div><h2>{tr('Transfer review')}</h2><p>{tr('Deposits and withdrawals in your connected accounts. Each record shows whether it was linked to the same transfer in another of your accounts, and if not, why. A linked transfer carries its cost history with it.')}</p></div></div>
  <div className="tabs transfer-filters" role="group" aria-label={tr('Show transfers')}>{FILTERS.map(([id,label])=><button key={id} className={filter===id?'selected':''} aria-pressed={filter===id} onClick={()=>{setFilter(id);setLimit(50)}}>{tr(label)} ({id==='all'?review.rows.length:review.counts[id]})</button>)}</div>
  {rows.length?<div className="table-wrap"><table role="table"><thead role="rowgroup"><tr role="row">{['Date / time','Account','Transfer','Quantity','Result'].map(h=><th role="columnheader" key={h}>{tr(h)}</th>)}</tr></thead><tbody role="rowgroup">{rows.slice(0,limit).map(r=><tr role="row" key={r.key} data-status={r.status}>
   <td role="cell">{when(r.time)}</td>
   <td role="cell"><strong>{r.account}</strong>{!r.included&&<small>{tr('Excluded from totals')}</small>}</td>
   <td role="cell"><strong>{tr(r.direction==='deposit'?'Deposit':'Withdrawal')} · {r.asset}</strong>{r.network&&<small>{tr('Network')}: {r.network}</small>}</td>
   <td role="cell">{amount(r.quantity,r.asset)}{r.direction==='withdrawal'&&r.netQuantity!==r.quantity&&<>{r.fee>0&&<small>{tr('Network fee')}: {amount(r.fee,r.asset)}</small>}<small>{tr('After fee')}: {amount(r.netQuantity,r.asset)}</small></>}</td>
   <td role="cell"><span className={'transfer-status '+r.status}>{tr(STATUS[r.status])}</span><p>{tr(reason(r))}</p>{r.counterpart&&<small>{tr(r.direction==='deposit'?'Withdrawal':'Deposit')}: {r.counterpart.account} · {when(r.counterpart.time)} · {r.direction==='deposit'?tr('After fee')+': ':''}{amount(r.counterpart.netQuantity,r.counterpart.asset)}{r.counterpart.network?' · '+r.counterpart.network:''}</small>}{r.effect&&<small>{effect(r,usd)}</small>}{r.holdings&&<small>{tr(HOLDINGS[r.holdings])}</small>}</td>
  </tr>)}</tbody></table></div>:<p className="inset-note">{tr('No records match this filter.')}</p>}
  {rows.length>limit&&<button className="button history-more" onClick={()=>setLimit(limit+50)}>{tr('Show 50 more')}</button>}
  <p className="inset-note">{tr('HardEarner links a transfer only when the transaction hash, asset and amount after the fee match within seven days and the networks do not conflict. The same amount alone is never enough. Holdings shows the resulting cost of each balance. If a transfer came from an account that is not connected, connect that account or add the asset’s purchase details.')}</p>
 </section>;
}
