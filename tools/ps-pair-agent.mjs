// Single-port Windows pairing, user control and scoped file gateway.
import {createServer} from "node:http";
import {createHmac,createHash,randomBytes,randomUUID,timingSafeEqual} from "node:crypto";
import {readFileSync,writeFileSync,unlinkSync,existsSync,lstatSync,renameSync,readdirSync,watch} from "node:fs";
import {readdir,lstat} from "node:fs/promises";
import {fileURLToPath,pathToFileURL} from "node:url";
import {dirname,join,resolve,win32} from "node:path";

import {spawnSync,spawn,execFile} from "node:child_process";
import {promisify} from "node:util";
import {EventEmitter} from "node:events";
import {PassThrough} from "node:stream";
// A bounded cursor journal: ambiguous watcher events and dropped history require a full reconciliation.
export function appendWorkspaceChange(root,event,filename,limit){
 let relative=typeof filename==="string"?filename.replaceAll("/","\\"):null;
 if(!relative||win32.isAbsolute(relative)||relative.split("\\").some(x=>!x||x==="."||x===".."||/[<>:"|?*\x00-\x1f]/.test(x)))relative=null;
 const entry={revision:++root.revision,kind:event==="change"?"modify":event==="rename"?"rename":"unknown",relative};
 root.changes.push(entry);if(root.changes.length>limit)root.changes.splice(0,root.changes.length-limit);
 return entry;
}
export function workspaceChangesSince(root,cursor){
 if(!Number.isSafeInteger(cursor)||cursor<0||cursor>root.revision||cursor<root.revision&&(root.changes[0]?.revision??root.revision+1)>cursor+1)return {full:true,changes:[]};
 const changes=root.changes.filter(e=>e.revision>cursor);
 if(changes.some(e=>!e.relative||e.kind==="unknown"))return {full:true,changes:[]};
 const unique=new Map();for(const e of changes){const k=e.relative.toLowerCase(),old=unique.get(k);unique.set(k,{...e,kind:old?.kind==="rename"?"rename":e.kind})}
 return {full:false,changes:[...unique.values()]};
}
// Capture bytes separately, decode after completion (never split multibyte sequences).
export function decodePsBytes(bytes,preferred="windows-1252"){
 const b=Buffer.from(bytes);let encoding="utf-8",uncertain=false;
 if(b.length>=2&&b[0]===255&&b[1]===254)encoding="utf-16le";
 else if(b.length>=2&&b[0]===254&&b[1]===255)encoding="utf-16be";
 else if(b.length>=4&&b.length%2===0&&b.filter((v,i)=>i%2===1&&v===0).length>b.length/4)encoding="utf-16le";
 else if(b.length>=4&&b.length%2===0&&b.filter((v,i)=>i%2===0&&v===0).length>b.length/4)encoding="utf-16be";
 else try{new TextDecoder("utf-8",{fatal:true}).decode(b)}catch{encoding=preferred;uncertain=true}
 let text;try{text=new TextDecoder(encoding,{fatal:true}).decode(b)}catch{uncertain=true;try{text=new TextDecoder(encoding).decode(b)}catch{encoding="utf-8";text=new TextDecoder().decode(b)}}
 return {encoding,uncertain,text};
}
const maskSecrets=s=>String(s).replace(/((?:api[_ -]?key|token|password|authorization|secret)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s;]+)/gi,"$1[REDACTED]").replace(/Bearer\s+[^\s]+/gi,"Bearer [REDACTED]").replace(/\bsk-[A-Za-z0-9_-]+/g,"[REDACTED]");
export function makePsRecord(t,encoding,limit=8192){
 const streams=["stdout","stderr"].map(stream=>{const all=Buffer.concat(t.output.filter(x=>x.stream===stream).map(x=>x.data)),raw=all.subarray(0,Math.floor(limit/2)),decoded=decodePsBytes(raw,encoding);return {stream,encoding:decoded.encoding,uncertain:decoded.uncertain,text:maskSecrets(decoded.text),bytes:all.length,truncated:raw.length<all.length,...(decoded.uncertain&&maskSecrets(decoded.text)===decoded.text?{rawBase64:raw.toString("base64")}: {})}});
 return {type:"powershell",id:t.id,command:maskSecrets(t.command),state:t.state,started:t.started,submitted:t.submitted,parallel:t.parallel,...(t.session?{session:t.session}:{}),queueMs:t.started-t.submitted,ended:t.ended,exitCode:t.exitCode,...(t.error?{error:t.error}:{}),...(t.failureStage?{failureStage:t.failureStage}:{}),truncated:t.truncated||streams.some(s=>s.truncated),streams};
}
// Local state is metadata only. Never persist executable scripts, bearer tokens or captured output.
export function localMetadataStore(dir,name,{record=()=>{},maxBytes=4194304,strict=false}={}){
 if(!/^[a-z0-9-]+\.json$/.test(name))throw Error("invalid_metadata_name");const file=join(dir,name);
 function inspect(){if(!existsSync(file))return false;const s=lstatSync(file);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size>maxBytes)throw Error("invalid_metadata_file");return true}
 return {load(){try{return inspect()?JSON.parse(readFileSync(file,"utf8")):null}catch{record({event:"local_metadata_read",ok:false});if(strict)throw Error("audit_store_unavailable");return null}},save(value){let tmp=null;try{const text=JSON.stringify(value);if(Buffer.byteLength(text)>maxBytes)throw Error("metadata_too_large");inspect();tmp=join(dir,".cluster-state-"+randomUUID()+".tmp");writeFileSync(tmp,text,{flag:"wx",mode:0o600,flush:true});renameSync(tmp,file);return true}catch{if(tmp)try{unlinkSync(tmp)}catch{}record({event:"local_metadata_write",ok:false});return false}}};
}

// Durable local audit for generic MCP calls only. Never redirect an explicitly addressed chat.
export function createLocalPsAudit({store,record=()=>{}}){
 const fail=code=>Object.assign(Error(code),{code});
 const load=()=>{const v=store.load();if(v===null)return {version:1,records:{}};if(v?.version!==1||!v.records||typeof v.records!=="object"||Array.isArray(v.records))throw fail("audit_store_unavailable");return v};
 return {ready(){try{return Buffer.byteLength(JSON.stringify(load()))<3*1024*1024}catch{return false}},write(log,audit){
  if(!audit?.valid()||!audit.owner||!audit.identity)throw fail("scope_expired");if(typeof log.id!=="string"||! /^[a-f0-9-]{36}$/i.test(log.id))throw fail("invalid_ps_record");
  const v=load(),prior=v.records[log.id];if(prior&&(prior.owner!==audit.owner||prior.identity!==audit.identity))throw fail("audit_identity_conflict");
  if(prior&&!["queued","running"].includes(prior.log.state))throw fail("audit_state_conflict");
  // Keep masked command and outcome, not captured output, in the protected local fallback.
  const safe={...log,streams:log.streams.map(({stream,encoding,bytes,truncated})=>({stream,encoding,bytes,truncated,text:""}))};
  v.records[log.id]={owner:audit.owner,identity:audit.identity,reason:audit.reason,log:safe};
  if(!store.save(v))throw fail("audit_store_unavailable");
  record({event:"ps_local_audit",trace:log.id,ok:true,state:log.state});
 }};
}
// Account-isolated, per-record global audit. No repository/chat path is used as authority.
export function createGlobalPsAudit({dir,record=()=>{},pageSize=40}){
 const fail=code=>Object.assign(Error(code),{code}),uuid=id=>typeof id==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
 const prefix=owner=>{if(typeof owner!=="string"||!owner)throw fail("scope_expired");return "ps-log-"+createHash("sha256").update(owner).digest("hex")+"-"};
 const name=(owner,stamp,id)=>prefix(owner)+stamp+"-"+id+".json";
 const store=file=>localMetadataStore(dir,file,{record,strict:true});
 function entries(owner){const p=prefix(owner);return readdirSync(dir).filter(n=>n.startsWith(p)&&/^\d+-[a-f0-9-]{36}\.json$/i.test(n.slice(p.length))).map(file=>{const suffix=file.slice(p.length);return {file,id:suffix.slice(suffix.indexOf("-")+1,-5),stamp:Number(suffix.split("-")[0])}}).filter(x=>uuid(x.id)&&Number.isSafeInteger(x.stamp)).sort((a,b)=>b.stamp-a.stamp||b.id.localeCompare(a.id))}
 function read(owner,entry){const v=store(entry.file).load();if(!v||v.owner!==owner||v.row?.id!==entry.id||v.row.psRecord?.id!==entry.id||v.row.psRecord?.type!=="powershell"||!Array.isArray(v.row.psRecord.streams))throw fail("invalid_ps_record");return v}
 return {ready(){try{const s=lstatSync(dir);return s.isDirectory()&&!s.isSymbolicLink()}catch{return false}},
 write(log,audit){if(!audit?.owner||!audit.identity||!uuid(log.id))throw fail("invalid_ps_record");if(["queued","running"].includes(log.state)&&!audit.valid())throw fail("scope_expired");const stamp=log.submitted??log.started;if(!Number.isSafeInteger(stamp)||stamp<0)throw fail("invalid_ps_record");const file=name(audit.owner,stamp,log.id),db=store(file),prior=db.load();
 if(prior&&(prior.owner!==audit.owner||prior.identity!==audit.identity||prior.row?.id!==log.id))throw fail("audit_identity_conflict");if(prior&&!["queued","running"].includes(prior.row.psRecord.state))throw fail("audit_state_conflict");
 const safe={...log,executionLocation:audit.executionLocation??null,...(audit.storageLocation?{storageLocation:audit.storageLocation}:{}),streams:log.streams.map(({rawBase64,...stream})=>stream)};const row={id:log.id,agentName:audit.agentName,createdAt:new Date(stamp).toISOString(),psRecord:safe};if(!db.save({owner:audit.owner,identity:audit.identity,row}))throw fail("audit_store_unavailable");record({event:"ps_global_audit",trace:log.id,ok:true,state:log.state})},
 recoverInterrupted(now=Date.now()){
 for(const file of readdirSync(dir).filter(n=>/^ps-log-[a-f0-9]{64}-\d+-[a-f0-9-]{36}\.json$/i.test(n))){
  try{const db=store(file),v=db.load(),log=v?.row?.psRecord;if(!v?.owner||!log||name(v.owner,log.submitted??log.started,log.id)!==file||!["queued","running","stopping"].includes(log.state))continue;
   if(!db.save({...v,row:{...v.row,psRecord:{...log,state:"interrupted",ended:now,exitCode:null,error:"agent_restarted_outcome_unknown"}}}))throw fail("audit_store_unavailable");
  }catch{record({event:"ps_audit_recovery_failed",ok:false})}
 }
 },
 list(owner,{offset=0,limit=pageSize}={}){if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>pageSize)throw fail("invalid_arguments");const all=entries(owner),slice=all.slice(offset,offset+limit),items=[];let unavailable=0;for(const entry of slice){try{items.push(read(owner,entry).row)}catch(e){unavailable++;record({event:"ps_audit_record_read_failed",ok:false,trace:entry.id,reason:e?.code==="invalid_ps_record"?"invalid_ps_record":"audit_store_unavailable"})}}const scanned=offset+slice.length;return {items,total:all.length,next:scanned<all.length?scanned:null,unavailable}},
 remove(owner,id){if(!uuid(id))throw fail("invalid_arguments");const matches=entries(owner).filter(e=>e.id===id);for(const entry of matches){const v=read(owner,entry);if(["queued","running","stopping"].includes(v.row.psRecord.state))throw fail("ps_log_active");unlinkSync(join(dir,entry.file))}return {ok:true}}
 };
}
function trustedPsPaths(env){
 return [join(env.SystemRoot||"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe"),...(env.ProgramFiles?[join(env.ProgramFiles,"PowerShell","7","pwsh.exe")]:[])];
}
export function createPsHealth({initial,cwd,timeout=8000,env=process.env,clock=Date.now,run=execFile,record=()=>{}}){
 const paths=trustedPsPaths(env);
 let selected=initial,pending=null,last=null,checked=-Infinity;
 async function probe(){
  for(const file of new Set([selected,...paths])){
   const start=clock();
   const error=await new Promise(resolve=>{
    try{run(file,["-NoLogo","-NoProfile","-NonInteractive","-Command","exit 0"],
     {cwd,timeout,windowsHide:true,shell:false},err=>resolve(err??null))}
    catch(e){resolve(e)}
   });
   const reason=!error?null:error.killed?"timeout":typeof error.code==="number"?"nonzero_exit":
    ["ENOENT","EACCES","EPERM","ETIMEDOUT"].includes(error.code)?error.code:"spawn_failed";
   last={engine:file===paths[0]?"windows-powershell":"pwsh",durationMs:clock()-start,
    reason,exitCode:error?(typeof error.code==="number"?error.code:null):0};
   record({event:"ps_engine_probe",ok:!error,...last});
   if(!error){selected=file;break}
  }
  checked=clock();
  return last.reason===null;
 }
 return {current:()=>selected,diagnostic:()=>last,ready(){
  if(pending)return pending;
  if(last&&clock()-checked<(last.reason?1000:5000))return last.reason===null;
  pending=probe().finally(()=>{pending=null});
  return pending;
 }};
}
export function selectPsEngine({env=process.env,run=spawnSync,cwd,timeout=3000}={}){
 const candidates=trustedPsPaths(env);
 for(const ps of candidates){try{const p=run(ps,["-NoProfile","-NonInteractive","-Command","$PSVersionTable.PSVersion.ToString()"],{encoding:"utf8",timeout,windowsHide:true,...(cwd?{cwd}:{})});const version=p.stdout?.trim();if(p.status===0&&/^\d+(?:\.\d+){1,3}$/.test(version||""))return {ps,version}}catch{}}
 throw Object.assign(Error("powershell_unavailable"),{code:"powershell_unavailable"});
}
// Named sessions retain a single non-interactive PowerShell process. Each command gets a fresh
// random completion frame on both streams; lost processes are never silently recreated.
const SESSION_WORKER="$ErrorActionPreference = \"Stop\"\n[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)\n[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)\nwhile ($null -ne ($__ctl_line = [Console]::ReadLine())) {\n  $__ctl_msg = ConvertFrom-Json -InputObject $__ctl_line\n  $__ctl_marker = [string]$__ctl_msg.marker\n  $__ctl_exit = 0\n  try {\n    if ($__ctl_msg.cwd) { Set-Location -LiteralPath ([string]$__ctl_msg.cwd) -ErrorAction Stop }\n    $global:LASTEXITCODE = 0\n    $__ctl_script = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([string]$__ctl_msg.command))\n    . ([ScriptBlock]::Create($__ctl_script)) | Out-Default\n    if (-not $?) { $__ctl_exit = 1 } elseif ($global:LASTEXITCODE -ne 0) { $__ctl_exit = [int]$global:LASTEXITCODE }\n  } catch { [Console]::Error.WriteLine($_.ToString()); $__ctl_exit = 1 }\n  [Console]::Out.WriteLine(\"`n\" + $__ctl_marker + \":\" + $__ctl_exit)\n  [Console]::Error.WriteLine(\"`n\" + $__ctl_marker + \":\" + $__ctl_exit)\n}";
export function createPsSessionPool({ps,launch=spawn,clock=Date.now,maxSessions=4,idleMs=300000,defaultCwd=null,record=()=>{}}){
 const sessions=new Map(),fail=code=>Object.assign(Error(code),{code});
 const key=(actor,name)=>JSON.stringify([actor||"local",name]);
 const validName=name=>typeof name==="string"&&/^[A-Za-z_][A-Za-z0-9_-]{0,63}$/.test(name);
 const alive=s=>{try{return s.valid()===true}catch{return false}};
 function end(s,reason,code=null){
  if(s.exited)return;s.exited=true;s.state="lost";s.reason=reason;
  const a=s.active;s.active=null;
  if(a){for(const stream of ["stdout","stderr"]){if(!a.done[stream]&&a.buffers[stream].length)a.job[stream].write(a.buffers[stream]);a.job[stream].end()}a.job.emit("close",code===0?1:code)}
  if(s.removeOnExit)sessions.delete(s.key);
  record({event:"ps_session_closed",ok:reason==="closed",reason});
 }
 function terminate(s,reason,remove=false){
  s.removeOnExit=remove||s.removeOnExit;
  if(s.exited){if(s.removeOnExit)sessions.delete(s.key);return true}
  if(s.state==="closing")return false;s.reason=reason;
  s.state="closing";try{s.proc.kill();return false}catch{return false}
 }
 function consume(s,stream,chunk){
  const a=s.active;if(!a||a.done[stream]||s.exited)return;
  let b=Buffer.concat([a.buffers[stream],Buffer.from(chunk)]),i=b.indexOf(a.prefix);
  if(i<0){const keep=Math.min(b.length,a.prefix.length+2),n=b.length-keep;if(n)a.job[stream].write(b.subarray(0,n));a.buffers[stream]=b.subarray(n);return}
  const next=b.indexOf(10,i+a.prefix.length);
  if(next<0){if(i)a.job[stream].write(b.subarray(0,i));a.buffers[stream]=b.subarray(i);if(a.buffers[stream].length>a.prefix.length+24)terminate(s,"invalid_frame");return}
  const code=b.subarray(i+a.prefix.length,next).toString("ascii").trim();
  if(!/^-?\d{1,10}$/.test(code)||!Number.isSafeInteger(Number(code))){terminate(s,"invalid_frame");return}
  if(i)a.job[stream].write(b.subarray(0,i));a.buffers[stream]=Buffer.alloc(0);a.done[stream]=true;a.codes[stream]=Number(code);
  if(a.done.stdout&&a.done.stderr){
   if(s.state==="closing")return; // Keep the scheduler slot until the real process closes.
   s.active=null;s.last=clock();
   s.state="idle";const result=a.codes.stdout===a.codes.stderr?a.codes.stdout:1;a.job.stdout.end();a.job.stderr.end();a.job.emit("close",result);
  }
 }
 function run({actor,name,command,cwd,valid}){
  if(!validName(name)||typeof valid!=="function"||!valid())throw fail("invalid_session");
  const k=key(actor,name);let s=sessions.get(k);
  if(s&&s.state!=="idle")throw fail(s.state==="busy"?"session_busy":"session_lost");
  if(s&&!alive(s)){terminate(s,"revoked");throw fail("scope_expired")}
  if(!s){
   if([...sessions.values()].filter(x=>!x.exited).length>=maxSessions||sessions.size>=maxSessions*8)throw fail("session_limit");
   const proc=launch(ps,["-NoLogo","-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(SESSION_WORKER,"utf16le").toString("base64")],{windowsHide:true,shell:false,stdio:["pipe","pipe","pipe"],...((cwd||defaultCwd)?{cwd:cwd||defaultCwd}:{})});
   s={key:k,actor:actor||"local",name,proc,valid,state:"idle",last:clock(),active:null,exited:false};sessions.set(k,s);
   proc.stdout.on("data",b=>consume(s,"stdout",b));proc.stderr.on("data",b=>consume(s,"stderr",b));
   proc.stdin.on("error",()=>terminate(s,"session_input_failed"));proc.once("error",()=>end(s,"spawn_failed",1));proc.once("close",code=>end(s,s.reason||"session_lost",code));
  }
  s.valid=valid;s.state="busy";const job=new EventEmitter();job.stdout=new PassThrough();job.stderr=new PassThrough();job.kill=()=>terminate(s,"cancelled");
  const marker="__CLUSTER_CTL_"+randomBytes(24).toString("hex"),prefix=Buffer.from("\n"+marker+":");
  s.active={job,prefix,buffers:{stdout:Buffer.alloc(0),stderr:Buffer.alloc(0)},done:{stdout:false,stderr:false},codes:{}};
  try{s.proc.stdin.write(JSON.stringify({marker,command:Buffer.from(command,"utf8").toString("base64"),cwd:cwd||null})+"\n",e=>{if(e)terminate(s,"session_input_failed")})}catch{terminate(s,"session_input_failed")}
  record({event:"ps_session_command",ok:true});return job;
 }
 return {run,validName,list(actor){return [...sessions.values()].filter(s=>s.actor===(actor||"local")).map(s=>({session:s.name,state:s.state,last:s.last,reason:s.reason??null}))},close(actor,name){if(!validName(name))throw fail("invalid_session");const s=sessions.get(key(actor,name));if(!s)return {closed:true};return {closed:terminate(s,"closed",true),state:s.state}},sweep(){for(const s of sessions.values())if(!s.exited&&(!alive(s)||s.state==="idle"&&clock()-s.last>=idleMs))terminate(s,!alive(s)?"revoked":"idle_expired")},closeAll(){for(const s of sessions.values())terminate(s,"closed",true)}};
}

// Diagnostic aliases remain restricted; raw scripts require the explicit full grant.
export function createPsTasks({policy,ps,record=()=>{},launch=spawn,clock=Date.now,enabled=false,recoverDiagnostic=false,fullAccess=()=>false,onStart=async()=>{},onFinish=()=>{},stateStore=null,receiptStore=null,validateCwd=async()=>{throw Object.assign(Error("cwd_unavailable"),{code:"cwd_unavailable"})},engineReady=()=>true,engineInfo=()=>null,currentEngine=()=>ps,defaultCwd=null,outputEncoding="windows-1252"}){
 const P=policy,tasks=new Map();let expires=enabled?clock()+P.grantMs:0,closed=false,revoking=false,capacity=P.maxConcurrent;const capacityLimit=P.maxConcurrentLimit??P.maxConcurrent;const sessionPool=createPsSessionPool({ps,launch:(_,args,options)=>launch(currentEngine(),args,options),clock,maxSessions:P.maxSessions??4,idleMs:P.sessionIdleMs??300000,defaultCwd,record});
 const live=()=>[...tasks.values()].filter(t=>t.state!=="queued"&&(t.ended===undefined||t.error==="termination_unconfirmed"&&!t.exited));
 const queued=()=>[...tasks.values()].filter(t=>t.state==="queued");
 const canLaunch=t=>{const active=live();return active.length<capacity&&(!active.length||t.parallel&&active.every(x=>x.parallel))&&(!t.session||!active.some(x=>x.session===t.session&&(x.access.actor||"local")===(t.access.actor||"local")))};
 const pump=()=>{if(closed||revoking)return;for(const t of queued()){if(!t.ready||!canLaunch(t))break;t.state="running";void start(t).catch(()=>{})}};
 const schedule=()=>queueMicrotask(pump);
 const fail=code=>Object.assign(Error(code),{code});
 const diagnosticActive=()=>clock()<expires;
 const localFull=()=>fullAccess()===true;
 const active=()=>diagnosticActive()||localFull();
 const view=t=>({id:t.id,command:t.command,...(t.session?{session:t.session}:{}),outputAvailable:!t.recovered,recovered:!!t.recovered,state:t.state,started:t.started,submitted:t.submitted,parallel:t.parallel,queueMs:t.started-t.submitted,ended:t.ended??null,exitCode:t.exitCode??null,error:t.error??null,bytes:t.bytes,truncated:t.truncated,...(t.audit?{logState:t.logState??"pending",auditDestination:t.audit.destination||"repository"}:{}),...(t.failureStage?{failureStage:t.failureStage}:{}),...(!t.audit&&t.recovered&&t.auditDestination?{auditDestination:t.auditDestination,logState:t.logState}: {})});
 const checkpoint=()=>{if(!stateStore)return true;try{return stateStore.save({capacity,diagnosticExpiresAt:expires,tasks:[...tasks.values()].slice(-P.maxTasks).filter(t=>typeof t.access?.actor==="string").map(t=>({id:t.id,actor:t.access.actor,submitted:t.submitted,started:t.started,ended:t.ended??null,state:t.state,exitCode:t.exitCode??null,error:t.error??null,failureStage:t.failureStage??null,auditDestination:t.audit?.destination??(t.audit?"repository":t.auditDestination??null),logState:t.logState??null,parallel:!!t.parallel,truncated:!!t.truncated}))})!==false}catch{record({event:"ps_checkpoint",ok:false});return false}};
 try{const saved=stateStore?.load();if(recoverDiagnostic)expires=Number.isSafeInteger(saved?.diagnosticExpiresAt)&&saved.diagnosticExpiresAt>clock()&&saved.diagnosticExpiresAt<=clock()+P.grantMs?saved.diagnosticExpiresAt:0;if(Number.isSafeInteger(saved?.capacity)&&saved.capacity>=1&&saved.capacity<=capacityLimit)capacity=saved.capacity;if(Array.isArray(saved?.tasks)){for(const x of saved.tasks.slice(-P.maxTasks)){if(!x||typeof x.id!=="string"||! /^[a-f0-9-]{36}$/i.test(x.id)||typeof x.actor!=="string"||!x.actor||x.actor.length>256||!Number.isFinite(x.started)||!Number.isFinite(x.submitted))continue;const terminal=["completed","failed","cancelled","revoked","timeout","output_limit","interrupted"].includes(x.state);tasks.set(x.id,{id:x.id,command:"PowerShell",authorization:"recovered",state:terminal?x.state:"interrupted",started:x.started,submitted:x.submitted,ended:terminal&&Number.isFinite(x.ended)?x.ended:clock(),exitCode:terminal&&Number.isInteger(x.exitCode)?x.exitCode:null,error:terminal?x.error??null:"agent_restarted",parallel:!!x.parallel,truncated:!!x.truncated,failureStage:x.failureStage,auditDestination:x.auditDestination,logState:x.logState,bytes:0,output:[],access:{actor:x.actor},recovered:true,exited:true,ready:false})}}}catch{record({event:"ps_checkpoint_read",ok:false})}
 if(enabled||recoverDiagnostic)checkpoint();
 const stats=()=>({capacity,capacityLimit,active:live().length,queued:queued().length,maxQueued:P.maxQueued??0});
 function configure(value){if(!Number.isSafeInteger(value)||value<1||value>capacityLimit)throw fail("invalid_arguments");const previous=capacity;capacity=value;if(!checkpoint()){capacity=previous;throw fail("scheduler_persist_failed")}record({event:"ps_scheduler_configure",ok:true,capacity});schedule();return stats()}
 const finish=(t,state,exitCode=null)=>{if(t.ended!==undefined)return;t.state=state;t.ended=clock();t.exitCode=exitCode;clearTimeout(t.timer);clearTimeout(t.drainTimer);clearTimeout(t.killTimer);record({event:P.event,trace:t.id,operation:t.authorization==="diagnostic"?t.command:"powershell",ok:state==="completed",durationMs:t.ended-t.started,bytes:t.bytes,state});checkpoint();t.logPromise=Promise.resolve(t.auditWrite).catch(()=>{}).then(()=>onFinish(makePsRecord(t,outputEncoding,P.auditOutputBytes),t.audit)).then(()=>{if(t.audit)t.logState="saved"}).catch(e=>{if(t.audit)t.logState="failed";record({event:"ps_record_failed",trace:t.id,ok:false,reason:e.code||"record_failed"})});schedule();};
 const stop=(t,state)=>{if(t.ended!==undefined||t.state==="stopping")return;if(t.state==="queued"){t.reason=state;finish(t,state);return}t.state="stopping";t.reason=state;clearTimeout(t.timer);if(!t.child)return;try{t.child.kill()}catch{t.error="termination_unconfirmed"}if(t.ended!==undefined)return;t.killTimer=setTimeout(()=>{if(t.ended!==undefined)return;if(t.exited){finish(t,state,t.exitCode);return}t.error="termination_unconfirmed";t.child.stdout?.destroy();t.child.stderr?.destroy();finish(t,state)},P.killGraceMs??3000);};
 const revoke=()=>{revoking=true;expires=0;checkpoint();for(const t of tasks.values())stop(t,"revoked");sessionPool.closeAll();revoking=false};
 const timer=setInterval(()=>{sessionPool.sweep();if(expires&&!diagnosticActive()){expires=0;for(const t of tasks.values())if(t.authorization==="diagnostic")stop(t,"revoked")}for(const t of tasks.values())if(t.authorization==="local-full"&&!localFull()||t.audit?.required&&!t.audit.valid()||t.access?.valid&&!t.access.valid())stop(t,"revoked")},250);timer.unref?.();
 const tools=Object.entries({ps_status:{},ps_execute:{command:{type:"string"},parallel:{type:"boolean"},cwd:{type:"string"},session:{type:"string"}},ps_session_list:{},ps_session_close:{session:{type:"string"}},ps_task_status:{id:{type:"string"}},ps_task_output:{id:{type:"string"},offset:{type:"integer"}},ps_cancel:{id:{type:"string"}},ps_history:{offset:{type:"integer"},limit:{type:"integer"}}}).map(([name,properties])=>({name,description:"PowerShell (raw commands require full grant): "+name,inputSchema:{type:"object",properties,required:Object.keys(properties).filter(k=>!["offset","limit","parallel","cwd"].includes(k)&&!(name==="ps_execute"&&k==="session")),additionalProperties:false},annotations:{readOnlyHint:!["ps_execute","ps_cancel","ps_session_close"].includes(name),destructiveHint:["ps_execute","ps_cancel","ps_session_close"].includes(name)}}));
 const authorized=t=>!closed&&(!t.access.valid||t.access.valid())&&(!t.audit?.required||t.audit.valid())&&(t.authorization==="remote-full"||t.authorization==="local-full"&&localFull()||t.authorization==="diagnostic"&&diagnosticActive());
 async function start(t){
 t.started=clock();if(!checkpoint()){t.error="scheduler_persist_failed";finish(t,"failed");throw fail(t.error)}
 if(!authorized(t)){t.error="scope_expired";finish(t,"revoked");await t.logPromise;throw fail(t.error)}
 if(t.audit?.required){try{
 if(t.audit.resolveLocation){
  const name=await t.audit.resolveLocation();
  t.audit.executionLocation=typeof name==="string"&&name.trim()?name:null;
  if(t.reason||!authorized(t)||closed)throw fail("scope_expired");
 }
 t.auditWrite=Promise.resolve(t.auditWrite).then(()=>onStart(makePsRecord(t,outputEncoding,P.auditOutputBytes),t.audit));await t.auditWrite;t.logState="pending";if(t.ended!==undefined||t.reason||!t.audit.valid()||(!authorized(t)))throw fail("scope_expired")}catch(e){if(t.logState==="pending"){finish(t,t.reason||"failed");await t.logPromise}else{t.failureStage="audit";t.error=e.code||"ps_record_required";finish(t,"failed");}throw fail(e.code||"ps_record_required")}}
 let cwd=defaultCwd;try{if(t.cwd)cwd=await validateCwd(t.cwd,t.access);if(t.reason||!authorized(t))throw fail("scope_expired")}catch(e){t.failureStage="cwd";t.error=e.code||"cwd_unavailable";finish(t,t.reason||"failed");await t.logPromise;throw fail(t.error)}
 let child;try{const check=engineReady();
 if(!(typeof check==="boolean"?check:await check))throw fail("powershell_unavailable");
 if(t.reason||!authorized(t)||closed)throw fail("scope_expired");
 child=t.session?sessionPool.run({actor:t.access.actor,name:t.session,command:t.command,cwd:t.cwd?cwd:undefined,valid:()=>authorized(t)}):launch(currentEngine(),["-NoLogo","-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(Object.hasOwn(P.commands,t.command)?P.commands[t.command]:t.command,"utf16le").toString("base64")],{windowsHide:true,shell:false,stdio:["ignore","pipe","pipe"],...(cwd?{cwd}:{})})}catch(e){t.failureStage="spawn";t.error=e.code||"spawn_failed";finish(t,"failed");await t.logPromise;throw fail(t.error)}t.child=child;
 const append=(stream,chunk)=>{if(t.ended!==undefined)return;const b=Buffer.from(chunk),remaining=P.maxOutputBytes-t.bytes,n=Math.min(remaining,b.length);if(n){t.output.push({stream,data:b.subarray(0,n)});t.bytes+=n}if(n<b.length){t.truncated=true;if(t.authorization==="diagnostic")stop(t,"output_limit")}};
 child.stdout.on("data",b=>append("stdout",b));child.stderr.on("data",b=>append("stderr",b));
 child.once("error",e=>{t.failureStage="spawn";t.error=typeof e?.code==="string"&&/^[A-Z0-9_]+$/.test(e.code)?e.code:"spawn_failed";finish(t,"failed")});child.once("exit",code=>{t.exited=true;t.exitCode=code;clearTimeout(t.timer);clearTimeout(t.killTimer);if(t.ended!==undefined){schedule();return}t.drainTimer=setTimeout(()=>{t.child.stdout?.destroy();t.child.stderr?.destroy();finish(t,t.reason||(code===0?"completed":"failed"),code)},P.drainMs??1500)});child.once("close",code=>{t.exited=true;finish(t,t.reason||(code===0?"completed":"failed"),code);schedule()});
 if(t.ended===undefined&&!t.exited&&P.timeoutMs!==null)t.timer=setTimeout(()=>stop(t,"timeout"),P.timeoutMs);return view(t);
 }
 async function call(name,args={},access={}){
 const full=access.remoteGrant===true||(!access.remote&&localFull()),ready=diagnosticActive()||full;
 const spec=tools.find(t=>t.name===name)?.inputSchema;
 if(!spec||!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>!Object.hasOwn(spec.properties,k))||spec.required.some(k=>!Object.hasOwn(args,k)))throw fail("invalid_arguments");
 if(name==="ps_status"){const engine=await engineReady(),authorized=!closed&&(diagnosticActive()||(access.remote?access.remoteGrant===true:localFull()));return {ok:true,engineProbe:engineInfo(),authorized,engineReady:engine,executionReady:authorized&&engine,expiresAt:expires||null,commands:Object.keys(P.commands),fullCommandAuthorized:authorized&&full,authorizationRequired:!authorized,...stats()}};
 if(!ready&&!(access.remote&&access.owned&&name!=="ps_execute"))throw fail("execution_not_authorized");
 if(name==="ps_session_list")return {sessions:sessionPool.list(access.actor)};
 if(name==="ps_session_close"){if(!full&&!access.owned)throw fail("full_permission_required");for(const t of tasks.values())if(t.session===args.session&&(t.access.actor||"local")===(access.actor||"local")&&t.ended===undefined)stop(t,"cancelled");return sessionPool.close(access.actor,args.session)}
 if(name==="ps_history"){const offset=args.offset??0,limit=args.limit??20;if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>50)throw fail("invalid_arguments");const rows=[...tasks.values()].filter(t=>!access.actor||t.access.actor===access.actor).reverse();return {tasks:rows.slice(offset,offset+limit).map(t=>({...view(t),command:maskSecrets(t.command).slice(0,256)})),next:offset+limit<rows.length?offset+limit:null,total:rows.length}}
 if(name==="ps_execute"){
 if(typeof args.command!=="string"||!args.command.trim()||(!full&&!Object.hasOwn(P.commands,args.command)))throw fail("command_not_allowed");
 if(closed)throw fail("agent_closed");
 const probe=engineReady();
 if(!(typeof probe==="boolean"?probe:await probe))throw fail("powershell_unavailable");
 if(closed||access.valid&&!access.valid()||!full&&!diagnosticActive()||full&&!access.remote&&!localFull())throw fail("scope_expired");
 if(args.session!==undefined&&(!full||!sessionPool.validName(args.session)||Object.hasOwn(P.commands,args.command)))throw fail("invalid_session");
 if(args.parallel!==undefined&&typeof args.parallel!=="boolean"||args.cwd!==undefined&&(typeof args.cwd!=="string"||!args.cwd.trim()||!full))throw fail("invalid_arguments");
 const parallel=Object.hasOwn(P.commands,args.command)||args.parallel===true;
 const requestId=access.requestId;
 if(requestId!==undefined&&(!receiptStore||typeof access.actor!=="string"||! /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId)))throw fail("invalid_request_id");
 const receipt=requestId?receiptStore(requestId):null;
 const fingerprint=requestId?createHash("sha256").update(JSON.stringify([access.actor,args.command,args.parallel??false,args.cwd??null,args.session??null])).digest("hex"):null;
 if(receipt){const prior=receipt.load();if(prior){if(prior.fingerprint!==fingerprint)throw fail("request_id_conflict");const existing=tasks.get(requestId);if(!existing||existing.access.actor!==access.actor)throw fail("task_outcome_unknown");return view(existing)}}
 const submitted=clock(),t={id:requestId??randomUUID(),command:args.command,authorization:access.remoteGrant?"remote-full":full?"local-full":"diagnostic",state:"queued",started:submitted,submitted,parallel,cwd:args.cwd,session:args.session,bytes:0,truncated:false,output:[],audit:access.audit,access,ready:false};
 const immediate=queued().length===0&&canLaunch(t);
 if(!immediate&&queued().length>=(P.maxQueued??0))throw fail("task_busy");
 while(tasks.size>=P.maxTasks){const first=[...tasks.values()].find(t=>t.ended!==undefined&&(t.error!=="termination_unconfirmed"||t.exited));if(!first)throw fail("task_busy");tasks.delete(first.id)}
 // Claim before execution. A crash between claim and checkpoint is intentionally unknown, never replayed.
 if(receipt&&!receipt.save({fingerprint}))throw fail("scheduler_persist_failed");
 tasks.set(t.id,t);if(!checkpoint()){tasks.delete(t.id);throw fail("scheduler_persist_failed")}
 if(!immediate){record({event:"ps_task_queued",trace:t.id,ok:true,queued:queued().length});if(t.audit?.required){try{t.auditWrite=Promise.resolve().then(()=>onStart(makePsRecord(t,outputEncoding,P.auditOutputBytes),t.audit));await t.auditWrite;t.logState="pending"}catch(e){t.failureStage="audit";t.error=e.code||"ps_record_required";finish(t,"failed");throw fail(t.error)}}t.ready=true;schedule();return view(t)}
 t.ready=true;t.state="running";return start(t);
 }
 const t=tasks.get(args.id);if(!t||access.actor&&t.access.actor!==access.actor)throw fail("task_not_found");
 if(name==="ps_cancel"){if(t.recovered&&t.state==="interrupted")throw fail("task_interrupted");stop(t,"cancelled");return view(t)}
 if(t.ended!==undefined&&t.audit?.required)await t.logPromise;
 if(name==="ps_task_status")return view(t);
 if(t.recovered)throw fail("output_unavailable");
 const offset=args.offset??0;if(!Number.isSafeInteger(offset)||offset<0||offset>t.bytes)throw fail("invalid_offset");
 const end=Math.min(t.bytes,offset+(P.outputPageBytes??P.maxOutputBytes)),parts=[];let at=0;for(const part of t.output){const next=at+part.data.length;if(next>offset&&at<end)parts.push(part.data.subarray(Math.max(0,offset-at),Math.min(part.data.length,end-at)));at=next;if(at>=end)break}const data=Buffer.concat(parts);return {...view(t),offset,nextOffset:offset+data.length,hasMore:offset+data.length<t.bytes,encoding:"base64",contentBase64:data.toString("base64")};
 }
 return {tools,call,revoke,active,stats,configure,close(){closed=true;clearInterval(timer);revoke()}};
}
export function createPairServer({config,token,deviceId,psVersion,control=null,api=null,operationToken=null,executionReady=()=>false,record=()=>{},remoteControl=null}){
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
   const action=req.url?.startsWith("/v1/control/")?req.url.slice("/v1/control/".length):null;if(!operation&&req.url!==C.path&&(!control||!["sync","list","decide","disconnect","workspace"].includes(action))&&(!remoteControl||!["remote-connect","remote-disconnect"].includes(action)))return reply(404,{error:"not_found"});
   if(req.method==="OPTIONS")return reply(204);
   if(req.method!=="POST"||!/^application\/json(?:;|$)/i.test(req.headers["content-type"]||""))return reply(405,{error:"method_not_allowed"});
   const limit=operation?api.maxBodyBytes:action?(control?.maxBodyBytes??C.maxBodyBytes):C.maxBodyBytes;if(action||operation){const a=Buffer.from(req.headers.authorization||""),want=operation?operationExpected:expected;if(a.length!==want.length||!timingSafeEqual(a,want))return reply(403,{error:"forbidden"})}
   if(Number(req.headers["content-length"])>limit)return reply(413,{error:"too_large"});
   const chunks=[];for await(const chunk of req){bytesIn+=chunk.length;if(bytesIn>limit){reply(413,{error:"too_large"});return}chunks.push(chunk)}
   let value;try{value=JSON.parse(Buffer.concat(chunks).toString("utf8"))}catch{return reply(400,{error:"invalid_json"})}
   if(operation){try{if(req.url==="/mcp"){const result=await api.dispatch(value);return result===null?reply(202):reply(200,result)}const tool=api.tools.find(t=>t.name===value.operation);if(!tool||req.url==="/v1/read"&&tool.annotations?.readOnlyHint!==true)return reply(403,{error:"forbidden"});return reply(200,await api.call(value.operation,value.arguments))}catch(e){return reply(400,{error:typeof e.code==="string"&&/^[a-zA-Z0-9_]+$/.test(e.code)?e.code:"operation_failed"})}}
   if(action){try{if(action==="remote-connect"||action==="remote-disconnect"){if(!remoteControl)return reply(404,{error:"not_found"});return reply(200,await remoteControl(action,value))}if(action==="workspace"){if(!control?.workspace)return reply(404,{error:"workspace_unavailable"});try{return reply(200,await control.workspace(value))}catch(e){return reply(400,{error:e.code==="ENOENT"?"not_found":e.code==="EEXIST"?"file_conflict":e.code==="EACCES"||e.code==="EPERM"?"access_denied":e.code==="EBUSY"?"file_busy":e.code==="ENOTDIR"?"not_directory":typeof e.code==="string"&&/^[a-z_]{1,50}$/.test(e.code)?e.code:"workspace_failed"})}}if(action==="sync")return reply(200,control.sync(value));if(action==="list")return reply(200,{requests:control.list()});if(action==="decide")return reply(control.decide(value.id,value.approved)?200:409,{});await control.disconnect();return reply(200,{ok:true})}catch{return reply(400,{error:"control_failed"})}}
   if(!value||Object.keys(value).length!==1||!hex(value.nonce,C.nonceBytes))return reply(400,{error:"invalid_nonce"});
   const meta={protocol:C.protocol,nonce:value.nonce,deviceId,version:C.version,psVersion,port:server.address().port};
   const proof=createHmac("sha256",Buffer.from(token,"hex")).update(JSON.stringify(Object.values(meta))).digest("hex");
   const controlReady=!!control,ready=executionReady()===true;const executionProof=createHmac("sha256",Buffer.from(token,"hex")).update(JSON.stringify([...Object.values(meta),controlReady,ready])).digest("hex");const capabilityProof=createHmac("sha256",Buffer.from(token,"hex")).update(JSON.stringify([...Object.values(meta),controlReady])).digest("hex");return reply(200,{...meta,proof,controlReady,capabilityProof,executionReady:ready,executionProof,trace});
  }catch{if(!res.headersSent)reply(500,{error:"pair_failed"})}
  finally{const ms=Math.round(performance.now()-started);record({kind:status<400?"http":"error",event:"local_ps_http",trace,status,ok:status<400,durationMs:ms,bytesIn,bytesOut,KBps:ms>0?Math.round((bytesIn+bytesOut)/1024*1000/ms):null})}
 });
 server.requestTimeout=C.timeoutMs;server.headersTimeout=C.timeoutMs;server.keepAliveTimeout=1000;server.maxRequestsPerSocket=8;
 return server;
}
// Windows DPAPI protects the persisted bearer with the installing user's credentials.
export function createRemoteCredentialVault({dir,ps,timeout,run=spawnSync,record=()=>{}}){
 const store=localMetadataStore(dir,"remote-credential.json",{record,strict:true,maxBytes:65536});
 const invoke=(command,input)=>{const r=run(ps,["-NoProfile","-NonInteractive","-Command",command],{input,encoding:"utf8",timeout,windowsHide:true});if(r.status!==0||typeof r.stdout!=="string"||!r.stdout.trim())throw Error("remote_vault_failed");return r.stdout.trim()};
 const encrypt="$ErrorActionPreference='Stop'; $s=ConvertTo-SecureString ([Console]::In.ReadToEnd()) -AsPlainText -Force; ConvertFrom-SecureString $s";
 const decrypt="$ErrorActionPreference='Stop'; $s=ConvertTo-SecureString ([Console]::In.ReadToEnd()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }";
 const valid=v=>typeof v?.owner==="string"&&v.owner.length>0&&v.owner.length<=160&&typeof v.credential==="string"&&/^[a-f0-9]{64}$/.test(v.credential);
 return {load(){const row=store.load();if(row===null||row.disabled===true)return null;if(typeof row.cipher!=="string"||! /^[a-f0-9]+$/i.test(row.cipher))throw Error("remote_vault_invalid");const value=JSON.parse(invoke(decrypt,row.cipher));if(!valid(value))throw Error("remote_vault_invalid");return value},
 save(value){if(!valid(value))throw Error("invalid_remote_config");const raw=JSON.stringify(value),cipher=invoke(encrypt,raw);if(!/^[a-f0-9]+$/i.test(cipher)||cipher===raw||!store.save({cipher}))throw Error("remote_vault_failed")},
 clear(){if(!store.save({disabled:true}))throw Error("remote_vault_failed")}};
}
export function loadLocalPairToken({dir,config,ps,run=spawnSync}){
 const file=join(dir,config.pairTokenFile),valid=t=>typeof t==="string"&&t.length===config.tokenBytes*2&&/^[a-f0-9]+$/.test(t);
 const invoke=(command,input)=>{const r=run(ps,["-NoProfile","-NonInteractive","-Command",command],{input,encoding:"utf8",timeout:config.timeoutMs,windowsHide:true});if(r.status!==0||typeof r.stdout!=="string")throw Error("pair_token_vault_failed");return r.stdout.trim()};
 const encrypt="$ErrorActionPreference='Stop'; $s=ConvertTo-SecureString ([Console]::In.ReadToEnd()) -AsPlainText -Force; ConvertFrom-SecureString $s";
 const decrypt="$ErrorActionPreference='Stop'; $s=ConvertTo-SecureString ([Console]::In.ReadToEnd()); $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }";
 if(existsSync(file)){const stat=lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>config.maxBodyBytes)throw Error("pair_token_vault_invalid");const value=invoke(decrypt,readFileSync(file,"utf8"));if(!valid(value))throw Error("pair_token_vault_invalid");return value}
 const token=randomBytes(config.tokenBytes).toString("hex"),cipher=invoke(encrypt,token);if(!cipher||cipher===token||cipher.length>config.maxBodyBytes)throw Error("pair_token_vault_failed");writeFileSync(file,cipher,{flag:"wx",mode:0o600});return token;
}
// Bounded local discovery; never returns directory contents to the caller.
// The repository agent separately verifies marker, manifest and authorization.
export async function discoverNamedRepositoryRoots(name,{seeds,guard=()=>{},authorized=()=>false,maxDepth,maxVisits,timeoutMs,list=readdir}){
 if(typeof name!=="string"||!name||/[\\/:]/.test(name)||!authorized())return [];
 const deadline=Date.now()+timeoutMs,target=name.toLowerCase(),queue=seeds.slice(0,maxVisits).map(p=>({p,d:0})),seen=new Set(),hints=[];
 const skip=new Set(["windows","program files","program files (x86)","programdata","system volume information","$recycle.bin","node_modules","appdata"]);
 for(let i=0;i<queue.length&&seen.size<maxVisits&&Date.now()<deadline;i++){
  guard();if(!authorized())return [];
  const {p,d}=queue[i],key=p.toLowerCase();if(seen.has(key))continue;seen.add(key);
  if(win32.basename(p).toLowerCase()===target)hints.push(p);
  if(d>=maxDepth)continue;
  try{const entries=await list(p,{withFileTypes:true});guard();if(!authorized())return [];
   for(const e of entries){if(queue.length>=maxVisits)break;if(e.isDirectory()&&!e.isSymbolicLink()&&!e.name.startsWith(".")&&!skip.has(e.name.toLowerCase()))queue.push({p:win32.join(p,e.name),d:d+1})}
  }catch(e){if(e.code==="scope_expired")throw e}
 }
 return hints;
}
export async function superviseAgent({runtime,dir,args,launch=spawn,sleep=ms=>new Promise(r=>setTimeout(r,ms))}){
 const lock=join(dir,"running.lock"),stop=join(dir,"stop.request");let recovering=false,delay=1000;
 for(;;){
  const start=Date.now(),child=launch(process.execPath,[runtime,...(recovering?args.filter(x=>x!=="--enable-remote-agent"):args),...(recovering?["--recovery-child"]:[])],{cwd:dir,stdio:"inherit",windowsHide:true});
  const {code,signal}=await new Promise((ok,fail)=>{child.once("error",fail);child.once("exit",(code,signal)=>ok({code,signal}))});
  // Only remove the lock left by the exact child we supervised.
  try{const st=lstatSync(lock);if(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&readFileSync(lock,"utf8").trim()===String(child.pid))unlinkSync(lock)}catch{}
  if(code===0||existsSync(stop)){try{unlinkSync(stop)}catch{}return}
  // Another instance owns the lock, or initial installation is invalid. Do not compete.
  if(existsSync(lock)||!recovering&&Date.now()-start<1000&&!signal)throw Error("agent_start_failed");
  if(Date.now()-start>60000)delay=1000;
  for(let waited=0;waited<delay;waited+=500){await sleep(Math.min(500,delay-waited));if(existsSync(stop)){try{unlinkSync(stop)}catch{}return}}
  recovering=true;delay=Math.min(delay*2,30000);
 }
}
async function main(){
 if(process.platform!=="win32")throw Error("windows_required");
 const dir=dirname(fileURLToPath(import.meta.url)),cfg=JSON.parse(readFileSync(join(dir,"config.json"),"utf8")),C=cfg.config,T=cfg.text;
 const lock=join(dir,"running.lock"),stop=join(dir,"stop.request");
 const clean=()=>{try{unlinkSync(lock)}catch{}try{unlinkSync(stop)}catch{}};
 writeFileSync(lock,String(process.pid),{flag:"wx"});
 try{
  try{unlinkSync(stop)}catch{}
  const {ps,version:psVersion}=selectPsEngine({cwd:dir,timeout:C.timeoutMs});
  const token=loadLocalPairToken({dir,config:C,ps}),deviceId=cfg.deviceId,processInstance=randomUUID();
  const record=e=>process.stderr.write(JSON.stringify(e)+"\n");
  let control=null,api=null,operationToken=null,executionReady=()=>false,remote=null,remoteControl=null;
  if(C.managedModules===true){
   const {createPathControl}=await import("./tools/path-control.mjs");
   const {createAuthorizedPathAPI}=await import("./tools/authorized-path-api.mjs");
   const {CORE}=await import("./linkcore.js");
   const {hasFullPowerShellGrant,normalizePath}=await import("./agent-permission-policy.js");
   let bound=null,rootBinding=null,boundOwner=null;
   control={maxBodyBytes:CORE.agentAPI.permissionPolicy.maxBodyBytes,sync(b){if(!bound){if(typeof b.owner!=="string"||typeof b.scope!=="string")throw Error("invalid_context");const candidate=createPathControl({owner:b.owner,scope:b.scope,record});const result=candidate.sync(b);if(b.transferSettings)transferPolicy.sync(b.owner,b.transferSettings);bound=candidate;boundOwner=b.owner;rootBinding=typeof b.rootMarker==="string"?{owner:b.owner,scope:b.scope,marker:b.rootMarker,rootName:b.rootName,mainRepository:typeof b.mainRepository==="string"?b.mainRepository:null}:null;return {...result,mainRepository:rootBinding?.mainRepository??null,processInstance}}const result=bound.sync(b);if(b.transferSettings)transferPolicy.sync(b.owner,b.transferSettings);rootBinding=typeof b.rootMarker==="string"?{owner:b.owner,scope:b.scope,marker:b.rootMarker,rootName:b.rootName,mainRepository:typeof b.mainRepository==="string"?b.mainRepository:null}:null;return {...result,mainRepository:rootBinding?.mainRepository??null,processInstance}},list:()=>bound?.list()||[],decide:(id,ok)=>bound?.decide(id,ok)||false,disconnect(){bound?.disconnect();bound=null;rootBinding=null;boundOwner=null}};
   const envStore=localMetadataStore(dir,"ctl-environments.json",{record}),psStore=localMetadataStore(dir,"ctl-ps-state.json",{record});
   const {createTransferPolicy}=await import("./tools/path-upload.mjs");
   const transferPolicy=createTransferPolicy({store:localMetadataStore(dir,"ctl-transfer-settings.json",{record}),record});
   const coreAPI=createAuthorizedPathAPI({envStore,transferPolicy,uploadStorageDir:join(dir,"path-uploads"),loadPolicy:()=>bound?.loadPolicy()||{enabled:false,rules:[]},approve:r=>bound?.approve(r)||false,protectedPaths:[dir],record});
   // Browser workspace gateway: existing authenticated control channel and live policy only.
   const workspaceRoots=new Map(),WS=CORE.agentAPI.workspaceUI;
   const {win32:winPath}=await import("node:path");const {homedir}=await import("node:os");let pickerActive=false;
   const {createWorkspaceTerminals,inspectNativePty}=await import("./tools/workspace-terminal.mjs");
   const nativePty=await inspectNativePty();record({event:"workspace_pty_probe",ok:!!nativePty.pty,reason:nativePty.reason});const terminals=createWorkspaceTerminals({pty:nativePty.pty,ps,authorized:actor=>!!actor&&bound===actor&&hasFullPowerShellGrant(actor.loadPolicy()),record});
   const wsError=code=>Object.assign(Error(code),{code});
   const watchWaiters=new Set();const notifyWatch=()=>{for(const fn of [...watchWaiters])fn()};
   async function executionLocation(guard){
    const initial=rootBinding;if(!initial?.mainRepository)return null;
    try{guard();const actor={owner:initial.owner,name:"Local Agent",internal:true,auditPath:initial.mainRepository,valid:()=>{try{guard();return rootBinding===initial||rootBinding?.marker===initial.marker&&rootBinding?.mainRepository===initial.mainRepository}catch{return false}}};let timer;
    try{
     const result=await Promise.race([repositoryAgent.call("repo_ps_location",{path:initial.mainRepository},actor),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(null),1500)})]);
     guard();return actor.valid()&&typeof result?.name==="string"?result.name:null
    }finally{clearTimeout(timer)}}catch(e){record({event:"ps_location_unavailable",ok:false,reason:e.code||"binding_unverified"});return null}
   }
   async function globalAuditContext(agentName,identity,guard){
    guard();const owner=boundOwner,controller=bound;if(!owner||!globalAudit.ready())throw wsError("audit_store_unavailable");
    return {required:true,destination:"global",owner,identity,agentName,executionLocation:null,resolveLocation:()=>executionLocation(guard),valid:()=>{try{guard();return bound===controller&&boundOwner===owner}catch{return false}}};
   }

   const privatePath=normalizePath(dir).toLowerCase();function checkedWorkspacePath(input){const p=normalizePath(input),k=p.toLowerCase();if(k===privatePath||k.startsWith(privatePath+"\\")||p==="ALL")throw wsError("protected_path");return p}
   async function stopRoot(rootId){const r=workspaceRoots.get(rootId);if(!r)return;if(r.closing)return r.closing;r.closing=(async()=>{await terminals.closeRoot(rootId);r.watcher?.close();workspaceRoots.delete(rootId);notifyWatch()})();try{await r.closing}finally{r.closing=null}}
   const watchLease=setInterval(()=>{for(const [id,r] of workspaceRoots)if(bound!==r.actor||!hasFullPowerShellGrant(r.actor.loadPolicy())){void stopRoot(id).catch(()=>{})}},WS.watchLeaseMs);watchLease.unref?.();
   const disconnectControl=control.disconnect;control.disconnect=async()=>{disconnectControl();for(const r of workspaceRoots.values())r.watcher?.close();workspaceRoots.clear();notifyWatch();await terminals.closeAll()};
   function monitor(r){r.lastWatchAttempt=Date.now();try{const watcher=watch(r.path,{recursive:true,persistent:false},(event,filename)=>{if(r.watcher!==watcher)return;appendWorkspaceChange(r,event,filename,WS.watchSync.historyMax);r.events++;notifyWatch()});r.watcher=watcher;watcher.on("error",()=>{watcher.close();if(r.watcher!==watcher)return;r.watcher=null;appendWorkspaceChange(r,"unknown",null,WS.watchSync.historyMax);notifyWatch()})}catch{r.watcher=null}}
   function rootInfo(rootId,r){return {rootId,absolutePath:r.path,deviceId,revision:r.revision,watching:!!r.watcher}}
   function rootStatus(actor){return [...workspaceRoots].filter(([,r])=>r.actor===actor&&!r.closing).map(([rootId,r])=>{if(!r.watcher&&!r.closing&&Date.now()-r.lastWatchAttempt>=WS.watchSync.watchRetryMs){monitor(r);if(r.watcher)appendWorkspaceChange(r,"unknown",null,WS.watchSync.historyMax)}if(r.events){record({event:"workspace_watch_batch",count:r.events,ok:true});r.events=0}return {rootId,revision:r.revision,watching:!!r.watcher}})}
   control.workspace=async value=>{
    const actor=bound,guard=()=>{if(!actor||bound!==actor||!hasFullPowerShellGrant(actor.loadPolicy()))throw wsError("workspace_permission_required")};
    if(!value||typeof value!=="object"||Array.isArray(value)||!value.args||typeof value.args!=="object"||Array.isArray(value.args))throw wsError("invalid_arguments");
    const {operation,args}=value;
    if(operation==="status")return {deviceId,authorized:!!actor&&hasFullPowerShellGrant(actor.loadPolicy()),terminalReady:terminals.available,terminalReason:nativePty.reason,workspaceBrowser:true,workspaceCapabilities:["root.locations","root.browse","root.changes"],roots:actor&&hasFullPowerShellGrant(actor.loadPolicy())?rootStatus(actor):[]};
    guard();
    if(operation==="chat.path"){const {name,parameters,chatPath}=args;if(Object.keys(args).length!==3||typeof name!=="string"||!Object.hasOwn(PATH_AGENT.schemas,name)||!parameters||typeof parameters!=="object"||Array.isArray(parameters)||typeof chatPath!=="string"||!chatPath||rootBinding?.mainRepository!==chatPath)throw wsError("chat_not_matched");const owner=boundOwner,chatGuard=()=>{guard();if(boundOwner!==owner||rootBinding?.mainRepository!==chatPath)throw wsError("chat_not_matched")};chatGuard();const result=await coreAPI.call(name,parameters,chatGuard,"user:"+owner);chatGuard();return result}
    if(operation==="transfer.settings.status"){if(Object.keys(args).length)throw wsError("invalid_arguments");return transferPolicy.status()}
    if(operation==="transfer.settings.configure")return transferPolicy.configure(args);
    if(operation==="transfer.settings.sync")return transferPolicy.sync(boundOwner,args);
    if(operation==="ps.audit.list"){if(Object.keys(args).some(k=>!["offset","limit"].includes(k)))throw wsError("invalid_arguments");return globalAudit.list(boundOwner,args)}
    if(operation==="ps.audit.delete"){if(Object.keys(args).length!==1)return Promise.reject(wsError("invalid_arguments"));return globalAudit.remove(boundOwner,args.id)}
    if(operation==="ps.scheduler.status"){if(Object.keys(args).length)throw wsError("invalid_arguments");return psTasks.stats()}
    if(operation==="ps.scheduler.configure"){if(Object.keys(args).length!==1)throw wsError("invalid_arguments");return psTasks.configure(args.capacity)}
    if(operation==="root.changes"){
     if(Object.keys(args).some(k=>k!=="cursors")||!Array.isArray(args.cursors)||args.cursors.length>WS.rootMax||args.cursors.some(x=>!x||Object.keys(x).length!==2||typeof x.rootId!=="string"||!Number.isSafeInteger(x.revision)||x.revision<0)||new Set(args.cursors.map(x=>x.rootId)).size!==args.cursors.length)throw wsError("invalid_arguments");
     const cursors=new Map(args.cursors.map(x=>[x.rootId,x.revision])),ready=()=>[...cursors].some(([id,rev])=>{const r=workspaceRoots.get(id);return !r||r.actor!==actor||r.closing||r.revision!==rev});
     if(!ready()){if(watchWaiters.size>=WS.watchSync.waitersMax)throw wsError("watch_busy");await new Promise(resolve=>{let timer,delay,done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);clearTimeout(delay);watchWaiters.delete(wake);resolve()};const wake=()=>{if(!delay&&ready())delay=setTimeout(finish,WS.watchSync.debounceMs)};watchWaiters.add(wake);timer=setTimeout(finish,WS.watchSync.waitMs);wake()})}else await new Promise(resolve=>setTimeout(resolve,WS.watchSync.debounceMs));
     guard();const info=rootStatus(actor),roots=info.filter(r=>cursors.has(r.rootId)).map(r=>({...r,...workspaceChangesSince(workspaceRoots.get(r.rootId),cursors.get(r.rootId))}));return {deviceId,authorized:true,terminalReady:terminals.available,terminalReason:nativePty.reason,roots};
    }
    if(operation.startsWith("chat.ps_")&&Object.values(WS.methods).includes(operation)){
     const {chatPath:ignored,...params}=args,name=operation.slice(5),identity="user:"+boundOwner;
     if(name==="ps_status"){
      const status=await psTasks.call(name,params),auditReady=globalAudit.ready();guard();
      return {...status,auditReady,auditDestination:"global",executionReady:status.executionReady&&auditReady};
     }
     if(name==="ps_execute"){const {requestId,proLocation,...command}=params;if(requestId!==undefined&&!(typeof requestId==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId)))throw wsError("invalid_request_id");const audit=await globalAuditContext(CORE.agentAPI.ai.model,identity,guard);
      if(proLocation!==undefined){
       if(!proLocation||typeof proLocation!=="object"||Array.isArray(proLocation)||Object.keys(proLocation).some(k=>!["storageLocation","executionLocation"].includes(k))||proLocation.storageLocation!=="Pro Cloud Storage"||!(proLocation.executionLocation===null||typeof proLocation.executionLocation==="string"&&proLocation.executionLocation.length<=255&&!/[\x00-\x1f\x7f]/.test(proLocation.executionLocation)))throw wsError("invalid_pro_location");
       const location=proLocation.executionLocation;audit.storageLocation="Pro Cloud Storage";audit.resolveLocation=async()=>location;
      }
      guard();return psTasks.call(name,command,{audit,actor:identity,requestId})}
     return psTasks.call(name,params,{actor:identity});
    }
    if(operation==="root.locations"){
     const candidates=[homedir(),...WS.explorer.driveLetters.split("").map(c=>c+":\\")],locations=[];
     const existing=await Promise.all(candidates.map(async path=>{try{return (await lstat(path)).isDirectory()?path:null}catch{return null}}));
     for(const path of existing.filter(Boolean)){guard();try{const m=await coreAPI.call("fs_stat",{path},guard);if(m.kind==="directory"&&!locations.some(v=>v.path.toLowerCase()===m.path.toLowerCase()))locations.push({path:m.path,kind:"directory"})}catch{}}
     guard();return {locations};
    }
    if(operation==="root.browse"){
     const target=checkedWorkspacePath(args.path);
     const m=await coreAPI.call("fs_stat",{path:target},guard);if(m.kind!=="directory")throw wsError("not_directory");
     const list=await coreAPI.call("fs_list",{path:target,offset:args.offset??0},guard);guard();
     return {path:m.path,parent:winPath.dirname(m.path)===m.path?null:winPath.dirname(m.path),items:list.items,next:list.next};
    }
    if(operation==="root.pick"){
     if(!["file","directory"].includes(args.kind)||pickerActive)throw wsError("picker_unavailable");
     pickerActive=true;
     // Fixed native dialogs. No caller-controlled script or shell arguments.
     const script=args.kind==="file"?'$d=New-Object System.Windows.Forms.OpenFileDialog; $d.CheckFileExists=$true; $d.Multiselect=$false; if($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK){[Console]::WriteLine($d.FileName)}; $d.Dispose()':'$d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.ShowNewFolderButton=$false; if($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK){[Console]::WriteLine($d.SelectedPath)}; $d.Dispose()';
     try{
      const result=await new Promise((resolve,reject)=>{const child=spawn(ps,["-NoProfile","-STA","-Command","[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; "+script],{windowsHide:true,stdio:["ignore","pipe","ignore"]});let data="",done=false;
       const end=(e,value)=>{if(done)return;done=true;clearTimeout(timeout);clearInterval(check);if(e){try{child.kill()}catch{}reject(e)}else resolve(value)};
       const timeout=setTimeout(()=>end(wsError("picker_timeout")),WS.explorer.pickerTimeoutMs),check=setInterval(()=>{try{guard()}catch(e){end(e)}},WS.explorer.pickerGuardMs);
       child.stdout.setEncoding("utf8");child.stdout.on("data",s=>{data+=s;if(data.length>CORE.agentAPI.permissionPolicy.maxPath*2)end(wsError("invalid_path"))});child.on("error",()=>end(wsError("picker_unavailable")));child.on("close",code=>code===0?end(null,data.trim()):end(wsError("picker_unavailable")));
      });
      guard();if(!result)return {cancelled:true};const target=checkedWorkspacePath(result),m=await coreAPI.call("fs_stat",{path:target},guard);if(m.kind!==args.kind)throw wsError("invalid_path");
      const folder=m.kind==="file"?winPath.dirname(m.path):m.path;const root=await control.workspace({operation:"root.open",args:{path:folder}});guard();return {root,filePath:m.kind==="file"?m.path:null};
     }finally{pickerActive=false}
    }
    if(operation==="root.list"){const roots=[];for(const [rootId,r] of workspaceRoots){if(r.actor!==actor||r.closing)continue;try{const m=await coreAPI.call("fs_stat",{path:r.path},guard);if(m.kind==="directory")roots.push(rootInfo(rootId,r))}catch{}}guard();return {roots}}
    if(operation==="root.open"){
      const target=checkedWorkspacePath(args.path);
      const meta=await coreAPI.call("fs_stat",{path:target},guard);guard();if(meta.kind!=="directory")throw wsError("not_directory");
      for(const [rootId,r] of workspaceRoots)if(r.actor===actor&&r.path.toLowerCase()===meta.path.toLowerCase())return rootInfo(rootId,r);
      if(workspaceRoots.size>=WS.rootMax)throw wsError("root_limit");
      const rootId=randomUUID(),r={actor,path:meta.path,revision:0,events:0,watcher:null,changes:[],lastWatchAttempt:0};workspaceRoots.set(rootId,r);monitor(r);return rootInfo(rootId,r);
    }
    const r=workspaceRoots.get(args.rootId);if(!r||r.actor!==actor)throw wsError("invalid_root");
    if(operation==="root.close"){await stopRoot(args.rootId);return {ok:true}}if(r.closing)throw wsError("root_closing");
    if(operation.startsWith("terminal.")&&Object.values(WS.methods).includes(operation)){if(operation==="terminal.create")await coreAPI.call("fs_stat",{path:r.path},guard);guard();if(workspaceRoots.get(args.rootId)!==r||r.closing)throw wsError("invalid_root");return terminals.call(operation,args,actor,r)}
    if(!Object.values(WS.methods).includes(operation)||!operation.startsWith("fs_")&&!operation.startsWith("workspace."))throw wsError("invalid_operation");
    const {rootId,...payload}=args;const target=checkedWorkspacePath(payload.path),k=target.toLowerCase(),base=checkedWorkspacePath(r.path).toLowerCase(),prefix=base.endsWith("\\")?base:base+"\\";
    if(k!==base&&!k.startsWith(prefix)||k===base&&!["fs_list","fs_stat"].includes(operation))throw wsError("outside_root");
    if(operation==="fs_read"&&(!Number.isSafeInteger(payload.length)||payload.length>WS.chunkBytes))throw wsError("invalid_range");
    const valid=()=>{guard();if(workspaceRoots.get(rootId)!==r||r.closing)throw wsError("invalid_root")};
    let result;if(operation==="workspace.patch")result=await coreAPI.patch({...payload,path:target},valid);else if(operation.startsWith("workspace.")){const dest=workspaceRoots.get(args.destinationRootId);if(!dest||dest.actor!==actor)throw wsError("invalid_root");const destination=checkedWorkspacePath(args.destination),d=destination.toLowerCase(),b=dest.path.toLowerCase();if(d===b||!d.startsWith(b.endsWith("\\")?b:b+"\\"))throw wsError("outside_root");const both=()=>{valid();if(workspaceRoots.get(args.destinationRootId)!==dest||dest.closing)throw wsError("invalid_root")};result=await coreAPI.transfer(operation,{path:target,destination,version:args.version},both);both()}else{for(let attempt=0;;attempt++){try{result=await coreAPI.call(operation,{...payload,path:target},valid);break}catch(e){if(!["fs_stat","fs_list"].includes(operation)||e.code!=="file_changed"||attempt>=WS.explorer.readRetries)throw e;valid()}}}valid();return result;
   };
   const {createMcpChannel}=await import("./agent-channel.js");
   const {createRepositoryAgent}=await import("./tools/repository-agent.mjs");
   const repositoryAgent=createRepositoryAgent({fs:coreAPI,transferPolicy,rootStore:localMetadataStore(dir,"ctl-repository-root.json",{record}),resolveRoot:async(c,{guard})=>{if(!hasFullPowerShellGrant(bound?.loadPolicy()))return [];let stdout="";try{({stdout}=await promisify(execFile)(ps,["-NoProfile","-NonInteractive","-Command","Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2 OR DriveType=3' | Sort-Object DriveType | ForEach-Object { $_.DeviceID }"],{encoding:"utf8",timeout:CORE.agentAPI.permissionPolicy.timeoutMs,windowsHide:true}))}catch{}guard();const drives=stdout.split(/\r?\n/).map(s=>s.trim()).filter(s=>/^[A-Z]:$/i.test(s)).map(s=>s+"\\");return discoverNamedRepositoryRoots(c.rootName,{seeds:[...drives,process.env.USERPROFILE].filter(Boolean),guard,authorized:()=>hasFullPowerShellGrant(bound?.loadPolicy()),maxDepth:CORE.agentAPI.ai.depthMax,maxVisits:CORE.agentAPI.ai.scanMax,timeoutMs:CORE.agentAPI.permissionPolicy.timeoutMs})},binding:()=>bound?.loadPolicy().enabled?rootBinding:null,loadPolicy:()=>bound?.loadPolicy()||{enabled:false,rules:[]},record});
   const diagnostics=[{name:"local_status",description:"Local Agent capability status; no command execution",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false}},{name:"ps_version",description:"Return the locally verified Windows PowerShell version",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false}},{name:"workspace_roots",description:"List currently open, verified Agent Workspace roots on this device (requires current full operation authorization). Returns absolute local paths.",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false}}];
   const globalAudit=createGlobalPsAudit({dir,record,pageSize:CORE.workspace.psLog.pageSize});globalAudit.recoverInterrupted();
   async function persistPsRecord(log,audit){if(!audit)return;if(audit.destination==="global"){globalAudit.write(log,audit);return}if(!audit.valid())throw wsError("scope_expired");await repositoryAgent.call("repo_ps_record",{record:JSON.stringify(log),root:audit.root,path:audit.path},audit.actor);record({event:log.state==="running"?"ps_record_started":"ps_record_saved",trace:log.id,ok:true})}
   const health=createPsHealth({initial:ps,cwd:dir,timeout:C.timeoutMs,record});
   const psTasks=createPsTasks({policy:CORE.agentAPI.powershellExecution,ps,record,stateStore:psStore,receiptStore:id=>localMetadataStore(dir,"ps-receipt-"+id.toLowerCase()+".json",{record,strict:true}),engineReady:health.ready,engineInfo:health.diagnostic,currentEngine:health.current,defaultCwd:dir,onStart:persistPsRecord,onFinish:persistPsRecord,validateCwd:async(path)=>{const target=normalizePath(path.replaceAll("/","\\"));const m=await coreAPI.call("fs_stat",{path:target});if(m.kind!=="directory")throw wsError("not_directory");return target},outputEncoding:(()=>{try{const r=spawnSync(ps,["-NoProfile","-NonInteractive","-Command","[Console]::OutputEncoding.CodePage"],{encoding:"utf8",windowsHide:true,timeout:3000});const cp=Number(r.stdout?.trim());return ({65001:"utf-8",950:"big5",936:"gbk",932:"shift_jis",949:"euc-kr",1252:"windows-1252",1200:"utf-16le",1201:"utf-16be"})[cp]||"windows-1252"}catch{return "windows-1252"}})(),enabled:process.argv.includes("--enable-ps-diagnostics")&&!process.argv.includes("--recovery-child"),recoverDiagnostic:process.argv.includes("--recovery-child"),fullAccess:()=>hasFullPowerShellGrant(bound?.loadPolicy())});
   executionReady=psTasks.active;
   const tools=[...coreAPI.tools,...repositoryAgent.tools,...diagnostics,...psTasks.tools];
   const call=async(name,args={})=>{if(repositoryAgent.tools.some(t=>t.name===name))return repositoryAgent.call(name,args,{name:"Local Agent"});if(psTasks.tools.some(t=>t.name===name)){if(name==="ps_execute"){const audit=await globalAuditContext("Local Agent","user:"+boundOwner,()=>{if(!bound||!hasFullPowerShellGrant(bound.loadPolicy()))throw wsError("workspace_permission_required")});return psTasks.call(name,args,{audit,actor:"user:"+boundOwner})}return psTasks.call(name,args,{actor:"user:"+boundOwner})}if(!diagnostics.some(t=>t.name===name))return coreAPI.call(name,args,()=>{}, "user:"+boundOwner);if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).length)throw Object.assign(Error("invalid_arguments"),{code:"invalid_arguments"});if(name==="workspace_roots")return control.workspace({operation:"root.list",args:{}});return name==="ps_version"?{ok:true,version:psVersion}:{ok:true,version:CORE.version,psVersion,executionReady:(await psTasks.call("ps_status")).executionReady,storageReady:!!bound,tools:tools.map(t=>t.name)}};
   api={...coreAPI,tools,call,async close(){clearInterval(watchLease);for(const r of workspaceRoots.values())r.watcher?.close();workspaceRoots.clear();notifyWatch();await terminals.close();psTasks.close();await coreAPI.close()},maxBodyBytes:CORE.agentAPI.ai.localRequestBytes,dispatch:createMcpChannel({call},tools).dispatch};
   operationToken=token;
   const {createRemoteClient}=await import("./tools/remote-agent-client.mjs");
   const {REMOTE_AGENT,PATH_AGENT}=await import("./remote-agent-protocol.js");
   const remoteVault=createRemoteCredentialVault({dir,ps,timeout:C.timeoutMs,record});
   const connectRemote=(owner,credential)=>{
    // Remote PS uses only the account root policy supplied by the authenticated server.
    // Keep web/path repository policy separate; no local lease or UI binding is elevated.
    const remotePolicy=createPathControl({owner,scope:"root",record});let policyReceived=false,policyUntil=0;
    const remoteFull=()=>hasFullPowerShellGrant(policyReceived?remotePolicy.loadPolicy():boundOwner===owner?bound?.loadPolicy():null);
    const endpoint=new URL(CORE.apiOrigin);endpoint.protocol="wss:";endpoint.pathname=REMOTE_AGENT.paths.connect;
    const running=new Set();let generation=0;
    const cancelRemote=()=>{remotePolicy.disconnect();policyUntil=0;generation++;for(const id of running)void psTasks.call("ps_cancel",{id},{remote:true,owned:true}).catch(()=>{});running.clear()};
    const scopedCall=async(name,args,requestId)=>{
     if(Object.hasOwn(PATH_AGENT.schemas,name)){const actor=bound,current=generation;const guard=()=>{if(!actor||bound!==actor||boundOwner!==owner||current!==generation)throw wsError("scope_expired")};guard();const {ctlActor,...parameters}=args;if(typeof ctlActor!=="string"||ctlActor.length>256)throw wsError("invalid_arguments");const result=await coreAPI.call(name,parameters,guard,ctlActor);guard();if(name.startsWith("fs_upload_")&&result?.chunkBytes)return {...result,chunkBytes:Math.min(result.chunkBytes,REMOTE_AGENT.pathChunkBytes)};return result}
     if(name==="workspace_roots"){const current=generation,actor=bound,guard=()=>{if(current!==generation||!actor||actor!==bound||boundOwner!==owner||!hasFullPowerShellGrant(actor.loadPolicy()))throw wsError("workspace_permission_required")};if(!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).length)throw wsError("invalid_arguments");const started=performance.now();let ok=false;try{guard();const result=await control.workspace({operation:"root.list",args:{}});guard();ok=true;return result}finally{record({event:WS.events.action,operation:"workspace_roots",ok,durationMs:Math.round(performance.now()-started)})}}

     if(repositoryAgent.tools.some(t=>t.name===name)){const {agentIdentity,...parameters}=args;const current=generation;return repositoryAgent.call(name,parameters,{owner,valid:()=>current===generation,name:typeof agentIdentity==="string"&&agentIdentity.length<=100?agentIdentity:"Agent"})}
     if(!name.startsWith("ps_"))throw wsError("invalid_operation");const {ctlActor,...psArgs}=args;if(typeof ctlActor!=="string"||ctlActor.length>256||ctlActor!=="user:"+owner&&!ctlActor.startsWith("plugin:"+owner+":"))throw wsError("scope_expired");const identity=ctlActor;
     if(name==="ps_execute"||name==="ps_execute_full"){const current=generation,{agentIdentity,recordAllowed,recordRequired,chatRepoId,...parameters}=psArgs;let audit=null;
     if(recordRequired&&recordAllowed!==true)throw wsError("ps_record_required");
     const guard=()=>{if(current!==generation||!(policyReceived?Date.now()<policyUntil:boundOwner===owner)||name==="ps_execute_full"&&!remoteFull())throw wsError("scope_expired")};
      if(recordAllowed!==true)throw wsError("ps_record_required");
      guard();if(!globalAudit.ready())throw wsError("audit_store_unavailable");
      audit={required:true,destination:"global",owner,identity,agentName:typeof agentIdentity==="string"?agentIdentity:"Agent",executionLocation:null,resolveLocation:()=>boundOwner===owner?executionLocation(guard):null,valid:()=>{try{guard();return true}catch{return false}}};
      const value=await psTasks.call("ps_execute",parameters,{remote:true,remoteGrant:name==="ps_execute_full",audit,actor:identity,requestId,valid:()=>current===generation&&(policyReceived?Date.now()<policyUntil:boundOwner===owner)&&(name!=="ps_execute_full"||remoteFull())});running.add(value.id);while(running.size>CORE.agentAPI.powershellExecution.maxTasks){const first=running.values().next().value;running.delete(first)}if(current!==generation){await psTasks.call("ps_cancel",{id:value.id},{remote:true,owned:true}).catch(()=>{});running.delete(value.id);throw Object.assign(Error("device_offline"),{code:"device_offline"})}return value}
     if(name==="ps_status"){const full=remoteFull(),status=await psTasks.call(name,psArgs,{remote:true,remoteGrant:full,actor:identity}),auditReady=globalAudit.ready();return {...status,repositoryMatched:!!rootBinding?.mainRepository,repositoryError:null,localAuditReady:auditReady,auditReady,auditDestination:"global",executionReady:status.executionReady&&auditReady}}
     const value=await psTasks.call(name,psArgs,{remote:true,owned:true,actor:identity});if(value.ended!==null&&value.ended!==undefined)running.delete(value.id);return value;
    };
    const next=createRemoteClient({endpoint:endpoint.href,owner,deviceId,credential,call:scopedCall,record,recovery:true,onPolicy:m=>{remotePolicy.sync({owner,scope:"root",revision:m.revision,policy:m.policy});policyReceived=true;policyUntil=Date.now()+CORE.agentAPI.permissionPolicy.timeoutMs},onDisconnect:cancelRemote});
    remote?.close();remote=next;return {ok:true};
   };
   remoteControl=async(action,b)=>{if(action==="remote-disconnect"){remoteVault.clear();remote?.close();remote=null;return {ok:true}}if(b?.confirm!==true||b.deviceId!==deviceId)throw Error("confirmation_required");remoteVault.save({owner:b.owner,credential:b.credential});return connectRemote(b.owner,b.credential)};
   if(process.argv.includes("--enable-remote-agent")){
    if(!process.env.CLUSTER_REMOTE_OWNER||!process.env.CLUSTER_REMOTE_CREDENTIAL)throw Error("remote_config_required");
    remoteVault.save({owner:process.env.CLUSTER_REMOTE_OWNER,credential:process.env.CLUSTER_REMOTE_CREDENTIAL});
    connectRemote(process.env.CLUSTER_REMOTE_OWNER,process.env.CLUSTER_REMOTE_CREDENTIAL);
    delete process.env.CLUSTER_REMOTE_CREDENTIAL;
   }else{try{const saved=remoteVault.load();if(saved)connectRemote(saved.owner,saved.credential)}catch{record({event:"remote_vault_restore_failed",ok:false})}}
  }
  const server=createPairServer({config:C,token,deviceId,psVersion,control,api,operationToken,executionReady,record,remoteControl});
  let timer;const shutdown=()=>{remote?.close();clearInterval(timer);control?.disconnect();server.closeAllConnections();server.close(async()=>{await api?.close();clean();process.exit(0)})};
  server.once("error",()=>{remote?.close();clearInterval(timer);clean();console.error(T.portUnavailable);process.exitCode=1});
  server.listen({host:C.host,port:C.port,exclusive:true},()=>{console.log(T.ready+"\nPORT: "+C.port+"\nTOKEN: "+token+"\n"+T.returnPage+"\n"+T.keepOpen);timer=setInterval(()=>{if(existsSync(stop))shutdown()},500);});
  process.once("SIGINT",shutdown);process.once("SIGTERM",shutdown);process.once("exit",clean);
 }catch(e){clean();throw e}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){(process.argv.includes("--supervise")?superviseAgent({runtime:fileURLToPath(import.meta.url),dir:dirname(fileURLToPath(import.meta.url)),args:process.argv.slice(2).filter(x=>x!=="--supervise")}):main()).catch(e=>{console.error("Local Agent: "+(e.code==="EEXIST"?"already_running_or_stale_lock":"setup_failed"));process.exitCode=1})}
