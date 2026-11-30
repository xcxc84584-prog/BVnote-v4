import {CORE} from "./linkcore.js?v=0049";
const C=CORE.workspace;
export function positionKey(owner,id,mode){return C.positionKey+":"+encodeURIComponent(owner)+":"+encodeURIComponent(id)+":"+mode}
export function readPosition(storage,key){try{const p=JSON.parse(storage.getItem(key));return p?.schema===C.positionSchema&&typeof p.anchorId==="string"&&Number.isFinite(p.offset)&&Number.isInteger(p.index)?p:null}catch{return null}}
export function writePosition(storage,key,p){try{storage.setItem(key,JSON.stringify({...p,schema:C.positionSchema}));return true}catch{return false}}
export function resolvePosition(rows,p){if(!rows.length)return -1;if(!p)return 0;const i=rows.findIndex(r=>r.id===p.anchorId);return i>=0?i:Math.max(0,Math.min(rows.length-1,p.index))}

export function shouldFollowLatest(mode,p){return mode==="chat"&&(!p||p.followLatest===true)}
