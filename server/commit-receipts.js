// Only metadata and hashes are stored in Neon; never store user file content.
export function createCommitReceipts(sql,owner,root){
 return {
  async claim(cmd,batchId,digest){const [fresh]=await sql`INSERT INTO cn_tsac_receipts(owner,root_id,operation_id,batch_id,digest,state) VALUES(${owner},${root},${cmd.operationId},${batchId},${digest},'applying') ON CONFLICT DO NOTHING RETURNING operation_id`;
   if(fresh)return {state:"new"};const [prior]=await sql`SELECT batch_id,digest,state,version FROM cn_tsac_receipts WHERE owner=${owner} AND root_id=${root} AND operation_id=${cmd.operationId}`;if(!prior||prior.batch_id!==batchId||prior.digest!==digest)return {state:"conflict"};return prior},
  async dependency(id){const [r]=await sql`SELECT state FROM cn_tsac_receipts WHERE owner=${owner} AND root_id=${root} AND operation_id=${id}`;return r?.state==="ack"},
  async complete(id,version){const [r]=await sql`UPDATE cn_tsac_receipts SET state='ack',version=${version},updated_at=now() WHERE owner=${owner} AND root_id=${root} AND operation_id=${id} AND state='applying' RETURNING operation_id`;if(!r)throw Error("receipt_not_confirmed")},
  async recover(id,version){const [r]=await sql`UPDATE cn_tsac_receipts SET state='ack',version=${version},updated_at=now() WHERE owner=${owner} AND root_id=${root} AND operation_id=${id} AND state='uncertain' RETURNING operation_id`;return !!r},
  async uncertain(id){await sql`UPDATE cn_tsac_receipts SET state='uncertain',updated_at=now() WHERE owner=${owner} AND root_id=${root} AND operation_id=${id} AND state='applying'`}
 }
}
