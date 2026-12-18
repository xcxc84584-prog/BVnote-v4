BEGIN;
SET LOCAL ROLE pro_runtime;
SELECT set_config('pro.owner_id','agent-test-a',true);
DO $$
DECLARE w uuid:=gen_random_uuid(); root uuid:=gen_random_uuid(); child uuid:=gen_random_uuid(); sibling uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
BEGIN
 INSERT INTO pro.workspaces(owner_id,workspace_id) VALUES('agent-test-a',w);
 INSERT INTO pro.nodes(owner_id,workspace_id,node_id,parent_id,kind,name,metadata,revision) VALUES
 ('agent-test-a',w,root,null,'repository','root','{"fsType":"directory"}',1),
 ('agent-test-a',w,child,root,'document','child','{"fsType":"file"}',1),
 ('agent-test-a',w,sibling,null,'document','sibling','{"fsType":"file"}',1);
 INSERT INTO pro.agent_read_grants(owner_id,workspace_id,grant_id,root_id,expires_at) VALUES('agent-test-a',w,g,root,now()+interval '1 hour');
 IF NOT pro.agent_can_read('agent-test-a',w,g,root) OR NOT pro.agent_can_read('agent-test-a',w,g,child) OR pro.agent_can_read('agent-test-a',w,g,sibling) THEN RAISE EXCEPTION 'grant scope invalid'; END IF;
 PERFORM set_config('pro.owner_id','agent-test-b',true);
 IF pro.agent_can_read('agent-test-a',w,g,child) OR EXISTS(SELECT 1 FROM pro.agent_read_grants WHERE grant_id=g) THEN RAISE EXCEPTION 'cross tenant grant'; END IF;
 PERFORM set_config('pro.owner_id','agent-test-a',true);
 UPDATE pro.nodes SET parent_id=null WHERE node_id=child;
 IF pro.agent_can_read('agent-test-a',w,g,child) THEN RAISE EXCEPTION 'moved file exposed'; END IF;
 UPDATE pro.nodes SET parent_id=root WHERE node_id=child;
 UPDATE pro.nodes SET deleted=true WHERE node_id=root;
 IF pro.agent_can_read('agent-test-a',w,g,child) THEN RAISE EXCEPTION 'deleted root exposed'; END IF;
 UPDATE pro.nodes SET deleted=false WHERE node_id=root;
 DELETE FROM pro.agent_read_grants WHERE grant_id=g;
 IF pro.agent_can_read('agent-test-a',w,g,child) THEN RAISE EXCEPTION 'revoked grant accepted'; END IF;
 INSERT INTO pro.agent_read_grants(owner_id,workspace_id,grant_id,root_id,expires_at) VALUES('agent-test-a',w,g,root,now()-interval '1 second');
 IF pro.agent_can_read('agent-test-a',w,g,child) THEN RAISE EXCEPTION 'expired grant accepted'; END IF;
END $$;
ROLLBACK;
