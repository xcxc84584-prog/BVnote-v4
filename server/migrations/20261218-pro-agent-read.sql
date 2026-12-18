BEGIN;
DO $$ BEGIN IF current_database()<>'cluster_pro' THEN RAISE EXCEPTION 'wrong database'; END IF; END $$;
CREATE TABLE IF NOT EXISTS pro.agent_read_grants(
 owner_id text NOT NULL,workspace_id uuid NOT NULL,grant_id uuid NOT NULL,root_id uuid NOT NULL,
 expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,workspace_id,grant_id),
 FOREIGN KEY(owner_id,workspace_id,root_id) REFERENCES pro.nodes(owner_id,workspace_id,node_id));
ALTER TABLE pro.agent_read_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE pro.agent_read_grants FORCE ROW LEVEL SECURITY;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='pro' AND tablename='agent_read_grants' AND policyname='tenant_isolation') THEN
 CREATE POLICY tenant_isolation ON pro.agent_read_grants TO pro_runtime USING(owner_id=nullif(current_setting('pro.owner_id',true),'')) WITH CHECK(owner_id=nullif(current_setting('pro.owner_id',true),''));
END IF; END $$;
REVOKE ALL ON pro.agent_read_grants FROM PUBLIC;
GRANT SELECT,INSERT,DELETE ON pro.agent_read_grants TO pro_runtime;
CREATE INDEX IF NOT EXISTS pro_agent_grants_expiry ON pro.agent_read_grants(owner_id,workspace_id,expires_at);
-- The grant root must remain alive, and every ancestor between requested node and root must remain alive.
-- Bound traversal even when a malformed imported hierarchy contains a cycle.
CREATE OR REPLACE FUNCTION pro.agent_can_read(p_owner text,p_workspace uuid,p_grant uuid,p_node uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pro AS $$
 WITH RECURSIVE parents(id,parent,depth,visited) AS (
 SELECT node_id,parent_id,0,ARRAY[node_id] FROM pro.nodes
 WHERE owner_id=p_owner AND workspace_id=p_workspace AND node_id=p_node AND NOT deleted
 UNION ALL
 SELECT n.node_id,n.parent_id,p.depth+1,p.visited||n.node_id
 FROM parents p JOIN pro.nodes n ON n.node_id=p.parent AND n.owner_id=p_owner AND n.workspace_id=p_workspace
 WHERE NOT n.deleted AND p.depth<64 AND NOT n.node_id=ANY(p.visited)
 )
 SELECT EXISTS(SELECT 1 FROM parents p JOIN pro.agent_read_grants g ON g.root_id=p.id
 JOIN pro.nodes n ON n.owner_id=g.owner_id AND n.workspace_id=g.workspace_id AND n.node_id=g.root_id
 WHERE g.owner_id=p_owner AND g.workspace_id=p_workspace AND g.grant_id=p_grant AND g.expires_at>now()
 AND n.metadata->>'fsType'='directory' AND NOT n.deleted
 AND p_owner=nullif(current_setting('pro.owner_id',true),''))
$$;
REVOKE ALL ON FUNCTION pro.agent_can_read(text,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pro.agent_can_read(text,uuid,uuid,uuid) TO pro_runtime;
COMMIT;
