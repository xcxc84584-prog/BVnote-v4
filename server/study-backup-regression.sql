BEGIN;
INSERT INTO cn_users(id,name,member_since,developer_since)
 VALUES ('study-access-test','Study',now(),NULL);
DO $$
DECLARE u text:='study-access-test'; result jsonb;
BEGIN
 result:=cn_study_backup_op(u,'status','{}',3,9,99,20,8,3600);
 IF result IS DISTINCT FROM '{"revision":null}'::jsonb THEN RAISE EXCEPTION 'member without developer must have access'; END IF;
 UPDATE cn_users SET developer_since=now(),member_since=NULL WHERE id=u;
 result:=cn_study_backup_op(u,'status','{}',3,9,99,20,8,3600);
 IF result->>'error' IS DISTINCT FROM 'member_required' THEN RAISE EXCEPTION 'membership check'; END IF;
 UPDATE cn_users SET member_since=now() WHERE id=u;
 result:=cn_study_backup_op(u,'status','{}',3,9,99,20,8,3600);
 IF result IS DISTINCT FROM '{"revision":null}'::jsonb OR EXISTS(SELECT 1 FROM cn_backup_state WHERE owner=u) THEN RAISE EXCEPTION 'scope isolation'; END IF;
 UPDATE cn_users SET blacklisted_at=now() WHERE id=u;
 result:=cn_study_backup_op(u,'status','{}',3,9,99,20,8,3600);
 IF result->>'error' IS DISTINCT FROM 'account_blocked' THEN RAISE EXCEPTION 'blacklist check'; END IF;
END;
$$;
ROLLBACK;
