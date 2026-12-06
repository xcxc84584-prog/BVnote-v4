import {CORE} from "./linkcore.js?v=0111";
const C=CORE.agentAPI.localPS,enc=new TextEncoder();
const psConsent={"zh-TW":"是否啟用限時 PowerShell 固定診斷？","en":"Enable time-limited fixed PowerShell diagnostics?","fr":"Activer les diagnostics PowerShell fixes à durée limitée ?","ja":"期限付きの固定 PowerShell 診断を有効にしますか？","es":"¿Activar diagnósticos PowerShell fijos por tiempo limitado?","hi":"समय-सीमित निश्चित PowerShell निदान सक्षम करें?"};
const b64=bytes=>{let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)};
const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,"0")).join("");
export const blockedPort=n=>C.blockedPorts.includes(n);
export const validPort=n=>Number.isInteger(n)&&n>=C.minPort&&n<=C.maxPort&&!blockedPort(n);
export const validToken=s=>typeof s==="string"&&s.length===C.tokenBytes*2&&/^[a-f0-9]+$/.test(s);
export const windowsCandidate=nav=>! /android|iphone|ipad|ipod/i.test(nav?.userAgent||"")&&(/^win/i.test(nav?.userAgentData?.platform||nav?.platform||"")||/\bWindows(?: NT)?\b/i.test(nav?.userAgent||""));
export const managedModulePaths=Object.freeze(["linkcore.js","core/performance.js","core/auth.js","core/agent.js","core/repository.js","core/viewer.js","core/workspace.js","core/admin.js","core/journal.js","agent-permission-policy.js","agent-channel.js","agent-autonomy.js","agent-binary.js","agent-rag.js","tools/path-approval.mjs","tools/path-control.mjs","tools/path-upload.mjs","tools/authorized-path-api.mjs","tools/repository-agent.mjs","remote-agent-protocol.js","tools/remote-agent-client.mjs","tools/workspace-terminal.mjs"]);
export async function buildSetup({format,locale,text,template,runtime,modules=null,crypto=globalThis.crypto}){
 if(!C.formats.includes(format)||!CORE.languages.includes(locale)||typeof template!=="string"||typeof runtime!=="string")throw Error("invalid_setup");
 const bytes=enc.encode(runtime);if(bytes.length+enc.encode(template).length>C.maxDownloadBytes)throw Error("setup_too_large");
 const entries=[];if(modules!==null){for(const path of managedModulePaths){if(typeof modules[path]!=="string")throw Error("missing_module");const data=enc.encode(modules[path]);entries.push({path,data:b64(data),sha256:hex(new Uint8Array(await crypto.subtle.digest("SHA-256",data)))})}entries.push({path:"package.json",data:b64(enc.encode('{"type":"module"}')),sha256:hex(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode('{"type":"module"}'))))})}const bundle=b64(enc.encode(JSON.stringify(entries)));if(bundle.length+bytes.length+enc.encode(template).length>C.maxDownloadBytes*4)throw Error("setup_too_large");
 const config={...C,version:CORE.version,managedModules:modules!==null};const cfg=b64(enc.encode(JSON.stringify({config,text:{...text,psConsent:psConsent[locale]},locale}))),digest=hex(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)));
 let ps=template.replace("__CONFIG_B64__",cfg).replace("__RUNTIME_B64__",b64(bytes)).replace("__RUNTIME_SHA__",digest).replace("__MODULES_B64__",bundle);
 if(ps.includes("__CONFIG_B64__")||ps.includes("__RUNTIME_B64__")||ps.includes("__RUNTIME_SHA__"))throw Error("setup_template_invalid");
 if(format==="ps1")return "\uFEFF"+ps.replace(/\r?\n/g,"\r\n");
 // Self-contained CMD: no second download, global policy changes, or remote script execution.
 return '@echo off\r\nsetlocal\r\nchcp 65001 >nul\r\nset "CLUSTER_SETUP_FILE=%~f0"\r\npowershell.exe -NoLogo -NoProfile -Command "$line=(Get-Content -LiteralPath $env:CLUSTER_SETUP_FILE | Where-Object { $_.StartsWith('+"'::PAYLOAD '"+') } | Select-Object -First 1); if(-not $line){exit 1}; $code=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line.Substring(10))); & ([ScriptBlock]::Create($code))"\r\nset "RESULT=%ERRORLEVEL%"\r\npause\r\nexit /b %RESULT%\r\n::PAYLOAD '+b64(enc.encode(ps))+'\r\n';
}
export async function loopbackPermission(permissions=globalThis.navigator?.permissions){for(const name of C.permissionNames){try{const state=(await permissions?.query({name}))?.state;if(["granted","denied","prompt"].includes(state))return state}catch{}}return "unknown"}
export function pairOutcome(error,aborted=false,permission="unknown"){if(aborted)return "timeout";if(C.pairOutcomes.includes(error?.message))return error.message;if(permission==="denied")return "permission_denied";return "network_error"}
export async function verifyLocalPS({port,token,fetcher=fetch,crypto=globalThis.crypto,signal,onResponse=()=>{}}){
 if(!validPort(port)||!validToken(token))throw Error("invalid_pair");
 const nonce=hex(crypto.getRandomValues(new Uint8Array(C.nonceBytes))),body=JSON.stringify({nonce});
 const res=await fetcher("http://"+C.host+":"+port+C.path,{method:"POST",mode:"cors",credentials:"omit",cache:"no-store",redirect:"error",targetAddressSpace:"loopback",headers:{"Content-Type":"application/json"},body,signal});
 let size=0;const chunks=[],reader=res.body?.getReader();if(!reader)throw Error("invalid_response");try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>C.maxBodyBytes){await reader.cancel();throw Error("invalid_response")}chunks.push(value)}}finally{reader.releaseLock()}
 onResponse({status:res.status,bytesIn:enc.encode(body).length,bytesOut:size});
 if(!res.ok)throw Error("http_error");const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}let d;try{d=JSON.parse(new TextDecoder().decode(bytes))}catch{throw Error("invalid_response")}
 if(d.protocol!==C.protocol||d.nonce!==nonce||d.port!==port||typeof d.executionReady!=="boolean"||! /^[0-9a-f-]{36}$/i.test(d.deviceId||"")||! /^\d+(?:\.\d+){1,3}$/.test(d.psVersion||"")||! /^[a-f0-9]{64}$/.test(d.proof||""))throw Error("invalid_response");
 const raw=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));const key=await crypto.subtle.importKey("raw",raw(token),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 if(!await crypto.subtle.verify("HMAC",key,raw(d.proof),enc.encode(JSON.stringify([d.protocol,d.nonce,d.deviceId,d.version,d.psVersion,d.port]))))throw Error("invalid_token");
 if(d.version!==CORE.version)throw Error("version_mismatch");
 let controlReady=false;if(d.controlReady!==undefined){if(typeof d.controlReady!=="boolean"||!/^[a-f0-9]{64}$/.test(d.capabilityProof||"")||!await crypto.subtle.verify("HMAC",key,raw(d.capabilityProof),enc.encode(JSON.stringify([d.protocol,d.nonce,d.deviceId,d.version,d.psVersion,d.port,d.controlReady]))))throw Error("invalid_token");controlReady=d.controlReady}
 if(d.executionReady||d.executionProof!==undefined){if(!/^[a-f0-9]{64}$/.test(d.executionProof||"")||!await crypto.subtle.verify("HMAC",key,raw(d.executionProof),enc.encode(JSON.stringify([d.protocol,d.nonce,d.deviceId,d.version,d.psVersion,d.port,controlReady,d.executionReady]))))throw Error("invalid_token")}
 return {deviceId:d.deviceId,version:d.version,psVersion:d.psVersion,port,trace:d.trace,controlReady,executionReady:d.executionReady};
}
