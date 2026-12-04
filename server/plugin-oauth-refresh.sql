BEGIN;
ALTER TABLE cn_plugin_oauth_codes ADD COLUMN IF NOT EXISTS duration_minutes integer DEFAULT 60;
CREATE TABLE IF NOT EXISTS cn_plugin_oauth_refresh (
 token_hash text PRIMARY KEY,
 grant_id uuid NOT NULL REFERENCES cn_agent_grants(id) ON DELETE CASCADE,
 client_id text NOT NULL REFERENCES cn_plugin_oauth_clients(id),
 used_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS cn_plugin_oauth_refresh_active ON cn_plugin_oauth_refresh(grant_id) WHERE used_at IS NULL;
COMMIT;
