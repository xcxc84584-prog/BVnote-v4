import {CORE} from "./linkcore.js?v=0112";
const C=CORE.auth;
export function inspectBrowser({userAgent="",secureContext=false,directoryPicker=false}={}){
 const embedded=C.embeddedMarkers.find(([,pattern])=>new RegExp(pattern,"i").test(userAgent))?.[0]||null;
 return {embedded,android:new RegExp(C.chromeAndroidPattern,"i").test(userAgent),secureContext:!!secureContext,directoryPicker:!!directoryPicker,reason:embedded?"embedded":!secureContext?"insecure":!directoryPicker?"storage":null};
}
export function currentBrowser(){return inspectBrowser({userAgent:globalThis.navigator?.userAgent||"",secureContext:globalThis.isSecureContext,directoryPicker:typeof globalThis.showDirectoryPicker==="function"})}
export function validatedRedirect(value,base=globalThis.location?.href||CORE.auth.appUrl){const u=new URL(value),expected=new URL(base);if(u.protocol!=="https:"||u.username||u.password||u.origin!==expected.origin||u.pathname!==expected.pathname)throw Error("invalid_url");return u}
export function hasExternalAttempt(value){return new URL(value).searchParams.get(C.externalBrowserParam)===C.externalBrowserValue}
export function externalBrowserUrl(value,base){const u=validatedRedirect(value,base);u.searchParams.set(C.externalBrowserParam,C.externalBrowserValue);return u.href}
export function chromeIntentUrl(value,base){const u=validatedRedirect(value,base);u.searchParams.delete(C.externalBrowserParam);const fallback=externalBrowserUrl(u.href,base);return C.chromeIntentScheme+"://"+u.host+u.pathname+u.search+u.hash+"#Intent;scheme=https;package="+C.chromePackage+";S.browser_fallback_url="+encodeURIComponent(fallback)+";end"}
export function compatibilityEvent(event,environment,storage=globalThis.localStorage){try{const saved=JSON.parse(storage.getItem(C.diagnosticKey)||"[]");const rows=Array.isArray(saved)?saved:[];rows.push({event,environment:environment.embedded||environment.reason||"supported",ts:new Date().toISOString()});storage.setItem(C.diagnosticKey,JSON.stringify(rows.slice(-C.diagnosticLimit)));return true}catch{return false}}
export function takeCompatibilityEvents(storage=globalThis.localStorage){try{const rows=JSON.parse(storage.getItem(C.diagnosticKey)||"[]");storage.removeItem(C.diagnosticKey);return Array.isArray(rows)?rows:[]}catch{return []}}

export function storageChromeRecommended(error,environment=currentBrowser(),userAgent=globalThis.navigator?.userAgent||""){
 const code=error?.name||error?.code||"",message=error?.message||"";
 if(code==="AbortError"||message==="mismatch")return false;
 if(environment.reason==="storage"||environment.reason==="embedded"||["NotSupportedError","NotImplementedError"].includes(code)||message==="unsupported")return true;
 const nonChromeAndroid=environment.android&&(!/Chrome\//i.test(userAgent)||/SamsungBrowser|EdgA|OPR|UCBrowser|Vivaldi|Firefox|HuaweiBrowser|MiuiBrowser|\bwv\b/i.test(userAgent));
 return nonChromeAndroid&&["NotAllowedError","SecurityError","TypeError","InvalidStateError","UnknownError"].includes(code);
}
