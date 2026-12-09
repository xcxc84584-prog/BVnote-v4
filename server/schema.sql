CREATE TABLE IF NOT EXISTS cn_users (
  id text PRIMARY KEY, name text NOT NULL, usage_ms bigint NOT NULL DEFAULT 0,
  request_count bigint NOT NULL DEFAULT 0, cleared_at timestamptz NOT NULL DEFAULT '-infinity'
);
CREATE TABLE IF NOT EXISTS cn_logs (
  owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, ts timestamptz NOT NULL,
  kind text NOT NULL, event text NOT NULL, status integer, duration_ms integer, ok boolean,
  PRIMARY KEY(owner,id)
);
CREATE INDEX IF NOT EXISTS cn_logs_ts ON cn_logs(ts);
CREATE INDEX IF NOT EXISTS cn_logs_owner_ts ON cn_logs(owner,ts DESC);
-- Receipts survive detailed log deletion, preventing replay from inflating counters.
CREATE TABLE IF NOT EXISTS cn_receipts (owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, PRIMARY KEY(owner,id));
CREATE TABLE IF NOT EXISTS cn_requests (owner text NOT NULL REFERENCES cn_users(id), ts timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS cn_requests_ts ON cn_requests(ts);
CREATE TABLE IF NOT EXISTS cn_settings (id boolean PRIMARY KEY DEFAULT true CHECK(id), retention_days integer NOT NULL DEFAULT 1 CHECK(retention_days BETWEEN 1 AND 365));
INSERT INTO cn_settings(id) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS cn_admin_attempts (key text PRIMARY KEY, bucket bigint NOT NULL, attempts integer NOT NULL);

CREATE TABLE IF NOT EXISTS cn_feedback (owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, sequence bigint GENERATED ALWAYS AS IDENTITY, rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5), subject text NOT NULL CHECK(char_length(subject) BETWEEN 1 AND 100), content text NOT NULL CHECK(char_length(content) BETWEEN 1 AND 2000), created_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(owner,id));
CREATE INDEX IF NOT EXISTS cn_feedback_owner_sequence ON cn_feedback(owner,sequence DESC);
CREATE TABLE IF NOT EXISTS cn_feedback_latest (owner text PRIMARY KEY REFERENCES cn_users(id), id uuid NOT NULL, sequence bigint NOT NULL, rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5), created_at timestamptz NOT NULL, FOREIGN KEY(owner,id) REFERENCES cn_feedback(owner,id));
CREATE INDEX IF NOT EXISTS cn_feedback_latest_sequence ON cn_feedback_latest(sequence DESC);

CREATE TABLE IF NOT EXISTS cn_perf_logs(owner text NOT NULL REFERENCES cn_users(id),id uuid NOT NULL,ts timestamptz NOT NULL,sequence bigint NOT NULL,metrics jsonb NOT NULL,PRIMARY KEY(owner,id));
CREATE INDEX IF NOT EXISTS cn_perf_logs_owner_ts ON cn_perf_logs(owner,ts DESC,sequence DESC,id DESC);
CREATE INDEX IF NOT EXISTS cn_perf_logs_ts ON cn_perf_logs(ts);
CREATE TABLE IF NOT EXISTS cn_perf_latest(owner text PRIMARY KEY REFERENCES cn_users(id),id uuid NOT NULL,ts timestamptz NOT NULL,sequence bigint NOT NULL,metrics jsonb NOT NULL);

-- Feedback mail lifecycle, independent rating statistics and immutable diagnostic snapshots.
BEGIN;
ALTER TABLE cn_feedback ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'unread' CHECK(state IN ('unread','read','archived'));
ALTER TABLE cn_feedback ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE cn_feedback_latest DROP CONSTRAINT IF EXISTS cn_feedback_latest_owner_id_fkey;
CREATE INDEX IF NOT EXISTS cn_feedback_state_sequence ON cn_feedback(state,sequence DESC);
CREATE INDEX IF NOT EXISTS cn_feedback_expiry ON cn_feedback(expires_at) WHERE expires_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS cn_feedback_receipts(
 owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, PRIMARY KEY(owner,id)
);
INSERT INTO cn_feedback_receipts(owner,id) SELECT owner,id FROM cn_feedback ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS cn_feedback_backup_receipts(
 owner text NOT NULL REFERENCES cn_users(id), source_type text NOT NULL CHECK(source_type IN ('log','chain')), source_id uuid NOT NULL,
 PRIMARY KEY(owner,source_type,source_id)
);
CREATE TABLE IF NOT EXISTS cn_feedback_attachments(
 owner text NOT NULL, feedback_id uuid NOT NULL, source_type text NOT NULL, source_id uuid NOT NULL,
 source_ts timestamptz NOT NULL, payload jsonb NOT NULL,
 PRIMARY KEY(owner,source_type,source_id),
 FOREIGN KEY(owner,feedback_id) REFERENCES cn_feedback(owner,id) ON DELETE CASCADE,
 FOREIGN KEY(owner,source_type,source_id) REFERENCES cn_feedback_backup_receipts(owner,source_type,source_id)
);
CREATE INDEX IF NOT EXISTS cn_feedback_attachment_mail ON cn_feedback_attachments(owner,feedback_id,source_type,source_ts,source_id);
COMMIT;

-- v0.0.64: retain mail bodies, configure polling and attachment retention.
BEGIN;
ALTER TABLE cn_settings ADD COLUMN IF NOT EXISTS log_poll_seconds integer NOT NULL DEFAULT 15 CHECK(log_poll_seconds IN (5,10,15,30,60,120,300));
ALTER TABLE cn_settings ADD COLUMN IF NOT EXISTS read_attachment_hours integer NOT NULL DEFAULT 24 CHECK(read_attachment_hours IN (1,6,12,24,48,72,168));
ALTER TABLE cn_settings ADD COLUMN IF NOT EXISTS log_reset_at timestamptz NOT NULL DEFAULT '-infinity';
ALTER TABLE cn_feedback ADD COLUMN IF NOT EXISTS read_at timestamptz;
UPDATE cn_feedback SET read_at=expires_at-interval '24 hours' WHERE state='read' AND read_at IS NULL AND expires_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS cn_admin_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(), event text NOT NULL);
COMMIT;

-- Upgrade guard: legacy workers must not delete feedback bodies during deployment.
CREATE OR REPLACE FUNCTION cn_preserve_feedback_body() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END; $$;
DROP TRIGGER IF EXISTS cn_feedback_preserve_body ON cn_feedback;
CREATE TRIGGER cn_feedback_preserve_body BEFORE DELETE ON cn_feedback FOR EACH ROW EXECUTE FUNCTION cn_preserve_feedback_body();

CREATE TABLE IF NOT EXISTS cn_drive_credentials (
 owner text PRIMARY KEY REFERENCES cn_users(id),
 encrypted_refresh text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS cn_drive_bindings (
 owner text NOT NULL REFERENCES cn_users(id),
 scope text NOT NULL,
 folder_id text NOT NULL,
 folder_name text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner,scope)
);
CREATE TABLE IF NOT EXISTS cn_drive_oauth_states (
 state_hash text PRIMARY KEY,
 owner text NOT NULL REFERENCES cn_users(id),
 scope text NOT NULL,
 verifier text NOT NULL,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cn_drive_oauth_expiry ON cn_drive_oauth_states(expires_at);

-- Agent grants and one-time approvals. Apply before Worker deployment.
CREATE TABLE IF NOT EXISTS cn_agent_grants (
 id uuid PRIMARY KEY, owner text NOT NULL REFERENCES cn_users(id), scope text NOT NULL,
 folder_id text NOT NULL, permissions jsonb NOT NULL, allowall boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(owner,scope) REFERENCES cn_drive_bindings(owner,scope) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cn_agent_grants_owner_scope ON cn_agent_grants(owner,scope,expires_at);
CREATE TABLE IF NOT EXISTS cn_agent_approvals (
 id uuid PRIMARY KEY, owner text NOT NULL REFERENCES cn_users(id), scope text NOT NULL,
 folder_id text NOT NULL, expires_at timestamptz NOT NULL,
 FOREIGN KEY(owner,scope) REFERENCES cn_drive_bindings(owner,scope) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cn_agent_approvals_expiry ON cn_agent_approvals(expires_at);

BEGIN;
ALTER TABLE cn_agent_grants ALTER COLUMN expires_at DROP NOT NULL;
ALTER TABLE cn_agent_approvals ADD COLUMN IF NOT EXISTS duration_minutes integer;
DELETE FROM cn_agent_approvals;
COMMIT;

-- CP-06: run only during CP-10 release, before Worker deploy.
BEGIN;
CREATE TABLE IF NOT EXISTS cn_tsac_receipts (
 owner text NOT NULL REFERENCES cn_users(id),
 root_id text NOT NULL,
 operation_id uuid NOT NULL,
 batch_id uuid NOT NULL,
 digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
 state text NOT NULL CHECK (state IN ('applying','ack','uncertain')),
 version text,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner,root_id,operation_id)
);
CREATE INDEX IF NOT EXISTS cn_tsac_receipts_batch ON cn_tsac_receipts(owner,root_id,batch_id);
COMMIT;

-- CP-08: additive receipt target binding, apply after 006 at CP-10.
BEGIN;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_kind text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_container text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_id text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS remote_file_id text;
COMMIT;

-- Draft rules only; does not grant execution authority.
CREATE TABLE IF NOT EXISTS cn_agent_permission_policies (
 owner text NOT NULL REFERENCES cn_users(id) ON DELETE CASCADE,
 scope text NOT NULL CHECK (scope = 'root' OR scope ~* '^repo_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 revision integer NOT NULL CHECK (revision > 0),
 policy jsonb NOT NULL CHECK (jsonb_typeof(policy) = 'object'),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(owner,scope)
);

-- Remote device grants: additive, isolated from storage grants.
CREATE TABLE IF NOT EXISTS cn_remote_devices (owner text NOT NULL REFERENCES cn_users(id) ON DELETE CASCADE,device_id uuid NOT NULL,digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),expires_at timestamptz,revoked_at timestamptz,PRIMARY KEY(owner,device_id));
CREATE INDEX IF NOT EXISTS cn_remote_devices_expiry ON cn_remote_devices(expires_at);

-- Per-account transfer settings. Run before deploying the Worker.
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_throughput_mib integer NOT NULL DEFAULT 32 CHECK(transfer_throughput_mib BETWEEN 1 AND 128);
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_limit_mib integer NOT NULL DEFAULT 1024 CHECK(transfer_limit_mib IN (64,128,256,512,1024,2048,4096,8192));
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_revision bigint NOT NULL DEFAULT 0 CHECK(transfer_revision>=0);
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_cloud_next_at timestamptz NOT NULL DEFAULT '-infinity';

-- Account administration migration: preserve earliest currently retained account log as a one-time
-- registration estimate. New accounts receive the database clock on INSERT.
BEGIN;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS registered_at timestamptz;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS registration_source text;
WITH first_log AS (
 SELECT owner,min(ts) AS first_at
 FROM (SELECT owner,ts FROM cn_logs UNION ALL SELECT owner,ts FROM cn_perf_logs) AS retained
 GROUP BY owner
)
UPDATE cn_users u SET registered_at=f.first_at,registration_source='earliest_log'
FROM first_log f WHERE u.id=f.owner AND u.registration_source IS NULL;
UPDATE cn_users SET registration_source='unknown' WHERE registration_source IS NULL;
ALTER TABLE cn_users ALTER COLUMN registered_at SET DEFAULT clock_timestamp();
ALTER TABLE cn_users ALTER COLUMN registration_source SET DEFAULT 'recorded';
ALTER TABLE cn_users ALTER COLUMN registration_source SET NOT NULL;
CREATE INDEX IF NOT EXISTS cn_users_registered_at ON cn_users(registered_at) WHERE registered_at IS NOT NULL;
COMMIT;

-- Administrator managed membership. No public enrollment.
BEGIN;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS member_since timestamptz;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS blacklisted_at timestamptz;
CREATE INDEX IF NOT EXISTS cn_users_members ON cn_users(id) WHERE member_since IS NOT NULL;
CREATE INDEX IF NOT EXISTS cn_users_blacklisted ON cn_users(id) WHERE blacklisted_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS cn_account_list_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner text NOT NULL REFERENCES cn_users(id),
 list text NOT NULL CHECK(list IN ('members','blocked')),
 enabled boolean NOT NULL,
 ts timestamptz NOT NULL DEFAULT clock_timestamp()
);
COMMIT;
