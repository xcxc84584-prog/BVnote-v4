-- Separate Pro database only. Staging is per operation and has no visible file pointer.
BEGIN;
DO $$ BEGIN IF current_database()<>'cluster_pro' THEN RAISE EXCEPTION 'wrong database'; END IF; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS pro_fs_unique_name ON pro.nodes(owner_id,workspace_id,parent_id,name) NULLS NOT DISTINCT WHERE NOT deleted AND metadata ? 'fsType';
CREATE TABLE IF NOT EXISTS pro.file_staging(
 owner_id text NOT NULL,workspace_id uuid NOT NULL,device_id uuid NOT NULL,
 operation_id uuid NOT NULL,node_id uuid NOT NULL,revision bigint NOT NULL CHECK(revision>0),
 part integer NOT NULL CHECK(part BETWEEN 0 AND 255),payload bytea NOT NULL CHECK(octet_length(payload) BETWEEN 1 AND 262144),
 checksum text NOT NULL CHECK(checksum ~ '^[a-f0-9]{64}$'),created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,workspace_id,device_id,operation_id,part),
 FOREIGN KEY(owner_id,workspace_id,device_id) REFERENCES pro.devices);
ALTER TABLE pro.file_staging ENABLE ROW LEVEL SECURITY;
ALTER TABLE pro.file_staging FORCE ROW LEVEL SECURITY;
DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='pro' AND tablename='file_staging' AND policyname='tenant_isolation') THEN
 CREATE POLICY tenant_isolation ON pro.file_staging TO pro_runtime USING(owner_id=nullif(current_setting('pro.owner_id',true),'')) WITH CHECK(owner_id=nullif(current_setting('pro.owner_id',true),''));
END IF; END $$;
REVOKE ALL ON pro.file_staging FROM PUBLIC;
GRANT SELECT,INSERT,DELETE ON pro.file_staging TO pro_runtime;
CREATE INDEX IF NOT EXISTS pro_file_staging_age ON pro.file_staging(owner_id,workspace_id,created_at);
CREATE OR REPLACE FUNCTION pro.stage_file_chunk(p_owner text,p_workspace uuid,p_device uuid,p_operation uuid,p_node uuid,p_revision bigint,p_part integer,p_payload bytea,p_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pro AS $$
DECLARE s pro.file_staging%ROWTYPE;
BEGIN
 IF p_owner IS DISTINCT FROM nullif(current_setting('pro.owner_id',true),'') THEN RAISE EXCEPTION 'tenant mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pro.devices WHERE owner_id=p_owner AND workspace_id=p_workspace AND device_id=p_device AND revoked_at IS NULL) THEN RAISE EXCEPTION 'device revoked'; END IF;
 IF encode(sha256(p_payload),'hex')<>p_hash THEN RAISE EXCEPTION 'chunk hash mismatch'; END IF;
 -- Serialize with publishing so a replay cannot recreate staging after its receipt.
 PERFORM 1 FROM pro.workspaces WHERE owner_id=p_owner AND workspace_id=p_workspace FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'workspace missing'; END IF;
 IF EXISTS(SELECT 1 FROM pro.changes WHERE owner_id=p_owner AND workspace_id=p_workspace AND operation_id=p_operation AND device_id=p_device AND entity_id=p_node AND revision=p_revision) THEN RETURN true; END IF;
 INSERT INTO pro.file_staging(owner_id,workspace_id,device_id,operation_id,node_id,revision,part,payload,checksum)
 VALUES(p_owner,p_workspace,p_device,p_operation,p_node,p_revision,p_part,p_payload,p_hash) ON CONFLICT DO NOTHING;
 SELECT * INTO s FROM pro.file_staging WHERE owner_id=p_owner AND workspace_id=p_workspace AND device_id=p_device AND operation_id=p_operation AND part=p_part;
 IF s.node_id<>p_node OR s.revision<>p_revision OR s.checksum<>p_hash OR s.payload<>p_payload THEN RAISE EXCEPTION 'staging mismatch'; END IF;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION pro.apply_file_batch(p_owner text,p_workspace uuid,p_device uuid,p_ops jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pro AS $$
DECLARE op jsonb; n jsonb; f jsonb; oid uuid; nid uuid; v bigint; amount bigint; parts integer; found_parts integer; found_bytes bigint; actual_hash text; receipt jsonb; result jsonb:='[]'; prior boolean; staged_ok boolean;
BEGIN
 IF p_owner IS DISTINCT FROM nullif(current_setting('pro.owner_id',true),'') THEN RAISE EXCEPTION 'tenant mismatch'; END IF;
 IF jsonb_typeof(p_ops)<>'array' OR jsonb_array_length(p_ops) NOT BETWEEN 1 AND 32 OR octet_length(p_ops::text)>1048576 THEN RAISE EXCEPTION 'invalid batch'; END IF;
 PERFORM 1 FROM pro.workspaces WHERE owner_id=p_owner AND workspace_id=p_workspace FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'workspace missing'; END IF;
 FOR op IN SELECT value FROM jsonb_array_elements(p_ops) LOOP
  n:=op->'node'; f:=n->'metadata'->'file'; oid:=(op->>'operationId')::uuid; nid:=(n->>'id')::uuid;
  SELECT EXISTS(SELECT 1 FROM pro.changes WHERE owner_id=p_owner AND workspace_id=p_workspace AND operation_id=oid) INTO prior;
  -- A fresh content revision is published only after all exact chunks are present.
  IF NOT prior AND f IS NOT NULL AND NOT (n->>'deleted')::boolean AND (f->>'revision')::bigint=(op->>'baseRevision')::bigint+1 THEN
   v:=(f->>'revision')::bigint;amount:=(f->>'bytes')::bigint;parts:=(f->>'count')::integer;
   IF amount NOT BETWEEN 0 AND 67108864 OR parts<>(amount+262143)/262144 THEN RAISE EXCEPTION 'invalid file size'; END IF;
   SELECT count(*),coalesce(sum(octet_length(payload)),0),encode(sha256(coalesce(string_agg(payload,''::bytea ORDER BY part),''::bytea)),'hex'),
    coalesce(bool_and(node_id=nid AND revision=v AND part<parts AND octet_length(payload)=least(262144,amount-part::bigint*262144)),true)
   INTO found_parts,found_bytes,actual_hash,staged_ok FROM pro.file_staging WHERE owner_id=p_owner AND workspace_id=p_workspace AND device_id=p_device AND operation_id=oid;
   IF found_parts<>parts OR found_bytes<>amount OR actual_hash<>f->>'hash' OR NOT staged_ok THEN RAISE EXCEPTION 'incomplete file'; END IF;
  ELSIF NOT prior AND f IS NOT NULL AND NOT (n->>'deleted')::boolean AND NOT EXISTS(
   SELECT 1 FROM pro.objects o WHERE o.owner_id=p_owner AND o.workspace_id=p_workspace AND o.object_id=nid AND o.revision=(f->>'revision')::bigint AND o.checksum=f->>'hash' AND o.byte_size=(f->>'bytes')::bigint
  ) THEN RAISE EXCEPTION 'unknown content revision'; END IF;
  IF NOT prior AND n->'metadata' ? 'fsType' AND NOT (n->>'deleted')::boolean AND EXISTS(
   SELECT 1 FROM pro.nodes x WHERE x.owner_id=p_owner AND x.workspace_id=p_workspace AND x.parent_id IS NOT DISTINCT FROM (n->>'parent')::uuid AND x.name=n->>'name' AND x.node_id<>nid AND NOT x.deleted AND x.metadata ? 'fsType'
  ) THEN
   result:=result||jsonb_build_array(jsonb_build_object('operationId',oid,'status','conflict','revision',coalesce((SELECT revision FROM pro.nodes WHERE owner_id=p_owner AND workspace_id=p_workspace AND node_id=nid),0),'reason','entry_exists')); EXIT;
  END IF;
  receipt:=pro.apply_node_batch(p_owner,p_workspace,p_device,jsonb_build_array(op))->0;
  result:=result||jsonb_build_array(receipt);
  IF receipt->>'status'<>'ack' THEN EXIT; END IF;
  IF NOT prior AND f IS NOT NULL AND NOT (n->>'deleted')::boolean AND (f->>'revision')::bigint=(op->>'baseRevision')::bigint+1 THEN
   INSERT INTO pro.objects(owner_id,workspace_id,object_id,node_id,revision,mime_type,byte_size,checksum)
   VALUES(p_owner,p_workspace,nid,nid,v,f->>'mime',amount,f->>'hash')
   ON CONFLICT(owner_id,workspace_id,object_id) DO UPDATE SET revision=excluded.revision,mime_type=excluded.mime_type,byte_size=excluded.byte_size,checksum=excluded.checksum,updated_at=now();
   INSERT INTO pro.chunks(owner_id,workspace_id,object_id,revision,chunk_no,payload,checksum)
   SELECT owner_id,workspace_id,node_id,revision,part,payload,checksum FROM pro.file_staging WHERE owner_id=p_owner AND workspace_id=p_workspace AND device_id=p_device AND operation_id=oid;
   DELETE FROM pro.file_staging WHERE owner_id=p_owner AND workspace_id=p_workspace AND device_id=p_device AND operation_id=oid;
  END IF;
 END LOOP;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION pro.stage_file_chunk(text,uuid,uuid,uuid,uuid,bigint,integer,bytea,text),pro.apply_file_batch(text,uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pro.stage_file_chunk(text,uuid,uuid,uuid,uuid,bigint,integer,bytea,text),pro.apply_file_batch(text,uuid,uuid,jsonb) TO pro_runtime;
COMMIT;
