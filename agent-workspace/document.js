import {CORE} from "../linkcore.js?v=0111";
const C=CORE.agentAPI.workspaceUI;
export const keyFor=(device,path)=>device+":"+path.toLowerCase();
export const joinPath=(parent,name)=>{if(typeof name!=="string"||!name||/[\\/:]/.test(name)||name==="."||name==="..")throw Error("invalid_path");return parent.replace(/\\$/,"")+"\\"+name};
const bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
export async function readDocument(link,rootId,path,valid=()=>true){
 const meta=await link.request("file.stat",{rootId,path});if(meta.kind!=="file")throw Error("not_file");
 const large=meta.size>C.editBytes,decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});let offset=0,text="",next=null;
 do{if(!valid())throw Error("cancelled");const chunk=await link.request("file.read",{rootId,path,offset,length:C.chunkBytes,encoding:"base64"});if(chunk.version!==meta.version)throw Error("file_conflict");next=chunk.next;text+=decoder.decode(bytes(chunk.content),{stream:next!==null});offset=next;if(large)break}while(next!==null);
 if(!valid())throw Error("cancelled");if(text.includes("\0"))throw Error("binary_file");
 return {...meta,text,large,next,decoder,dirty:false};
}
export async function nextChunk(link,doc){if(!doc.large||doc.next===null)return;const r=await link.request("file.read",{rootId:doc.rootId,path:doc.path,offset:doc.next,length:C.chunkBytes,encoding:"base64"});if(r.version!==doc.version)throw Error("file_conflict");const text=doc.decoder.decode(bytes(r.content),{stream:r.next!==null});if(text.includes("\0"))throw Error("binary_file");doc.text=text;doc.next=r.next}
export function encodeText(text){const data=new TextEncoder().encode(text);if(data.length>C.editBytes)throw Error("too_large");let s="";for(const v of data)s+=String.fromCharCode(v);return btoa(s)}
