import test from "node:test";
import assert from "node:assert/strict";
import {CORE} from "../linkcore.js";
import {storageDescriptor,storageIdentity,storageCacheKey} from "../storage-provider.js";
const {local,cloud}=CORE.storageProvider.providers;
test("storage descriptors are serializable and isolate owner, provider and root",()=>{
 const a=storageDescriptor({provider:local,owner:"u",rootId:"r"});
 assert.deepEqual(JSON.parse(JSON.stringify(a)),a);
 assert.ok(Object.isFrozen(a));
 for(const change of [{provider:cloud},{owner:"v"},{rootId:"s"}]){
  const b=storageDescriptor({...a,...change});
  assert.notEqual(storageIdentity(a),storageIdentity(b));
  assert.notEqual(storageCacheKey(a,"repo","file"),storageCacheKey(b,"repo","file"));
 }
 assert.equal(storageIdentity(a),storageIdentity(JSON.parse(JSON.stringify(a))));
 assert.notEqual(storageCacheKey(a,"a","b"),storageCacheKey(a,"a/b"));
});
test("invalid descriptors fail closed",()=>{
 for(const v of [{},{provider:"unknown",owner:"u",rootId:"r"},{provider:local,owner:"",rootId:"r"},{provider:cloud,owner:"u",rootId:""}])assert.throws(()=>storageDescriptor(v),/invalid_storage_descriptor/);
 assert.throws(()=>storageIdentity({schema:999,provider:local,owner:"u",rootId:"r"}),/invalid_storage_descriptor/);
});
test("repository root constants do not alter Agent binding",()=>{
 assert.equal(CORE.storageProvider.cloud.rootName,"Cluster note");
 assert.equal(CORE.storageProvider.cloud.directory,"cloud repositories");
 assert.equal(CORE.agentStorage.folderPrefix,"ClusterNote");
});
