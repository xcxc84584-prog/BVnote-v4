import {CORE} from "./linkcore.js?v=0121";
import {beginInteraction,finishInteraction,observeFrame,readRateKBps} from "./foreground-performance.js?v=0121";
const E=CORE.storageProvider.events;
export const validStorageUUID=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function storageChain(record,provider){const chain=beginInteraction(record,E.select);record("storage",E.select,{chainId:chain.chainId,operation:provider});return chain}
export async function storageStage(record,chain,event,fn){chain?.task?.check();chain?.onStorageStage?.(event,"start",false);const start=performance.now();let ok=false;try{const value=await fn();chain?.task?.check();ok=true;return value}finally{record("storage",event,{chainId:chain?.chainId,durationMs:Math.round(performance.now()-start),ok});chain?.onStorageStage?.(event,"end",ok)}}
export function endStorageChain(record,chain,outcome,valid=()=>true){if(outcome==="complete"){record("storage",E.ready,{chainId:chain.chainId,ok:true,durationMs:Math.round(performance.now()-chain.start)});if(typeof requestAnimationFrame==="function")observeFrame(record,chain,valid)}finishInteraction(record,chain,outcome)}
export function transportMetrics(bytesIn,bytesOut,durationMs){const rate=readRateKBps(bytesIn+bytesOut,durationMs);return {bytesIn,bytesOut,durationMs:Math.round(durationMs),...(rate===null?{}:{KBps:Math.round(rate)})}}
