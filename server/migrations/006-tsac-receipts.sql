-- CP-06: run only during CP-10 release, before Worker deploy.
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
COMMIT;
