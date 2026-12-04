BEGIN;
ALTER TABLE cn_plugin_oauth_codes ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '["read"]'::jsonb;
COMMIT;
