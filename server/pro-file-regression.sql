BEGIN;
SET LOCAL ROLE pro_runtime;
SELECT set_config('pro.owner_id','file-test-a',true);
DO $$
DECLARE w uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); n uuid:=gen_random_uuid(); op uuid:=gen_random_uuid();
 payload bytea:=convert_to('hello','UTF8'); h text; x jsonb; r jsonb;
BEGIN
 h:=encode(sha256(payload),'hex');
 INSERT INTO pro.workspaces(owner_id,workspace_id) VALUES('file-test-a',w);
 INSERT INTO pro.devices(owner_id,workspace_id,device_id) VALUES('file-test-a',w,d);
 x:=jsonb_build_array(jsonb_build_object('operationId',op,'baseRevision',0,'type','CREATE','digest',repeat('a',64),'node',jsonb_build_object('id',n,'parent',null,'kind','document','name','file.txt','metadata',jsonb_build_object('fsType','file','file',jsonb_build_object('revision',1,'bytes',5,'count',1,'hash',h,'mime','text/plain','modified',0)),'deleted',false)));
 BEGIN
   PERFORM pro.apply_file_batch('file-test-a',w,d,x);
   RAISE EXCEPTION 'incomplete file published';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'incomplete file' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM pro.nodes WHERE node_id=n) THEN RAISE EXCEPTION 'partial node leaked'; END IF;
 BEGIN
   PERFORM pro.stage_file_chunk('file-test-a',w,d,op,n,1,0,payload,repeat('b',64));
   RAISE EXCEPTION 'invalid hash accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'chunk hash mismatch' THEN RAISE; END IF; END;
 PERFORM pro.stage_file_chunk('file-test-a',w,d,op,n,1,0,payload,h);
 PERFORM pro.stage_file_chunk('file-test-a',w,d,op,n,1,0,payload,h);
 IF (SELECT count(*) FROM pro.file_staging WHERE operation_id=op)<>1 THEN RAISE EXCEPTION 'stage duplicate'; END IF;
 r:=pro.apply_file_batch('file-test-a',w,d,x);
 IF r->0->>'status' IS DISTINCT FROM 'ack' THEN RAISE EXCEPTION 'publish failed: %',r; END IF;
 IF NOT EXISTS(SELECT 1 FROM pro.objects WHERE object_id=n AND revision=1 AND checksum=h AND byte_size=5)
 OR NOT EXISTS(SELECT 1 FROM pro.chunks WHERE object_id=n AND revision=1 AND chunk_no=0 AND pro.chunks.payload=convert_to('hello','UTF8')) THEN RAISE EXCEPTION 'published bytes unavailable'; END IF;
 PERFORM pro.stage_file_chunk('file-test-a',w,d,op,n,1,0,payload,h);
 r:=pro.apply_file_batch('file-test-a',w,d,x);
 IF r->0->>'status' IS DISTINCT FROM 'ack' OR EXISTS(SELECT 1 FROM pro.file_staging WHERE operation_id=op) OR (SELECT count(*) FROM pro.changes WHERE operation_id=op)<>1 THEN RAISE EXCEPTION 'replay not idempotent'; END IF;
 PERFORM set_config('pro.owner_id','file-test-b',true);
 IF EXISTS(SELECT 1 FROM pro.chunks WHERE object_id=n) OR EXISTS(SELECT 1 FROM pro.objects WHERE object_id=n) THEN RAISE EXCEPTION 'cross tenant file leak'; END IF;
END $$;
ROLLBACK;
