import {CORE} from "./linkcore.js?v=0120";
// Explicit eager decode, independent of hidden DOM layout or browser lazy heuristics.
export function decodeImage(img,url,timeout=CORE.workspace.imageTimeoutMs){return new Promise((resolve,reject)=>{let done=false;const finish=err=>{if(done)return;done=true;clearTimeout(timer);img.removeEventListener("load",loaded);img.removeEventListener("error",failed);err?reject(err):resolve()};const loaded=()=>finish(img.naturalWidth>0?null:Error("decode"));const failed=()=>finish(Error("decode"));const timer=setTimeout(()=>finish(Error("timeout")),timeout);img.addEventListener("load",loaded);img.addEventListener("error",failed);img.loading="eager";img.src=url;if(img.complete&&img.naturalWidth>0)loaded();if(typeof img.decode==="function")Promise.resolve().then(()=>img.decode()).then(loaded,()=>{if(img.complete&&!img.naturalWidth)failed()})})}

// Visible images outrank speculative images; active native decodes cannot be preempted.
export class ImageDecodeQueue {
 constructor({limit,clock=()=>performance.now(),observe=()=>{}}){this.limit=limit;this.clock=clock;this.observe=observe;this.active=0;this.jobs=[];this.sequence=0}
 submit(run,priority,valid=()=>true){return new Promise((resolve,reject)=>{this.jobs.push({run,priority,valid,resolve,reject,seq:++this.sequence,queued:this.clock()});this.drain()})}
 drain(){this.jobs=this.jobs.filter(j=>{if(j.valid())return true;j.reject(Object.assign(Error("stale"),{stale:true}));return false});while(this.active<Math.max(1,this.limit())&&this.jobs.length){this.jobs.sort((a,b)=>b.priority()-a.priority()||a.seq-b.seq);const j=this.jobs.shift();if(!j.valid()){j.reject(Object.assign(Error("stale"),{stale:true}));continue}this.active++;const started=this.clock();this.observe("imageDecodeWaitMs",started-j.queued);Promise.resolve().then(j.run).then(v=>{if(j.valid())this.observe("imageDecodeMs",this.clock()-started);j.resolve(v)},j.reject).finally(()=>{this.active--;this.drain()})}}
}
export function decodedImageKB(img){const w=img.naturalWidth,h=img.naturalHeight;return Number.isFinite(w)&&Number.isFinite(h)&&w>0&&h>0?w*h*4/1024:null}

export function fitImageSize(w,h,nw,nh){if(![w,h,nw,nh].every(v=>Number.isFinite(v)&&v>0))return {width:0,height:0};const scale=Math.min(w/nw,h/nh);return {width:nw*scale,height:nh*scale}}
