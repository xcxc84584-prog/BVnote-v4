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
