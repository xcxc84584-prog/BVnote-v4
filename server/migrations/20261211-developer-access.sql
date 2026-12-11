-- Independent, administrator-managed developer entitlement; existing accounts default to disabled.
BEGIN;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS developer_since timestamptz;
CREATE INDEX IF NOT EXISTS cn_users_developers ON cn_users(id) WHERE developer_since IS NOT NULL;
ALTER TABLE cn_account_list_audit DROP CONSTRAINT IF EXISTS cn_account_list_audit_list_check;
ALTER TABLE cn_account_list_audit ADD CONSTRAINT cn_account_list_audit_list_check CHECK(list IN ('members','developers','blocked'));
COMMIT;
