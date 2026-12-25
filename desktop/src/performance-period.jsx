// The result of the chosen period in the Performance tab: profit or loss, the return, a chart and each asset's part.
import React from 'react';
import {ResponsiveContainer,AreaChart,Area,CartesianGrid,ReferenceLine,Tooltip,XAxis,YAxis} from 'recharts';
import {t as tr,label,dateLabel,getLocale} from './i18n';
import './performance-period.css';
// The daily log uses UTC days, so a close is named by its UTC date here too.
const day=time=>dateLabel(new Date(time).toISOString().slice(0,10));
const percent=rate=>new Intl.NumberFormat(getLocale(),{minimumFractionDigits:2,maximumFractionDigits:2,signDisplay:'exceptZero'}).format(rate*100)+'%';
const tone=value=>value>0?'up':value<0?'down':undefined;
function Fact({name,value,change,note}){return <div><small>{name}</small><strong className={tone(change)}>{value}</strong>{note&&<small>{note}</small>}</div>;}

// Assets by the reason they have no result. A wallet can hold many tokens without a price.
function byReason(assets){
 const reasons=new Map();
 for(const a of assets)for(const issue of a.issues)reasons.set(issue,[...(reasons.get(issue)||[]),tr(a.name)]);
 return [...reasons].map(([issue,names])=>[issue,names.slice(0,8).join(', ')+(names.length>8?' +'+(names.length-8):'')]);
}
// What the result does not count: assets, and the first or the last day when it had a gap.
function LeftOut({assets,days=[]}){
 return <>{byReason(assets).map(([issue,names])=><p key={issue}><strong>{label(issue)}</strong>{names}</p>)}
  {days.map(d=><p key={d.day}><strong>{label(dateLabel(d.day))}</strong>{byReason(d.assets).map(([issue,names])=>tr(issue)+' ('+names+')').join(', ')}</p>)}</>;
}

function ResultChart({points,money,hidden}){
 const years=points.at(-1).time-points[0].time>300*86400000,tick={fontSize:11,fill:'var(--muted)'};
 const date=time=>new Date(time).toLocaleDateString(getLocale(),{timeZone:'UTC',month:'short',...(years?{year:'2-digit'}:{day:'numeric'})});
 return <figure className="period-chart"><figcaption>{tr('Profit / loss since the start of the period')}</figcaption><div><ResponsiveContainer width="100%" height="100%"><AreaChart data={points} margin={{top:10,right:4,left:12,bottom:0}}>
  <CartesianGrid vertical={false} stroke="var(--border)"/>
  <XAxis dataKey="time" type="number" scale="time" domain={['dataMin','dataMax']} ticks={points.map(p=>p.time)} interval="preserveStartEnd" minTickGap={45} axisLine={false} tickLine={false} tick={tick} tickFormatter={date}/>
  <YAxis hide={hidden} orientation="right" width={62} axisLine={false} tickLine={false} tick={tick} tickFormatter={value=>new Intl.NumberFormat(getLocale(),{notation:'compact',maximumSignificantDigits:3}).format(value)}/>
  <ReferenceLine y={0} stroke="var(--quiet)"/>
  <Tooltip cursor={{stroke:'var(--quiet)'}} content={({active,payload})=>active&&payload?.length?<div className="chart-tooltip"><small>{day(payload[0].payload.time)}</small><strong>{money(payload[0].value)}</strong></div>:null}/>
  <Area type="linear" dataKey="pnl" baseValue={0} stroke="var(--yellow)" strokeWidth={2} fill="var(--yellow)" fillOpacity={.1} activeDot={{r:4,fill:'var(--yellow)',stroke:'var(--panel)',strokeWidth:2}} isAnimationActive={false}/>
 </AreaChart></ResponsiveContainer></div></figure>;
}

export function PeriodResult({result,single,money,hidden}){
 const {assets,counted,growth,fall,best,worst,skipped}=result,out=assets.filter(a=>!a.counted),rate=value=>value==null?'—':hidden?'••':percent(value);
 if(!counted)return <div className="period-result period-left-out"><h3>{tr('No result for this period')}</h3><LeftOut assets={out}/></div>;
 return <div className="period-result">
  <p className="period-window">{label('Observed period')}{day(result.from)} → {day(result.to)}</p>
  <div className="investment-facts">
   <Fact name={tr('Profit / loss')} value={money(result.pnl)} change={result.pnl} note={out.length>0&&counted+'/'+assets.length+' '+tr('assets')}/>
   <Fact name={tr('Time-weighted return')} value={rate(growth)} change={growth}/>
   <Fact name={tr('Maximum drawdown')} value={rate(growth==null?null:fall?fall.rate:0)} change={fall?.rate} note={fall?day(fall.from)+' → '+day(fall.to):growth!=null&&tr('No fall between closes')}/>
   <Fact name={tr('Net money flows')} value={money(result.flow)}/>
   <Fact name={tr('Best day')} value={money(best?.pnl)} change={best?.pnl} note={best&&dateLabel(best.day)}/>
   <Fact name={tr('Worst day')} value={money(worst?.pnl)} change={worst?.pnl} note={worst&&dateLabel(worst.day)}/>
   <Fact name={tr('Opening value')} value={money(result.opening)}/>
   <Fact name={tr('Closing value')} value={money(result.closing)}/>
  </div>
  {out.length+skipped.length>0&&<div className="period-left-out"><h3>{tr('Left out of this result')}</h3><LeftOut assets={out} days={skipped}/></div>}
  {result.points.length>2&&<ResultChart points={result.points} money={money} hidden={hidden}/>}
  {!single&&<details className="period-assets" open={assets.length<=8}><summary>{tr('Asset breakdown')}</summary><div className="table-wrap"><table><thead><tr><th>{tr('Asset')}</th><th>{tr('Opening value')}</th><th>{tr('Closing value')}</th><th>{tr('Net money flows')}</th><th>{tr('Profit / loss')}</th></tr></thead><tbody>{assets.map(a=><tr key={a.key}><td><strong>{tr(a.name)}</strong><small>{a.sources.map(source=>tr(source)).join(' · ')}</small></td><td>{money(a.opening)}</td><td>{money(a.closing)}</td><td>{money(a.flow)}</td><td><strong className={tone(a.pnl)}>{money(a.pnl)}</strong>{a.issues.map(x=><small key={x} className="down">{tr(x)}</small>)}</td></tr>)}</tbody></table></div></details>}
  <p className="period-method">{tr('The return links the results between closes, so money you add or take out is not a gain or a loss. Money added between two closes counts from the first of them, so after several days without a close a large deposit brings the return closer to zero. The maximum drawdown is the largest fall of this return between two closes. A close with a missing price or a late balance is skipped, and the next complete one is used. At the start or the end of the period, that day is left out instead. The return is not annualised.')}</p>
 </div>;
}
