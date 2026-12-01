import {CORE} from "./linkcore.js?v=0066";
const C=CORE.auth;
export function inspectBrowser({userAgent="",secureContext=false,directoryPicker=false}={}){
 const embedded=C.embeddedMarkers.find(([,pattern])=>new RegExp(pattern,"i").test(userAgent))?.[0]||null;
 return {embedded,secureContext:!!secureContext,directoryPicker:!!directoryPicker,reason:embedded?"embedded":!secureContext?"insecure":!directoryPicker?"storage":null};
}
export function currentBrowser(){return inspectBrowser({userAgent:globalThis.navigator?.userAgent||"",secureContext:globalThis.isSecureContext,directoryPicker:typeof globalThis.showDirectoryPicker==="function"})}
export function externalBrowserUrl(value){const u=new URL(value);u.searchParams.set(C.externalBrowserParam,C.externalBrowserValue);return u.href}
export function compatibilityEvent(event,environment,storage=globalThis.localStorage){try{const saved=JSON.parse(storage.getItem(C.diagnosticKey)||"[]");const rows=Array.isArray(saved)?saved:[];rows.push({event,environment:environment.embedded||environment.reason||"supported",ts:new Date().toISOString()});storage.setItem(C.diagnosticKey,JSON.stringify(rows.slice(-C.diagnosticLimit)));return true}catch{return false}}
export function takeCompatibilityEvents(storage=globalThis.localStorage){try{const rows=JSON.parse(storage.getItem(C.diagnosticKey)||"[]");storage.removeItem(C.diagnosticKey);return Array.isArray(rows)?rows:[]}catch{return []}}
