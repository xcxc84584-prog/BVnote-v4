import {CORE} from "./linkcore.js?v=0012";
// The active identity is supplied by the authenticated app. No remote transfer by default.
let identity=null,session=null,last=null,timer=null,queue=Promise.resolve();
const store=()=>new Promise((resolve,reject)=>{const r=indexedDB.open(CORE.journal.db,1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore("events",{keyPath:"id"});s.createIndex("owner","owner")};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
async function tx(mode,fn){const db=await store();try{return await new Promise((resolve,reject)=>{const t=db.transaction("events",mode),r=fn(t.objectStore("events"));t.oncomplete=()=>resolve(r.result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error)})}finally{db.close()}}
function append(kind,event,extra={}){if(!identity)return Promise.resolve();const record={id:crypto.randomUUID(),owner:identity,session,ts:new Date().toISOString(),version:CORE.version,kind,event,...extra};const task=queue.then(()=>tx("readwrite",s=>s.add(record)));queue=task.catch(e=>console.error("Journal write failed",e));return task}
export function record(kind,event,extra={}){append(kind,event,extra).catch(()=>{})}
function checkpoint(){if(last===null)return;const elapsed=Math.max(0,Math.round(performance.now()-last));last=document.visibilityState==="visible"?performance.now():null;if(elapsed)record("usage","foreground",{durationMs:elapsed})}
export function startJournal(sub){if(identity)return;identity=sub;session=crypto.randomUUID();last=document.visibilityState==="visible"?performance.now():null;record("session","start");timer=setInterval(checkpoint,CORE.journal.intervalMs)}
export function stopJournal(){checkpoint();record("session","end");clearInterval(timer);timer=null;last=null;identity=null;session=null;return queue}
document.addEventListener("visibilitychange",()=>{if(!identity)return;checkpoint();if(document.visibilityState==="visible"&&last===null)last=performance.now();record("ui",document.visibilityState==="visible"?"visible":"hidden")});
window.addEventListener("pagehide",()=>{checkpoint();last=null});
window.addEventListener("pageshow",()=>{if(identity&&document.visibilityState==="visible")last=performance.now()});
export async function ownEvents(){const owner=identity;if(!owner)throw Error("not_authenticated");await queue;const rows=await tx("readonly",s=>s.index("owner").getAll(owner));if(identity!==owner)throw Error("session_changed");return rows.sort((a,b)=>a.ts.localeCompare(b.ts))}
export async function ownSummary(){checkpoint();const rows=await ownEvents();return {durationMs:rows.reduce((n,r)=>n+(r.kind==="usage"?r.durationMs||0:0),0),rows}}
// Future authenticated server adapter. Server must derive owner from verified credentials,
// enforce authorization, and deduplicate by event id. No endpoint or automatic upload exists.
export async function syncOwnEvents(adapter){if(typeof adapter!=="function")throw Error("adapter_required");const owner=identity,rows=await ownEvents();if(!owner||identity!==owner)throw Error("session_changed");return adapter({schema:CORE.journal.schema,events:rows})}
export async function loggedFetch(label,input,options){const started=performance.now(),owner=identity,sessionAtStart=session;try{const response=await fetch(input,options);if(owner&&owner===identity&&sessionAtStart===session)record("http",label,{status:response.status,durationMs:Math.round(performance.now()-started),ok:response.ok});return response}catch(error){if(owner&&owner===identity&&sessionAtStart===session)record("http",label,{status:null,ok:false,durationMs:Math.round(performance.now()-started)});throw error}}
