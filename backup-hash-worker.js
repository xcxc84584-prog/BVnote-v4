import {hashBlob} from "./backup-hash.js?v=0130";
self.onmessage=async e=>{try{const hashes=await hashBlob(e.data,undefined,bytes=>self.postMessage({type:"progress",bytes}));self.postMessage({type:"result",hashes})}catch{self.postMessage({type:"error"})}};
