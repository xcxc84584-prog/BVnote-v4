import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {CORE} from "../linkcore.js";
const C=CORE.agentAPI.workspaceUI.terminal;
const fail=code=>Object.assign(Error(code),{code});
// The installer and the actual agent must resolve the identical CommonJS entry point.
const nativeRequire=createRequire(import.meta.url);
export async function inspectNativePty(requireModule=nativeRequire){
 try{const p=requireModule("node-pty");if(typeof p?.spawn!=="function")return {pty:null,reason:"terminal_invalid_export"};return {pty:p,reason:"ready"}}
 catch(e){return {pty:null,reason:e?.code==="MODULE_NOT_FOUND"?"terminal_module_not_found":e?.code==="ERR_DLOPEN_FAILED"?"terminal_native_load_failed":"terminal_load_failed"}}
}
export async function loadNativePty(){return (await inspectNativePty()).pty}

export function createWorkspaceTerminals({pty,ps,authorized,record=()=>{},clock=Date.now}){
 const sessions=new Map();
 const size=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
 const dims=a=>{if(!size(a.cols,C.minCols,C.maxCols)||!size(a.rows,C.minRows,C.maxRows))throw fail("invalid_dimensions")};
 async function stop(s){if(!s.running)return;try{s.process.kill()}catch{if(s.running)throw fail("terminal_close_failed")}let timer;try{await Promise.race([s.exitWait,new Promise((_,reject)=>{timer=setTimeout(()=>reject(fail("terminal_close_timeout")),C.closeTimeoutMs)})])}finally{clearTimeout(timer)}}
 function remove(s){if(s.closing)return s.closing;s.closing=(async()=>{await stop(s);sessions.delete(s.id);s.outputSub?.dispose();s.exitSub?.dispose()})();return s.closing.finally(()=>{s.closing=null})}
 async function closeRoot(rootId){await Promise.all([...sessions.values()].filter(s=>s.rootId===rootId).map(remove))}
 async function closeAll(){const results=await Promise.allSettled([...sessions.values()].map(remove));return results.every(r=>r.status==="fulfilled")}
 const timer=setInterval(()=>{for(const s of sessions.values())if(!authorized(s.actor)||clock()-s.last>C.idleMs)void remove(s).catch(()=>{})},C.leaseCheckMs);timer.unref?.();
 async function call(operation,args,actor,root){
  const started=performance.now();let ok=false,bytes=0;
  try{
   if(!authorized(actor))throw fail("workspace_permission_required");
   if(operation==="terminal.create"){
    if(!pty)throw fail("terminal_dependency_missing");
    if(sessions.size>=C.maxSessions)throw fail("terminal_limit");
    dims(args);
    let process;try{process=pty.spawn(ps,["-NoLogo"],{name:"xterm-256color",cwd:root.path,cols:args.cols,rows:args.rows,useConpty:true})}catch{throw fail("terminal_spawn_failed")}
    const id=randomUUID(),s={id,actor,rootId:args.rootId,process,running:true,exitCode:null,base:0,text:"",last:clock()};
    let resolveExit;s.exitWait=new Promise(resolve=>{resolveExit=resolve});sessions.set(id,s);
    s.outputSub=process.onData(data=>{if(!sessions.has(id))return;s.text+=data;if(s.text.length>C.bufferChars){let cut=s.text.length-C.bufferChars;const c=s.text.charCodeAt(cut);if(c>=0xdc00&&c<=0xdfff)cut++;s.base+=cut;s.text=s.text.slice(cut)}});
    s.exitSub=process.onExit(e=>{s.running=false;s.exitCode=e.exitCode;resolveExit()});
    ok=true;return {sessionId:id};
   }
   const s=sessions.get(args.sessionId);if(!s||s.actor!==actor||s.rootId!==args.rootId)throw fail("terminal_not_found");s.last=clock();
   let result;
   if(operation==="terminal.close"){await remove(s);result={closed:true}}
   else if(operation==="terminal.output"){
    if(!Number.isSafeInteger(args.offset)||args.offset<0||args.offset>s.base+s.text.length)throw fail("invalid_offset");
    const start=Math.max(s.base,args.offset),i=start-s.base;let end=Math.min(s.text.length,i+C.batchChars);if(end<s.text.length){const c=s.text.charCodeAt(end);if(c>=0xdc00&&c<=0xdfff)end++}
    const data=s.text.slice(i,end);bytes=Buffer.byteLength(data);result={data,next:s.base+end,lost:start!==args.offset,running:s.running||end<s.text.length,exitCode:s.exitCode};
   }else{
    if(s.closing)throw fail("terminal_closing");if(!s.running)throw fail("terminal_exited");
    if(operation==="terminal.input"){if(typeof args.data!=="string"||!args.data.length||args.data.length>C.inputChars)throw fail("invalid_input");s.process.write(args.data);bytes=Buffer.byteLength(args.data)}
    else if(operation==="terminal.resize"){dims(args);s.process.resize(args.cols,args.rows)}
    else throw fail("invalid_operation");
    result={ok:true}
   }
   ok=true;return result;
  }finally{const durationMs=performance.now()-started;record({event:"workspace_terminal",operation,ok,durationMs:Math.round(durationMs),bytes,KBps:durationMs>0?bytes/1024*1000/durationMs:null,activeSessions:sessions.size})}
 }
 return {call,closeRoot,closeAll,available:!!pty,close(){clearInterval(timer);return closeAll()}};
}
