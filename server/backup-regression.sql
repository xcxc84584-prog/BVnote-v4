\set ON_ERROR_STOP on
BEGIN;
INSERT INTO cn_users(id,name,member_since) VALUES ('backup-a','A',now()),('backup-b','B',now()),('backup-n','N',NULL);
DO $$ DECLARE a uuid:='11111111-1111-4111-8111-111111111111'; b uuid:='22222222-2222-4222-8222-222222222222'; h text:=encode(sha256(convert_to('abc','UTF8')),'hex'); q jsonb; p jsonb; BEGIN
 q:=cn_backup_op('backup-n','status','{}',3,9,99,20,8,3600); IF q->>'error'<>'member_required' THEN RAISE EXCEPTION 'membership'; END IF;
 q:=cn_backup_op('backup-a','begin',jsonb_build_object('revision',NULL,'session',a),3,9,99,20,8,3600); IF q->>'session'<>a::text THEN RAISE EXCEPTION 'begin %',q; END IF;
 p:=jsonb_build_object('session',a,'path','x','kind','file','size',3,'hashes',jsonb_build_array(h));
 q:=cn_backup_op('backup-a','entry',p,3,9,99,20,8,3600);
 q:=cn_backup_op('backup-a','missing',jsonb_build_object('session',a,'hashes',jsonb_build_array(h)),3,9,99,20,8,3600); IF q->'hashes'<>jsonb_build_array(h) THEN RAISE EXCEPTION 'missing hash %',q; END IF;
 q:=cn_backup_op('backup-a','commit',jsonb_build_object('session',a),3,9,99,20,8,3600); IF q->>'error'<>'missing_chunk' THEN RAISE EXCEPTION 'commit without data %',q; END IF;
 q:=cn_backup_op('backup-a','chunk',jsonb_build_object('session',a,'hash',h,'data','YWJj'),3,9,99,20,8,3600);
 q:=cn_backup_op('backup-a','missing',jsonb_build_object('session',a,'hashes',jsonb_build_array(h)),3,9,99,20,8,3600); IF q->'hashes'<>'[]'::jsonb THEN RAISE EXCEPTION 'duplicate transfer %',q; END IF;
 q:=cn_backup_op('backup-a','commit',jsonb_build_object('session',a),3,9,99,20,8,3600); IF q->>'revision'<>a::text THEN RAISE EXCEPTION 'commit %',q; END IF;
 q:=cn_backup_op('backup-b','read',jsonb_build_object('revision',a,'hash',h),3,9,99,20,8,3600); IF q->>'error'<>'revision_changed' THEN RAISE EXCEPTION 'cross owner'; END IF;
 q:=cn_backup_op('backup-a','begin',jsonb_build_object('revision',a,'session',b),3,9,99,20,8,3600);
 q:=cn_backup_op('backup-a','remove',jsonb_build_object('session',b,'path','x'),3,9,99,20,8,3600);
 q:=cn_backup_op('backup-a','read',jsonb_build_object('revision',a,'hash',h),3,9,99,20,8,3600); IF q->>'data'<>'YWJj' THEN RAISE EXCEPTION 'active lost before commit'; END IF;
 q:=cn_backup_op('backup-a','commit',jsonb_build_object('session',b),3,9,99,20,8,3600); IF q->>'revision'<>b::text THEN RAISE EXCEPTION 'delete commit %',q; END IF;
 IF EXISTS(SELECT 1 FROM cn_backup_chunk WHERE owner='backup-a') THEN RAISE EXCEPTION 'garbage collection'; END IF;
 UPDATE cn_users SET blacklisted_at=now() WHERE id='backup-a'; q:=cn_backup_op('backup-a','status','{}',3,9,99,20,8,3600); IF q->>'error'<>'account_blocked' THEN RAISE EXCEPTION 'blacklist'; END IF;
END $$;
ROLLBACK;
