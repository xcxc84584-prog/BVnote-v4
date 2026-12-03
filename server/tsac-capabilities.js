import {CORE} from "../linkcore.js";
const M=CORE.storageProvider.manualTransfer;
export async function receiptSchemaReady(sql){
 try{const [r]=await sql`SELECT (SELECT count(*)::int FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='cn_tsac_receipts' AND column_name IN ('owner','root_id','operation_id','batch_id','digest','state','version','updated_at','entity_kind','entity_container','entity_id','remote_file_id')) AS columns, EXISTS(SELECT 1 FROM information_schema.table_constraints t JOIN information_schema.key_column_usage k ON k.constraint_schema=t.constraint_schema AND k.constraint_name=t.constraint_name AND k.table_schema=t.table_schema AND k.table_name=t.table_name WHERE t.table_schema=current_schema() AND t.table_name='cn_tsac_receipts' AND t.constraint_type='PRIMARY KEY' GROUP BY t.constraint_schema,t.constraint_name HAVING array_agg(k.column_name::text ORDER BY k.ordinal_position)=ARRAY['owner','root_id','operation_id']::text[]) AS primary_ok`;return r?.columns===12&&r?.primary_ok===true}catch{return false}
}
export async function handleTSACCapabilities(sql,c){
 const ready=(M.enabled||CORE.storageProvider.localCommit.enabled)&&await receiptSchemaReady(sql);
 return Response.json({ok:ready,manual:ready,protocol:M.protocol,rootId:c.folder,...(ready?{}:{error:"tsac_schema_not_ready"})},{status:ready?200:503,headers:{"Cache-Control":"no-store"}})
}
