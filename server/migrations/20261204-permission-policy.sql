-- Draft rules only; does not grant execution authority.
CREATE TABLE IF NOT EXISTS cn_agent_permission_policies (
 owner text NOT NULL REFERENCES cn_users(id) ON DELETE CASCADE,
 scope text NOT NULL CHECK (scope = 'root' OR scope ~* '^repo_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 revision integer NOT NULL CHECK (revision > 0),
 policy jsonb NOT NULL CHECK (jsonb_typeof(policy) = 'object'),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(owner,scope)
);
