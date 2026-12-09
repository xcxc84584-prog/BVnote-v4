// Shared bounded lexical retrieval, UTF-8 range reading and JSON aggregation.
// Retrieval is local and read-only; only selected excerpts/aggregates leave the source.
import {CORE} from "./linkcore.js?v=0121";
const C=CORE.agentAPI.ai,fail=code=>Object.assign(Error(code),{code});
const decoder=()=>new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});
const enc=new TextEncoder();
const schema=(properties,required)=>({type:"object",properties,required,additionalProperties:false});
const str={type:"string"},num={type:"integer"};
export const ragTools=Object.freeze([
 {name:"rag_read",description:"Read a UTF-8 attachment by BYTE offset; follow next until null for exhaustive analysis. Returns exact byte coverage. Use rag_json_summary for whole JSON statistics.",inputSchema:schema({id:str,offset:num,version:str},["id"])},
 {name:"rag_search",description:"Rank lexical passages (BM25, multilingual including CJK) in a bounded window of a text attachment. Continue at next to cover the entire file. Search hits alone are not whole-file statistics.",inputSchema:schema({id:str,query:str,offset:num,limit:num,version:str},["id","query"])},
 {name:"rag_json_summary",description:"Parse a complete bounded JSON attachment locally. Get root structure, or exact counts for a selected array via JSON pointer and optional groupBy relative JSON pointer, e.g. /events and /event. Returns total records and top groups; no raw records.",inputSchema:schema({id:str,pointer:str,groupBy:str,version:str},["id"])}
].map(t=>Object.freeze({...t,annotations:Object.freeze({readOnlyHint:true,destructiveHint:false})})));
export const isRagTool=name=>ragTools.some(t=>t.name===name);
export function isRagText(row){return /^text\//i.test(row.mime||"")||/\.(?:txt|md|markdown|csv|tsv|json|jsonl|ndjson|xml|html|css|js|ts|jsx|tsx|py|c|cpp|h|hpp|java|rs|go|sql|log|yaml|yml|sh|ps1|ini|toml)$/i.test(row.name||"")||/^(?:application\/(?:json|xml|x-ndjson|javascript))(?:;|$)/i.test(row.mime||"")}
const int=(x,min,max)=>{if(!Number.isSafeInteger(x)||x<min||x>max)throw fail("invalid_range");return x};
const continuation=b=>(b&192)===128;
export function createRagSource({size,read,guard=()=>{},version}){
 if(!Number.isSafeInteger(size)||size<0)throw fail("invalid_attachment");
 let revision=version;
 async function range(offset,length){guard();const r=await read(offset,length);guard();if(r.size!==size||!(r.bytes instanceof Uint8Array)||r.bytes.length!==Math.min(length,size-offset))throw fail("attachment_size_mismatch");if(r.version!==undefined){if(revision!==undefined&&revision!==r.version)throw fail("file_changed");revision=r.version}return r.bytes}
 return {size,guard,range,get version(){return revision}};
}
export function blobRagSource(blob,guard=()=>{}){return createRagSource({size:blob.size,guard,version:typeof blob.lastModified==="number"?String(blob.lastModified)+":"+blob.size:undefined,read:async(offset,length)=>({size:blob.size,bytes:new Uint8Array(await blob.slice(offset,offset+length).arrayBuffer())})})}
function verifyVersion(source,args){if(args.version!==undefined&&source.version!==undefined&&args.version!==source.version)throw fail("file_changed")}
async function passage(source,offset,maxBytes){
 int(offset,0,source.size);if(offset===source.size)return {text:"",end:offset};
 const b=await source.range(offset,Math.min(maxBytes+4,source.size-offset));if(continuation(b[0]))throw fail("invalid_utf8_offset");
 let end=Math.min(maxBytes,b.length);while(end<b.length&&continuation(b[end]))end--;
 if(!end)throw fail("invalid_utf8_offset");
 let text;try{text=decoder().decode(b.subarray(0,end))}catch{throw fail("invalid_utf8")}
 return {text,end:offset+end};
}
export async function readRag(source,args={}){
 verifyVersion(source,args);const offset=int(args.offset??0,0,source.size);const p=await passage(source,offset,C.ragChunkBytes);verifyVersion(source,args);
 return {offset,end:p.end,size:source.size,text:p.text,next:p.end<source.size?p.end:null,version:source.version};
}
// Existing character-offset API remains compatible and never needs to allocate the entire document.
export async function readTextPage(blob,offset,guard=()=>{}){
 int(offset,0,Number.MAX_SAFE_INTEGER);const reader=blob.stream().getReader(),dec=decoder();let at=0,text="",done=false;
 try{while(!done&&text.length<=C.toolResultChars/2){guard();const r=await reader.read();guard();done=r.done;let s;try{s=dec.decode(r.value,{stream:!done})}catch{throw fail("invalid_utf8")}if(at+s.length>offset)text+=s.slice(Math.max(0,offset-at));at+=s.length}
 let end=Math.min(text.length,C.toolResultChars/2);if(end<text.length&&end>0&&/[\uD800-\uDBFF]/.test(text[end-1]))end--;const part=text.slice(0,end);return {offset,text:part,next:!done||text.length>end?offset+end:null};
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
}
function tokens(text){
 const words=text.normalize("NFKC").toLowerCase().match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+|[\p{L}\p{N}_]+/gu)||[],out=[];
 for(const w of words){if(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(w)){const chars=[...w];out.push(...chars);for(let i=1;i<chars.length;i++)out.push(chars[i-1]+chars[i])}else out.push(w)}
 return out;
}
export async function searchRag(source,args){
 verifyVersion(source,args);if(typeof args.query!=="string"||!args.query.trim()||args.query.length>C.searchChars)throw fail("invalid_query");
 const offset=int(args.offset??0,0,source.size),limit=int(args.limit??C.ragTopK,1,C.ragTopK),query=[...new Set(tokens(args.query))];if(!query.length)throw fail("invalid_query");
 let at=offset,previous="",chunks=[],total=0;const df=new Map();
 while(at<source.size&&at-offset<C.ragScanBytes){source.guard();const p=await passage(source,at,Math.min(C.ragChunkBytes,C.ragScanBytes-(at-offset)));if(p.end<=at)throw fail("invalid_range");
 const text=previous+p.text,from=at-enc.encode(previous).length,ts=tokens(text),counts=new Map();for(const t of ts)counts.set(t,(counts.get(t)||0)+1);for(const t of query)if(counts.has(t))df.set(t,(df.get(t)||0)+1);chunks.push({from,end:p.end,text,counts,length:ts.length});total+=ts.length;at=p.end;previous=[...p.text].slice(-C.ragOverlapChars).join("");
 // At most three bytes remain at the window boundary; the next page begins at this code point.
 if(at<source.size&&C.ragScanBytes-(at-offset)<4)break;
 }
 verifyVersion(source,args);const avg=total/Math.max(1,chunks.length)||1;
 const excerpt=c=>{const lower=c.text.toLowerCase(),terms=[args.query.toLowerCase(),...query.sort((a,b)=>b.length-a.length)];let at=-1;for(const term of terms){at=lower.indexOf(term);if(at>=0)break}let from=Math.max(0,at-Math.floor(C.ragExcerptChars/4));if(from>0&&/[\uDC00-\uDFFF]/.test(c.text[from]))from--;return {excerptOffset:c.from+enc.encode(c.text.slice(0,from)).length,text:c.text.slice(from,from+C.ragExcerptChars)}};
 const hits=chunks.map(c=>{let score=0;for(const t of query){const f=c.counts.get(t)||0;if(f)score+=Math.log(1+(chunks.length-(df.get(t)||0)+.5)/((df.get(t)||0)+.5))*f*2.2/(f+1.2*(.25+.75*c.length/avg))}return {offset:c.from,end:c.end,score:Math.round(score*10000)/10000,...excerpt(c)}}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.offset-b.offset).slice(0,limit);
 while(hits.length&&JSON.stringify(hits).length>C.toolResultChars/2)hits.pop();return {method:"bm25",offset,scannedEnd:at,size:source.size,next:at<source.size?at:null,complete:offset===0&&at===source.size,hits,version:source.version};
}
function pointer(value,path){if(path==="")return value;if(typeof path!=="string"||!path.startsWith("/")||path.length>C.searchChars||/~(?![01])/u.test(path))throw fail("invalid_pointer");for(const part of path.slice(1).split("/").map(s=>s.replace(/~1/g,"/").replace(/~0/g,"~"))){if(value===null||typeof value!=="object"||!Object.hasOwn(value,part))return undefined;value=value[part]}return value}
export async function jsonSummary(source,args={}){
 verifyVersion(source,args);if(source.size>C.ragJsonBytes)throw fail("json_summary_size_limit");
 const dec=decoder(),parts=[];for(let at=0;at<source.size;){const b=await source.range(at,Math.min(C.readBytes,source.size-at));try{parts.push(dec.decode(b,{stream:true}))}catch{throw fail("invalid_utf8")}at+=b.length}try{parts.push(dec.decode())}catch{throw fail("invalid_utf8")}
 let root;try{root=JSON.parse(parts.join("").replace(/^\uFEFF/,""))}catch{throw fail("invalid_json")}
 verifyVersion(source,args);const value=pointer(root,args.pointer??"");if(value===undefined)throw fail("json_pointer_not_found");
 const info={size:source.size,complete:true,pointer:args.pointer??"",version:source.version,type:Array.isArray(value)?"array":value===null?"null":typeof value};
 if(value&&typeof value==="object"&&!Array.isArray(value)){const keys=Object.keys(value);info.keyCount=keys.length;info.fields=keys.slice(0,C.ragGroupMax).map(k=>({key:k.slice(0,C.ragExcerptChars/4),type:Array.isArray(value[k])?"array":value[k]===null?"null":typeof value[k],...(Array.isArray(value[k])?{count:value[k].length}:{})}))}
 if(Array.isArray(value)){info.count=value.length;if(args.groupBy!==undefined){const counts=new Map();let missing=0,nonScalar=0;for(const row of value){source.guard();const x=pointer(row,args.groupBy);if(x===undefined){missing++;continue}if(x!==null&&!["string","number","boolean"].includes(typeof x)){nonScalar++;continue}const k=JSON.stringify(x);if(!counts.has(k)&&counts.size>=C.ragDistinctMax)throw fail("json_group_limit");counts.set(k,(counts.get(k)||0)+1)}const sorted=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));info.groupBy=args.groupBy;info.missing=missing;info.nonScalar=nonScalar;info.distinct=counts.size;info.groups=sorted.slice(0,C.ragGroupMax).map(([k,count])=>({value:k.length>C.ragExcerptChars/4?k.slice(0,C.ragExcerptChars/4):JSON.parse(k),truncated:k.length>C.ragExcerptChars/4,count}));info.otherCount=sorted.slice(C.ragGroupMax).reduce((s,x)=>s+x[1],0)}}
 else if(args.groupBy!==undefined)throw fail("json_array_required");
 if(info.groups){while(info.groups.length&&JSON.stringify(info).length>C.toolResultChars-1000){info.otherCount+=info.groups.pop().count}}if(info.fields){while(info.fields.length&&JSON.stringify(info).length>C.toolResultChars-1000)info.fields.pop()}return info;
}
export async function callRag(name,source,args){if(name==="rag_read")return readRag(source,args);if(name==="rag_search")return searchRag(source,args);if(name==="rag_json_summary")return jsonSummary(source,args);throw fail("invalid_operation")}
