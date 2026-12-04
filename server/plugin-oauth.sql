BEGIN;
CREATE TABLE IF NOT EXISTS cn_plugin_oauth_clients (
 id text PRIMARY KEY, redirect_uri text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS cn_plugin_oauth_codes (
 code_hash text PRIMARY KEY, client_id text NOT NULL REFERENCES cn_plugin_oauth_clients(id) ON DELETE CASCADE,
 redirect_uri text NOT NULL, challenge text NOT NULL, owner text NOT NULL, folder_id text NOT NULL,
 expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS cn_plugin_oauth_codes_expiry ON cn_plugin_oauth_codes(expires_at);
COMMIT;
