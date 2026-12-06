import {CORE} from "./linkcore.js?v=0112";
const C=CORE.storageProvider.cloudCommit;
export function createCommitScheduler({run,record=()=>{},intervalMs=C.intervalMs,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let interval=normalize(intervalMs),timer=null,active=null,running=false,failures=0;
 function normalize(n){if(!Number.isInteger(n)||n<C.minIntervalMs||n>C.maxIntervalMs)throw RangeError("commit_interval");return n}
 function schedule(ms=interval){if(timer!==null)clearTimer(timer);timer=null;if(running)timer=setTimer(()=>{timer=null;void flush().catch(()=>{})},ms)}
 function flush(request){if(active)return active;if(timer!==null){clearTimer(timer);timer=null}
  active=Promise.resolve().then(()=>run(request)).then(result=>{failures=0;if(result?.blocked||result?.cancelled)running=false;return result},e=>{failures++;try{record("storage","cloud_commit_retry",{ok:false,count:failures})}catch{}throw e}).finally(()=>{active=null;schedule(failures?C.retryDelaysMs[Math.min(failures-1,C.retryDelaysMs.length-1)]:interval)});return active}
 return {start(){if(!running){running=true;if(!active)schedule()}},stop(){running=false;if(timer!==null)clearTimer(timer);timer=null},flush,setIntervalMs(n){interval=normalize(n);if(!active)schedule()},async settle(){try{await active}catch{}},get intervalMs(){return interval},get running(){return running},get busy(){return active!==null}};
}
