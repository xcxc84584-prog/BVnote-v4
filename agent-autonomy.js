import {CORE} from "./linkcore.js?v=0098";
const A=CORE.agentAPI.autonomy;
export function autonomyPolicy(level){return A.levels.find(p=>p.level===level)||A.levels[A.defaultLevel-1]}
export function readAutonomy(owner,storage){if(!owner)return A.defaultLevel;try{return autonomyPolicy(Number((storage??globalThis.localStorage).getItem(A.storagePrefix+owner))).level}catch{return A.defaultLevel}}
export function saveAutonomy(owner,level,storage){if(!owner)return false;try{(storage??globalThis.localStorage).setItem(A.storagePrefix+owner,String(autonomyPolicy(level).level));return true}catch{return false}}
function stable(value){if(Array.isArray(value))return value.map(stable);if(value&&typeof value==="object")return Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])]));return value}
export function createLoopGuard(policy){const history=[];return {observe(name,args,result){if(!policy.loopProtection)return false;const signature=JSON.stringify([name,stable(args),stable(result)]);history.push(signature);if(history.length>A.cycleWindow)history.shift();for(let period=1;period<=A.cyclePeriodMax;period++){const n=period*A.repeatLimit;if(history.length<n)continue;const tail=history.slice(-n);if(tail.every((v,i)=>v===tail[i%period]))return true}return false}}}
