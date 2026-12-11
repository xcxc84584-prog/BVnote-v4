\set ON_ERROR_STOP on
BEGIN;
INSERT INTO cn_users(id,name) VALUES ('dev-ci-a','Developer'),('dev-ci-b','Other');
DO $$ BEGIN IF EXISTS(SELECT 1 FROM cn_users WHERE id IN ('dev-ci-a','dev-ci-b') AND developer_since IS NOT NULL) THEN RAISE EXCEPTION 'default developer privilege'; END IF; END $$;
UPDATE cn_users SET developer_since=now() WHERE id='dev-ci-a';
INSERT INTO cn_account_list_audit(owner,list,enabled) VALUES ('dev-ci-a','developers',true);
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM cn_users WHERE id='dev-ci-a' AND developer_since IS NOT NULL AND member_since IS NULL AND blacklisted_at IS NULL) THEN RAISE EXCEPTION 'independent developer role failed'; END IF; IF EXISTS(SELECT 1 FROM cn_users WHERE id='dev-ci-b' AND developer_since IS NOT NULL) THEN RAISE EXCEPTION 'cross account grant'; END IF; END $$;
UPDATE cn_users SET member_since=now(),blacklisted_at=now(),developer_since=NULL WHERE id='dev-ci-a';
INSERT INTO cn_account_list_audit(owner,list,enabled) VALUES ('dev-ci-a','developers',false);
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM cn_users WHERE id='dev-ci-a' AND developer_since IS NULL AND member_since IS NOT NULL AND blacklisted_at IS NOT NULL) THEN RAISE EXCEPTION 'independent revoke failed'; END IF; IF (SELECT count(*) FROM cn_account_list_audit WHERE owner='dev-ci-a' AND list='developers')<>2 THEN RAISE EXCEPTION 'developer audit missing'; END IF; END $$;
ROLLBACK;
