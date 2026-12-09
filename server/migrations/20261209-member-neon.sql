-- Member repository migration: preserve earliest currently retained account log as a one-time
-- registration estimate. New accounts receive the database clock on INSERT.
BEGIN;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS registered_at timestamptz;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS registration_source text;
WITH first_log AS (
 SELECT owner,min(ts) AS first_at
 FROM (SELECT owner,ts FROM cn_logs UNION ALL SELECT owner,ts FROM cn_perf_logs) AS retained
 GROUP BY owner
)
UPDATE cn_users u SET registered_at=f.first_at,registration_source='earliest_log'
FROM first_log f WHERE u.id=f.owner AND u.registration_source IS NULL;
UPDATE cn_users SET registration_source='unknown' WHERE registration_source IS NULL;
ALTER TABLE cn_users ALTER COLUMN registered_at SET DEFAULT clock_timestamp();
ALTER TABLE cn_users ALTER COLUMN registration_source SET DEFAULT 'recorded';
ALTER TABLE cn_users ALTER COLUMN registration_source SET NOT NULL;
CREATE INDEX IF NOT EXISTS cn_users_registered_at ON cn_users(registered_at) WHERE registered_at IS NOT NULL;
COMMIT;

-- Administrator managed membership. No public enrollment.
BEGIN;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS member_since timestamptz;
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS blacklisted_at timestamptz;
CREATE INDEX IF NOT EXISTS cn_users_members ON cn_users(id) WHERE member_since IS NOT NULL;
CREATE INDEX IF NOT EXISTS cn_users_blacklisted ON cn_users(id) WHERE blacklisted_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS cn_account_list_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner text NOT NULL REFERENCES cn_users(id),
 list text NOT NULL CHECK(list IN ('members','blocked')),
 enabled boolean NOT NULL,
 ts timestamptz NOT NULL DEFAULT clock_timestamp()
);
COMMIT;

-- Native Neon storage; separate from all Drive and TSAC tables.
BEGIN;
CREATE TABLE IF NOT EXISTS cn_neon_entries (
 owner text NOT NULL REFERENCES cn_users(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 parent_id uuid,
 name text NOT NULL,
 is_dir boolean NOT NULL,
 size bigint NOT NULL DEFAULT 0 CHECK(size>=0),
 version uuid NOT NULL DEFAULT gen_random_uuid(),
 modified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(owner,id),
 UNIQUE(owner,parent_id,name),
 FOREIGN KEY(owner,parent_id) REFERENCES cn_neon_entries(owner,id) ON DELETE CASCADE,
 CHECK(parent_id IS NOT NULL OR is_dir)
);
CREATE UNIQUE INDEX IF NOT EXISTS cn_neon_one_root ON cn_neon_entries(owner) WHERE parent_id IS NULL;
CREATE TABLE IF NOT EXISTS cn_neon_chunks (
 owner text NOT NULL, file_id uuid NOT NULL, version uuid NOT NULL,
 chunk_offset bigint NOT NULL CHECK(chunk_offset>=0), content bytea NOT NULL,
 PRIMARY KEY(owner,file_id,version,chunk_offset),
 FOREIGN KEY(owner,file_id) REFERENCES cn_neon_entries(owner,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS cn_neon_uploads (
 owner text NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 file_id uuid NOT NULL, original_version uuid NOT NULL,
 total bigint NOT NULL CHECK(total>0), next_offset bigint NOT NULL DEFAULT 0,
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(owner,id),
 FOREIGN KEY(owner,file_id) REFERENCES cn_neon_entries(owner,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cn_neon_upload_expiry ON cn_neon_uploads(owner,expires_at);
CREATE TABLE IF NOT EXISTS cn_neon_agent_grants (
 id uuid PRIMARY KEY, owner text NOT NULL, root_id uuid NOT NULL,
 permissions jsonb NOT NULL CHECK(jsonb_typeof(permissions)='array'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 FOREIGN KEY(owner,root_id) REFERENCES cn_neon_entries(owner,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cn_neon_agent_grants_owner ON cn_neon_agent_grants(owner,expires_at);
CREATE TABLE IF NOT EXISTS cn_neon_upload_receipts (
 owner text NOT NULL, session uuid NOT NULL, file_id uuid NOT NULL, total bigint NOT NULL,
 expires_at timestamptz NOT NULL, PRIMARY KEY(owner,session),
 FOREIGN KEY(owner,file_id) REFERENCES cn_neon_entries(owner,id) ON DELETE CASCADE
);
CREATE OR REPLACE FUNCTION cn_neon_metadata(e cn_neon_entries) RETURNS jsonb
 LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('id',e.id,'name',e.name,'mimeType',CASE WHEN e.is_dir THEN 'application/vnd.google-apps.folder' ELSE 'application/octet-stream' END,'size',e.size,'version',e.version,'modifiedTime',e.modified_at)
 $$;
-- Caller identity comes exclusively from a verified Worker token.
-- Serialize operations for each account and recheck membership under the row lock.
CREATE OR REPLACE FUNCTION cn_neon_operation(p_owner text,p_op text,p jsonb,p_small integer,p_chunk integer,p_max bigint,p_page integer,p_seconds integer,p_grant uuid DEFAULT NULL,p_permissions jsonb DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE a cn_users%ROWTYPE; e cn_neon_entries%ROWTYPE; u cn_neon_uploads%ROWTYPE;
 root_id uuid; target uuid; parent uuid; v uuid; bytes bytea; n bigint; off bigint; lim integer; out_rows jsonb; cursor_id text; final boolean; result jsonb;
BEGIN
 SELECT * INTO a FROM cn_users WHERE id=p_owner FOR UPDATE;
 IF NOT FOUND OR a.blacklisted_at IS NOT NULL THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 IF a.member_since IS NULL THEN RETURN jsonb_build_object('error','member_required'); END IF;
 p_max:=least(p_max,a.transfer_limit_mib::bigint*1048576);
 -- Recover disk space for interrupted uploads on the next request.
 WITH expired AS (DELETE FROM cn_neon_uploads WHERE owner=p_owner AND expires_at<=clock_timestamp() RETURNING owner,id,file_id)
 DELETE FROM cn_neon_chunks c USING expired x WHERE c.owner=x.owner AND c.file_id=x.file_id AND c.version=x.id;
 SELECT id INTO root_id FROM cn_neon_entries WHERE owner=p_owner AND parent_id IS NULL;
 IF root_id IS NULL THEN
  INSERT INTO cn_neon_entries(owner,parent_id,name,is_dir) VALUES(p_owner,NULL,'Cloud repository',true) RETURNING id INTO root_id;
 END IF;
 IF p_grant IS NOT NULL AND NOT EXISTS(SELECT 1 FROM cn_neon_agent_grants g WHERE g.id=p_grant AND g.owner=p_owner AND g.root_id=(SELECT ne.id FROM cn_neon_entries ne WHERE ne.owner=p_owner AND ne.parent_id IS NULL) AND g.expires_at>clock_timestamp() AND g.permissions=p_permissions AND g.permissions ? (CASE WHEN p_op IN ('status','list','metadata','read','download_chunk') THEN 'read' WHEN p_op='trash' THEN 'trash' ELSE 'write' END)) THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 DELETE FROM cn_neon_upload_receipts WHERE owner=p_owner AND expires_at<=clock_timestamp();
 IF p_op='status' THEN RETURN jsonb_build_object('folder',jsonb_build_object('id',root_id,'name','Cloud repository'),'permissions',coalesce(p_permissions,jsonb_build_array('read','write','trash')),'allowall',false,'limits',jsonb_build_object('maxFileBytes',p_small,'maxList',p_page,'chunkBytes',p_chunk,'transferMaxBytes',p_max)); END IF;
 IF p_op IN ('list','mkdir','create') THEN
  parent:=coalesce((p->>'parentId')::uuid,root_id);
  SELECT * INTO e FROM cn_neon_entries WHERE owner=p_owner AND id=parent AND is_dir;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
  IF p_op='list' THEN
   lim:=coalesce((p->>'pageSize')::integer,p_page);
   SELECT coalesce(jsonb_agg(q.m ORDER BY q.id),'[]'::jsonb) INTO out_rows FROM
    (SELECT ne.id,cn_neon_metadata(ne) AS m FROM cn_neon_entries ne WHERE ne.owner=p_owner AND ne.parent_id=parent AND ((p->>'pageToken') IS NULL OR ne.id>(p->>'pageToken')::uuid) ORDER BY ne.id LIMIT lim+1) q;
   cursor_id:=CASE WHEN jsonb_array_length(out_rows)>lim THEN out_rows->(lim-1)->>'id' ELSE NULL END;
   IF cursor_id IS NOT NULL THEN out_rows:=out_rows-lim; END IF;
   RETURN jsonb_build_object('files',out_rows,'nextPageToken',cursor_id);
  END IF;
  IF EXISTS(SELECT 1 FROM cn_neon_entries WHERE owner=p_owner AND parent_id=parent AND name=p->>'name') THEN RETURN jsonb_build_object('error','storage_conflict'); END IF;
  bytes:=CASE WHEN p_op='create' THEN decode(p->>'content','base64') ELSE ''::bytea END;
  IF octet_length(bytes)>least(p_small,p_max) THEN RETURN jsonb_build_object('error','too_large'); END IF;
  INSERT INTO cn_neon_entries(owner,parent_id,name,is_dir,size) VALUES(p_owner,parent,p->>'name',p_op='mkdir',octet_length(bytes)) RETURNING * INTO e;
  IF NOT e.is_dir AND e.size>0 THEN INSERT INTO cn_neon_chunks VALUES(p_owner,e.id,e.version,0,bytes); END IF;
  RETURN jsonb_build_object('file',cn_neon_metadata(e));
 END IF;
 IF p_op IN ('upload_chunk','upload_status') THEN
  SELECT * INTO u FROM cn_neon_uploads WHERE owner=p_owner AND id=(p->>'session')::uuid;
  IF NOT FOUND THEN
   SELECT e0.* INTO e FROM cn_neon_upload_receipts r JOIN cn_neon_entries e0 ON e0.owner=r.owner AND e0.id=r.file_id AND e0.version=r.session WHERE r.owner=p_owner AND r.session=(p->>'session')::uuid AND r.expires_at>clock_timestamp();
   IF FOUND THEN RETURN jsonb_build_object('total',e.size,'nextOffset',e.size,'done',true,'file',cn_neon_metadata(e)); END IF;
   RETURN jsonb_build_object('error','upload_expired_or_completed');
  END IF;
  SELECT * INTO e FROM cn_neon_entries WHERE owner=p_owner AND id=u.file_id AND NOT is_dir;
  IF NOT FOUND OR e.version<>u.original_version THEN RETURN jsonb_build_object('error','version_conflict'); END IF;
  IF p_op='upload_status' THEN RETURN jsonb_build_object('total',u.total,'nextOffset',u.next_offset,'done',false); END IF;
  off:=(p->>'offset')::bigint;bytes:=decode(p->>'content','base64');n:=octet_length(bytes);
  IF off<>u.next_offset OR n<=0 OR n<>least(p_chunk,u.total-off) OR u.total>p_max THEN RETURN jsonb_build_object('error','offset_conflict'); END IF;
  INSERT INTO cn_neon_chunks VALUES(p_owner,e.id,u.id,off,bytes);
  final:=off+n=u.total;
  IF final THEN
   UPDATE cn_neon_entries SET version=u.id,size=u.total,modified_at=clock_timestamp() WHERE owner=p_owner AND id=e.id RETURNING * INTO e;
   DELETE FROM cn_neon_chunks WHERE owner=p_owner AND file_id=e.id AND version=u.original_version;
   INSERT INTO cn_neon_upload_receipts(owner,session,file_id,total,expires_at) VALUES(p_owner,u.id,e.id,u.total,clock_timestamp()+p_seconds*interval '1 second');
   DELETE FROM cn_neon_uploads WHERE owner=p_owner AND id=u.id;
   RETURN jsonb_build_object('total',u.total,'nextOffset',off+n,'done',true,'file',cn_neon_metadata(e));
  END IF;
  UPDATE cn_neon_uploads SET next_offset=off+n WHERE owner=p_owner AND id=u.id;
  RETURN jsonb_build_object('total',u.total,'nextOffset',off+n,'done',false);
 END IF;
 target:=(p->>'id')::uuid;
 SELECT * INTO e FROM cn_neon_entries WHERE owner=p_owner AND id=target;
 IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
 IF p_op='metadata' THEN RETURN jsonb_build_object('file',cn_neon_metadata(e)); END IF;
 IF target=root_id THEN RETURN jsonb_build_object('error','root_protected'); END IF;
 IF p_op='trash' THEN
  IF p->>'confirm'<>'true' OR p->>'confirm' IS NULL THEN RETURN jsonb_build_object('error','confirmation_required'); END IF;
  IF e.is_dir AND coalesce(p->>'recursive','false')<>'true' AND EXISTS(SELECT 1 FROM cn_neon_entries WHERE owner=p_owner AND parent_id=target) THEN RETURN jsonb_build_object('error','directory_not_empty'); END IF;
  DELETE FROM cn_neon_entries WHERE owner=p_owner AND id=target;
  RETURN jsonb_build_object('id',target,'trashed',true);
 END IF;
 IF e.is_dir THEN RETURN jsonb_build_object('error','not_file'); END IF;
 IF p_op='read' THEN
  IF e.size>least(p_small,p_max) THEN RETURN jsonb_build_object('error','too_large'); END IF;
  SELECT coalesce(string_agg(content,''::bytea ORDER BY chunk_offset),''::bytea) INTO bytes FROM cn_neon_chunks WHERE owner=p_owner AND file_id=target AND version=e.version;
  IF octet_length(bytes)<>e.size THEN RETURN jsonb_build_object('error','invalid_content'); END IF;
  RETURN jsonb_build_object('file',cn_neon_metadata(e),'content',replace(encode(bytes,'base64'),E'\n',''));
 END IF;
 IF NOT (p_op='download_chunk' AND p->>'version' IS NULL) AND p->>'version' IS DISTINCT FROM e.version::text THEN RETURN jsonb_build_object('error','version_conflict'); END IF;
 IF p_op='write' THEN
  bytes:=decode(p->>'content','base64');n:=octet_length(bytes);
  IF n>least(p_small,p_max) THEN RETURN jsonb_build_object('error','too_large'); END IF;
  v:=e.version;
  UPDATE cn_neon_entries SET version=gen_random_uuid(),size=n,modified_at=clock_timestamp() WHERE owner=p_owner AND id=target RETURNING * INTO e;
  IF n>0 THEN INSERT INTO cn_neon_chunks VALUES(p_owner,target,e.version,0,bytes); END IF;
  DELETE FROM cn_neon_chunks WHERE owner=p_owner AND file_id=target AND version=v;
  RETURN jsonb_build_object('file',cn_neon_metadata(e));
 ELSIF p_op='download_chunk' THEN
  off:=(p->>'offset')::bigint;lim:=(p->>'length')::integer;
  IF off>e.size OR (off=e.size AND e.size>0) OR e.size>p_max THEN RETURN jsonb_build_object('error','invalid_range'); END IF;
  SELECT coalesce(string_agg(substring(content FROM (greatest(off,chunk_offset)-chunk_offset+1)::integer FOR (least(off+lim,chunk_offset+octet_length(content))-greatest(off,chunk_offset))::integer),''::bytea ORDER BY chunk_offset),''::bytea) INTO bytes
   FROM cn_neon_chunks WHERE owner=p_owner AND file_id=target AND version=e.version AND chunk_offset<off+lim AND chunk_offset+octet_length(content)>off;
  n:=octet_length(bytes);
  IF n<>least(lim,e.size-off) THEN RETURN jsonb_build_object('error','invalid_content'); END IF;
  RETURN jsonb_build_object('id',target,'version',e.version,'content',replace(encode(bytes,'base64'),E'\n',''),'offset',off,'nextOffset',off+n,'total',e.size,'done',off+n=e.size);
 ELSIF p_op='upload_start' THEN
  n:=(p->>'total')::bigint;
  IF n<=0 OR n>p_max THEN RETURN jsonb_build_object('error','too_large'); END IF;
  IF (p->>'parentId')::uuid IS DISTINCT FROM e.parent_id OR p->>'name' IS DISTINCT FROM e.name THEN RETURN jsonb_build_object('error','version_conflict'); END IF;
  INSERT INTO cn_neon_uploads(owner,file_id,original_version,total,expires_at) VALUES(p_owner,target,e.version,n,clock_timestamp()+p_seconds*interval '1 second') RETURNING * INTO u;
  RETURN jsonb_build_object('session',u.id,'nextOffset',0,'total',n,'chunkBytes',p_chunk);
 END IF;
 RETURN jsonb_build_object('error','unknown_operation');
END;
$$;
COMMIT;
