import {CORE} from "./linkcore.js?v=0079";
import {readRateKBps} from "./foreground-performance.js?v=0079";
// Only called by an attachment viewer or image read; sync metadata never fetches file bytes.
export async function readWorkspaceAttachment({row,bridge,files,record=()=>{},onProgress}){
 if(!bridge)return (await files.getFileHandle(row.id)).getFile();
 const chainId=crypto.randomUUID(),started=performance.now();let ok=false,bytes=0,cache=false;
 const publish=p=>{try{onProgress?.(p)}catch{}};
 try{const local=await bridge.blob(row.id);cache=!!local;const file=local||await (await files.getFileHandle(row.id)).getFile({expectedSize:row.size,onProgress:publish});
  if(file.size!==row.size)throw Error("attachment_size_mismatch");bytes=file.size;ok=true;return file
 }finally{const durationMs=performance.now()-started,KBps=cache?null:readRateKBps(bytes,durationMs);try{record("storage","tsac_attachment_read",{chainId,ok,cache:cache?"hit":"miss",bytes,durationMs:Math.round(durationMs),...(KBps===null?{}:{KBps:Math.round(KBps)})})}catch{}}
}
