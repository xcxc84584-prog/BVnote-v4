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
