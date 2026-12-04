import {CORE} from "../linkcore.js?v=0085";
const P=CORE.performance,A=P.admin;
export const displayMetrics=Object.freeze(P.metrics.flatMap(k=>k==="cacheHits"?[A.derivedMetric]:k==="cacheMisses"?[]:[k]));
export function hitRate(metrics={}){const h=Number(metrics.cacheHits?.sum??0),m=Number(metrics.cacheMisses?.sum??0);return Number.isFinite(h)&&Number.isFinite(m)&&h>=0&&m>=0&&h+m>0?100*h/(h+m):null}
export function packetEvents(packet){return displayMetrics.flatMap(k=>{const m=packet.metrics?.[k],v=k===A.derivedMetric?hitRate(packet.metrics):m?.count>0?m.sum/m.count:null;return v!==null&&Number.isFinite(v)?[{key:k,value:v,count:k===A.derivedMetric?Number(packet.metrics?.cacheHits?.sum??0)+Number(packet.metrics?.cacheMisses?.sum??0):m.count,ts:packet.ts}]:[]})}
export function eventWindow(total,top,height,rowHeight=A.rowHeightPx,overscan=A.eventOverscan){const start=Math.min(total,Math.max(0,Math.floor(top/rowHeight)-overscan)),end=Math.min(total,Math.max(start,Math.ceil((top+height)/rowHeight)+overscan));return {start,end,before:start*rowHeight,after:(total-end)*rowHeight}}
