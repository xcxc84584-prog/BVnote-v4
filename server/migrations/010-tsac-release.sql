-- Consolidated TSAC migration. Execute ONLY at approved final deployment.
BEGIN;
CREATE TABLE IF NOT EXISTS cn_tsac_receipts (
 owner text NOT NULL REFERENCES cn_users(id),
 root_id text NOT NULL,
 operation_id uuid NOT NULL,
 batch_id uuid NOT NULL,
 digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
 state text NOT NULL CHECK (state IN ('applying','ack','uncertain')),
 version text,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner,root_id,operation_id)
);
CREATE INDEX IF NOT EXISTS cn_tsac_receipts_batch ON cn_tsac_receipts(owner,root_id,batch_id);
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_kind text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_container text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_id text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS remote_file_id text;
DO $$ BEGIN
 IF (SELECT count(*) FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='cn_tsac_receipts' AND column_name IN ('owner','root_id','operation_id','batch_id','digest','state','version','updated_at','entity_kind','entity_container','entity_id','remote_file_id')) <> 12 THEN RAISE EXCEPTION 'TSAC receipt schema incomplete'; END IF;
END $$;
COMMIT;
