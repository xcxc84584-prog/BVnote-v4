import {readRateKBps} from "./foreground-performance.js?v=0111";
// Only called by an attachment viewer or image read; sync metadata never fetches file bytes.
export async function readWorkspaceAttachment({row,bridge,files,record=()=>{},onProgress}){
 const chainId=crypto.randomUUID(),started=performance.now();let ok=false,bytes=0,cache=false;
 const publish=p=>{try{onProgress?.(p)}catch{}};
 try{const handle=()=>files.getFileHandle(row.id);const local=await bridge?.blob(row.id);cache=!!local;const file=local||(bridge?await (await handle()).getFile({expectedSize:row.size,onProgress:publish,chainId}):await (await handle()).getFile());
  if(bridge&&file.size!==row.size)throw Error("attachment_size_mismatch");bytes=file.size;ok=true;return file
 }finally{const durationMs=performance.now()-started,KBps=cache?null:readRateKBps(bytes,durationMs);try{record("storage",bridge?"tsac_attachment_read":"workspace_attachment_read",{chainId,ok,cache:cache?"hit":"miss",bytes,durationMs:Math.round(durationMs),...(KBps===null?{}:{KBps:Math.round(KBps)})})}catch{}}
}
