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
