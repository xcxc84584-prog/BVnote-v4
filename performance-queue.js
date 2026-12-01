import {CORE} from "./linkcore.js?v=0070";
const P=CORE.performance,encoder=new TextEncoder(),bytes=x=>encoder.encode(JSON.stringify(x)).length;
export class PerformanceQueue{
 constructor({maxCount=P.queueMax,maxBytes=P.queueBytes,batchCount=P.reportBatch,batchBytes=P.batchBytes,maxAge=P.maxAgeMs,clock=()=>Date.now()}={}){Object.assign(this,{maxCount,maxBytes,batchCount,batchBytes,maxAge,clock});this.rows=[];this.used=0}
 push(report){const size=bytes(report);if(size>this.maxBytes||bytes({reports:[report]})>this.batchBytes)return false;this.rows.push({report,size});this.used+=size;while(this.rows.length>this.maxCount||this.used>this.maxBytes)this.used-=this.rows.shift().size;return true}
 batch(){const cutoff=this.clock()-this.maxAge;this.rows=this.rows.filter(x=>{if(x.report.timestamp>=cutoff)return true;this.used-=x.size;return false});const out=[];let size=bytes({reports:[]});for(const x of this.rows){if(out.length>=this.batchCount||size+x.size+(out.length?1:0)>this.batchBytes)break;size+=x.size+(out.length?1:0);out.push(x.report)}return out}
 accept(ids){if(!Array.isArray(ids))throw Error("invalid_ack");const accepted=new Set(ids);this.rows=this.rows.filter(x=>{if(!accepted.has(x.report.id))return true;this.used-=x.size;return false})}
 clear(){this.rows=[];this.used=0}
}
