import {CORE} from "./linkcore.js?v=0123";
import {agentError,checkAbort} from "./agent-channel.js?v=0123";
import {engine} from "./pdf-viewer.js?v=0123";
const C=CORE.agentAPI.ai;
// Reuse the existing pinned PDF.js loader; load only on explicit tool call.
export async function readAgentPdf(blob,page,offset,signal,load=engine){
 checkAbort(signal);const pdf=await load();checkAbort(signal);const data=new Uint8Array(await blob.arrayBuffer());checkAbort(signal);
 const task=pdf.getDocument({data,isEvalSupported:false,disableFontFace:true,stopAtErrors:true});
 const cancel=()=>{void task.destroy().catch(()=>{})};signal?.addEventListener("abort",cancel,{once:true});
 try{const doc=await task.promise;checkAbort(signal);if(page>doc.numPages)throw agentError("invalid_range");const p=await doc.getPage(page);try{const content=await p.getTextContent();checkAbort(signal);let text="";for(const item of content.items){if(typeof item.str==="string"){text+=item.str+(item.hasEOL?"\n":" ");if(text.length>C.artifactChars)throw agentError("pdf_text_limit")}}const part=text.slice(offset,offset+C.toolResultChars/2);return {page,pages:doc.numPages,text:part,next:offset+part.length<text.length?offset+part.length:null,imageOnly:!text.trim()}}finally{p.cleanup()}}catch(e){checkAbort(signal);throw e?.code?e:agentError("pdf_read_failed")}finally{signal?.removeEventListener("abort",cancel);await task.destroy().catch(()=>{})}
}
