// Workspace calls use only injected capabilities; credentials remain in the provider.
import {CORE} from "../linkcore.js?v=0111";
import {beginInteraction,finishInteraction,observeFrame} from "../foreground-performance.js?v=0111";
import {perf} from "../performance-monitor.js?v=0111";
const C=CORE.agentAPI.workspaceUI;
export function createLinker({request,record,valid}){
 return Object.freeze({async request(method,args={}){
  if(!valid()||!Object.hasOwn(C.methods,method))throw Error("workspace_unavailable");
  const chain=beginInteraction(record,C.events.action);let ok=false;
  try{const result=await request(method,args,chain.chainId);if(!valid())throw Error("context_changed");ok=true;return result}
  finally{const durationMs=Math.round(performance.now()-chain.start);record(ok?"storage":"error",C.events.action,{operation:method,chainId:chain.chainId,ok,durationMs});perf.observe("agentHttpLatencyMs",durationMs);finishInteraction(record,chain,ok?"complete":"error");if(ok)observeFrame(record,chain,valid)}
 }});
}
