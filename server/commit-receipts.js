// Only metadata and hashes are stored in Neon; never store user file content.
export function createCommitReceipts(sql,owner,root){
 return {
  async claim(cmd,batchId,digest){const [fresh]=await sql`INSERT INTO cn_tsac_receipts(owner,root_id,operation_id,batch_id,digest,state,entity_kind,entity_container,entity_id,remote_file_id) VALUES(${owner},${root},${cmd.operationId},${batchId},${digest},'applying',${cmd.kind??null},${cmd.container??null},${cmd.id??null},${cmd.kind==="attachments"?cmd.payload.fileId:null}) ON CONFLICT DO NOTHING RETURNING operation_id`;
   if(fresh)return {state:"new"};const [prior]=await sql`SELECT batch_id,digest,state,version FROM cn_tsac_receipts WHERE owner=${owner} AND root_id=${root} AND operation_id=${cmd.operationId}`;if(!prior||prior.batch_id!==batchId||prior.digest!==digest)return {state:"conflict"};return prior},
  async dependency(id){const [r]=await sql`SELECT state FROM cn_tsac_receipts WHERE owner=${owner} AND root_id=${root} AND operation_id=${id}`;return r?.state==="ack"},
  async attachmentDependency(ids,container,id){for(const op of ids){const [r]=await sql`SELECT remote_file_id,version FROM cn_tsac_receipts WHERE owner=${owner} AND root_id=${root} AND operation_id=${op} AND state='ack' AND entity_kind='attachments' AND entity_container=${container} AND entity_id=${id}`;if(r?.remote_file_id&&r.version)return r}return null},
  async complete(id,version){const [r]=await sql`UPDATE cn_tsac_receipts SET state='ack',version=${version},updated_at=now() WHERE owner=${owner} AND root_id=${root} AND operation_id=${id} AND state='applying' RETURNING operation_id`;if(!r)throw Error("receipt_not_confirmed")},
  async recover(id,version){const [r]=await sql`UPDATE cn_tsac_receipts SET state='ack',version=${version},updated_at=now() WHERE owner=${owner} AND root_id=${root} AND operation_id=${id} AND state='uncertain' RETURNING operation_id`;return !!r},
  async uncertain(id){await sql`UPDATE cn_tsac_receipts SET state='uncertain',updated_at=now() WHERE owner=${owner} AND root_id=${root} AND operation_id=${id} AND state='applying'`}
 }
}
