import {CORE} from "./linkcore.js?v=0079";
import {agentError,checkAbort} from "./agent-channel.js?v=0079";
const C=CORE.agentAPI.ai;
const schema=(properties,required=[])=>({type:"object",properties,required,additionalProperties:false});
export const chatAgentTools=Object.freeze([
 {name:"list_entries",description:"List recent messages and attachment metadata in the current chat only. Offset is newest-first.",inputSchema:schema({offset:{type:"integer"}})},
 {name:"search_entries",description:"Search current chat messages and attachment filenames by keyword. Use next offset to continue scanning.",inputSchema:schema({query:{type:"string"},offset:{type:"integer"}},["query"])},
 {name:"read_entry",description:"Read a message by ID, optionally with character offset.",inputSchema:schema({id:{type:"string"},offset:{type:"integer"}},["id"])},
 {name:"read_attachment",description:"Read UTF-8 text attachment in the current chat by ID and byte offset. Binary files are unsupported.",inputSchema:schema({id:{type:"string"},offset:{type:"integer"}},["id"])}
]);
const integer=(n,max)=>{if(!Number.isSafeInteger(n)||n<0||n>max)throw agentError("invalid_range");return n};
const meta=r=>({id:r.id,kind:r.kind,createdAt:r.createdAt,...(r.kind==="file"?{name:r.name,mime:r.mime,size:r.size}:{excerpt:String(r.text||"").slice(0,160)})});
const isText=r=>/^text\//i.test(r.mime||"")||/\.(md|txt|csv|json|js|ts|py|c|cpp|h|hpp|html|css|xml|sql|log)$/i.test(r.name||"");
export function createChatAgentAPI({rows,readAttachment,valid=()=>true,signal,record=()=>{}}){
 const snapshot=rows.slice().sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))||String(b.id).localeCompare(String(a.id))),ids=new Map(snapshot.map(r=>[r.id,r]));
 const guard=()=>{checkAbort(signal);if(!valid())throw agentError("scope_expired")};
 return {async call(name,args={}){
 const start=performance.now();let ok=false,bytes=0;try{guard();if(!args||typeof args!=="object"||Array.isArray(args)||!chatAgentTools.some(t=>t.name===name))throw agentError("invalid_operation");
 const spec=chatAgentTools.find(t=>t.name===name);if(Object.keys(args).some(k=>!Object.hasOwn(spec.inputSchema.properties,k)))throw agentError("invalid_argument");
 const offset=integer(args.offset??0,Number.MAX_SAFE_INTEGER);let result;
 if(name==="list_entries"){result={items:snapshot.slice(offset,offset+C.searchPage).map(meta),next:offset+C.searchPage<snapshot.length?offset+C.searchPage:null}}
 else if(name==="search_entries"){if(typeof args.query!=="string"||!args.query.trim()||args.query.length>C.searchChars)throw agentError("invalid_query");const q=args.query.trim().toLocaleLowerCase(),items=[];let i=offset;for(;i<snapshot.length&&i<offset+C.searchScan&&items.length<C.searchPage;i++){const r=snapshot[i],s=String(r.text??r.name??""),at=s.toLocaleLowerCase().indexOf(q);if(at>=0)items.push({...meta(r),excerpt:s.slice(Math.max(0,at-80),at+q.length+80)})}result={items,next:i<snapshot.length?i:null}}
 else{const r=ids.get(args.id);if(!r)throw agentError("not_found");if(name==="read_entry"){const s=String(r.text||"");result=r.kind==="text"?{id:r.id,kind:r.kind,createdAt:r.createdAt,text:s.slice(offset,offset+C.toolResultChars/2),next:offset+C.toolResultChars/2<s.length?offset+C.toolResultChars/2:null}:meta(r)}
 else{if(r.kind!=="file"||!isText(r))throw agentError("unsupported_attachment");if(!Number.isFinite(r.size)||r.size>C.readBytes)throw agentError("attachment_too_large");const b=await readAttachment(r);guard();if(b.size>C.readBytes||b.size!==r.size)throw agentError("attachment_size_mismatch");const chunk=b.slice(offset,offset+C.attachmentTextBytes);bytes=chunk.size;result={id:r.id,name:r.name,offset,text:await chunk.text(),next:offset+bytes<b.size?offset+bytes:null}}}
 guard();ok=true;return result;
 }finally{const durationMs=Math.round(performance.now()-start);record("storage","ai_chat_tool",{operation:chatAgentTools.some(t=>t.name===name)?name:"invalid",ok,bytes,durationMs,...(bytes&&durationMs?{KBps:Math.round(bytes/1024*1000/durationMs)}:{})})}
 }};
}
