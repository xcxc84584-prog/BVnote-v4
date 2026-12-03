import {CORE} from "./linkcore.js?v=0081";
import {binaryContent} from "./agent-binary.js?v=0081";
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
 if(msg.method==="tools/call"){try{if(!tools.some(t=>t.name===msg.params?.name))throw agentError("invalid_operation");const value=await api.call(msg.params.name,msg.params.arguments);const media=msg.params.name==="read_visual"?binaryContent(value):null;if(media){const meta={name:value.name,mime:value.mime};return ok({content:[{type:"text",text:JSON.stringify(meta)},media.type==="input_image"?{type:"image",mimeType:value.mime,data:value.data}:{type:"resource",resource:{uri:"urn:cluster-note:attachment",mimeType:value.mime,blob:value.data}}]})}return ok({content:[{type:"text",text:JSON.stringify(value)}]})}catch(e){return ok({isError:true,content:[{type:"text",text:safeAgentCode(e)}]})}}
 return bad(-32601,"Method not found");
 };
 return {dispatch,async call(name,args){const r=await dispatch({jsonrpc:"2.0",id:++sequence,method:"tools/call",params:{name,arguments:args}});if(r.error||r.result?.isError)throw agentError(r.result?.content?.[0]?.text||"tool_failed");const value=JSON.parse(r.result.content[0].text),media=r.result.content[1];return media?{...value,data:media.type==="image"?media.data:media.resource.blob}:value}};
}
export async function runAgentTurn({prompt,channel,request,signal,onTool=()=>{},history=[]}){
 if(typeof prompt!=="string"||!prompt.trim()||prompt.length>C.promptChars)throw agentError("invalid_prompt");
 const input=[...history,{role:"user",content:prompt}];let callsTotal=0;
 for(let round=0;round<C.toolRounds;round++){
 checkAbort(signal);if(JSON.stringify(input).length>(input.some(x=>x.type==="function_call_output"&&Array.isArray(x.output))?C.binaryHistoryChars:C.historyChars))throw agentError("context_limit");
 const result=await request(input,signal);checkAbort(signal);if(!Array.isArray(result?.output))throw agentError("invalid_response");
 const calls=result.output.filter(x=>x.type==="function_call");
 if(!calls.length){if(result.status!=="completed")throw agentError("incomplete_response");const text=result.output.flatMap(x=>x.type==="message"&&Array.isArray(x.content)?x.content.filter(c=>c.type==="output_text").map(c=>c.text):[]).join("\n");if(!text.trim())throw agentError("empty_response");return text}
 if((callsTotal+=calls.length)>C.toolCallsMax)throw agentError("tool_limit");
 input.push(...result.output);
 for(const call of calls){checkAbort(signal);let value;onTool(call.name);try{value=await channel.call(call.name,JSON.parse(call.arguments))}catch(e){value={error:safeAgentCode(e)}}checkAbort(signal);let output=JSON.stringify(value);const media=call.name==="read_visual"?binaryContent(value):null;if(media){output=[media]}else if(output.length>C.toolResultChars)output=JSON.stringify({truncated:true,excerpt:output.slice(0,C.toolResultChars-200)});input.push({type:"function_call_output",call_id:call.call_id,output})}
 }throw agentError("tool_round_limit");
}
