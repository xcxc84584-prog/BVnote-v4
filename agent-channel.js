import {CORE} from "./linkcore.js?v=0093";
import {autonomyPolicy,createLoopGuard} from "./agent-autonomy.js?v=0093";
import {binaryContent} from "./agent-binary.js?v=0093";
const C=CORE.agentAPI.ai;
export const agentError=code=>Object.assign(new Error(code),{code});
export const safeAgentCode=e=>typeof e?.code==="string"&&/^[a-zA-Z0-9_]{1,64}$/.test(e.code)?e.code:"operation_failed";
export function checkAbort(signal){if(signal?.aborted)throw agentError("cancelled")}
export function createMcpChannel(api,tools){
 let sequence=0;
 const dispatch=async msg=>{
 if(!msg||msg.jsonrpc!=="2.0"||typeof msg.method!=="string")return {jsonrpc:"2.0",id:msg?.id??null,error:{code:-32600,message:"Invalid Request"}};
 if(!Object.hasOwn(msg,"id"))return null;
 const ok=result=>({jsonrpc:"2.0",id:msg.id,result}),bad=(code,message)=>({jsonrpc:"2.0",id:msg.id,error:{code,message}});
 if(msg.method==="initialize")return ok({protocolVersion:["2024-11-05","2025-03-26","2025-06-18",C.protocol].includes(msg.params?.protocolVersion)?msg.params.protocolVersion:C.protocol,capabilities:{tools:{listChanged:false}},serverInfo:{name:"cluster-note-agent",version:CORE.version}});
 if(msg.method==="ping")return ok({});
 if(msg.method==="tools/list")return ok({tools:tools.map(t=>({...t,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false,...t.annotations}}))});
 if(msg.method==="tools/call"){try{if(!tools.some(t=>t.name===msg.params?.name))throw agentError("invalid_operation");const value=await api.call(msg.params.name,msg.params.arguments);const media=msg.params.name==="read_visual"?binaryContent(value):null;if(media){const meta={name:value.name,mime:value.mime};return ok({content:[{type:"text",text:JSON.stringify(meta)},media.type==="input_image"?{type:"image",mimeType:value.mime,data:value.data}:{type:"resource",resource:{uri:"urn:cluster-note:attachment",mimeType:value.mime,blob:value.data}}]})}const structuredContent=value&&typeof value==="object"&&!Array.isArray(value)?value:{value};return ok({content:[{type:"text",text:JSON.stringify(value)}],structuredContent,isError:false})}catch(e){return ok({isError:true,structuredContent:{error:safeAgentCode(e)},content:[{type:"text",text:safeAgentCode(e)}]})}}
 return bad(-32601,"Method not found");
 };
 return {dispatch,async call(name,args){const r=await dispatch({jsonrpc:"2.0",id:++sequence,method:"tools/call",params:{name,arguments:args}});if(r.error||r.result?.isError)throw agentError(r.result?.content?.[0]?.text||"tool_failed");const value=JSON.parse(r.result.content[0].text),media=r.result.content[1];return media?{...value,data:media.type==="image"?media.data:media.resource.blob}:value}};
}
export async function runAgentTurn({prompt,channel,request,signal,onTool=()=>{},history=[],level=CORE.agentAPI.autonomy.defaultLevel,onEvent=()=>{},clock=()=>performance.now()}){
 if(typeof prompt!=="string"||!prompt.trim()||prompt.length>C.promptChars)throw agentError("invalid_prompt");
 const policy=autonomyPolicy(level),guard=createLoopGuard(policy),started=clock(),input=[...history,{role:"user",content:prompt}];let callsTotal=0,round=0,reason=null;
 const event=(name,extra={})=>onEvent(name,{round,calls:callsTotal,...extra});
 const checkContext=()=>{if(JSON.stringify(input).length>(input.some(x=>x.type==="function_call_output"&&Array.isArray(x.output))?C.binaryHistoryChars:C.historyChars))throw agentError("context_limit")};
 const extract=result=>{if(result.status!=="completed")throw agentError("incomplete_response");const text=result.output.flatMap(x=>x.type==="message"&&Array.isArray(x.content)?x.content.filter(c=>c.type==="output_text").map(c=>c.text):[]).join("\n");if(!text.trim())throw agentError("empty_response");return text};
 const ask=async(finalize=false)=>{checkAbort(signal);checkContext();event("ai_round_start",{finalize,ok:true});const result=await request(input,signal,{finalize,round,level:policy.level});checkAbort(signal);if(!Array.isArray(result?.output))throw agentError("invalid_response");return result};
 while(true){
  if(policy.rounds!==null&&round>=policy.rounds){reason="tool_round_limit";break}
  if(policy.calls!==null&&callsTotal>=policy.calls){reason="tool_limit";break}
  if(policy.turnMs!==null&&round>0&&clock()-started>=policy.turnMs-CORE.agentAPI.autonomy.finalizeReserveMs){reason="turn_budget";break}
  round++;const result=await ask(),calls=result.output.filter(x=>x.type==="function_call");
  if(!calls.length)return extract(result);
  input.push(...result.output);
  for(const call of calls){
   checkAbort(signal);let value,args,ok=false;const start=clock();
   if(reason||policy.calls!==null&&callsTotal>=policy.calls){reason=reason||"tool_limit";value={error:reason}}
   else{callsTotal++;onTool(call.name);try{args=JSON.parse(call.arguments);value=await channel.call(call.name,args);ok=true}catch(e){value={error:safeAgentCode(e)}}checkAbort(signal);
    if(guard.observe(call.name,args,value))reason="loop_detected";
   }
   let output=JSON.stringify(value??null);const media=call.name==="read_visual"?binaryContent(value):null,bytes=new TextEncoder().encode(output).length,ms=Math.max(0,Math.round(clock()-start));
   if(media)output=[media];else if(output.length>C.toolResultChars)output=JSON.stringify({truncated:true,excerpt:output.slice(0,C.toolResultChars-200)});
   input.push({type:"function_call_output",call_id:call.call_id,output});event("ai_tool_result",{ok,durationMs:ms,KBps:ms>0?Math.round(bytes/1024*1000/ms):undefined,reason:ok?undefined:value?.error});
  }
  if(reason)break;
 }
 event("ai_limit_reached",{reason,ok:true});
 round++;const final=await ask(true);if(final.output.some(x=>x.type==="function_call"))throw agentError("unexpected_final_tool");return extract(final);
}
