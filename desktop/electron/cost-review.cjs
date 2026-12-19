// Groups the Holdings lots that have no known cost by why the cost is unknown, with the step
// that can complete it. Read-only: it uses the reasons Holdings already gives and never
// changes a cost, a record or an account.
const {holdingSource}=require('./holding-source.cjs');
const {supported}=require('./purchase-tracking.cjs');
// The step for each reason a connected lot can give for an unknown cost.
const STEPS={
 'Balance present when tracking started; purchase date and cost are unknown.':'receipt',
 'Historical entry price is unavailable; cost remains incomplete':'receipt',
 'Received by transfer or reward; original purchase cost is unknown.':'transfer',
 'Balance differs from imported trades; transfers, rewards or older history may be missing':'history',
 'Balance differs from imported history; missing transactions need review':'history',
 'Transaction history is incomplete':'sync',
 'Transaction history not loaded':'sync',
 'Some wallet balances are unavailable':'sync',
 'Original payment currency cost is not fully known':'payment',
 'Historical FX for the purchase date has not loaded yet':'fx',
 'Balance changed; review your manually entered purchase details.':'entered'
};
// Reasons for lots that Holdings explains in other words or not at all. A provider that returns
// balances only never loads history, so syncing it again cannot complete a cost.
const UNKNOWN='Purchase cost marked as unknown',RATE='Historical FX for the purchase date is unavailable',
 RATE_SYNC='Historical FX for the purchase date has not loaded yet',RATE_NOW='Current exchange rate is unavailable',
 CASH='Cash balance',OTHER='No purchase records explain this cost yet',NEGATIVE='Negative balance',
 BALANCES='This provider currently returns balances only. Purchase history cannot be imported yet.';
// Each step says only what the app can do: purchase details can be added to connected crypto,
// saving purchase details retries historical FX, and each sync loads more of it.
const ADVICE={
 receipt:'If you have the receipt, add the purchase details from it.',
 transfer:'Coins from another connected account bring their cost when the transfer is linked. Transfer review shows which deposits were linked and why others were not. For coins bought elsewhere, add the purchase details from your receipt.',
 history:'The imported records do not match the balance. Import older history in Purchases where the account offers it, or add the purchase details from your receipt.',
 sync:'Sync the account again in Connections. The cost can appear once its history and balances have fully loaded.',
 payment:'They were bought with an asset whose own cost is not fully known, such as coins received by transfer. Add the purchase details from your receipt to complete their cost.',
 entered:'Update the purchase details you entered so they match the current balance.',
 unknown:'Edit the lot to enter what you paid.',
 rate:'Open the editor and save again to retry historical FX. The lot details still show the cost in the currency you paid in.',
 fx:'Each sync loads historical FX for imported purchases, a few dates at a time. Sync the account again in Connections. The cost appears once the rate for the purchase date has loaded.',
 wait:'Holdings converts this cost at today’s rate once the rate loads. Check your connection or try again later.',
 cash:'Currency balances have no purchase cost to add.',
 negative:'A negative balance is an amount owed, so it has no purchase cost to add.',
 other:'Open Purchase log for this holding on the Assets tab to see the records behind it.'
};
// Which records a balance that differs from its imported history is likely missing: coins that
// came in when the account holds more, and coins that went out when it holds less.
const MORE_HELD='The account holds more than its imported history shows. A deposit, a reward or an older purchase may be missing.',
 LESS_HELD='The imported history shows more than the account holds. A sale, a withdrawal or a fee may be missing.';
// A figure that rounds to zero at d decimals is zero, so it never reads -0.
const rounded=(x,d)=>Math.abs(x)<5/10**(d+1)?0:x;
// Decimals that show two different quantities as different numbers: the 8 that Holdings shows, or
// more when they differ only further down, up to the 20 that every browser can format. They are
// compared as the review formats them, since Intl rounds a half up where toFixed may round it down.
const formats=new Map(),formatted=(x,d)=>{if(!formats.has(d))formats.set(d,new Intl.NumberFormat('en',{maximumFractionDigits:d,useGrouping:false}));return formats.get(d).format(rounded(x,d));};
function decimals(a,b){let d=8;while(d<20&&formatted(a,d)===formatted(b,d))d++;return d;}
// How far an account's balance of an asset is from what its imported history adds up to, as the review
// shows them. Only lots that Holdings explains with both figures have one. Records that add up to the
// balance within the tolerance that matches them, but in an order that leaves part of it unexplained,
// have none.
function difference(h){
 const balance=h.balanceQuantity,history=h.historyQuantity;
 if(!Number.isFinite(balance)||!Number.isFinite(history)||Math.abs(balance-history)<=Math.max(1e-10,Math.abs(balance)*1e-8))return null;
 const d=decimals(balance,history);
 return{balance:rounded(balance,d),history:rounded(history,d),decimals:d,note:balance>history?MORE_HELD:LESS_HELD};
}
// Why a lot has no cost basis. A negative balance is owed rather than bought, and a cost known in
// its own currency is missing only because it cannot be converted.
function explain(h){
 if(h.connected&&h.quantity<0)return{reason:NEGATIVE,step:'negative'};
 if(h.cost!=null){
  if(!h.purchaseDate)return{reason:RATE_NOW,step:'wait'};
  return !h.connected||h.manualAcquisition?{reason:RATE,step:'rate'}:{reason:RATE_SYNC,step:'fx'};
 }
 if(!h.connected)return{reason:UNKNOWN,step:'unknown'};
 if(h.type==='cash')return{reason:CASH,step:'cash'};
 const step=STEPS[h.costStatus];
 if(step!=='entered'&&!supported(h.sourceKind))return{reason:BALANCES,step:'receipt'};
 return step?{reason:h.costStatus,step}:{reason:h.costStatus||OTHER,step:'other'};
}
// What the review can open for one holding: the lot editor for a manual lot, and for connected
// crypto the purchase details that the purchase log offers, edited where they were entered.
// Purchase details do not replace imported purchases that only wait for historical FX.
function action(h,step){
 if(!h.connected)return'edit';
 if(h.manualAcquisition||step==='entered')return'edit-acquisition';
 return h.type==='crypto'&&h.cost==null&&step!=='fx'&&step!=='negative'?'add-acquisition':null;
}
const byValue=(a,b)=>(a.unvalued===a.count)-(b.unvalued===b.count)||b.value-a.value;
// rows are the Holdings rows from portfolio(), with costBasis and value in the display currency.
// Lots of one asset in one connected account are reviewed together, as purchase details cover
// the whole balance there. Each manual lot is edited on its own, so it stays separate. A currency
// balance keeps the explanation Holdings gives for it as a note.
function reviewMissingCosts(rows){
 const groups=new Map();let count=0,value=0,unvalued=0;
 for(const h of rows||[]){
  if(h.costBasis!=null)continue;
  const {reason,step}=explain(h),known=h.value!=null&&Number.isFinite(h.value);
  count++;if(known)value+=h.value;else unvalued++;
  const g=groups.get(reason+'\n'+step)||{reason,step,advice:ADVICE[step],count:0,value:0,unvalued:0,holdings:new Map()};
  groups.set(reason+'\n'+step,g);g.count++;if(known)g.value+=h.value;else g.unvalued++;
  const key=h.connected?'account:'+h.connectionId+':'+h.type+':'+h.asset:'lot:'+h.id;
  // Every lot of one connected holding shares its account's balance and history, so the first gives the difference.
  const entry=g.holdings.get(key)||{key,type:h.type,asset:h.asset,name:h.name,source:holdingSource(h),purchaseDate:h.connected?'':h.purchaseDate||'',note:'',count:0,value:0,unvalued:0,lot:h,action:action(h,step),difference:step==='history'?difference(h):null};
  g.holdings.set(key,entry);entry.count++;if(known)entry.value+=h.value;else entry.unvalued++;
  if(step==='cash'&&!entry.note&&h.costStatus&&h.costStatus!==CASH)entry.note=h.costStatus;
 }
 return{count,value,unvalued,groups:[...groups.values()].map(g=>({...g,holdings:[...g.holdings.values()].sort(byValue)})).sort(byValue)};
}
module.exports={reviewMissingCosts,decimals,STEPS,ADVICE,REASONS:[UNKNOWN,RATE,RATE_NOW,CASH,OTHER,NEGATIVE,BALANCES],DIFFERENCES:[MORE_HELD,LESS_HELD]};
