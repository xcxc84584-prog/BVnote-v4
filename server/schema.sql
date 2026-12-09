CREATE TABLE IF NOT EXISTS cn_users (
  id text PRIMARY KEY, name text NOT NULL, usage_ms bigint NOT NULL DEFAULT 0,
  request_count bigint NOT NULL DEFAULT 0, cleared_at timestamptz NOT NULL DEFAULT '-infinity'
);
CREATE TABLE IF NOT EXISTS cn_logs (
  owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, ts timestamptz NOT NULL,
  kind text NOT NULL, event text NOT NULL, status integer, duration_ms integer, ok boolean,
  PRIMARY KEY(owner,id)
);
CREATE INDEX IF NOT EXISTS cn_logs_ts ON cn_logs(ts);
CREATE INDEX IF NOT EXISTS cn_logs_owner_ts ON cn_logs(owner,ts DESC);
-- Receipts survive detailed log deletion, preventing replay from inflating counters.
CREATE TABLE IF NOT EXISTS cn_receipts (owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, PRIMARY KEY(owner,id));
CREATE TABLE IF NOT EXISTS cn_requests (owner text NOT NULL REFERENCES cn_users(id), ts timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS cn_requests_ts ON cn_requests(ts);
CREATE TABLE IF NOT EXISTS cn_settings (id boolean PRIMARY KEY DEFAULT true CHECK(id), retention_days integer NOT NULL DEFAULT 1 CHECK(retention_days BETWEEN 1 AND 365));
INSERT INTO cn_settings(id) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS cn_admin_attempts (key text PRIMARY KEY, bucket bigint NOT NULL, attempts integer NOT NULL);

CREATE TABLE IF NOT EXISTS cn_feedback (owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, sequence bigint GENERATED ALWAYS AS IDENTITY, rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5), subject text NOT NULL CHECK(char_length(subject) BETWEEN 1 AND 100), content text NOT NULL CHECK(char_length(content) BETWEEN 1 AND 2000), created_at timestamptz NOT NULL DEFAULT clock_timestamp(), PRIMARY KEY(owner,id));
CREATE INDEX IF NOT EXISTS cn_feedback_owner_sequence ON cn_feedback(owner,sequence DESC);
CREATE TABLE IF NOT EXISTS cn_feedback_latest (owner text PRIMARY KEY REFERENCES cn_users(id), id uuid NOT NULL, sequence bigint NOT NULL, rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5), created_at timestamptz NOT NULL, FOREIGN KEY(owner,id) REFERENCES cn_feedback(owner,id));
CREATE INDEX IF NOT EXISTS cn_feedback_latest_sequence ON cn_feedback_latest(sequence DESC);

CREATE TABLE IF NOT EXISTS cn_perf_logs(owner text NOT NULL REFERENCES cn_users(id),id uuid NOT NULL,ts timestamptz NOT NULL,sequence bigint NOT NULL,metrics jsonb NOT NULL,PRIMARY KEY(owner,id));
CREATE INDEX IF NOT EXISTS cn_perf_logs_owner_ts ON cn_perf_logs(owner,ts DESC,sequence DESC,id DESC);
CREATE INDEX IF NOT EXISTS cn_perf_logs_ts ON cn_perf_logs(ts);
CREATE TABLE IF NOT EXISTS cn_perf_latest(owner text PRIMARY KEY REFERENCES cn_users(id),id uuid NOT NULL,ts timestamptz NOT NULL,sequence bigint NOT NULL,metrics jsonb NOT NULL);

-- Feedback mail lifecycle, independent rating statistics and immutable diagnostic snapshots.
BEGIN;
ALTER TABLE cn_feedback ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'unread' CHECK(state IN ('unread','read','archived'));
ALTER TABLE cn_feedback ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE cn_feedback_latest DROP CONSTRAINT IF EXISTS cn_feedback_latest_owner_id_fkey;
CREATE INDEX IF NOT EXISTS cn_feedback_state_sequence ON cn_feedback(state,sequence DESC);
CREATE INDEX IF NOT EXISTS cn_feedback_expiry ON cn_feedback(expires_at) WHERE expires_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS cn_feedback_receipts(
 owner text NOT NULL REFERENCES cn_users(id), id uuid NOT NULL, PRIMARY KEY(owner,id)
);
INSERT INTO cn_feedback_receipts(owner,id) SELECT owner,id FROM cn_feedback ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS cn_feedback_backup_receipts(
 owner text NOT NULL REFERENCES cn_users(id), source_type text NOT NULL CHECK(source_type IN ('log','chain')), source_id uuid NOT NULL,
 PRIMARY KEY(owner,source_type,source_id)
);
CREATE TABLE IF NOT EXISTS cn_feedback_attachments(
 owner text NOT NULL, feedback_id uuid NOT NULL, source_type text NOT NULL, source_id uuid NOT NULL,
 source_ts timestamptz NOT NULL, payload jsonb NOT NULL,
 PRIMARY KEY(owner,source_type,source_id),
 FOREIGN KEY(owner,feedback_id) REFERENCES cn_feedback(owner,id) ON DELETE CASCADE,
 FOREIGN KEY(owner,source_type,source_id) REFERENCES cn_feedback_backup_receipts(owner,source_type,source_id)
);
CREATE INDEX IF NOT EXISTS cn_feedback_attachment_mail ON cn_feedback_attachments(owner,feedback_id,source_type,source_ts,source_id);
COMMIT;

-- v0.0.64: retain mail bodies, configure polling and attachment retention.
BEGIN;
ALTER TABLE cn_settings ADD COLUMN IF NOT EXISTS log_poll_seconds integer NOT NULL DEFAULT 15 CHECK(log_poll_seconds IN (5,10,15,30,60,120,300));
ALTER TABLE cn_settings ADD COLUMN IF NOT EXISTS read_attachment_hours integer NOT NULL DEFAULT 24 CHECK(read_attachment_hours IN (1,6,12,24,48,72,168));
ALTER TABLE cn_settings ADD COLUMN IF NOT EXISTS log_reset_at timestamptz NOT NULL DEFAULT '-infinity';
ALTER TABLE cn_feedback ADD COLUMN IF NOT EXISTS read_at timestamptz;
UPDATE cn_feedback SET read_at=expires_at-interval '24 hours' WHERE state='read' AND read_at IS NULL AND expires_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS cn_admin_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, ts timestamptz NOT NULL DEFAULT now(), event text NOT NULL);
COMMIT;

-- Upgrade guard: legacy workers must not delete feedback bodies during deployment.
CREATE OR REPLACE FUNCTION cn_preserve_feedback_body() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END; $$;
DROP TRIGGER IF EXISTS cn_feedback_preserve_body ON cn_feedback;
CREATE TRIGGER cn_feedback_preserve_body BEFORE DELETE ON cn_feedback FOR EACH ROW EXECUTE FUNCTION cn_preserve_feedback_body();

CREATE TABLE IF NOT EXISTS cn_drive_credentials (
 owner text PRIMARY KEY REFERENCES cn_users(id),
 encrypted_refresh text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS cn_drive_bindings (
 owner text NOT NULL REFERENCES cn_users(id),
 scope text NOT NULL,
 folder_id text NOT NULL,
 folder_name text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner,scope)
);
CREATE TABLE IF NOT EXISTS cn_drive_oauth_states (
 state_hash text PRIMARY KEY,
 owner text NOT NULL REFERENCES cn_users(id),
 scope text NOT NULL,
 verifier text NOT NULL,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cn_drive_oauth_expiry ON cn_drive_oauth_states(expires_at);

-- Agent grants and one-time approvals. Apply before Worker deployment.
CREATE TABLE IF NOT EXISTS cn_agent_grants (
 id uuid PRIMARY KEY, owner text NOT NULL REFERENCES cn_users(id), scope text NOT NULL,
 folder_id text NOT NULL, permissions jsonb NOT NULL, allowall boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(owner,scope) REFERENCES cn_drive_bindings(owner,scope) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cn_agent_grants_owner_scope ON cn_agent_grants(owner,scope,expires_at);
CREATE TABLE IF NOT EXISTS cn_agent_approvals (
 id uuid PRIMARY KEY, owner text NOT NULL REFERENCES cn_users(id), scope text NOT NULL,
 folder_id text NOT NULL, expires_at timestamptz NOT NULL,
 FOREIGN KEY(owner,scope) REFERENCES cn_drive_bindings(owner,scope) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS cn_agent_approvals_expiry ON cn_agent_approvals(expires_at);

BEGIN;
ALTER TABLE cn_agent_grants ALTER COLUMN expires_at DROP NOT NULL;
ALTER TABLE cn_agent_approvals ADD COLUMN IF NOT EXISTS duration_minutes integer;
DELETE FROM cn_agent_approvals;
COMMIT;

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

-- CP-08: additive receipt target binding, apply after 006 at CP-10.
BEGIN;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_kind text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_container text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS entity_id text;
ALTER TABLE cn_tsac_receipts ADD COLUMN IF NOT EXISTS remote_file_id text;
COMMIT;

-- Draft rules only; does not grant execution authority.
CREATE TABLE IF NOT EXISTS cn_agent_permission_policies (
 owner text NOT NULL REFERENCES cn_users(id) ON DELETE CASCADE,
 scope text NOT NULL CHECK (scope = 'root' OR scope ~* '^repo_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 revision integer NOT NULL CHECK (revision > 0),
 policy jsonb NOT NULL CHECK (jsonb_typeof(policy) = 'object'),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(owner,scope)
);

-- Remote device grants: additive, isolated from storage grants.
CREATE TABLE IF NOT EXISTS cn_remote_devices (owner text NOT NULL REFERENCES cn_users(id) ON DELETE CASCADE,device_id uuid NOT NULL,digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),expires_at timestamptz,revoked_at timestamptz,PRIMARY KEY(owner,device_id));
CREATE INDEX IF NOT EXISTS cn_remote_devices_expiry ON cn_remote_devices(expires_at);

-- Per-account transfer settings. Run before deploying the Worker.
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_throughput_mib integer NOT NULL DEFAULT 32 CHECK(transfer_throughput_mib BETWEEN 1 AND 128);
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_limit_mib integer NOT NULL DEFAULT 1024 CHECK(transfer_limit_mib IN (64,128,256,512,1024,2048,4096,8192));
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_revision bigint NOT NULL DEFAULT 0 CHECK(transfer_revision>=0);
ALTER TABLE cn_users ADD COLUMN IF NOT EXISTS transfer_cloud_next_at timestamptz NOT NULL DEFAULT '-infinity';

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
ALTER TABLE cn_neon_agent_grants ALTER COLUMN expires_at DROP NOT NULL;
CREATE TABLE IF NOT EXISTS cn_plugin_oauth_clients (id text PRIMARY KEY, redirect_uri text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS cn_plugin_oauth_codes (code_hash text PRIMARY KEY,client_id text NOT NULL REFERENCES cn_plugin_oauth_clients(id) ON DELETE CASCADE,redirect_uri text NOT NULL,challenge text NOT NULL,owner text NOT NULL,folder_id text NOT NULL,expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS cn_plugin_oauth_codes_expiry ON cn_plugin_oauth_codes(expires_at);
ALTER TABLE cn_plugin_oauth_codes ADD COLUMN IF NOT EXISTS duration_minutes integer DEFAULT 60;
ALTER TABLE cn_plugin_oauth_codes ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '["read"]'::jsonb;
CREATE TABLE IF NOT EXISTS cn_plugin_oauth_refresh (token_hash text PRIMARY KEY,grant_id uuid NOT NULL REFERENCES cn_agent_grants(id) ON DELETE CASCADE,client_id text NOT NULL REFERENCES cn_plugin_oauth_clients(id),used_at timestamptz,created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS cn_plugin_oauth_refresh_active ON cn_plugin_oauth_refresh(grant_id) WHERE used_at IS NULL;
ALTER TABLE cn_plugin_oauth_codes ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'drive' CHECK(provider IN ('drive','neon'));
CREATE TABLE IF NOT EXISTS cn_neon_oauth_refresh (
 token_hash text PRIMARY KEY, grant_id uuid NOT NULL REFERENCES cn_neon_agent_grants(id) ON DELETE CASCADE,
 client_id text NOT NULL REFERENCES cn_plugin_oauth_clients(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), used_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS cn_neon_oauth_refresh_active ON cn_neon_oauth_refresh(grant_id) WHERE used_at IS NULL;
CREATE INDEX IF NOT EXISTS cn_neon_oauth_refresh_grant ON cn_neon_oauth_refresh(grant_id);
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
-- Direct-child change journal. No recursive invalidation or content transfer.
CREATE TABLE IF NOT EXISTS cn_neon_directory_state (
 owner text NOT NULL, directory_id uuid NOT NULL, revision bigint NOT NULL DEFAULT 0,
 PRIMARY KEY(owner,directory_id), FOREIGN KEY(owner,directory_id) REFERENCES cn_neon_entries(owner,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS cn_neon_directory_changes (
 owner text NOT NULL, directory_id uuid NOT NULL, revision bigint NOT NULL, entry_id uuid NOT NULL, file jsonb,
 PRIMARY KEY(owner,directory_id,revision), FOREIGN KEY(owner,directory_id) REFERENCES cn_neon_entries(owner,id) ON DELETE CASCADE
);
CREATE OR REPLACE FUNCTION cn_neon_note_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE who text; parent uuid; entry uuid; meta jsonb; rev bigint;
BEGIN
 IF TG_OP='DELETE' THEN who:=OLD.owner;parent:=OLD.parent_id;entry:=OLD.id;meta:=NULL;
 ELSE who:=NEW.owner;parent:=NEW.parent_id;entry:=NEW.id;meta:=cn_neon_metadata(NEW); END IF;
 IF parent IS NULL OR NOT EXISTS(SELECT 1 FROM cn_neon_entries WHERE owner=who AND id=parent) THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' AND OLD IS NOT DISTINCT FROM NEW THEN RETURN NULL; END IF;
 INSERT INTO cn_neon_directory_state(owner,directory_id,revision) VALUES(who,parent,1)
 ON CONFLICT(owner,directory_id) DO UPDATE SET revision=cn_neon_directory_state.revision+1 RETURNING revision INTO rev;
 INSERT INTO cn_neon_directory_changes VALUES(who,parent,rev,entry,meta);
 DELETE FROM cn_neon_directory_changes WHERE owner=who AND directory_id=parent AND revision<=rev-2048;
 RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS cn_neon_entry_change ON cn_neon_entries;
CREATE TRIGGER cn_neon_entry_change AFTER INSERT OR UPDATE OR DELETE ON cn_neon_entries FOR EACH ROW EXECUTE FUNCTION cn_neon_note_change();
ALTER TABLE cn_neon_uploads ADD COLUMN IF NOT EXISTS chunk_hashes jsonb;
ALTER TABLE cn_neon_upload_receipts ADD COLUMN IF NOT EXISTS result_version uuid;
ALTER TABLE cn_neon_upload_receipts ADD COLUMN IF NOT EXISTS original_version uuid;
ALTER TABLE cn_neon_upload_receipts ADD COLUMN IF NOT EXISTS chunk_hashes jsonb;
UPDATE cn_neon_upload_receipts SET result_version=session WHERE result_version IS NULL;
CREATE OR REPLACE FUNCTION cn_neon_operation(p_owner text,p_op text,p jsonb,p_small integer,p_chunk integer,p_max bigint,p_page integer,p_seconds integer,p_grant uuid DEFAULT NULL,p_permissions jsonb DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE a cn_users%ROWTYPE; e cn_neon_entries%ROWTYPE; u cn_neon_uploads%ROWTYPE;
 root_id uuid; target uuid; parent uuid; v uuid; bytes bytea; n bigint; off bigint; lim integer; out_rows jsonb; cursor_id text; final boolean; result jsonb; rev bigint; since_rev bigint; last_rev bigint; h text; hashes jsonb; upload_id uuid;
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
 IF p_grant IS NOT NULL AND NOT EXISTS(SELECT 1 FROM cn_neon_agent_grants g WHERE g.id=p_grant AND g.owner=p_owner AND g.root_id=(SELECT ne.id FROM cn_neon_entries ne WHERE ne.owner=p_owner AND ne.parent_id IS NULL) AND (g.expires_at IS NULL OR g.expires_at>clock_timestamp()) AND g.permissions=p_permissions AND g.permissions ? (CASE WHEN p_op IN ('status','list','metadata','read','download_chunk') THEN 'read' WHEN p_op='trash' THEN 'trash' ELSE 'write' END)) THEN RETURN jsonb_build_object('error','forbidden'); END IF;
 DELETE FROM cn_neon_upload_receipts WHERE owner=p_owner AND expires_at<=clock_timestamp();
 IF p_op='status' THEN RETURN jsonb_build_object('folder',jsonb_build_object('id',root_id,'name','Cloud repository'),'permissions',coalesce(p_permissions,jsonb_build_array('read','write','trash')),'allowall',false,'limits',jsonb_build_object('maxFileBytes',p_small,'maxList',p_page,'chunkBytes',p_chunk,'transferMaxBytes',p_max)); END IF;
 IF p_op IN ('list','mkdir','create') THEN
  parent:=coalesce((p->>'parentId')::uuid,root_id);
  SELECT * INTO e FROM cn_neon_entries WHERE owner=p_owner AND id=parent AND is_dir;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','not_found'); END IF;
  IF p_op='list' THEN
   IF p ? 'name' THEN
    SELECT coalesce(jsonb_agg(cn_neon_metadata(ne)),'[]'::jsonb) INTO out_rows FROM cn_neon_entries ne WHERE ne.owner=p_owner AND ne.parent_id=parent AND ne.name=p->>'name';
    RETURN jsonb_build_object('files',out_rows,'nextPageToken',NULL);
   END IF;
   SELECT coalesce((SELECT ds.revision FROM cn_neon_directory_state ds WHERE ds.owner=p_owner AND ds.directory_id=parent),0) INTO rev;
   IF p ? 'since' THEN
    since_rev:=(p->>'since')::bigint;
    IF since_rev>rev OR since_rev<greatest(0,rev-2048) THEN RETURN jsonb_build_object('reset',true,'revision',rev::text); END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',dc.entry_id,'file',dc.file,'revision',dc.revision::text) ORDER BY dc.revision),'[]'::jsonb),coalesce(max(dc.revision),since_rev) INTO out_rows,last_rev
    FROM (SELECT * FROM cn_neon_directory_changes WHERE owner=p_owner AND directory_id=parent AND revision>since_rev ORDER BY revision LIMIT p_page) dc;
    RETURN jsonb_build_object('changes',out_rows,'revision',last_rev::text,'hasMore',last_rev<rev);
   END IF;
   IF p ? 'revision' AND p->>'revision'<>rev::text THEN RETURN jsonb_build_object('error','version_conflict'); END IF;
   lim:=coalesce((p->>'pageSize')::integer,p_page);
   SELECT coalesce(jsonb_agg(q.m ORDER BY q.id),'[]'::jsonb) INTO out_rows FROM
    (SELECT ne.id,cn_neon_metadata(ne) AS m FROM cn_neon_entries ne WHERE ne.owner=p_owner AND ne.parent_id=parent AND ((p->>'pageToken') IS NULL OR ne.id>(p->>'pageToken')::uuid) ORDER BY ne.id LIMIT lim+1) q;
   cursor_id:=CASE WHEN jsonb_array_length(out_rows)>lim THEN out_rows->(lim-1)->>'id' ELSE NULL END;
   IF cursor_id IS NOT NULL THEN out_rows:=out_rows-lim; END IF;
   RETURN jsonb_build_object('files',out_rows,'nextPageToken',cursor_id,'revision',rev::text);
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
   SELECT e0.* INTO e FROM cn_neon_upload_receipts r JOIN cn_neon_entries e0 ON e0.owner=r.owner AND e0.id=r.file_id AND e0.version=coalesce(r.result_version,r.session) WHERE r.owner=p_owner AND r.session=(p->>'session')::uuid AND r.expires_at>clock_timestamp();
   IF FOUND THEN RETURN jsonb_build_object('total',e.size,'nextOffset',e.size,'done',true,'file',cn_neon_metadata(e)); END IF;
   RETURN jsonb_build_object('error','upload_expired_or_completed');
  END IF;
  SELECT * INTO e FROM cn_neon_entries WHERE owner=p_owner AND id=u.file_id AND NOT is_dir;
  IF NOT FOUND OR e.version<>u.original_version THEN RETURN jsonb_build_object('error','version_conflict'); END IF;
  IF p_op='upload_status' THEN RETURN jsonb_build_object('total',u.total,'nextOffset',u.next_offset,'done',false); END IF;
  off:=(p->>'offset')::bigint;bytes:=decode(p->>'content','base64');n:=octet_length(bytes);
  IF off<>u.next_offset OR n<=0 OR n<>least(p_chunk,u.total-off) OR u.total>p_max THEN RETURN jsonb_build_object('error','offset_conflict'); END IF;
  IF u.chunk_hashes IS NOT NULL AND encode(sha256(bytes),'hex') IS DISTINCT FROM u.chunk_hashes->>((off/p_chunk)::int) THEN RETURN jsonb_build_object('error','hash_mismatch'); END IF;
  INSERT INTO cn_neon_chunks VALUES(p_owner,e.id,u.id,off,bytes);
  off:=off+n;
  WHILE off<u.total LOOP
   SELECT octet_length(content) INTO n FROM cn_neon_chunks WHERE owner=p_owner AND file_id=e.id AND version=u.id AND chunk_offset=off;
   EXIT WHEN NOT FOUND;off:=off+n;
  END LOOP;
  final:=off=u.total;
  IF final THEN
   UPDATE cn_neon_entries SET version=u.id,size=u.total,modified_at=clock_timestamp() WHERE owner=p_owner AND id=e.id RETURNING * INTO e;
   DELETE FROM cn_neon_chunks WHERE owner=p_owner AND file_id=e.id AND version=u.original_version;
   INSERT INTO cn_neon_upload_receipts(owner,session,file_id,total,expires_at,result_version,original_version,chunk_hashes) VALUES(p_owner,u.id,e.id,u.total,clock_timestamp()+p_seconds*interval '1 second',e.version,u.original_version,u.chunk_hashes);
   DELETE FROM cn_neon_uploads WHERE owner=p_owner AND id=u.id;
   RETURN jsonb_build_object('total',u.total,'nextOffset',off,'done',true,'file',cn_neon_metadata(e));
  END IF;
  UPDATE cn_neon_uploads SET next_offset=off WHERE owner=p_owner AND id=u.id;
  RETURN jsonb_build_object('total',u.total,'nextOffset',off,'done',false);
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
  IF p->>'ifVersion'=e.version::text THEN RETURN jsonb_build_object('file',cn_neon_metadata(e),'unchanged',true); END IF;
  IF e.size>least(p_small,p_max) THEN RETURN jsonb_build_object('error','too_large'); END IF;
  SELECT coalesce(string_agg(content,''::bytea ORDER BY chunk_offset),''::bytea) INTO bytes FROM cn_neon_chunks WHERE owner=p_owner AND file_id=target AND version=e.version;
  IF octet_length(bytes)<>e.size THEN RETURN jsonb_build_object('error','invalid_content'); END IF;
  RETURN jsonb_build_object('file',cn_neon_metadata(e),'content',replace(encode(bytes,'base64'),E'\n',''));
 END IF;
 IF p_op='upload_start' AND p ? 'uploadId' AND EXISTS(SELECT 1 FROM cn_neon_upload_receipts r WHERE r.owner=p_owner AND r.session=(p->>'uploadId')::uuid) THEN
  IF EXISTS(SELECT 1 FROM cn_neon_upload_receipts r WHERE r.owner=p_owner AND r.session=(p->>'uploadId')::uuid AND r.file_id=target AND r.total=(p->>'total')::bigint AND r.result_version=e.version AND r.original_version=(p->>'version')::uuid AND r.chunk_hashes IS NOT DISTINCT FROM p->'hashes' AND r.expires_at>clock_timestamp()) THEN RETURN jsonb_build_object('session',p->>'uploadId','nextOffset',e.size,'total',e.size,'chunkBytes',p_chunk,'done',true,'file',cn_neon_metadata(e)); END IF;
  RETURN jsonb_build_object('error','version_conflict');
 END IF;
 IF NOT (p_op='download_chunk' AND p->>'version' IS NULL) AND p->>'version' IS DISTINCT FROM e.version::text THEN RETURN jsonb_build_object('error','version_conflict'); END IF;
 IF p_op='write' THEN
  bytes:=decode(p->>'content','base64');n:=octet_length(bytes);
  IF n>least(p_small,p_max) THEN RETURN jsonb_build_object('error','too_large'); END IF;
  IF n=e.size AND (n=0 OR EXISTS(SELECT 1 FROM cn_neon_chunks c WHERE c.owner=p_owner AND c.file_id=target AND c.version=e.version AND c.chunk_offset=0 AND c.content=bytes)) THEN RETURN jsonb_build_object('file',cn_neon_metadata(e),'unchanged',true); END IF;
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
  h:=encode(sha256(bytes),'hex');
  RETURN jsonb_build_object('id',target,'version',e.version,'hash',h,'offset',off,'nextOffset',off+n,'total',e.size,'done',off+n=e.size)||CASE WHEN p->>'ifHash'=h THEN jsonb_build_object('unchanged',true) ELSE jsonb_build_object('content',replace(encode(bytes,'base64'),E'\n','')) END;
 ELSIF p_op='upload_start' THEN
  n:=(p->>'total')::bigint;
  IF n<=0 OR n>p_max THEN RETURN jsonb_build_object('error','too_large'); END IF;
  IF (p->>'parentId')::uuid IS DISTINCT FROM e.parent_id OR p->>'name' IS DISTINCT FROM e.name THEN RETURN jsonb_build_object('error','version_conflict'); END IF;
  hashes:=p->'hashes';upload_id:=coalesce((p->>'uploadId')::uuid,gen_random_uuid());
  SELECT * INTO u FROM cn_neon_uploads WHERE owner=p_owner AND id=upload_id;
  IF FOUND THEN
   IF u.file_id<>target OR u.original_version<>e.version OR u.total<>n OR u.chunk_hashes IS DISTINCT FROM hashes THEN RETURN jsonb_build_object('error','version_conflict'); END IF;
   RETURN jsonb_build_object('session',u.id,'nextOffset',u.next_offset,'total',n,'chunkBytes',p_chunk);
  END IF;
  IF hashes IS NOT NULL AND (jsonb_typeof(hashes)<>'array' OR jsonb_array_length(hashes)<>ceil(n::numeric/p_chunk)) THEN RETURN jsonb_build_object('error','invalid_hashes'); END IF;
  INSERT INTO cn_neon_uploads(owner,id,file_id,original_version,total,expires_at,chunk_hashes) VALUES(p_owner,upload_id,target,e.version,n,clock_timestamp()+p_seconds*interval '1 second',hashes) RETURNING * INTO u;
  IF hashes IS NOT NULL THEN
   INSERT INTO cn_neon_chunks(owner,file_id,version,chunk_offset,content)
   SELECT p_owner,target,u.id,c.chunk_offset,c.content FROM cn_neon_chunks c WHERE c.owner=p_owner AND c.file_id=target AND c.version=e.version AND c.chunk_offset%p_chunk=0 AND c.chunk_offset<n AND octet_length(c.content)=least(p_chunk,n-c.chunk_offset) AND encode(sha256(c.content),'hex')=hashes->>((c.chunk_offset/p_chunk)::int);
  END IF;
  off:=0;
  WHILE off<n LOOP
   SELECT octet_length(content) INTO lim FROM cn_neon_chunks WHERE owner=p_owner AND file_id=target AND version=u.id AND chunk_offset=off;
   EXIT WHEN NOT FOUND;off:=off+lim;
  END LOOP;
  IF off=n THEN
   IF e.size=n THEN
    DELETE FROM cn_neon_chunks WHERE owner=p_owner AND file_id=target AND version=u.id;
    INSERT INTO cn_neon_upload_receipts(owner,session,file_id,total,expires_at,result_version,original_version,chunk_hashes) VALUES(p_owner,u.id,target,n,clock_timestamp()+p_seconds*interval '1 second',e.version,u.original_version,u.chunk_hashes);
    DELETE FROM cn_neon_uploads WHERE owner=p_owner AND id=u.id;
    RETURN jsonb_build_object('session',u.id,'nextOffset',n,'total',n,'chunkBytes',p_chunk,'done',true,'file',cn_neon_metadata(e));
   END IF;
   v:=e.version;
   UPDATE cn_neon_entries SET version=u.id,size=n,modified_at=clock_timestamp() WHERE owner=p_owner AND id=target RETURNING * INTO e;
   DELETE FROM cn_neon_chunks WHERE owner=p_owner AND file_id=target AND version=v;
   INSERT INTO cn_neon_upload_receipts(owner,session,file_id,total,expires_at,result_version,original_version,chunk_hashes) VALUES(p_owner,u.id,target,n,clock_timestamp()+p_seconds*interval '1 second',e.version,u.original_version,u.chunk_hashes);
   DELETE FROM cn_neon_uploads WHERE owner=p_owner AND id=u.id;
   RETURN jsonb_build_object('session',u.id,'nextOffset',n,'total',n,'chunkBytes',p_chunk,'done',true,'file',cn_neon_metadata(e));
  END IF;
  UPDATE cn_neon_uploads SET next_offset=off WHERE owner=p_owner AND id=u.id;
  RETURN jsonb_build_object('session',u.id,'nextOffset',off,'total',n,'chunkBytes',p_chunk);
 END IF;
 RETURN jsonb_build_object('error','unknown_operation');
END;
$$;
COMMIT;
