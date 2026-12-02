BEGIN;
ALTER TABLE cn_agent_grants ALTER COLUMN expires_at DROP NOT NULL;
ALTER TABLE cn_agent_approvals ADD COLUMN IF NOT EXISTS duration_minutes integer;
DELETE FROM cn_agent_approvals;
COMMIT;
