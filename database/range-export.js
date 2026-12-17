import {downloadFilename} from "../download-filename.js?v=0150";
import {CORE} from "../linkcore.js?v=0150";
const C=CORE.adminLogs;
export function localDateTime(ms){const d=new Date(ms);return new Date(ms-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
export function parseLocalLogRange(start,end){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(end))throw Error("invalid_range");
 const a=new Date(start),b=new Date(end);if(!Number.isFinite(+a)||!Number.isFinite(+b)||localDateTime(+a)!==start||localDateTime(+b)!==end||+b<+a||+b-+a>C.rangeExport.maxDays*86400000)throw Error("invalid_range");
 return {from:a.toISOString(),before:b.toISOString()};
}
// Both global and individual logs are views of cn_logs. Export that table once,
// with performance packets in a separate array. Use the same time boundaries.
export async function collectLogRange({call,range,valid=()=>true}){
 const check=()=>{if(!valid())throw Error("cancelled")},parts=['{"format":"cluster-note-log-range","schema":1,"range":'+JSON.stringify({from:range.from,to:range.before})+',"logs":['];
 let count=0,chains=0;for(const scope of ["global","chain"]){if(scope==="chain")parts.push('],"eventChains":[');let cursor=null,first=true;do{check();const q=new URLSearchParams({scope,all:"1",export:"1",from:range.from,before:range.before});if(cursor)q.set("cursor",cursor);
 const page=await call("/admin/log-view/records?"+q);check();if(!Array.isArray(page.rows)||page.before!==range.before||page.cursor&&page.cursor===cursor)throw Error("invalid_page");
 for(const row of page.rows){parts.push((first?"":",")+"\n"+JSON.stringify(row));first=false;if(scope==="chain")chains++;else count++}cursor=page.cursor}while(cursor)}
 parts.push('],"counts":'+JSON.stringify({logs:count,eventChains:chains})+'}');check();return new Blob(parts,{type:"application/json"});
}
export async function downloadLogRange(options){const blob=await collectLogRange(options);if(options.valid&&!options.valid())return;const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=downloadFilename(C.exportPrefix+"-logs-"+options.range.from.replace(/[:.]/g,"-")+"--"+options.range.before.replace(/[:.]/g,"-")+".json");document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),C.revokeMs)}
