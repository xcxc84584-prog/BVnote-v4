import {CORE} from "../linkcore.js?v=0121";
import {languageFor,tokensFor} from "../syntax-tokenizer.js?v=0121";
const C=CORE.agentAPI.workspaceUI;
export const keyFor=(device,path)=>device+":"+path.toLowerCase();
export const joinPath=(parent,name)=>{if(typeof name!=="string"||!name||/[\\/:]/.test(name)||name==="."||name==="..")throw Error("invalid_path");return parent.replace(/\\$/,"")+"\\"+name};
const bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const decode=b=>{try{return new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(b)}catch{throw Error("invalid_utf8")}};
function lineStyle(text){const crlf=(text.match(/\r\n/g)||[]).length,rest=text.replace(/\r\n/g,"");return /\r/.test(rest)||crlf&&/\n/.test(rest)?"mixed":crlf?"crlf":"lf"}
// Read a bounded UTF-8 range. The next offset excludes incomplete characters and split CRLF.
export async function readPage(link,rootId,path,meta,offset,length=C.chunkBytes){
 const chunk=await link.request("file.read",{rootId,path,offset,length,encoding:"base64"});if(chunk.version!==meta.version)throw Error("file_conflict");
 const data=bytes(chunk.content);let end=data.length;
 if(chunk.next!==null&&end){let start=end-1;while(start>=0&&(data[start]&0xc0)===0x80)start--;if(start<0)throw Error("invalid_utf8");const lead=data[start],need=lead<0x80?1:lead>=0xc2&&lead<=0xdf?2:lead>=0xe0&&lead<=0xef?3:lead>=0xf0&&lead<=0xf4?4:0;if(!need)throw Error("invalid_utf8");if(end-start<need)end=start;if(end&&data[end-1]===13)end--}
 if(!end&&chunk.next!==null)throw Error("invalid_chunk");const text=decode(data.subarray(0,end));if(text.includes("\0"))throw Error("binary_file");
 return {text,start:offset,end:offset+end,next:offset+end<meta.size?offset+end:null,lineStyle:lineStyle(text)};
}
async function readDocumentOnce(link,rootId,path,valid){
 const meta=await link.request("file.stat",{rootId,path});if(meta.kind!=="file")throw Error("not_file");
 const large=meta.size>C.editBytes;let p=await readPage(link,rootId,path,meta,0);if(!valid())throw Error("cancelled");
 if(!large){let text=p.text;while(p.next!==null){p=await readPage(link,rootId,path,meta,p.next);if(!valid())throw Error("cancelled");text+=p.text}p={text,start:0,end:meta.size,next:null,lineStyle:lineStyle(text)}}
 return {...meta,...p,lineOffset:0,syntaxState:"",large,editable:meta.size<=C.patchMaxBytes&&p.lineStyle!=="mixed",history:[],dirty:false};
}
export async function readDocument(link,rootId,path,valid=()=>true){for(let attempt=0;;attempt++){if(!valid())throw Error("cancelled");try{return await readDocumentOnce(link,rootId,path,valid)}catch(e){if(!["file_changed","file_conflict","file_busy"].includes(e.message)||attempt>=C.explorer.readRetries)throw e}}}
export async function nextChunk(link,doc){if(!doc.large||doc.next===null)return;const p=await readPage(link,doc.rootId,doc.path,doc,doc.next);const lines=doc.text.split("\n"),language=languageFor(doc.path);let syntaxState=doc.syntaxState||"";for(const line of lines)syntaxState=tokensFor(line,language,syntaxState).state;const lineOffset=(doc.lineOffset||0)+lines.length-1;doc.history.push({start:doc.start,lineOffset:doc.lineOffset||0,syntaxState:doc.syntaxState||""});Object.assign(doc,p,{lineOffset,syntaxState,dirty:false,editable:doc.size<=C.patchMaxBytes&&p.lineStyle!=="mixed"})}
export async function previousChunk(link,doc){if(!doc.large||!doc.history.length)return;const old=doc.history.at(-1),p=await readPage(link,doc.rootId,doc.path,doc,old.start);doc.history.pop();Object.assign(doc,p,{lineOffset:old.lineOffset,syntaxState:old.syntaxState,dirty:false,editable:doc.size<=C.patchMaxBytes&&p.lineStyle!=="mixed"})}
export function encodeText(text,style="lf"){if(style==="mixed")throw Error("mixed_line_endings");const data=new TextEncoder().encode(style==="crlf"?text.replace(/\r?\n/g,"\r\n"):text);if(data.length>C.editBytes)throw Error("too_large");let s="";for(const v of data)s+=String.fromCharCode(v);return btoa(s)}
