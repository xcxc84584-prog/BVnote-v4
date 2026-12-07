// Latest-value coalescing: at most one in-flight write, final value is never overwritten by an older reply.
export function createCapacityWriter({delay,valid,send,onValue=()=>{},onSaved=()=>{},onError=()=>{}}){
 let saved=null,wanted=null,timer=null,pending=null,generation=0;
 const clear=()=>{clearTimeout(timer);timer=null};
 function paint(){if(wanted!==null)onValue(wanted,wanted!==saved||!!pending)}
 function pump(){clear();if(pending||!valid()||wanted===null||wanted===saved)return pending;
  const value=wanted,token=generation;
  let request;try{if(token!==generation||!valid())throw Error("scope_expired");request=send(value)}catch(e){request=Promise.reject(e)}
  pending=Promise.resolve(request).then(r=>{if(token!==generation||!valid())return;if(r?.capacity!==value)throw Error("invalid_response");saved=value;onSaved(value)}).catch(()=>{if(token!==generation||!valid())return;if(wanted===value)wanted=saved;onError()}).finally(()=>{pending=null;if(token!==generation||!valid())return;paint();if(wanted!==saved)pump()});
  return pending;
 }
 return {reset(value){clear();generation++;saved=wanted=value;paint()},update(value){if(!Number.isSafeInteger(value)||!valid()||saved===null)return;wanted=value;paint();if(!timer&&!pending)timer=setTimeout(pump,delay)},flush(){return pump()},async settle(){clear();while(valid()&&(pending||wanted!==null&&wanted!==saved)){await pump();if(pending)await pending}},cancel(){clear();generation++;saved=wanted=null}};
}
