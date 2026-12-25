// What the daily results add up to over a period, for the whole portfolio or one asset. Pure calculations on the
// results performance.cjs makes from saved observations. Nothing is estimated: an asset whose change cannot be
// explained is left out of the result with the reason, and never counted as zero.
const DAY=86400000,UNPRICED='Missing historical flow price',UNEXPLAINED='Unexplained quantity change',UNVALUED='Missing valuation';
// Notes on one day that the rest of the period can settle. Any other note leaves the asset without a result.
const PASSING=new Set([UNPRICED,UNEXPLAINED,UNVALUED]);
// Same margin as the daily results.
const margin=scale=>Math.max(1e-8,scale*1e-7);

// Profit or loss after money flows. Adding and subtracting large values leaves a tiny remainder where nothing changed.
// Where what came in left again, only the size of the amounts that moved shows how large they were.
function gain({opening,closing,flow,size=0}){
 const rest=closing-opening-flow;
 return Math.abs(rest)<=(Math.abs(opening)+Math.abs(closing)+Math.abs(flow)+size)*1e-12?0:rest;
}

// The two sides of a transfer between own accounts as one move, where both happened in these days.
function joinTransfers(moves){
 const joined=[],sides=new Map();
 for(const m of moves){
  const side=m.transfer&&sides.get(m.transfer);
  if(side){side.from??=m.from;side.to??=m.to;continue;}
  const move={...m};joined.push(move);
  if(m.transfer)sides.set(m.transfer,move);
 }
 return joined;
}

// The assets that can be added up. A trade without a price leaves both its assets without a result of their own,
// but not the two together: what one paid the other received. With only one side counted the sum is unknown, as it
// is for a deposit or withdrawal without a price.
function countedTogether(keys,moves){
 const counted=new Set(keys),unpriced=joinTransfers(moves).filter(m=>m.value==null);
 for(let changed=true;changed;){
  changed=false;
  for(const {from,to} of unpriced)if(counted.has(from)!==counted.has(to)){counted.delete(from);counted.delete(to);changed=true;}
 }
 return counted;
}

// What is known of a day: the result of the assets that can be added up, and how many they are.
function dayResult(assets,moves){
 const counted=countedTogether(assets.filter(a=>a.issues.every(issue=>issue===UNPRICED)).map(a=>a.key),moves),known=assets.filter(a=>counted.has(a.key)),sum=field=>known.reduce((s,a)=>s+a[field],0);
 return{counted:known.length,opening:sum('opening'),closing:sum('closing'),flow:sum('flow'),pnl:known.reduce((s,a)=>s+(a.pnl??gain(a)),0)};
}

// Quantities the records did not explain, added up per position. A late balance leaves two that cancel: one on the
// day of a record it does not show yet, which that record covers, and one on the day it does. Two changes without
// any record can cancel too, such as a sale and a purchase of the same amount, and those stay unexplained. So what
// no record covers may not add up to more than what the records cover.
function addGaps(gaps,unexplained=[]){
 for(const {position,quantity,recorded,scale} of unexplained){
  const gap=gaps.get(position)||{quantity:0,covered:0,uncovered:0,scale:0};
  gap.quantity+=quantity;gap.covered+=recorded;gap.uncovered+=Math.abs(quantity)-recorded;gap.scale=Math.max(gap.scale,scale);
  gaps.set(position,gap);
 }
 return gaps;
}
const settled=gaps=>[...gaps.values()].every(g=>Math.max(Math.abs(g.quantity),g.uncovered-g.covered)<=margin(g.scale));

// The daily results of a period, newest first like the daily log. A period of 7 days holds the last 7 days and starts
// at the close before them, so a result that began earlier is left out.
function daysWithin(days,length){
 if(length==null||!days.length)return days;
 const start=Date.parse(days[0].day)-length*DAY;
 return days.filter(d=>Date.parse(d.day)>start&&d.from>=start);
}

function assetResult(key,days){
 // A day that lists an asset for the first time opened without it, and the last day that lists it closed without it.
 const rows=days.map(d=>d.rows.get(key)).filter(Boolean),{asset,name,type,closing}=rows.at(-1);
 const result={key,asset,name,type,sources:[...new Set(rows.flatMap(r=>r.sources))],opening:rows[0].opening,closing,flow:rows.reduce((sum,r)=>sum+r.flow,0),size:Math.max(...rows.map(r=>Math.abs(r.flow)))};
 const issues=new Set(rows.flatMap(r=>r.issues).filter(issue=>!PASSING.has(issue)));
 if(!settled(rows.reduce((gaps,r)=>addGaps(gaps,r.unexplained),new Map())))issues.add(UNEXPLAINED);
 if(result.opening==null||result.closing==null)issues.add(UNVALUED);
 return{...result,issues:[...issues]};
}

// The assets of these days, each with its own result or the reasons it has none, and which of them count.
function survey(days,asset){
 const moves=days.flatMap(d=>d.moves),unpriced=new Set(joinTransfers(moves).filter(m=>m.value==null&&m.from!==m.to).flatMap(m=>[m.from,m.to]));
 const keys=[...new Set(days.flatMap(d=>[...d.rows.keys()]))].filter(key=>!asset||key===asset);
 const assets=keys.map(key=>assetResult(key,days)),counted=countedTogether(assets.filter(a=>!a.issues.length).map(a=>a.key),moves);
 for(const a of assets){a.counted=counted.has(a.key);if(unpriced.has(a.key))a.issues.push(UNPRICED);a.pnl=a.issues.length?null:gain(a);}
 return{days,assets,counted};
}

// A gap on the first or the last day would leave an asset out of all the days between them. Today's trade can be in the
// balance before its record is imported, and the first observation is often taken before every price is known. So
// that day is left out instead, when the assets it brings back hold more than a hundredth of the money.
function fullest(days,asset){
 const all=survey(days,asset),parts=new Map();
 // The part of the money at the closes that each asset holds, on average.
 for(const day of days){
  const values=all.assets.map(({key})=>[key,Math.abs(day.rows.get(key)?.closing??0)]),total=values.reduce((sum,[,value])=>sum+value,0);
  if(total)for(const [key,value] of values)parts.set(key,(parts.get(key)||0)+value/total/days.length);
 }
 const held=keys=>keys.reduce((sum,key)=>sum+(parts.get(key)||0),0),worth=({days:left,counted})=>held([...counted])-(days.length-left.length)/100;
 if(held(all.assets.filter(a=>!a.counted).map(a=>a.key))<=.01)return all;
 return[[0,1],[1,0],[1,1]].map(([first,last])=>survey(days.slice(first,days.length-last),asset)).reduce((best,next)=>worth(next)>worth(best)?next:best,all);
}

// The result between two closes at which every counted asset has a price and an explained balance.
function step(days,counted){
 const sum=(day,field)=>[...counted].reduce((s,key)=>s+(day.rows.get(key)?.[field]??0),0);
 // The most money that had come in from outside the counted assets at any moment, after what had left by then.
 let added=0,most=0;for(const m of joinTransfers(days.flatMap(d=>d.moves)))if(counted.has(m.to)!==counted.has(m.from)){added+=counted.has(m.to)?m.value:-m.value;most=Math.max(most,added);}
 const result={day:days.at(-1).day,from:days[0].from,to:days.at(-1).to,days:days.length,opening:sum(days[0],'opening'),closing:sum(days.at(-1),'closing'),flow:days.reduce((s,d)=>s+sum(d,'flow'),0),size:most};
 return{...result,pnl:gain(result),added:most,atWork:result.opening+most};
}

// The return of each step: its profit or loss over the money at work in it. Money that came in counts from the start of
// the step and money that was taken out until its end, so neither is a gain, and a purchase that follows a small
// opening value does not multiply it. A late reward or dividend after everything was sold, or a forgotten rest that
// loses half its value, would turn into huge returns on almost nothing. So where less than a hundredth of the period's
// largest amount was at work, the largest amount counts. A gain without any money put in has no rate of return, and
// neither has a loss of more than there was.
function returns(steps){
 const largest=Math.max(...steps.map(s=>s.atWork)),put=steps.reduce((sum,s)=>sum+s.added,steps[0].opening);
 const rates=steps.map(s=>s.pnl/(s.atWork<largest/100?largest:s.atWork));
 return put>largest*1e-9&&rates.every(rate=>rate>-1-1e-9)?rates.map(rate=>Math.max(-1,rate)):null;
}

// The period's result: profit or loss after money flows for the assets that can be counted, the returns between its
// closes linked together, the largest fall between closes, the best and worst day and the profit or loss at each
// close. Every asset is listed with its own result or the reasons it has none, and so are the days left out at the
// start and the end with the assets that would have been left out instead.
function periodResult(days,{length=null,asset=''}={}){
 const within=daysWithin(days,length),period=[...within].reverse().map(d=>({...d,rows:new Map(d.assets.map(a=>[a.key,a]))}));
 const {days:covered,assets,counted}=fullest(period,asset);
 // Largest results first. Assets without one come last.
 assets.sort((a,b)=>(a.pnl==null)-(b.pnl==null)||Math.abs(b.pnl)-Math.abs(a.pnl)||a.asset.localeCompare(b.asset));
 const skipped=period.filter(d=>!covered.includes(d)).map(d=>({day:d.day,assets:[...d.rows.values()].filter(a=>counted.has(a.key)&&a.issues.length)}));
 const result={days:within,skipped,from:covered[0]?.from??null,to:covered.at(-1)?.to??null,assets,counted:counted.size,opening:null,closing:null,flow:null,pnl:null,growth:null,fall:null,best:null,worst:null,points:[]};
 if(!counted.size)return result;
 // Prices can be missing at a close, a balance can be late and a transfer without a price can be on its way. The
 // result then runs on to the next close at which everything is known, and always to the last one.
 const steps=[],gaps=new Map();let open=[];
 for(const day of covered){
  open.push(day);for(const key of counted)addGaps(gaps,day.rows.get(key)?.unexplained);
  const known=settled(gaps)&&[...counted].every(key=>day.rows.get(key)?.closing!==null)&&countedTogether(counted,open.flatMap(d=>d.moves)).size===counted.size;
  if(known||day===covered.at(-1)){steps.push(step(open,counted));open=[];}
 }
 // What the period had made by each close, from its start. The last one is its result.
 const total={opening:steps[0].opening,flow:0,size:Math.max(...steps.map(s=>s.atWork))};
 result.points=[{time:result.from,pnl:0},...steps.map(s=>{total.flow+=s.flow;return{time:s.to,pnl:gain({...total,closing:s.closing})}})];
 Object.assign(result,{opening:total.opening,closing:steps.at(-1).closing,flow:total.flow,pnl:result.points.at(-1).pnl});
 const rates=returns(steps);
 if(rates){
  let index=1,peak={index,time:result.from},fall=null;
  for(const [i,rate] of rates.entries()){
   index*=1+rate;
   if(index>=peak.index)peak={index,time:steps[i].to};
   else if(!fall||index/peak.index-1<fall.rate)fall={rate:index/peak.index-1,from:peak.time,to:steps[i].to};
  }
  Object.assign(result,{growth:index-1,fall});
 }
 // A result over a gap of several days is not a day's result.
 const single=steps.filter(s=>s.days===1&&s.to-s.from<=DAY*1.5);
 if(single.length)Object.assign(result,{best:single.reduce((a,b)=>b.pnl>a.pnl?b:a),worst:single.reduce((a,b)=>b.pnl<a.pnl?b:a)});
 return result;
}
module.exports={periodResult,dayResult,gain};
