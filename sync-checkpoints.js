import {CORE} from "./linkcore.js?v=0130";
const C=CORE.storageProvider.sync;
export const validCursor=v=>typeof v==="string"&&v.length>0&&v.length<=C.maxCursorLength;
export async function collectChanges(request,cursor,signal){
 let current=cursor,changed=false;const seen=new Set();
 for(let i=0;i<C.maxPages;i++){signal?.throwIfAborted();if(seen.has(current))throw Error("sync_cursor_loop");seen.add(current);
  const page=await request({cursor:current});signal?.throwIfAborted();if(page.reset===true)return {reset:true};if(page.ok!==true||typeof page.changed!=="boolean"||!validCursor(page.cursor)||typeof page.more!=="boolean")throw Error("invalid_sync_cursor");
  changed||=page.changed;if(!page.more)return {cursor:page.cursor,changed};current=page.cursor
 }throw Error("sync_page_budget");
}
