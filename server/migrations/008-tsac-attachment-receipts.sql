-- CP-08: additive receipt target binding, apply after 006 at CP-10.
BEGIN;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_kind text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_container text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_id text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS remote_file_id text;
COMMIT;
