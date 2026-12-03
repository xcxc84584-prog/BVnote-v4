import {CORE} from "../linkcore.js";
import {accessToken} from "./drive-oauth.js";
import {bounded} from "./agent-storage.js";
const C=CORE.storageProvider.sync,A=CORE.agentAPI;
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
export async function handleDriveChanges(req,env,sql,c,{fetcher=fetch,refresh=accessToken}={}){
 const started=Date.now();let ok=false,status=503;
 try{let body;try{body=JSON.parse(new TextDecoder().decode(await bounded(req.body,A.maxBodyBytes)))}catch{return json({ok:false,error:"invalid_request"},status=400)}
  const cursor=body?.cursor;if(!body||typeof body!=="object"||Array.isArray(body)||cursor!==undefined&&(typeof cursor!=="string"||!cursor||cursor.length>C.maxCursorLength))return json({ok:false,error:"invalid_cursor"},status=400);
  const [binding]=await sql`SELECT folder_id FROM cn_drive_bindings WHERE owner=${c.sub} AND scope=${c.scope}`;if(binding?.folder_id!==c.folder)return json({ok:false,error:"binding_changed"},status=409);
  const token=await refresh(env,sql,c.sub),query=new URLSearchParams(cursor===undefined?{fields:"startPageToken"}:{pageToken:cursor,pageSize:String(C.pageSize),fields:"nextPageToken,newStartPageToken,changes(changeType)",includeRemoved:"true",restrictToMyDrive:"true"});
  const path=cursor===undefined?"/changes/startPageToken":"/changes",r=await fetcher(CORE.agentStorage.driveApi+path+"?"+query,{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(A.timeoutMs)});
  if(r.status===410){await r.body?.cancel();ok=true;return json({ok:true,reset:true},status=200)}
  if(!r.ok){await r.body?.cancel();return json({ok:false,error:r.status===401||r.status===403?"reauthorize":"changes_unavailable"},status=r.status===401||r.status===403?409:503)}
  const d=JSON.parse(new TextDecoder().decode(await bounded(r.body,A.maxBodyBytes))),next=cursor===undefined?d.startPageToken:d.nextPageToken||d.newStartPageToken;
  if(typeof next!=="string"||!next||next.length>C.maxCursorLength||cursor!==undefined&&!Array.isArray(d.changes))throw Error("invalid_changes_response");
  // Never disclose file IDs, names, metadata or counts from outside the bound repository.
  ok=true;return json({ok:true,cursor:next,changed:cursor!==undefined&&d.changes.length>0,more:!!d.nextPageToken},status=200)
 }catch{return json({ok:false,error:"changes_unavailable"},status=503)}finally{console.info("repository_sync_changes",{ok,status,durationMs:Date.now()-started})}
}
