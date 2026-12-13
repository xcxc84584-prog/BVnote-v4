import {CORE} from "../linkcore.js";
import {bounded} from "./agent-storage.js";
const P=CORE.agentAPI.pluginMCP,O=P.oauth,issuer=new URL(P.url).origin;
const json=(body,status=200,headers={})=>Response.json(body,{status,headers:{"Cache-Control":"no-store",...headers}});
const fail=(error,status=400)=>json({error},status);
const random=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
const digest=async v=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v))))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
const safe=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{43}$/.test(v);
const verifier=v=>typeof v==="string"&&/^[A-Za-z0-9._~-]{43,128}$/.test(v);
export const callbackOK=v=>typeof v==="string"&&(v===O.callback||v===O.claudeCallback||/^https:\/\/chatgpt\.com\/connector\/oauth\/[A-Za-z0-9_-]{1,128}$/.test(v));
export const oauthPaths=[O.resourceMetadata,"/.well-known/oauth-protected-resource",O.issuerMetadata,O.authorize,O.register,O.token,O.consent,O.status];
export const challenge=()=>json({error:"unauthorized"},401,{"WWW-Authenticate":'Bearer resource_metadata="'+issuer+O.resourceMetadata+'", scope="'+O.scope+'"'});
export const resourceMetadata=()=>({resource:P.url,authorization_servers:[issuer],scopes_supported:[O.scope],bearer_methods_supported:["header"]});
export const issuerMetadata=()=>({issuer,authorization_endpoint:issuer+O.authorize,token_endpoint:issuer+O.token,registration_endpoint:issuer+O.register,response_types_supported:["code"],grant_types_supported:["authorization_code",O.refreshGrant],token_endpoint_auth_methods_supported:["none"],code_challenge_methods_supported:["S256"],scopes_supported:[O.scope],authorization_response_iss_parameter_supported:true});
async function input(req,form=false){const raw=new TextDecoder().decode(await bounded(req.body,16384));if(form){const p=new URLSearchParams(raw);if([...p.keys()].some(k=>p.getAll(k).length!==1))throw Error("duplicate");return Object.fromEntries(p)}return JSON.parse(raw)}
async function validate(sql,b){if(!safe(b.client_id)||!callbackOK(b.redirect_uri)||b.response_type!=="code"||b.code_challenge_method!=="S256"||!safe(b.code_challenge)||(b.scope&&b.scope!==O.scope)||b.resource&&b.resource!==P.url||typeof b.state!=="string"||b.state.length<1||b.state.length>2048)return false;const [c]=await sql`SELECT id FROM cn_plugin_oauth_clients WHERE id=${b.client_id} AND redirect_uri=${b.redirect_uri}`;return !!c}
export function durationMinutes(v){return v===undefined?O.defaultMinutes:v===null?null:Number.isSafeInteger(v)&&v>=O.minMinutes&&v<=O.maxMinutes?v:undefined}
export function accessLifetime(expiry,now=Date.now()){return expiry==null?O.tokenSeconds:Math.max(0,Math.min(O.tokenSeconds,Math.floor((new Date(expiry).getTime()-now)/1000)))}
export async function pluginOAuth(req,env,sql,{user,sign}){
 const u=new URL(req.url),path=u.pathname,method=req.method,trace=crypto.randomUUID(),start=Date.now();let status=500;
 const out=r=>{status=r.status;return r};
 try{
 if(method==="GET"&&[O.resourceMetadata,"/.well-known/oauth-protected-resource"].includes(path))return out(json(resourceMetadata()));
 if(method==="GET"&&path===O.issuerMetadata)return out(json(issuerMetadata()));
 if(path===O.register&&method==="POST"){
 const b=await input(req);if(!Array.isArray(b?.redirect_uris)||b.redirect_uris.length!==1||!callbackOK(b.redirect_uris[0])||b.token_endpoint_auth_method&&b.token_endpoint_auth_method!=="none"||b.grant_types&&(!Array.isArray(b.grant_types)||!b.grant_types.includes("authorization_code")||b.grant_types.some(x=>!["authorization_code","refresh_token"].includes(x)))||b.response_types&&(!Array.isArray(b.response_types)||b.response_types.some(x=>x!=="code")))return out(fail("invalid_client_metadata"));
 const id=random();await sql`INSERT INTO cn_plugin_oauth_clients(id,redirect_uri) VALUES(${id},${b.redirect_uris[0]})`;return out(json({client_id:id,redirect_uris:b.redirect_uris,token_endpoint_auth_method:"none",grant_types:["authorization_code",O.refreshGrant],response_types:["code"],scope:O.scope},201));
 }
 if(path===O.authorize&&method==="GET"){
 if([...u.searchParams.keys()].some(k=>u.searchParams.getAll(k).length!==1))return out(fail("invalid_request"));
 const b=Object.fromEntries(u.searchParams);if(!await validate(sql,b))return out(fail("invalid_request"));
 const next=new URL(O.consentPage,CORE.auth.appUrl);for(const k of ["client_id","redirect_uri","response_type","code_challenge","code_challenge_method","scope","state","resource"])if(b[k])next.searchParams.set(k,b[k]);
 return out(new Response(null,{status:303,headers:{Location:next.href,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}}));
 }
 if(path===O.consent&&method==="POST"){
 if(!user)return out(fail("unauthorized",401));const b=await input(req);if(!await validate(sql,b))return out(fail("invalid_request"));
 const next=new URL(b.redirect_uri);next.searchParams.set("state",b.state);next.searchParams.set("iss",issuer);
 if(b.approve!==true){next.searchParams.set("error","access_denied");return out(json({redirect:next.href}))}
 const minutes=durationMinutes(b.durationMinutes);if(minutes===undefined)return out(fail("invalid_duration"));
 const [binding]=await sql`SELECT b.folder_id FROM cn_drive_bindings b JOIN cn_drive_credentials d ON d.owner=b.owner WHERE b.owner=${user.sub} AND b.scope='root'`;if(!binding)return out(fail("storage_not_configured",409));
 const permissions=b.permissions??["read"];if(!Array.isArray(permissions)||!permissions.includes("read")||permissions.some(p=>!CORE.agentAPI.permissions.includes(p)&&p!==P.executePermission)||new Set(permissions).size!==permissions.length)return out(fail("invalid_permissions"));
 const code=random();await sql`INSERT INTO cn_plugin_oauth_codes(code_hash,client_id,redirect_uri,challenge,owner,folder_id,expires_at,duration_minutes,permissions) VALUES(${await digest(code)},${b.client_id},${b.redirect_uri},${b.code_challenge},${user.sub},${binding.folder_id},now()+(${O.codeSeconds}*interval '1 second'),${minutes},${JSON.stringify(permissions)}::jsonb)`;next.searchParams.set("code",code);return out(json({redirect:next.href}));
 }
 if(path===O.token&&method==="POST"){
 const b=await input(req,true);if(!safe(b.client_id)||b.resource&&b.resource!==P.url)return out(fail("invalid_grant"));
 const refresh=random(),hash=await digest(refresh);let row;
 if(b.grant_type==="authorization_code"){
 if(!safe(b.code)||!callbackOK(b.redirect_uri)||!verifier(b.code_verifier))return out(fail("invalid_grant"));
 const id=crypto.randomUUID();[row]=await sql`WITH consumed AS (DELETE FROM cn_plugin_oauth_codes WHERE code_hash=${await digest(b.code)} AND client_id=${b.client_id} AND redirect_uri=${b.redirect_uri} AND challenge=${await digest(b.code_verifier)} AND expires_at>now() RETURNING owner,folder_id,duration_minutes,permissions), granted AS (INSERT INTO cn_agent_grants(id,owner,scope,folder_id,permissions,allowall,expires_at) SELECT ${id}::uuid,c.owner,'root',c.folder_id,c.permissions,false,CASE WHEN c.duration_minutes IS NULL THEN NULL ELSE now()+(c.duration_minutes*interval '1 minute') END FROM consumed c JOIN cn_drive_bindings b ON b.owner=c.owner AND b.scope='root' AND b.folder_id=c.folder_id JOIN cn_drive_credentials d ON d.owner=c.owner WHERE (SELECT count(*) FROM cn_agent_grants g WHERE g.owner=c.owner AND g.scope='root' AND (g.expires_at IS NULL OR g.expires_at>now()))<${CORE.agentAPI.maxActiveGrants} RETURNING id,owner,folder_id,expires_at,permissions), saved AS (INSERT INTO cn_plugin_oauth_refresh(token_hash,grant_id,client_id) SELECT ${hash},id,${b.client_id} FROM granted RETURNING grant_id) SELECT g.* FROM granted g JOIN saved s ON s.grant_id=g.id`;
 }else if(b.grant_type===O.refreshGrant){
 if(!safe(b.refresh_token)||b.scope&&b.scope!==O.scope)return out(fail("invalid_grant"));
 const old=await digest(b.refresh_token);
 // Conditional update serializes concurrent refresh requests. Reuse revokes the family.
 [row]=await sql`WITH consumed AS (UPDATE cn_plugin_oauth_refresh r SET used_at=now() FROM cn_agent_grants g,cn_drive_bindings d,cn_drive_credentials c WHERE r.token_hash=${old} AND r.client_id=${b.client_id} AND r.used_at IS NULL AND g.id=r.grant_id AND (g.expires_at IS NULL OR g.expires_at>now()) AND d.owner=g.owner AND d.scope=g.scope AND d.folder_id=g.folder_id AND c.owner=g.owner RETURNING r.grant_id,g.owner,g.folder_id,g.expires_at,g.permissions), saved AS (INSERT INTO cn_plugin_oauth_refresh(token_hash,grant_id,client_id) SELECT ${hash},grant_id,${b.client_id} FROM consumed RETURNING grant_id) SELECT c.grant_id AS id,c.owner,c.folder_id,c.expires_at,c.permissions FROM consumed c JOIN saved s ON s.grant_id=c.grant_id`;
 if(!row){await sql`DELETE FROM cn_agent_grants g USING cn_plugin_oauth_refresh r WHERE r.token_hash=${old} AND r.client_id=${b.client_id} AND r.used_at IS NOT NULL AND g.id=r.grant_id`;return out(fail("invalid_grant"))}
 }else return out(fail("unsupported_grant_type"));
 if(!row)return out(fail("invalid_grant"));const seconds=accessLifetime(row.expires_at);if(!seconds)return out(fail("invalid_grant"));
 const token=await sign({role:"plugin_mcp",aud:P.url,jti:row.id,sub:row.owner,scope:"root",folder:row.folder_id,permissions:row.permissions,allowall:false},seconds);return out(json({access_token:token,refresh_token:refresh,token_type:"Bearer",expires_in:seconds,scope:O.scope}));
 }
 if(path===O.status&&method==="DELETE"){if(!user)return out(fail("unauthorized",401));const b=await input(req);if(b.confirm!==true)return out(fail("confirmation_required",409));await sql`DELETE FROM cn_agent_grants g WHERE g.owner=${user.sub} AND EXISTS(SELECT 1 FROM cn_plugin_oauth_refresh r WHERE r.grant_id=g.id)`;return out(json({ok:true}))}
 if(path===O.status&&method==="GET"){if(!user)return out(fail("unauthorized",401));const [r]=await sql`SELECT EXISTS(SELECT 1 FROM cn_drive_bindings b JOIN cn_drive_credentials d ON d.owner=b.owner WHERE b.owner=${user.sub} AND b.scope='root') AS ready`;const grants=await sql`SELECT DISTINCT g.id,g.expires_at,g.created_at,g.permissions FROM cn_agent_grants g JOIN cn_plugin_oauth_refresh t ON t.grant_id=g.id JOIN cn_drive_bindings b ON b.owner=g.owner AND b.scope=g.scope AND b.folder_id=g.folder_id JOIN cn_drive_credentials d ON d.owner=g.owner WHERE g.owner=${user.sub} AND (g.expires_at IS NULL OR g.expires_at>now()) ORDER BY g.created_at DESC`;return out(json({storageReady:!!r?.ready,oauthReady:true,grants}))}
 return out(fail("method_not_allowed",405));
 }catch(e){return out(fail(e?.code==="42P01"?"schema_not_ready":"oauth_request_failed",e?.code==="42P01"?503:400))}finally{console.info("plugin_oauth_http",{trace,path,status,durationMs:Date.now()-start})}
}
