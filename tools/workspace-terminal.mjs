import {randomUUID} from "node:crypto";
import {CORE} from "../linkcore.js";
const C=CORE.agentAPI.workspaceUI.terminal;
const fail=code=>Object.assign(Error(code),{code});
export async function loadNativePty(){try{const m=await import("node-pty");const p=m.spawn?m:m.default;return typeof p?.spawn==="function"?p:null}catch{return null}}
export function createWorkspaceTerminals({pty,ps,authorized,record=()=>{},clock=Date.now}){
 const sessions=new Map();
 const size=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
 const dims=a=>{if(!size(a.cols,C.minCols,C.maxCols)||!size(a.rows,C.minRows,C.maxRows))throw fail("invalid_dimensions")};
 function stop(s){if(!s.running)return;try{s.process.kill()}catch{throw fail("terminal_close_failed")}s.running=false}
 function remove(s){stop(s);sessions.delete(s.id);s.outputSub?.dispose();s.exitSub?.dispose()}
 function closeRoot(rootId){for(const s of sessions.values())if(s.rootId===rootId)remove(s)}
 function closeAll(){for(const s of sessions.values())try{remove(s)}catch{}}
 const timer=setInterval(()=>{for(const s of sessions.values())if(!authorized(s.actor)||clock()-s.last>C.idleMs)try{remove(s)}catch{}},C.leaseCheckMs);timer.unref?.();
 function call(operation,args,actor,root){
  const started=performance.now();let ok=false,bytes=0;
  try{
   if(!authorized(actor))throw fail("workspace_permission_required");
   if(operation==="terminal.create"){
    if(!pty)throw fail("terminal_dependency_missing");
    if(sessions.size>=C.maxSessions)throw fail("terminal_limit");
    dims(args);
    const process=pty.spawn(ps,["-NoLogo"],{name:"xterm-256color",cwd:root.path,cols:args.cols,rows:args.rows,useConpty:true});
    const id=randomUUID(),s={id,actor,rootId:args.rootId,process,running:true,exitCode:null,base:0,text:"",last:clock()};
    sessions.set(id,s);
    s.outputSub=process.onData(data=>{if(!sessions.has(id))return;s.text+=data;if(s.text.length>C.bufferChars){let cut=s.text.length-C.bufferChars;const c=s.text.charCodeAt(cut);if(c>=0xdc00&&c<=0xdfff)cut++;s.base+=cut;s.text=s.text.slice(cut)}});
    s.exitSub=process.onExit(e=>{s.running=false;s.exitCode=e.exitCode});
    ok=true;return {sessionId:id};
   }
   const s=sessions.get(args.sessionId);if(!s||s.actor!==actor||s.rootId!==args.rootId)throw fail("terminal_not_found");s.last=clock();
   let result;
   if(operation==="terminal.close"){remove(s);result={closed:true}}
   else if(operation==="terminal.output"){
    if(!Number.isSafeInteger(args.offset)||args.offset<0||args.offset>s.base+s.text.length)throw fail("invalid_offset");
    const start=Math.max(s.base,args.offset),i=start-s.base;let end=Math.min(s.text.length,i+C.batchChars);if(end<s.text.length){const c=s.text.charCodeAt(end);if(c>=0xdc00&&c<=0xdfff)end++}
    const data=s.text.slice(i,end);bytes=Buffer.byteLength(data);result={data,next:s.base+end,lost:start!==args.offset,running:s.running||end<s.text.length,exitCode:s.exitCode};
   }else{
    if(!s.running)throw fail("terminal_exited");
    if(operation==="terminal.input"){if(typeof args.data!=="string"||!args.data.length||args.data.length>C.inputChars)throw fail("invalid_input");s.process.write(args.data);bytes=Buffer.byteLength(args.data)}
    else if(operation==="terminal.resize"){dims(args);s.process.resize(args.cols,args.rows)}
    else throw fail("invalid_operation");
    result={ok:true}
   }
   ok=true;return result;
  }finally{const durationMs=performance.now()-started;record({event:"workspace_terminal",operation,ok,durationMs:Math.round(durationMs),bytes,KBps:durationMs>0?bytes/1024*1000/durationMs:null,activeSessions:sessions.size})}
 }
 return {call,closeRoot,closeAll,available:!!pty,close(){clearInterval(timer);closeAll()}};
}
