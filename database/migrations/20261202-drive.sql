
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
