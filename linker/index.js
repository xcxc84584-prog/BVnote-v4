// Workspace calls use only injected capabilities; credentials remain in the provider.
import {CORE} from "../linkcore.js?v=0128";
import {beginInteraction,finishInteraction,observeFrame} from "../foreground-performance.js?v=0128";
import {perf} from "../performance-monitor.js?v=0128";
const C=CORE.agentAPI.workspaceUI;
export function createLinker({request,record,valid}){
 return Object.freeze({async request(method,args={},interaction=null){
  if(!valid()||!Object.hasOwn(C.methods,method))throw Error("workspace_unavailable");
  const measured=![ "local.status","root.changes","file.stat","file.read","file.list","terminal.output","terminal.input","terminal.resize" ].includes(method);const chain=interaction??(measured?beginInteraction(record,C.events.action,method==="terminal.output"?0:undefined):{chainId:crypto.randomUUID(),start:performance.now()});let ok=false;
  try{const result=await request(method,args,chain.chainId);if(!valid())throw Error("context_changed");ok=true;return result}
  finally{const durationMs=Math.round(performance.now()-chain.start);record(ok?"storage":"error",C.events.action,{operation:method,chainId:chain.chainId,ok,durationMs});if(method!=="root.changes")perf.observe("agentHttpLatencyMs",durationMs);if(measured){finishInteraction(record,chain,ok?"complete":"error");if(ok&&method!=="terminal.output")observeFrame(record,chain,valid)}}
 }});
}
