// Content-free numeric samples. Existing admin charts consume CORE.performance.metrics.
export function observeSyncEvent(perf,event,d={}){
 const add=(k,v)=>perf.observe(k,v),duration={local_commit:"localCommitMs",cloud_commit:"cloudCommitMs",sync_pull:"syncPullMs",attachment_transfer:"attachmentTransferMs",storage_cancel_complete:"cloudCancellationMs",tsac_cancel_complete:"cloudCancellationMs"}[event];
 if(duration)add(duration,d.durationMs);
 if(event==="cloud_commit")add("cloudAckCount",d.ackCount);
 if(event==="cloud_commit_retry")add("cloudCommitRetryCount",1);
 if(event==="cloud_request_dedup")add("cloudRequestDedupCount",1);
 if(event==="cloud_directory_cache"||event==="cloud_metadata_cache")add(event==="cloud_directory_cache"?"cloudDirectoryCacheHitPercent":"cloudMetadataCacheHitPercent",d.cache==="hit"?100:0);
 if(event==="commit_batch_prepare"&&d.count>0&&d.commandCount>=0&&d.commandCount<=d.count)add("commitCompressionPercent",100*(d.count-d.commandCount)/d.count);
 if(event==="ai_tool_result")add("agentReadKBps",d.KBps);
 if(event==="ai_agent_respond")add("agentHttpLatencyMs",d.durationMs);
 if(event==="storage_http")add("cloudTransferKBps",d.KBps);
 if(event==="sync_pull")add("syncConflictCount",d.blocked);
 if(event==="sync_summary"){add("syncPendingCount",d.count);add("syncPendingKB",d.bytes/1024)}
}
