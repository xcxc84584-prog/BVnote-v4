// Public data contract shared by both Pro black boxes. No Project dependency.
export const PRO_PATH="/user/pro-storage";
export const PRO_PATH_LABEL="Pro Cloud Storage";
export const MAX_BATCH=32, MAX_PAGE=32, MAX_BYTES=512*1024;
export const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const revision=v=>Number.isSafeInteger(v)&&v>=0;
export const plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
export const size=v=>new TextEncoder().encode(JSON.stringify(v)).length;
export function validNode(v){
 return plain(v)&&uuid(v.id)&&(v.parent===null||uuid(v.parent))&&v.parent!==v.id&&
 typeof v.name==="string"&&v.name.trim().length>0&&v.name.length<=255&&
 ["repository","chat","map","document","attachment","message","node"].includes(v.kind)&&
 plain(v.metadata)&&size(v.metadata)<=64*1024&&typeof v.deleted==="boolean";
}
export function validOperation(v){
 return plain(v)&&uuid(v.operationId)&&revision(v.baseRevision)&&v.baseRevision<Number.MAX_SAFE_INTEGER&&validNode(v.node)&&
 ["CREATE","UPDATE","MOVE","DELETE"].includes(v.type)&&((v.type==="DELETE")===v.node.deleted)&&
 ((v.type==="CREATE")===(v.baseRevision===0));
}
export function snapshotPS({scope,deviceId,workingDirectory}={}){
 return Object.freeze({storageMode:"PRO",storageLocation:PRO_PATH_LABEL,
 executionLocation:scope?Object.freeze({id:String(scope.id??""),name:String(scope.name??""),path:String(scope.path??""),type:String(scope.type??"")}):null,
 deviceId:deviceId??null,workingDirectory:workingDirectory??null});
}
