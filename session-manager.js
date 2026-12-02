import {CORE} from "./linkcore.js?v=0075";
const C=CORE.agentStorage;
export function readEnvelope(value,sub,now=Date.now()){try{const token=value?.token;if(value?.sub!==sub||typeof token!=="string")return null;const parts=token.split(".");if(parts.length!==2||!parts[1])return null;const payload=parts[0].replace(/-/g,"+").replace(/_/g,"/");const c=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload),x=>x.charCodeAt(0))));return c.role==="user"&&c.sub===sub&&Number.isFinite(c.exp)&&c.exp*1000>now?{sub,token,expiresAt:c.exp*1000}:null}catch{return null}}
// Client expiry inspection is not signature verification; Worker verifies every bearer.
export function createSessionManager({exchange,storage=name=>globalThis[name],clock=Date.now,record=()=>{}}){
 let current=null,pending=null,generation=0,controller=null,owner=null,remember=false;
 const names=["sessionStorage","localStorage"];
 function erase(){for(const name of names)try{storage(name).removeItem(C.loginKey)}catch{}}
 function clear(){generation++;controller?.abort();controller=null;pending=null;current=null;owner=null;remember=false;erase()}
 function restore(sub){if(owner&&owner!==sub)return null;owner=sub;if(current){const v=readEnvelope(current,sub,clock());if(v)return v;current=null}for(const name of names)try{const v=readEnvelope(JSON.parse(storage(name).getItem(C.loginKey)),sub,clock());if(v){current=v;remember=name==="localStorage";return v}}catch{}return null}
 function invalidate(token){if(!token||current?.token!==token)return false;current=null;erase();record("session","user_session_invalidated");return true}
 async function get(sub){if(pending&&owner===sub)await pending;return restore(sub)}
 function establish(profile,persist=false){const sub=profile?.sub,accessToken=profile?.accessToken;if(!sub||!accessToken)return Promise.resolve(null);if(owner===sub&&pending)return pending;clear();owner=sub;remember=!!persist;const id=generation,abort=new AbortController();controller=abort;const start=clock();const timeout=setTimeout(()=>abort.abort(),C.loginRequestMs);const task=(async()=>{try{const d=await exchange(accessToken,remember,abort.signal);if(id!==generation||abort.signal.aborted)return null;const v=readEnvelope(d,sub,clock());if(!v)throw Error("invalid_session");current=v;try{storage(remember?"localStorage":"sessionStorage").setItem(C.loginKey,JSON.stringify(v))}catch{}record("session","user_session_exchange",{ok:true,durationMs:clock()-start});return v}catch{if(id===generation)record("session","user_session_exchange",{ok:false,durationMs:clock()-start});return null}finally{clearTimeout(timeout);if(id===generation)controller=null}})();pending=task;void task.finally(()=>{if(pending===task)pending=null});return task}
 return {establish,get,restore,peek:sub=>owner===sub?readEnvelope(current,sub,clock()):null,invalidate,clear,remembered:()=>remember};
}
