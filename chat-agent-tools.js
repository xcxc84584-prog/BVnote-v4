import {makeArtifact,safeFilename,supportedText,inspectZip} from "./agent-artifacts.js?v=0126";
import {CORE} from "./linkcore.js?v=0126";
import {resourceLimits} from "./agent-autonomy.js?v=0126";
import {agentError,checkAbort,safeAgentCode} from "./agent-channel.js?v=0126";
import {binaryAttachment} from "./agent-binary.js?v=0126";
import {officeMime,readOffice} from "./agent-office.js?v=0126";
import {ragTools,isRagTool,isRagText,blobRagSource,readTextPage,callRag} from "./agent-rag.js?v=0126";
const C=CORE.agentAPI.ai;
const schema=(properties,required=[])=>({type:"object",properties,required,additionalProperties:false});
export const chatAgentTools=Object.freeze([
 {name:"list_entries",description:"List recent messages and attachment metadata in the current chat only. Offset is newest-first.",inputSchema:schema({offset:{type:"integer"}})},
 {name:"search_entries",description:"Search current chat messages and attachment filenames by keyword. Use next offset to continue scanning.",inputSchema:schema({query:{type:"string"},offset:{type:"integer"}},["query"])},
 {name:"read_entry",description:"Read a message by ID, optionally with character offset.",inputSchema:schema({id:{type:"string"},offset:{type:"integer"}},["id"])},
 {name:"read_attachment",description:"Read UTF-8 text attachment by character offset (next until null); use rag_read for efficient byte-offset pagination, rag_search for retrieval and rag_json_summary for exact JSON counts. For PDFs and ZIPs use dedicated tools.",inputSchema:schema({id:{type:"string"},offset:{type:"integer"}},["id"])},
 {name:"read_visual",description:"Read actual image pixels (PNG/JPEG/WebP/GIF) or PDF visual content from a current-chat attachment, within the configured binary attachment size limit. Use only when user requests analysis of the attachment.",inputSchema:schema({id:{type:"string"}},["id"])},
 {name:"read_pdf",description:"Extract bounded text from one page of a current-chat PDF. Image-only pages have no extractable text.",inputSchema:schema({id:{type:"string"},page:{type:"integer"},offset:{type:"integer"}},["id","page"])},
 {name:"read_document",description:"List DOCX, XLSX, PPTX text-bearing package parts or read one selected XML member with offset. Read only; no macros or external links.",inputSchema:schema({id:{type:"string"},member:{type:"string"},offset:{type:"integer"}},["id"])},
 {name:"read_zip",description:"List ZIP members or read a selected UTF-8 text member without extracting to disk.",inputSchema:schema({id:{type:"string"},member:{type:"string"},offset:{type:"integer"}},["id"])}
]);
const artifactFields={name:{type:"string"},content:{type:"string"},entries:{type:"array",items:schema({name:{type:"string"},content:{type:"string"},source_id:{type:"string"}},["name"])}};
export const chatFileTools=Object.freeze([
 {name:"create_attachment",description:"Create and attach a real file to the current chat. For .pdf or .docx give plain text content; for .xlsx give content as a JSON array of rows (numbers, strings, booleans or null); for .pptx give content as a JSON array of objects with title and body strings; for .jpg, .jpeg or .png give a JSON object {width,height,background,shapes} with solid #RRGGBB colors; shapes use type rect (x,y,width,height,color), circle (x,y,radius,color), line (x,y,x2,y2,width,color), or text (x,y,text,size,color); for .zip give entries of generated text or existing attachment IDs; for .cpp and other text formats give source content. Never execute generated code.",inputSchema:schema(artifactFields,["name"]),annotations:{readOnlyHint:false,destructiveHint:false}},
 {name:"rename_attachment",description:"Rename an existing current-chat attachment after user approval.",inputSchema:schema({id:{type:"string"},name:{type:"string"}},["id","name"]),annotations:{readOnlyHint:false,destructiveHint:true}},
 {name:"replace_attachment",description:"Replace an existing attachment with a generated file after user approval. The new attachment is saved first; its ID may change. Use the same content format as create_attachment; replacement regenerates the document and does not preserve its original layout.",inputSchema:schema({id:{type:"string"},...artifactFields},["id","name"]),annotations:{readOnlyHint:false,destructiveHint:true}},
 {name:"delete_attachment",description:"Delete a specific current-chat attachment after user approval; never delete a repository.",inputSchema:schema({id:{type:"string"}},["id"]),annotations:{readOnlyHint:false,destructiveHint:true}}
]);
export const toolsForChat=(write=false,extended=true)=>{const read=extended?chatAgentTools:chatAgentTools.filter(t=>!["read_visual","read_document"].includes(t.name));return write?[...read,...ragTools,...chatFileTools]:[...read,...ragTools]};
const integer=(n,max)=>{if(!Number.isSafeInteger(n)||n<0||n>max)throw agentError("invalid_range");return n};
const meta=r=>({id:r.id,kind:r.kind,createdAt:r.createdAt,...(r.kind==="file"?{name:r.name,mime:r.mime,size:r.size}:{excerpt:String(r.text||"").slice(0,160)})});
const isText=r=>isRagText(r)||supportedText(r.name);
export function createChatAgentAPI({rows,readAttachment,readPdf,mutate,canWrite=()=>false,createPdf,extended=true,valid=()=>true,signal,record=()=>{},limits=resourceLimits(CORE.agentAPI.autonomy.defaultLevel)}){
 let actions=0,written=0,reservedActions=0,reservedBytes=0;const snapshot=rows.filter(r=>r.psRecord?.type!=="powershell").map(r=>({...r})).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))||String(b.id).localeCompare(String(a.id))),ids=new Map(snapshot.map(r=>[r.id,r]));
 const guard=()=>{checkAbort(signal);if(!valid())throw agentError("scope_expired")};
 async function checkedBlob(r,max){guard();if(!r||r.kind!=="file")throw agentError("not_attachment");if(!Number.isSafeInteger(r.size)||r.size<0||r.size>max)throw agentError("attachment_too_large");const b=await readAttachment(r);guard();if(!(b instanceof Blob)||b.size!==r.size||b.size>max)throw agentError("attachment_size_mismatch");return b}
 function syncChanges(value){for(const id of value.removed||[]){ids.delete(id);const i=snapshot.findIndex(r=>r.id===id);if(i>=0)snapshot.splice(i,1)}for(const row of value.rows||[]){const copy={...row},i=snapshot.findIndex(r=>r.id===copy.id);ids.set(copy.id,copy);if(i>=0)snapshot[i]=copy;else snapshot.unshift(copy)}}
 return {async call(name,args={}){
 const start=performance.now();let ok=false,bytes=0,reservation=false,byteReservation=0,reason;try{guard();if(!args||typeof args!=="object"||Array.isArray(args)||!toolsForChat(true,extended).some(t=>t.name===name))throw agentError("invalid_operation");
 const spec=toolsForChat(true,extended).find(t=>t.name===name);if(Object.keys(args).some(k=>!Object.hasOwn(spec.inputSchema.properties,k)))throw agentError("invalid_argument");
 const offset=integer(args.offset??0,Number.MAX_SAFE_INTEGER);let result;
 if(chatFileTools.some(t=>t.name===name)){
 if(!mutate||!canWrite())throw agentError("file_permission_denied");if(actions+reservedActions>=limits.fileActionsMax)throw agentError("file_action_limit");reservedActions++;reservation=true;const target=name==="create_attachment"?null:ids.get(args.id);if(name!=="create_attachment"&&(!target||target.kind!=="file"))throw agentError("not_found");
 let artifact=null;if(name==="create_attachment"||name==="replace_attachment"){if(!extended&&Object.hasOwn(officeMime,String(args.name||"").split(".").at(-1).toLowerCase()))throw agentError("unsupported_artifact");artifact=await makeArtifact(args,{...(createPdf?{pdf:createPdf}:{}),readSource:(id,max)=>checkedBlob(ids.get(id),max),limits});bytes=artifact.blob.size;if(written+reservedBytes+bytes>limits.fileActionBytes)throw agentError("artifact_size_limit");reservedBytes+=bytes;byteReservation=bytes}
 else if(name==="rename_attachment")safeFilename(args.name);
 guard();if(!canWrite())throw agentError("file_permission_denied");const change=await mutate({operation:name,target,artifact,name:args.name});guard();if(!change||typeof change!=="object")throw agentError("file_operation_failed");actions++;written+=byteReservation;syncChanges(change);result={status:change.status||"ok",items:(change.rows||[]).map(meta),removed:change.removed||[]};
 }
 else if(name==="list_entries"){result={items:snapshot.slice(offset,offset+C.searchPage).map(meta),next:offset+C.searchPage<snapshot.length?offset+C.searchPage:null}}
 else if(name==="search_entries"){if(typeof args.query!=="string"||!args.query.trim()||args.query.length>C.searchChars)throw agentError("invalid_query");const q=args.query.trim().toLocaleLowerCase(),items=[];let i=offset;for(;i<snapshot.length&&i<offset+C.searchScan&&items.length<C.searchPage;i++){const r=snapshot[i],s=String(r.text??r.name??""),at=s.toLocaleLowerCase().indexOf(q);if(at>=0)items.push({...meta(r),excerpt:s.slice(Math.max(0,at-80),at+q.length+80)})}result={items,next:i<snapshot.length?i:null}}
 else{const r=ids.get(args.id);if(!r)throw agentError("not_found");if(name==="read_entry"){const s=String(r.text||"");result=r.kind==="text"?{id:r.id,kind:r.kind,createdAt:r.createdAt,text:s.slice(offset,offset+C.toolResultChars/2),next:offset+C.toolResultChars/2<s.length?offset+C.toolResultChars/2:null}:meta(r)}
 else if(isRagTool(name)){if(r.kind!=="file"||!isRagText(r))throw agentError("unsupported_attachment");const b=await checkedBlob(r,limits.ragMaxFileBytes);bytes=b.size;result={id:r.id,name:r.name,...await callRag(name,blobRagSource(b,guard),args)}}
 else if(name==="read_visual"){const b=await checkedBlob(r,C.binaryToolBytes);bytes=b.size;result=await binaryAttachment(r.name,b);guard()}
 else if(name==="read_pdf"){if(!/\.pdf$/i.test(r.name||"")&&r.mime!=="application/pdf")throw agentError("unsupported_attachment");if(typeof readPdf!=="function")throw agentError("unsupported_attachment");const page=integer(args.page,C.pdfReadPageMax);if(!page)throw agentError("invalid_range");const b=await checkedBlob(r,limits.documentReadBytes);bytes=b.size;result=await readPdf(b,page,offset);guard()}
 else if(name==="read_document"){const format=String(r.name||"").split(".").at(-1).toLowerCase();if(!Object.hasOwn(officeMime,format))throw agentError("unsupported_attachment");const b=await checkedBlob(r,limits.documentReadBytes);bytes=b.size;result=await readOffice(b,format,{member:args.member,offset},(blob,options)=>inspectZip(blob,{...options,limits}));guard()}
 else if(name==="read_zip"){if(!/\.zip$/i.test(r.name||"")&&r.mime!=="application/zip")throw agentError("unsupported_attachment");if(args.member!==undefined&&(typeof args.member!=="string"||args.member.length>C.fileNameBytes*4))throw agentError("invalid_argument");const b=await checkedBlob(r,limits.documentReadBytes);bytes=b.size;result=await inspectZip(b,{member:args.member,offset,limits})}
 else{if(r.kind!=="file"||!isText(r))throw agentError("unsupported_attachment");const b=await checkedBlob(r,limits.ragMaxFileBytes);bytes=b.size;result={id:r.id,name:r.name,...await readTextPage(b,offset,guard)}}}
 guard();ok=true;return result;
 }catch(e){reason=safeAgentCode(e);throw e}finally{if(reservation)reservedActions--;reservedBytes-=byteReservation;const durationMs=Math.round(performance.now()-start);record("storage","ai_chat_tool",{operation:toolsForChat(true).some(t=>t.name===name)?name:"invalid",ok,bytes,durationMs,...(reason?{reason}:{}),...(bytes&&durationMs?{KBps:Math.round(bytes/1024*1000/durationMs)}:{})})}
 }};
}
