CREATE TABLE IF NOT EXISTS cn_remote_devices (
 owner text NOT NULL REFERENCES cn_users(id) ON DELETE CASCADE,
 device_id uuid NOT NULL,
 digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 PRIMARY KEY(owner,device_id)
);
CREATE INDEX IF NOT EXISTS cn_remote_devices_expiry ON cn_remote_devices(expires_at);
