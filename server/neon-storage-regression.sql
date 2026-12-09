-- Execute against a disposable CI database after schema.sql.
BEGIN;
INSERT INTO cn_users(id,name,member_since) VALUES('neon-ci-a','A',now()),('neon-ci-b','B',now());
INSERT INTO cn_users(id,name) VALUES('neon-ci-nonmember','N');
DO $$
DECLARE a uuid;b uuid;f uuid;v uuid;session uuid;r jsonb;g uuid:=gen_random_uuid();
BEGIN
 r:=cn_neon_operation('neon-ci-nonmember','status','{}',16,4,1024,2,60);
 IF r->>'error' IS DISTINCT FROM 'member_required' THEN RAISE EXCEPTION 'nonmember accepted: %',r; END IF;
 r:=cn_neon_operation('neon-ci-a','status','{}',16,4,1024,2,60); a:=(r->'folder'->>'id')::uuid;
 r:=cn_neon_operation('neon-ci-b','status','{}',16,4,1024,2,60); b:=(r->'folder'->>'id')::uuid;
 IF a IS NULL OR b IS NULL OR a=b THEN RAISE EXCEPTION 'roots not isolated'; END IF;
 r:=cn_neon_operation('neon-ci-a','create',jsonb_build_object('parentId',a,'name','a.md','content','YQ=='),16,4,1024,2,60); f:=(r->'file'->>'id')::uuid;v:=(r->'file'->>'version')::uuid;
 IF f IS NULL OR v IS NULL THEN RAISE EXCEPTION 'create failed: %',r; END IF;
 r:=cn_neon_operation('neon-ci-b','read',jsonb_build_object('id',f),16,4,1024,2,60);
 IF r->>'error' IS DISTINCT FROM 'not_found' THEN RAISE EXCEPTION 'cross-account read: %',r; END IF;
 r:=cn_neon_operation('neon-ci-a','upload_start',jsonb_build_object('id',f,'parentId',a,'name','a.md','version',v,'total',6),16,4,1024,2,60);session:=(r->>'session')::uuid;
 IF session IS NULL THEN RAISE EXCEPTION 'upload failed: %',r; END IF;
 r:=cn_neon_operation('neon-ci-a','upload_chunk',jsonb_build_object('session',session,'offset',0,'content','YWJjZA=='),16,4,1024,2,60);
 IF r->>'nextOffset' IS DISTINCT FROM '4' THEN RAISE EXCEPTION 'chunk failed: %',r; END IF;
 r:=cn_neon_operation('neon-ci-a','read',jsonb_build_object('id',f),16,4,1024,2,60);
 IF r->>'content' IS DISTINCT FROM 'YQ==' THEN RAISE EXCEPTION 'partial upload was visible: %',r; END IF;
 r:=cn_neon_operation('neon-ci-a','upload_chunk',jsonb_build_object('session',session,'offset',4,'content','ZWY='),16,4,1024,2,60);
 IF r->>'done' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'commit failed: %',r; END IF;
 r:=cn_neon_operation('neon-ci-a','upload_status',jsonb_build_object('session',session),16,4,1024,2,60);
 IF r->>'done' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'completion receipt missing: %',r; END IF;
 r:=cn_neon_operation('neon-ci-a','read',jsonb_build_object('id',f),16,4,1024,2,60);
 IF r->>'content' IS DISTINCT FROM 'YWJjZGVm' THEN RAISE EXCEPTION 'final bytes differ: %',r; END IF;
 INSERT INTO cn_neon_agent_grants(id,owner,root_id,permissions,expires_at) VALUES(g,'neon-ci-a',a,'["read"]',now()+interval '1 hour');
 r:=cn_neon_operation('neon-ci-a','trash',jsonb_build_object('id',f,'confirm',true),16,4,1024,2,60,g,'["read"]');
 IF r->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'read grant deleted content'; END IF;
 UPDATE cn_users SET member_since=NULL WHERE id='neon-ci-a';
 r:=cn_neon_operation('neon-ci-a','read',jsonb_build_object('id',f),16,4,1024,2,60,g,'["read"]');
 IF r->>'error' IS DISTINCT FROM 'member_required' THEN RAISE EXCEPTION 'revoked membership accepted'; END IF;
END;
$$;
ROLLBACK;
