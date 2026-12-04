import {CORE} from "../linkcore.js";
import {bounded,handleAgentStorage} from "./agent-storage.js";
import {handleTransfer} from "./agent-transfer.js";
const P=CORE.agentAPI.pluginMCP,A=CORE.agentAPI;
const str={type:"string"},bool={type:"boolean"};
const schemas={status:{},list:{parentId:str,pageSize:{type:"integer"},pageToken:str},metadata:{id:str},read:{id:str},create:{parentId:str,name:str,content:str},write:{id:str,content:str},mkdir:{parentId:str,name:str},trash:{id:str,confirm:bool},download_chunk:{id:str,offset:{type:"integer"},length:{type:"integer"},version:str},upload_start:{parentId:str,name:str,total:{type:"integer"}},upload_status:{session:str},upload_chunk:{session:str,offset:{type:"integer"},content:str}};
const required={metadata:["id"],read:["id"],create:["name","content"],write:["id","content"],mkdir:["name"],trash:["id","confirm"],download_chunk:["id","offset","version"],upload_start:["name","total"],upload_status:["session"],upload_chunk:["session","offset","content"]};
export const permittedTools=claims=>Object.keys(schemas).filter(name=>claims?.permissions?.includes(A.operations[name])).map(name=>({name,description:"Authorized storage: "+name+(["create","write"].includes(name)?" (base64 file content)":""),inputSchema:{type:"object",properties:schemas[name],required:required[name]??[],additionalProperties:false},annotations:{readOnlyHint:A.operations[name]==="read",destructiveHint:["write","trash"].includes(name)}}));
export async function pluginMcp(req,env,sql,claims){
 const trace=crypto.randomUUID(),start=Date.now();let status=500;
 const reply=(data,s=200)=>{status=s;return Response.json(data,{status:s,headers:{"Cache-Control":"no-store"}})};
 const rpc=(id,result)=>reply({jsonrpc:"2.0",id,result});
 const error=(id,code,message)=>reply({jsonrpc:"2.0",id,error:{code,message}});
 try{
 if(!claims)return reply({error:"unauthorized"},401);
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
 let b;try{b=JSON.parse(new TextDecoder().decode(await bounded(req.body,Math.ceil(A.chunkBytes/3)*4+A.maxBodyBytes)))}catch(e){return reply({error:e.status===413?"too_large":"invalid_json"},e.status===413?413:400)}
 if(!b||typeof b!=="object"||Array.isArray(b))return reply({error:"invalid_request"},400);
 const api=new URL(req.url).pathname===P.apiPath;
 const invoke=async(name,args)=>{
 if(!Object.hasOwn(schemas,name)||!args||typeof args!=="object"||Array.isArray(args))return {error:"invalid_operation"};
 if(!claims.permissions?.includes(A.operations[name]))return {status:403,data:{error:"forbidden"}};
 if(Object.keys(args).some(k=>!Object.hasOwn(schemas[name],k)||(schemas[name][k].type==="integer"?!Number.isSafeInteger(args[k]):typeof args[k]!==schemas[name][k].type))||(required[name]??[]).some(k=>!Object.hasOwn(args,k))||(name==="trash"&&args.confirm!==true))return {error:"invalid_arguments"};
 const request=new Request(new URL(A.basePath+"/"+name,req.url),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(args)});
 const r=A.transferOperations.includes(name)?await handleTransfer(request,env,sql,claims,name):await handleAgentStorage(request,env,sql,claims);return {status:r.status,data:await r.json()};
 };
 if(api){const result=await invoke(b.name,b.arguments??{});return reply(result.data??result,result.status??400)}
 const id=b.id??null;
 if(b.jsonrpc!=="2.0"||typeof b.method!=="string")return error(id,-32600,"Invalid Request");
 if(b.method==="notifications/initialized"&&!Object.hasOwn(b,"id")){status=202;return new Response(null,{status:202})}
 if(b.method==="initialize")return rpc(id,{protocolVersion:P.supportedProtocols.includes(b.params?.protocolVersion)?b.params.protocolVersion:P.protocol,capabilities:{tools:{}},serverInfo:{name:CORE.name,version:CORE.version}});
 if(b.method==="ping")return rpc(id,{});
 if(b.method==="tools/list")return rpc(id,{tools:permittedTools(claims)});
 if(b.method==="tools/call"){const result=await invoke(b.params?.name,b.params?.arguments??{});const data=result.data??result;const isError=!result.status||result.status>=400;const structuredContent=!isError&&typeof data.content==="string"?{...data,contentBase64:data.content}:data;return rpc(id,{content:[{type:"text",text:JSON.stringify(structuredContent)}],structuredContent,isError})}
 return error(id,-32601,"Method not found");
 }finally{console.info(P.events.http,{trace,status,durationMs:Date.now()-start})}
}
