import {CORE} from "./linkcore.js?v=0079";
import {createLocalStore} from "./local-store.js?v=0079";
import {createCommitOutbox} from "./commit-outbox.js?v=0079";
import {createCloudCommit,createCloudCommitTransport} from "./cloud-commit.js?v=0079";
import {createCloudRequest} from "./cloud-filesystem.js?v=0079";
import {createCloudSnapshotScanner} from "./sync-snapshot.js?v=0079";
import {createSyncEngine} from "./sync-engine.js?v=0079";
import {createCommitScheduler} from "./commit-scheduler.js?v=0079";
// Session owner supplies current credentials, never persist bearer tokens in IndexedDB.
// Activation remains explicitly gated until all entity materializers and recovery paths are ready.
export function createSyncSession({descriptor,getToken,fetcher=fetch,record=()=>{},store=createLocalStore(),streams=()=>[],intervalMs=CORE.storageProvider.cloudCommit.intervalMs}){
 const abort=new AbortController(),signal=abort.signal,options={getToken,fetcher,record,signal};
 const outbox=createCommitOutbox({store,record}),commit=createCloudCommit({descriptor,outbox,record,send:createCloudCommitTransport(options)});
 const scan=createCloudSnapshotScanner({descriptor,request:createCloudRequest(options),store});
 const engine=createSyncEngine({descriptor,store,record,signal,scan,request:createCloudCommitTransport({...options,operation:CORE.storageProvider.sync.route})});
 async function run(){signal.throwIfAborted();for(const stream of new Set(await streams())){const r=await engine.pull(stream);if(r.blocked)return {blocked:true,reason:"sync_conflict"}}if((await store.conflicts(descriptor)).length)return {blocked:true,reason:"sync_conflict"};return commit.flush()}
 const scheduler=createCommitScheduler({run,record,intervalMs});
 return {start(){if(!CORE.storageProvider.localCommit.enabled)return false;scheduler.start();return true},flush(){if(!CORE.storageProvider.localCommit.enabled)return Promise.resolve({blocked:true,reason:"commit_disabled"});return scheduler.flush()},setIntervalMs:scheduler.setIntervalMs,async dispose(){scheduler.stop();abort.abort();await store.close()}};
}
