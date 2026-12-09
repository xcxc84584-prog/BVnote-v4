-- Per-account transfer settings. Run before deploying the Worker.
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_throughput_mib integer NOT NULL DEFAULT 32 CHECK(transfer_throughput_mib BETWEEN 1 AND 128);
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_limit_mib integer NOT NULL DEFAULT 1024 CHECK(transfer_limit_mib IN (64,128,256,512,1024,2048,4096,8192));
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_revision bigint NOT NULL DEFAULT 0 CHECK(transfer_revision>=0);
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_cloud_next_at timestamptz NOT NULL DEFAULT '-infinity';
