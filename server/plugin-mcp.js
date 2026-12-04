import {CORE} from "../linkcore.js";
import {bounded,handleAgentStorage} from "./agent-storage.js";
const P=CORE.agentAPI.pluginMCP,A=CORE.agentAPI;
const schemas={status:{},list:{parentId:{type:"string"},pageSize:{type:"integer"},pageToken:{type:"string"}},metadata:{id:{type:"string"}},read:{id:{type:"string"}}};
const tools=P.operations.map(name=>({name,description:"Read authorized storage: "+name,inputSchema:{type:"object",properties:schemas[name],required:["metadata","read"].includes(name)?["id"]:[],additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false}}));
export async function pluginMcp(req,env,sql,claims){
 const trace=crypto.randomUUID(),start=Date.now();let status=500;
 const reply=(data,s=200)=>{status=s;return Response.json(data,{status:s,headers:{"Cache-Control":"no-store"}})};
 const rpc=(id,result)=>reply({jsonrpc:"2.0",id,result});
 const error=(id,code,message)=>reply({jsonrpc:"2.0",id,error:{code,message}});
 try{
 if(!claims)return reply({error:"unauthorized"},401);
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 let b;try{b=JSON.parse(new TextDecoder().decode(await bounded(req.body,A.maxBodyBytes)))}catch(e){return reply({error:e.status===413?"too_large":"invalid_json"},e.status===413?413:400)}
 if(!b||typeof b!=="object"||Array.isArray(b))return reply({error:"invalid_request"},400);
 const api=new URL(req.url).pathname===P.apiPath;
 const invoke=async(name,args)=>{
 if(!P.operations.includes(name)||!args||typeof args!=="object"||Array.isArray(args))return {error:"invalid_operation"};
 if(Object.keys(args).some(k=>!Object.hasOwn(schemas[name],k)))return {error:"invalid_arguments"};
 const request=new Request(new URL(A.basePath+"/"+name,req.url),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(args)});
 const r=await handleAgentStorage(request,env,sql,claims);return {status:r.status,data:await r.json()};
 };
 if(api){const result=await invoke(b.name,b.arguments??{});return reply(result.data??result,result.status??400)}
 const id=b.id??null;
 if(b.jsonrpc!=="2.0"||typeof b.method!=="string")return error(id,-32600,"Invalid Request");
 if(b.method==="notifications/initialized"&&!Object.hasOwn(b,"id")){status=202;return new Response(null,{status:202})}
 if(b.method==="initialize")return rpc(id,{protocolVersion:P.supportedProtocols.includes(b.params?.protocolVersion)?b.params.protocolVersion:P.protocol,capabilities:{tools:{}},serverInfo:{name:CORE.name,version:CORE.version}});
 if(b.method==="ping")return rpc(id,{});
 if(b.method==="tools/list")return rpc(id,{tools});
 if(b.method==="tools/call"){const result=await invoke(b.params?.name,b.params?.arguments??{});return rpc(id,{content:[{type:"text",text:JSON.stringify(result.data??result)}],isError:!result.status||result.status>=400})}
 return error(id,-32601,"Method not found");
 }finally{console.info(P.events.http,{trace,status,durationMs:Date.now()-start})}
}
