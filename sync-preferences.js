import {CORE} from "./linkcore.js?v=0093";
const C=CORE.storageProvider.cloudCommit,K=CORE.storageProvider.syncUI.settingsKey;
export function normalizeSyncPreferences(v){return {batch:typeof v?.batch==="boolean"?v.batch:true,intervalMs:Number.isInteger(v?.intervalMs)&&v.intervalMs>=C.minIntervalMs&&v.intervalMs<=C.maxIntervalMs?v.intervalMs:C.intervalMs}}
export function createSyncPreferences({storage}={}){let value;try{storage??=globalThis.localStorage;value=JSON.parse(storage?.getItem(K))}catch{}let current=normalizeSyncPreferences(value);const listeners=new Set();return {get value(){return {...current}},set(v){const next=normalizeSyncPreferences(v);if(!storage)throw Error("sync_preferences_unavailable");storage.setItem(K,JSON.stringify(next));current=next;for(const fn of listeners)fn({...current});return {...current}},subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}}}
export const syncPreferences=createSyncPreferences();
