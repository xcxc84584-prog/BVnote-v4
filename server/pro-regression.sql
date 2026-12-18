BEGIN;
SET LOCAL ROLE pro_runtime;
SELECT set_config('pro.owner_id','test-a',true);
DO $$
DECLARE w uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); n uuid:=gen_random_uuid(); op uuid:=gen_random_uuid();
 x jsonb; r jsonb;
BEGIN
 INSERT INTO pro.workspaces(owner_id,workspace_id) VALUES('test-a',w);
 INSERT INTO pro.devices(owner_id,workspace_id,device_id) VALUES('test-a',w,d);
 x:=jsonb_build_array(jsonb_build_object('operationId',op,'baseRevision',0,'type','CREATE','digest',repeat('a',64),'node',jsonb_build_object('id',n,'parent',null,'kind','document','name','test','metadata','{}'::jsonb,'deleted',false)));
 r:=pro.apply_node_batch('test-a',w,d,x);
 IF r->0->>'status'<>'ack' OR (r->0->>'revision')::int<>1 THEN RAISE EXCEPTION 'create failed'; END IF;
 r:=pro.apply_node_batch('test-a',w,d,x);
 IF r->0->>'status'<>'ack' OR (SELECT count(*) FROM pro.changes WHERE owner_id='test-a' AND workspace_id=w)<>1 THEN RAISE EXCEPTION 'idempotency failed'; END IF;
 x:=jsonb_set(x,'{0,operationId}',to_jsonb(gen_random_uuid()));
 r:=pro.apply_node_batch('test-a',w,d,x);
 IF r->0->>'status'<>'conflict' THEN RAISE EXCEPTION 'stale revision not detected'; END IF;
 PERFORM set_config('pro.owner_id','test-b',true);
 IF EXISTS(SELECT 1 FROM pro.nodes WHERE node_id=n) THEN RAISE EXCEPTION 'tenant leak'; END IF;
 BEGIN PERFORM pro.apply_node_batch('test-a',w,d,x); RAISE EXCEPTION 'cross tenant write'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'tenant mismatch' THEN RAISE; END IF; END;
END $$;
ROLLBACK;
