// Call the native Workers fetch with its global receiver. An unbound injected
// fetch works in Node but can throw Illegal invocation in workerd.
export const workerFetch=(url,init)=>globalThis.fetch(url,init);

// Do not require AbortSignal.any or an incoming Request.signal. Older
// compatibility dates may not provide a usable disconnect signal.
export function requestDeadline(request,ms){
 const controller=new AbortController();
 let incoming=null,timer=null,timedOut=false,closed=false;
 const disconnect=()=>controller.abort();
 try{const s=request?.signal;if(s&&typeof s.addEventListener==="function"&&typeof s.removeEventListener==="function"){incoming=s;if(s.aborted)disconnect();else s.addEventListener("abort",disconnect,{once:true})}}catch{incoming=null}
 timer=setTimeout(()=>{timedOut=true;controller.abort()},ms);
 return {signal:controller.signal,get timedOut(){return timedOut},close(){if(closed)return;closed=true;clearTimeout(timer);incoming?.removeEventListener("abort",disconnect)}};
}
// Only fixed exception categories cross the API boundary. Never echo messages.
export function transportCause(error,deadline){
 if(deadline?.timedOut||error?.name==="TimeoutError")return "deadline";
 if(deadline?.signal.aborted||error?.name==="AbortError")return "aborted";
 const msg=typeof error?.message==="string"?error.message:"";
 if(/illegal invocation|incorrect this reference/i.test(msg))return "fetch_binding";
 if(/redirect/i.test(msg))return "redirect";
 if(/dns|resolve host|name resolution/i.test(msg))return "dns";
 if(/tls|ssl|certificate/i.test(msg))return "tls";
 if(/network|fetch failed|connection|socket/i.test(msg))return "network";
 if(error?.name==="TypeError")return "runtime_type";
 return "unknown";
}
