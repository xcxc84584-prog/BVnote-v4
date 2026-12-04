import {createServer} from "node:http";
import {timingSafeEqual} from "node:crypto";
import {CORE} from "../linkcore.js";
const C=CORE.agentAPI.permissionPolicy;
export function createPathControlServer({control,token,port=0,record=()=>{}}){
 if(typeof token!=="string"||! /^[a-f0-9]{64}$/.test(token))throw Error("invalid_control_token");
 const origin=CORE.agentAPI.localPS.origin,expected=Buffer.from("Bearer "+token);
 const server=createServer(async(req,res)=>{
 const started=performance.now();let status=500;
 const reply=(s,b)=>{status=s;res.writeHead(s,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(b===undefined?"":JSON.stringify(b))};
 try{
 if(req.headers.origin!==origin||req.headers.host!=="127.0.0.1:"+server.address()?.port)return reply(403,{error:"forbidden"});
 res.setHeader("Access-Control-Allow-Origin",origin);res.setHeader("Vary","Origin");res.setHeader("Access-Control-Allow-Headers","Authorization, Content-Type");res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");res.setHeader("Access-Control-Allow-Private-Network","true");
 if(req.method==="OPTIONS")return reply(204);
 const supplied=Buffer.from(req.headers.authorization||"");if(req.method!=="POST"||supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return reply(403,{error:"forbidden"});
 let n=0;const chunks=[];for await(const chunk of req){n+=chunk.length;if(n>C.maxBodyBytes)return reply(413,{error:"too_large"});chunks.push(chunk)}
 const b=JSON.parse(Buffer.concat(chunks).toString("utf8"));
 if(req.url==="/v1/control/sync")return reply(200,control.sync(b));
 if(req.url==="/v1/control/list")return reply(200,{requests:control.list()});
 if(req.url==="/v1/control/decide")return reply(control.decide(b.id,b.approved)?200:409,{});
 if(req.url==="/v1/control/disconnect"){control.disconnect();return reply(200,{ok:true})}
 return reply(404,{error:"not_found"});
 }catch(e){return reply(400,{error:typeof e.code==="string"?e.code:"invalid_request"})}
 finally{try{record({event:"path_control_http",status,durationMs:Math.round(performance.now()-started),ok:status<400})}catch{}}
 });
 server.on("close",()=>control.disconnect());server.requestTimeout=C.timeoutMs;server.listen(port,"127.0.0.1");return server;
}
