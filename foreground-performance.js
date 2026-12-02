import {CORE} from "./linkcore.js?v=0078";
import {perf} from "./performance-monitor.js?v=0078";
const C=CORE.performance.foreground;
let pressureUntil=0;
export function noteFramePressure(gap,now=performance.now()){if(!Number.isFinite(gap)||gap<C.shortGapMs||gap>C.maxFrameSampleMs)return false;const fresh=now>=pressureUntil;pressureUntil=now+C.shortPressureHoldMs;if(fresh)perf.observe('shortPressureCount',1);return fresh}
export function effectiveRenderLevel(level,now=performance.now()){return now<pressureUntil?Math.max(C.shortPressureMinLevel,level-1):level}
export function sameBranchRows(a,b){return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>{const y=b[i];return x.id===y.id&&x.name===y.name&&x.description===y.description&&x.icon===y.icon&&x.createdAt===y.createdAt&&x.updatedAt===y.updatedAt&&!!x.hasAvatar===!!y.hasAvatar&&!x.avatar&&!y.avatar})}
export class ForegroundGuard {
 constructor(clock=()=>performance.now()){this.clock=clock;this.until=0}
 protect(ms=C.interactionGuardMs){this.until=Math.max(this.until,this.clock()+ms)}
 remaining(){return Math.max(0,this.until-this.clock())}
}
export const foregroundGuard=new ForegroundGuard();
export function finishInteraction(record,chain,outcome='complete'){if(!chain)return;record(outcome==='error'?'error':'ui','mobile_perf_end',{chainId:chain.chainId,operation:chain.event,durationMs:Math.round(performance.now()-chain.start),outcome})}
export function beginInteraction(record,event,guardMs=C.interactionGuardMs){
 foregroundGuard.protect(guardMs);
 const chainId=crypto.randomUUID(),start=performance.now();
 record("ui","mobile_perf_start",{chainId,operation:event});
 return {chainId,start,event};
}
// Two animation callbacks provide a frame-opportunity proxy, not a paint timestamp.
export function observeFrame(record,chain,valid=()=>true){
 requestAnimationFrame(first=>requestAnimationFrame(second=>{
  if(!valid()||document.visibilityState!=="visible")return;
  const gap=second-first,elapsed=performance.now()-chain.start;
  if(gap<C.minFrameSampleMs||gap>C.maxFrameSampleMs||elapsed>C.maxFrameSampleMs)return;
  noteFramePressure(gap);perf.observe("interactionFrameGapMs",gap);perf.observe("interactionFrameFPS",1000/gap);
  record("ui","mobile_perf_frame",{chainId:chain.chainId,operation:chain.event,durationMs:Math.round(elapsed),frameGapMs:Math.round(gap),fps:Math.round(1000/gap)});
 }));
}
export function readRateKBps(bytes,ms){return Number.isFinite(bytes)&&bytes>=0&&Number.isFinite(ms)&&ms>=C.minFrameSampleMs?bytes/1024*1000/ms:null}

// Cooperative slices: budget is checked between rows, not a hard preemption guarantee.
export function frameSlice(level,clock=()=>performance.now()){
 const index=Math.max(0,Math.min(C.frameSliceMs.length-1,Math.trunc(level||1)-1));
 const start=clock();let count=0;
 return {take(){if(count>=C.rowBatchMax[index]||(count>=C.minRowsPerSlice&&clock()-start>=C.frameSliceMs[index]))return false;count++;return true},get count(){return count}};
}
export function prefetchLimit(level,normal){return level<=C.lowLevelMax?Math.min(normal,C.lowLevelPrefetchMax):normal}
