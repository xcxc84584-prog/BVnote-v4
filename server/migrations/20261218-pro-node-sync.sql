-- Run only against the dedicated cluster_pro database. This migration assumes
-- the ten-table pro schema already initialized in Neon Console.
BEGIN;
DO $$ BEGIN IF current_database() <> 'cluster_pro' THEN RAISE EXCEPTION 'wrong database'; END IF; END $$;
CREATE OR REPLACE FUNCTION pro.apply_node_batch(p_owner text,p_workspace uuid,p_device uuid,p_ops jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pro AS $$
DECLARE op jsonb; n jsonb; k uuid; oid uuid; parent uuid; base bigint; rev bigint;
 existing pro.nodes%ROWTYPE; receipt pro.changes%ROWTYPE; result jsonb:='[]'; reason text;
BEGIN
 IF p_owner IS DISTINCT FROM nullif(current_setting('pro.owner_id',true),'') THEN RAISE EXCEPTION 'tenant mismatch'; END IF;
 IF jsonb_typeof(p_ops)<>'array' OR jsonb_array_length(p_ops) NOT BETWEEN 1 AND 32 OR octet_length(p_ops::text)>1048576 THEN RAISE EXCEPTION 'invalid batch'; END IF;
 -- Serialize only a workspace: changes and receipts commit atomically and in order.
 PERFORM 1 FROM pro.workspaces WHERE owner_id=p_owner AND workspace_id=p_workspace FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'workspace missing'; END IF;
 PERFORM 1 FROM pro.devices WHERE owner_id=p_owner AND workspace_id=p_workspace AND device_id=p_device AND revoked_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'device revoked'; END IF;
 FOR op IN SELECT value FROM jsonb_array_elements(p_ops) LOOP
  n:=op->'node'; k:=(n->>'id')::uuid; oid:=(op->>'operationId')::uuid; parent:=(n->>'parent')::uuid; base:=(op->>'baseRevision')::bigint;
  SELECT * INTO receipt FROM pro.changes WHERE owner_id=p_owner AND workspace_id=p_workspace AND operation_id=oid;
  IF FOUND THEN
   IF receipt.digest IS DISTINCT FROM op->>'digest' OR receipt.device_id<>p_device THEN RAISE EXCEPTION 'receipt mismatch'; END IF;
   result:=result||jsonb_build_array(jsonb_build_object('operationId',oid,'status','ack','revision',receipt.revision)); CONTINUE;
  END IF;
  SELECT * INTO existing FROM pro.nodes WHERE owner_id=p_owner AND workspace_id=p_workspace AND node_id=k;
  rev:=coalesce(existing.revision,0); reason:=NULL;
  IF base<>rev OR existing.deleted THEN reason:='revision_conflict';
  ELSIF parent IS NOT NULL AND NOT EXISTS(SELECT 1 FROM pro.nodes WHERE owner_id=p_owner AND workspace_id=p_workspace AND node_id=parent AND NOT deleted) THEN reason:='parent_missing';
  ELSIF parent=k OR EXISTS(WITH RECURSIVE ancestors(id) AS (SELECT parent UNION SELECT x.parent_id FROM pro.nodes x JOIN ancestors a ON x.node_id=a.id WHERE x.owner_id=p_owner AND x.workspace_id=p_workspace AND x.parent_id IS NOT NULL) SELECT 1 FROM ancestors WHERE id=k) THEN reason:='cycle';
  ELSIF (n->>'deleted')::boolean AND EXISTS(SELECT 1 FROM pro.nodes WHERE owner_id=p_owner AND workspace_id=p_workspace AND parent_id=k AND NOT deleted) THEN reason:='directory_not_empty';
  ELSIF existing.revision IS NOT NULL AND existing.kind<>n->>'kind' THEN reason:='kind_conflict';
  END IF;
  IF reason IS NOT NULL THEN
   result:=result||jsonb_build_array(jsonb_build_object('operationId',oid,'status','conflict','revision',rev,'reason',reason)); EXIT;
  END IF;
  INSERT INTO pro.nodes(owner_id,workspace_id,node_id,parent_id,kind,name,metadata,revision,deleted)
  VALUES(p_owner,p_workspace,k,parent,n->>'kind',n->>'name',n->'metadata',base+1,(n->>'deleted')::boolean)
  ON CONFLICT(owner_id,workspace_id,node_id) DO UPDATE SET parent_id=excluded.parent_id,name=excluded.name,metadata=excluded.metadata,revision=excluded.revision,deleted=excluded.deleted,updated_at=now();
  IF (n->>'deleted')::boolean THEN
   INSERT INTO pro.tombstones(owner_id,workspace_id,entity_kind,entity_id,revision) VALUES(p_owner,p_workspace,'node',k,base+1)
   ON CONFLICT(owner_id,workspace_id,entity_kind,entity_id) DO UPDATE SET revision=excluded.revision,deleted_at=now();
  END IF;
  INSERT INTO pro.changes(owner_id,workspace_id,operation_id,device_id,entity_id,entity_kind,operation,base_revision,revision,digest)
  VALUES(p_owner,p_workspace,oid,p_device,k,'node',op->>'type',base,base+1,op->>'digest');
  result:=result||jsonb_build_array(jsonb_build_object('operationId',oid,'status','ack','revision',base+1));
 END LOOP;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION pro.apply_node_batch(text,uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pro.apply_node_batch(text,uuid,uuid,jsonb) TO pro_runtime;
COMMIT;
