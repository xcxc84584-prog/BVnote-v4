// Cancellation is cooperative across mutations; the final persistence boundary is not interruptible.
export function createCloudTask({record=()=>{},chainId,clock=()=>performance.now()}={}){
 const controller=new AbortController();let state="running",cancelAt=null;
 return {signal:controller.signal,get state(){return state},check(){controller.signal.throwIfAborted()},cancel(){if(state!=="running")return false;state="cancelling";cancelAt=clock();controller.abort();record("ui","storage_cancel_requested",{chainId});return true},seal(){controller.signal.throwIfAborted();state="committing"},finish(){if(state==="cancelling")record("ui","storage_cancel_complete",{chainId,ok:true,durationMs:Math.round(clock()-cancelAt)});state="finished"}};
}
