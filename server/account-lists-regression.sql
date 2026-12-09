\set ON_ERROR_STOP on
BEGIN;
INSERT INTO cn_users(id,name,registered_at,registration_source) VALUES ('admin-ci-old','Old',NULL,'unknown');
INSERT INTO cn_users(id,name) VALUES ('admin-ci-new','New');
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM cn_users WHERE id='admin-ci-new' AND registered_at IS NOT NULL AND registration_source='recorded') THEN RAISE EXCEPTION 'new registration missing'; END IF; END $$;
UPDATE cn_users SET member_since=now(),blacklisted_at=now() WHERE id='admin-ci-new';
INSERT INTO cn_account_list_audit(owner,list,enabled) VALUES ('admin-ci-new','members',true),('admin-ci-new','blocked',true);
DO $$ BEGIN IF (SELECT count(*) FROM cn_account_list_audit WHERE owner='admin-ci-new')<>2 THEN RAISE EXCEPTION 'audit missing'; END IF; IF NOT EXISTS(SELECT 1 FROM cn_users WHERE id='admin-ci-old' AND registered_at IS NULL) THEN RAISE EXCEPTION 'unknown date overwritten'; END IF; END $$;
ROLLBACK;
