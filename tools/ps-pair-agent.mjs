// Single-port Windows pairing, user control and scoped file gateway.
import {createServer} from "node:http";
import {createHmac,randomBytes,randomUUID,timingSafeEqual} from "node:crypto";
import {readFileSync,writeFileSync,unlinkSync,existsSync} from "node:fs";
import {fileURLToPath,pathToFileURL} from "node:url";
import {dirname,join,resolve} from "node:path";
import {spawnSync} from "node:child_process";
export function createPairServer({config,token,deviceId,psVersion,control=null,api=null,operationToken=null,record=()=>{}}){
 const C=config,expected=Buffer.from("Bearer "+token),operationExpected=operationToken?Buffer.from("Bearer "+operationToken):null,hex=(v,n)=>typeof v==="string"&&v.length===n*2&&/^[a-f0-9]+$/.test(v);
 if(!hex(token,C.tokenBytes)||!Number.isInteger(C.port)||C.port<C.minPort||C.port>C.maxPort||C.blockedPorts?.includes(C.port)||C.host!=="127.0.0.1")throw Error("invalid_config");
 const server=createServer({maxHeaderSize:C.maxBodyBytes},async(req,res)=>{
  const started=performance.now();let status=500,bytesIn=0,bytesOut=0;const trace=randomUUID();
  const hostOK=req.headers.host===C.host+":"+server.address()?.port,allowed=req.headers.origin===C.origin&&hostOK;
  const operation=!!api&&!!operationExpected&&hostOK&&!req.headers.origin&&["/mcp","/v1/call","/v1/read"].includes(req.url);
  if(allowed){res.setHeader("Access-Control-Allow-Origin",C.origin);res.setHeader("Vary","Origin");res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");res.setHeader("Access-Control-Allow-Headers","Content-Type, Authorization");if(req.headers["access-control-request-private-network"]==="true")res.setHeader("Access-Control-Allow-Private-Network","true")}
  const reply=(s,obj)=>{status=s;const text=obj===undefined?"":JSON.stringify(obj);bytesOut=Buffer.byteLength(text);res.writeHead(s,{"Content-Type":"application/json","Cache-Control":"no-store","Content-Length":bytesOut,"X-Content-Type-Options":"nosniff"});res.end(text)};
  try{
   if(!allowed&&!operation)return reply(403,{error:"forbidden"});
   const action=req.url?.startsWith("/v1/control/")?req.url.slice("/v1/control/".length):null;if(!operation&&req.url!==C.path&&(!control||!["sync","list","decide","disconnect"].includes(action)))return reply(404,{error:"not_found"});
   if(req.method==="OPTIONS")return reply(204);
   if(req.method!=="POST"||!/^application\/json(?:;|$)/i.test(req.headers["content-type"]||""))return reply(405,{error:"method_not_allowed"});
   const limit=operation?api.maxBodyBytes:action?control.maxBodyBytes:C.maxBodyBytes;if(action||operation){const a=Buffer.from(req.headers.authorization||""),want=operation?operationExpected:expected;if(a.length!==want.length||!timingSafeEqual(a,want))return reply(403,{error:"forbidden"})}
   if(Number(req.headers["content-length"])>limit)return reply(413,{error:"too_large"});
   const chunks=[];for await(const chunk of req){bytesIn+=chunk.length;if(bytesIn>limit){reply(413,{error:"too_large"});return}chunks.push(chunk)}
   let value;try{value=JSON.parse(Buffer.concat(chunks).toString("utf8"))}catch{return reply(400,{error:"invalid_json"})}
   if(operation){try{if(req.url==="/mcp"){const result=await api.dispatch(value);return result===null?reply(202):reply(200,result)}const tool=api.tools.find(t=>t.name===value.operation);if(!tool||req.url==="/v1/read"&&tool.annotations?.readOnlyHint!==true)return reply(403,{error:"forbidden"});return reply(200,await api.call(value.operation,value.arguments))}catch(e){return reply(400,{error:typeof e.code==="string"&&/^[a-zA-Z0-9_]+$/.test(e.code)?e.code:"operation_failed"})}}
   if(action){try{if(action==="sync")return reply(200,control.sync(value));if(action==="list")return reply(200,{requests:control.list()});if(action==="decide")return reply(control.decide(value.id,value.approved)?200:409,{});control.disconnect();return reply(200,{ok:true})}catch{return reply(400,{error:"control_failed"})}}
   if(!value||Object.keys(value).length!==1||!hex(value.nonce,C.nonceBytes))return reply(400,{error:"invalid_nonce"});
   const meta={protocol:C.protocol,nonce:value.nonce,deviceId,version:C.version,psVersion,port:server.address().port};
   const proof=createHmac("sha256",Buffer.from(token,"hex")).update(JSON.stringify(Object.values(meta))).digest("hex");
   const controlReady=!!control;const capabilityProof=createHmac("sha256",Buffer.from(token,"hex")).update(JSON.stringify([...Object.values(meta),controlReady])).digest("hex");return reply(200,{...meta,proof,controlReady,capabilityProof,executionReady:false,trace});
  }catch{if(!res.headersSent)reply(500,{error:"pair_failed"})}
  finally{const ms=Math.round(performance.now()-started);record({kind:status<400?"http":"error",event:"local_ps_http",trace,status,ok:status<400,durationMs:ms,bytesIn,bytesOut,KBps:ms>0?Math.round((bytesIn+bytesOut)/1024*1000/ms):null})}
 });
 server.requestTimeout=C.timeoutMs;server.headersTimeout=C.timeoutMs;server.keepAliveTimeout=1000;server.maxRequestsPerSocket=8;
 return server;
}
async function main(){
 if(process.platform!=="win32")throw Error("windows_required");
 const dir=dirname(fileURLToPath(import.meta.url)),cfg=JSON.parse(readFileSync(join(dir,"config.json"),"utf8")),C=cfg.config,T=cfg.text;
 const lock=join(dir,"running.lock"),stop=join(dir,"stop.request");
 const clean=()=>{try{unlinkSync(lock)}catch{}try{unlinkSync(stop)}catch{}};
 writeFileSync(lock,String(process.pid),{flag:"wx"});
 try{
  try{unlinkSync(stop)}catch{}
  const ps=join(process.env.SystemRoot||"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe");
  const p=spawnSync(ps,["-NoProfile","-NonInteractive","-Command","$PSVersionTable.PSVersion.ToString()"],{encoding:"utf8",timeout:C.timeoutMs,windowsHide:true});
  const psVersion=p.stdout?.trim();if(p.status!==0||! /^\d+(?:\.\d+){1,3}$/.test(psVersion||""))throw Error("powershell_unavailable");
  const token=randomBytes(C.tokenBytes).toString("hex"),deviceId=cfg.deviceId;
  const record=e=>process.stderr.write(JSON.stringify(e)+"\n");
  let control=null,api=null,operationToken=null;
  if(C.managedModules===true){
   const {createPathControl}=await import("./tools/path-control.mjs");
   const {createAuthorizedPathAPI}=await import("./tools/authorized-path-api.mjs");
   const {CORE}=await import("./linkcore.js");
   let bound=null;
   control={maxBodyBytes:CORE.agentAPI.permissionPolicy.maxBodyBytes,sync(b){if(!bound){if(typeof b.owner!=="string"||typeof b.scope!=="string")throw Error("invalid_context");const candidate=createPathControl({owner:b.owner,scope:b.scope,record});const result=candidate.sync(b);bound=candidate;return result}return bound.sync(b)},list:()=>bound?.list()||[],decide:(id,ok)=>bound?.decide(id,ok)||false,disconnect(){bound?.disconnect();bound=null}};
   const coreAPI=createAuthorizedPathAPI({loadPolicy:()=>bound?.loadPolicy()||{enabled:false,rules:[]},approve:r=>bound?.approve(r)||false,protectedPaths:[dir],record});
   const {createMcpChannel}=await import("./agent-channel.js");
   const diagnostics=[{name:"local_status",description:"Local Agent capability status; no command execution",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false}},{name:"ps_version",description:"Return the locally verified Windows PowerShell version",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false}}];
   const tools=[...coreAPI.tools,...diagnostics];
   const call=async(name,args={})=>{if(!diagnostics.some(t=>t.name===name))return coreAPI.call(name,args);if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).length)throw Object.assign(Error("invalid_arguments"),{code:"invalid_arguments"});return name==="ps_version"?{ok:true,version:psVersion}:{ok:true,version:CORE.version,psVersion,executionReady:false,storageReady:!!bound,tools:tools.map(t=>t.name)}};
   api={...coreAPI,tools,call,maxBodyBytes:CORE.agentAPI.ai.localRequestBytes,dispatch:createMcpChannel({call},tools).dispatch};
   operationToken=token;
  }
  const server=createPairServer({config:C,token,deviceId,psVersion,control,api,operationToken,record});
  let timer;const shutdown=()=>{clearInterval(timer);control?.disconnect();server.closeAllConnections();server.close(async()=>{await api?.close();clean();process.exit(0)})};
  server.once("error",()=>{clearInterval(timer);clean();console.error(T.portUnavailable);process.exitCode=1});
  server.listen({host:C.host,port:C.port,exclusive:true},()=>{console.log(T.ready+"\nPORT: "+C.port+"\nTOKEN: "+token+"\n"+T.returnPage+"\n"+T.keepOpen);timer=setInterval(()=>{if(existsSync(stop))shutdown()},500);});
  process.once("SIGINT",shutdown);process.once("SIGTERM",shutdown);process.once("exit",clean);
 }catch(e){clean();throw e}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){main().catch(e=>{console.error("Local Agent: "+(e.code==="EEXIST"?"already_running_or_stale_lock":"setup_failed"));process.exitCode=1})}
