import {CORE} from "./linkcore.js?v=0159";
const C=CORE.storageProvider;
const nonempty=v=>typeof v==="string"&&v.trim().length>0;
export function storageDescriptor({provider,owner,rootId}={}){
 if(!(Object.values(C.providers).includes(provider)||provider==="pro"&&rootId==="pro-v1")||!nonempty(owner)||!nonempty(rootId))throw Error(C.errors.invalidDescriptor);
 return Object.freeze({schema:C.descriptorSchema,provider,owner,rootId});
}
export function storageIdentity(descriptor){
 if(!descriptor||descriptor.schema!==C.descriptorSchema)throw Error(C.errors.invalidDescriptor);
 const d=storageDescriptor(descriptor);
 return JSON.stringify([d.owner,d.provider,d.rootId]);
}
export function storageCacheKey(descriptor,...path){
 return JSON.stringify([storageIdentity(descriptor),...path]);
}

const identities=new WeakMap(),descriptors=new WeakMap();
export const registeredStorageDescriptor=root=>descriptors.get(root)||null;
export function registerStorageRoot(root,descriptor){const identity=storageIdentity(descriptor);identities.set(root,identity);descriptors.set(root,Object.freeze({...descriptor}));return identity}
export function rootStorageIdentity(root,owner){return identities.get(root)||owner}
