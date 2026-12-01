import {CORE} from "./linkcore.js?v=0070";
import {perf} from "./performance-monitor.js?v=0070";
const C=CORE.performance.foreground;
export class ForegroundGuard {
 constructor(clock=()=>performance.now()){this.clock=clock;this.until=0}
 protect(ms=C.interactionGuardMs){this.until=Math.max(this.until,this.clock()+ms)}
 remaining(){return Math.max(0,this.until-this.clock())}
}
export const foregroundGuard=new ForegroundGuard();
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
  perf.observe("interactionFrameGapMs",gap);perf.observe("interactionFrameFPS",1000/gap);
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
